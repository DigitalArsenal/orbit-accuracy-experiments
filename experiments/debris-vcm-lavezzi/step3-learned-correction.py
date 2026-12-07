#!/usr/bin/env python3
"""#1446 Step 3: Regularized learned RIC error/correction and uncertainty/quantile calibration
on Lavezzi et al. (2024) VCMs (Moody, Axelrad & Russell 2026 arXiv:2602.16764 evaluation).

Usage:
  python3 -I step3-learned-correction.py <step3-causal-features.npz> <gp-vs-vcm.npz> <satcat.json.gz> <step2-xp-ap-rows.jsonl> <step2-sample-tasks.json> <out.json>
"""
import datetime as dt
import gzip
import hashlib
import json
import math
import sys
import time
import numpy as np

CHI2_3_95 = 7.814727903251178
E0 = dt.datetime(1970, 1, 1)
EARLY_END_ORD = (dt.datetime(2023, 1, 16) - E0).days  # < EARLY_END_ORD => <= 2023-01-15
FIT_END_ORD = (dt.datetime(2023, 1, 5) - E0).days     # < FIT_END_ORD => <= 2023-01-04 (for SGP4 internal cal)
STEP2_LATE_START = "2023-01-16"

BANDS = [("<400", 0.0, 400.0), ("400-500", 400.0, 500.0), ("500-600", 500.0, 600.0),
         ("600-800", 600.0, 800.0), ("800-1000", 800.0, 1000.0), ("1000-2000", 1000.0, 2000.0)]
AGE_BINS = [("0-1", -1.0, 1.0), ("1-2", 1.0, 2.0), ("2-3", 2.0, 3.0), ("3-7", 3.0, 7.0), (">7", 7.0, 1e9)]


def build_design(X):
    """Build causal nonlinear basis features from the 28-col causal feature matrix X."""
    age = np.clip(X[:, 0], -0.5, 30.0)
    a = np.clip(X[:, 1], 6500.0, 9000.0)
    e = np.clip(X[:, 2], 0.0, 0.5)
    inc = X[:, 3]
    hp = np.clip(X[:, 4], 100.0, 2000.0)
    ha = np.clip(X[:, 5], 100.0, 2500.0)
    bstar = np.clip(X[:, 6], -0.1, 0.5)
    ndot = np.clip(X[:, 7], -0.1, 0.5)
    n_rev = X[:, 8]
    rcs = X[:, 9]
    f107_d1 = X[:, 10]
    f107_3d = X[:, 11]
    f107_27d = X[:, 12]
    f107_81d = X[:, 13]
    ap_d1 = X[:, 14]
    ap_3d = X[:, 15]
    kp_max = X[:, 16]
    f107_p = X[:, 17]
    ap_p = X[:, 18]
    n14 = X[:, 19]
    has_prev = X[:, 20]
    dt_prev = np.clip(X[:, 21], 0.0, 21.0)
    prev_R = np.clip(X[:, 22], -50.0, 50.0)
    prev_T = np.clip(X[:, 23], -200.0, 200.0)
    prev_N = np.clip(X[:, 24], -50.0, 50.0)
    prev_T_rate = np.clip(X[:, 25], -100.0, 100.0)
    da_dt = np.clip(X[:, 26], -10.0, 10.0)
    dbstar = np.clip(X[:, 27], -0.1, 0.1)

    rho_proxy = np.exp(-np.clip((hp - 300.0) / 80.0, -2.0, 15.0))
    age_pos = np.maximum(age, 0.0)
    age2 = age_pos * age_pos
    df107 = f107_p - f107_81d
    dap = ap_p - 10.0

    cols = [
        age, age2, np.log1p(age_pos),
        a - 7000.0, e, inc, hp, ha, bstar, np.abs(bstar), ndot, n_rev,
        (rcs == 1).astype(np.float32), (rcs == 2).astype(np.float32), (rcs == 3).astype(np.float32),
        f107_d1, f107_3d, f107_27d, f107_81d, f107_p, df107,
        ap_d1, ap_3d, ap_p, kp_max,
        n14, has_prev, dt_prev,
        prev_R, prev_T, prev_N, prev_T_rate, da_dt, dbstar,
        rho_proxy,
        age_pos * prev_T_rate,
        age2 * prev_T_rate,
        age_pos * bstar * rho_proxy * 1e3,
        age2 * bstar * rho_proxy * 1e3,
        age2 * np.abs(bstar) * rho_proxy * 1e3,
        age2 * rho_proxy * (1.0 + 0.01 * df107),
        age2 * rho_proxy * dap,
        age_pos * ndot * 1e3,
        age2 * ndot * 1e3,
    ]
    return np.column_stack(cols).astype(np.float64)


class Standardizer:
    def fit(self, X):
        self.lo = np.percentile(X, 0.1, axis=0)
        self.hi = np.percentile(X, 99.9, axis=0)
        Xc = np.clip(X, self.lo, self.hi)
        self.mu = np.mean(Xc, axis=0)
        self.sd = np.std(Xc, axis=0)
        self.sd[self.sd < 1e-8] = 1.0
        return (Xc - self.mu) / self.sd

    def transform(self, X):
        Xc = np.clip(X, self.lo, self.hi)
        return (Xc - self.mu) / self.sd


def fit_huber_ridge(Xs, Y, alpha=200.0, delta=2.0, n_iter=4):
    """Multi-output IRLS Huber Ridge regression (pure NumPy)."""
    n, d = Xs.shape
    Xb = np.column_stack([np.ones(n, dtype=np.float64), Xs])
    reg = np.diag([0.0] + [alpha] * d)
    W_out = np.zeros((d + 1, Y.shape[1]), dtype=np.float64)
    for k in range(Y.shape[1]):
        yk = Y[:, k]
        w = np.ones(n, dtype=np.float64)
        beta = np.zeros(d + 1, dtype=np.float64)
        for _ in range(n_iter):
            Xw = Xb * w[:, None]
            A = Xw.T @ Xb + reg
            b = Xw.T @ yk
            beta = np.linalg.solve(A, b)
            r = np.abs(yk - Xb @ beta)
            w = np.where(r <= delta, 1.0, delta / np.maximum(r, 1e-9))
        W_out[:, k] = beta
    return W_out


def predict_ridge(W, Xs):
    return Xs @ W[1:, :] + W[0:1, :]


class FastHistGBM:
    """Deterministic histogram-binned gradient boosted trees with pseudo-Huber loss (pure NumPy)."""

    def __init__(self, n_trees=50, max_depth=4, lr=0.07, l2=30.0, delta=1.5, n_bins=48, min_leaf=80):
        self.n_trees = n_trees
        self.max_depth = max_depth
        self.lr = lr
        self.l2 = l2
        self.delta = delta
        self.n_bins = n_bins
        self.min_leaf = min_leaf
        self.edges = None
        self.init_val = 0.0
        self.trees = []

    def _make_edges(self, X):
        qs = np.linspace(0, 100, self.n_bins + 1)[1:-1]
        self.edges = [np.unique(np.percentile(X[:, j], qs)) for j in range(X.shape[1])]

    def _bin(self, X):
        B = np.empty(X.shape, dtype=np.uint8)
        for j, e in enumerate(self.edges):
            B[:, j] = np.searchsorted(e, X[:, j], side="right").astype(np.uint8)
        return B

    def _build_tree(self, B, g, h, idx, depth):
        G_tot = float(np.sum(g[idx]))
        H_tot = float(np.sum(h[idx]))
        leaf_val = -G_tot / (H_tot + self.l2)
        if depth >= self.max_depth or len(idx) < 2 * self.min_leaf:
            return leaf_val

        best_gain = 0.0
        best_feat = -1
        best_thr = -1
        parent_score = (G_tot * G_tot) / (H_tot + self.l2)
        g_sub = g[idx]
        h_sub = h[idx]
        n_sub = len(idx)

        for j in range(B.shape[1]):
            nb = len(self.edges[j]) + 1
            if nb <= 1:
                continue
            bj = B[idx, j]
            G_hist = np.bincount(bj, weights=g_sub, minlength=nb)
            H_hist = np.bincount(bj, weights=h_sub, minlength=nb)
            C_hist = np.bincount(bj, minlength=nb)
            G_L = np.cumsum(G_hist)[:-1]
            H_L = np.cumsum(H_hist)[:-1]
            C_L = np.cumsum(C_hist)[:-1]
            G_R = G_tot - G_L
            H_R = H_tot - H_L
            C_R = n_sub - C_L
            valid = (C_L >= self.min_leaf) & (C_R >= self.min_leaf)
            if not np.any(valid):
                continue
            gain = np.where(
                valid,
                (G_L * G_L) / (H_L + self.l2) + (G_R * G_R) / (H_R + self.l2) - parent_score,
                -1.0,
            )
            k = int(np.argmax(gain))
            if gain[k] > best_gain:
                best_gain = float(gain[k])
                best_feat = j
                best_thr = k

        if best_feat < 0 or best_gain <= 1e-6:
            return leaf_val

        mask = B[idx, best_feat] <= best_thr
        left = self._build_tree(B, g, h, idx[mask], depth + 1)
        right = self._build_tree(B, g, h, idx[~mask], depth + 1)
        return (best_feat, best_thr, left, right)

    def _eval_tree(self, tree, B, idx, out):
        if not isinstance(tree, tuple):
            out[idx] += self.lr * tree
            return
        feat, thr, left, right = tree
        mask = B[idx, feat] <= thr
        self._eval_tree(left, B, idx[mask], out)
        self._eval_tree(right, B, idx[~mask], out)

    def fit(self, X, y):
        self._make_edges(X)
        B = self._bin(X)
        self.init_val = float(np.median(y))
        pred = np.full(len(y), self.init_val, dtype=np.float64)
        idx_all = np.arange(len(y), dtype=np.int64)
        self.trees = []
        d2 = self.delta * self.delta
        for _ in range(self.n_trees):
            r = pred - y
            # Pseudo-Huber gradient & hessian: L(r) = d^2 * (sqrt(1 + (r/d)^2) - 1)
            denom = np.sqrt(1.0 + (r * r) / d2)
            g = r / denom
            h = np.maximum(1.0 / (denom * denom * denom), 0.05)
            tree = self._build_tree(B, g, h, idx_all, 0)
            self.trees.append(tree)
            self._eval_tree(tree, B, idx_all, pred)
        return self

    def predict(self, X):
        B = self._bin(X)
        out = np.full(len(X), self.init_val, dtype=np.float64)
        idx_all = np.arange(len(X), dtype=np.int64)
        for tree in self.trees:
            self._eval_tree(tree, B, idx_all, out)
        return out


class MLPRegressor:
    """L2-regularized 2-layer tanh MLP with Adam and Huber loss (pure NumPy, deterministic)."""

    def __init__(self, in_dim, out_dim=3, h1=64, h2=32, lr=2e-3, wd=1e-3, delta=1.5, epochs=16, batch_size=4096, seed=1446):
        rng = np.random.default_rng(seed)
        self.W1 = rng.normal(0.0, math.sqrt(1.0 / in_dim), (in_dim, h1))
        self.b1 = np.zeros((1, h1))
        self.W2 = rng.normal(0.0, math.sqrt(1.0 / h1), (h1, h2))
        self.b2 = np.zeros((1, h2))
        self.W3 = rng.normal(0.0, math.sqrt(1.0 / h2), (h2, out_dim))
        self.b3 = np.zeros((1, out_dim))
        self.lr = lr
        self.wd = wd
        self.delta = delta
        self.epochs = epochs
        self.batch_size = batch_size
        self.seed = seed

    def fit(self, Xs, Y):
        rng = np.random.default_rng(self.seed)
        n = len(Xs)
        params = [self.W1, self.b1, self.W2, self.b2, self.W3, self.b3]
        m = [np.zeros_like(p) for p in params]
        v = [np.zeros_like(p) for p in params]
        step = 0
        for _ in range(self.epochs):
            perm = rng.permutation(n)
            for s in range(0, n, self.batch_size):
                idx = perm[s : s + self.batch_size]
                xb = Xs[idx]
                yb = Y[idx]
                bs = len(idx)
                z1 = xb @ self.W1 + self.b1
                a1 = np.tanh(z1)
                z2 = a1 @ self.W2 + self.b2
                a2 = np.tanh(z2)
                pred = a2 @ self.W3 + self.b3
                err = pred - yb
                abs_e = np.abs(err)
                # Huber gradient
                d_pred = np.where(abs_e <= self.delta, err, self.delta * np.sign(err)) / bs

                gW3 = a2.T @ d_pred + self.wd * self.W3
                gb3 = np.sum(d_pred, axis=0, keepdims=True)
                da2 = d_pred @ self.W3.T
                dz2 = da2 * (1.0 - a2 * a2)
                gW2 = a1.T @ dz2 + self.wd * self.W2
                gb2 = np.sum(dz2, axis=0, keepdims=True)
                da1 = dz2 @ self.W2.T
                dz1 = da1 * (1.0 - a1 * a1)
                gW1 = xb.T @ dz1 + self.wd * self.W1
                gb1 = np.sum(dz1, axis=0, keepdims=True)

                grads = [gW1, gb1, gW2, gb2, gW3, gb3]
                step += 1
                b1t = 1.0 - 0.9 ** step
                b2t = 1.0 - 0.999 ** step
                for i, (p, g) in enumerate(zip(params, grads)):
                    m[i] = 0.9 * m[i] + 0.1 * g
                    v[i] = 0.999 * v[i] + 0.001 * (g * g)
                    mh = m[i] / b1t
                    vh = v[i] / b2t
                    p -= self.lr * mh / (np.sqrt(vh) + 1e-8)
        return self

    def predict(self, Xs):
        a1 = np.tanh(Xs @ self.W1 + self.b1)
        a2 = np.tanh(a1 @ self.W2 + self.b2)
        return a2 @ self.W3 + self.b3


def bootstrap_ci(vals, norads, stat_fn, seed=1446, draws=1000):
    rng = np.random.default_rng(seed)
    objs, inv = np.unique(norads, return_inverse=True)
    n_obj = len(objs)
    est = float(stat_fn(vals))
    bs = np.empty(draws, dtype=np.float64)
    if stat_fn is np.mean:
        g_sum = np.bincount(inv, weights=vals, minlength=n_obj)
        g_cnt = np.bincount(inv, minlength=n_obj).astype(np.float64)
        for d in range(draws):
            pick = rng.integers(0, n_obj, n_obj)
            c = np.bincount(pick, minlength=n_obj).astype(np.float64)
            bs[d] = float(np.dot(c, g_sum) / np.dot(c, g_cnt))
    elif stat_fn is np.median:
        order = np.argsort(vals, kind="mergesort")
        vs = vals[order]
        inv_s = inv[order]
        for d in range(draws):
            pick = rng.integers(0, n_obj, n_obj)
            c = np.bincount(pick, minlength=n_obj)
            cum = np.cumsum(c[inv_s])
            tot = int(cum[-1])
            i1 = int(np.searchsorted(cum, (tot - 1) // 2 + 1, side="left"))
            i2 = int(np.searchsorted(cum, tot // 2 + 1, side="left"))
            bs[d] = 0.5 * (float(vs[i1]) + float(vs[i2]))
    else:
        groups = [np.flatnonzero(inv == i) for i in range(n_obj)]
        for d in range(draws):
            pick = rng.integers(0, n_obj, n_obj)
            idx = np.concatenate([groups[i] for i in pick])
            bs[d] = float(stat_fn(vals[idx]))
    lo, hi = np.percentile(bs, [2.5, 97.5])
    return est, float(lo), float(hi)


def eval_arm(rtn_err, norads, base_e3=None, seed=1446):
    e3 = np.linalg.norm(rtn_err, axis=1)
    if len(e3) < 10:
        return {"n": int(len(e3)), "objects": int(len(np.unique(norads)))}
    med, lo, hi = bootstrap_ci(e3, norads, np.median, seed=seed)
    out = {
        "n": int(len(e3)),
        "objects": int(len(np.unique(norads))),
        "median3dKm": round(med, 3),
        "median95": [round(lo, 3), round(hi, 3)],
        "p95_3dKm": round(float(np.percentile(e3, 95)), 2),
        "medAbsRadialKm": round(float(np.median(np.abs(rtn_err[:, 0]))), 3),
        "medAbsAlongKm": round(float(np.median(np.abs(rtn_err[:, 1]))), 3),
        "medAbsCrossKm": round(float(np.median(np.abs(rtn_err[:, 2]))), 3),
    }
    if base_e3 is not None:
        valid = base_e3 > 0
        rat = e3[valid] / base_e3[valid]
        rm, rlo, rhi = bootstrap_ci(rat, norads[valid], np.median, seed=seed)
        out["medianPairRatioVsSgp4"] = round(rm, 4)
        out["medianPairRatio95"] = [round(rlo, 4), round(rhi, 4)]
        out["fracCloserVsSgp4"] = round(float(np.mean(e3[valid] < base_e3[valid])), 4)
    return out


def weighted_median(vals, weights):
    order = np.argsort(vals)
    v = vals[order]
    w = weights[order]
    cum = np.cumsum(w) / np.sum(w)
    idx = np.searchsorted(cum, 0.5)
    return float(v[min(idx, len(v) - 1)])


def post_stratified_median(e3, norads, obj_bands, pop_counts, seed=1446):
    band_names = [b[0] for b in BANDS]
    band_n = {b: int(np.sum(obj_bands == b)) for b in band_names}
    w = np.array([pop_counts[b] / max(1, band_n[b]) for b in obj_bands], dtype=np.float64)
    est = weighted_median(e3, w)
    rng = np.random.default_rng(seed)
    band_obj_groups = {}
    for b in band_names:
        b_idx = np.flatnonzero(obj_bands == b)
        if len(b_idx) == 0:
            band_obj_groups[b] = []
            continue
        u, inv = np.unique(norads[b_idx], return_inverse=True)
        band_obj_groups[b] = [b_idx[inv == i] for i in range(len(u))]
    bs = np.empty(1000, dtype=np.float64)
    for d in range(1000):
        picked = []
        for b in band_names:
            gs = band_obj_groups[b]
            if not gs:
                continue
            pick = rng.integers(0, len(gs), len(gs))
            picked.append(np.concatenate([gs[i] for i in pick]))
        idx = np.concatenate(picked)
        bs[d] = weighted_median(e3[idx], w[idx])
    lo, hi = np.percentile(bs, [2.5, 97.5])
    return {"weightedMedian3dKm": round(est, 3), "weightedMedian95": [round(float(lo), 3), round(float(hi), 3)]}


def cov_diag_stats(rtn_err, sig_axes, r95_bound, norads, seed=1446):
    if len(rtn_err) < 10:
        return {"n": int(len(rtn_err))}
    sig_safe = np.maximum(sig_axes, 1e-4)
    d2 = np.sum((rtn_err / sig_safe) ** 2, axis=1)
    e3 = np.linalg.norm(rtn_err, axis=1)
    sig3d = np.linalg.norm(sig_safe, axis=1)
    m_est, m_lo, m_hi = bootstrap_ci(d2 / 3.0, norads, np.mean, seed=seed)
    c_est, c_lo, c_hi = bootstrap_ci((d2 <= CHI2_3_95).astype(np.float64), norads, np.mean, seed=seed)
    b_est, b_lo, b_hi = bootstrap_ci((e3 <= r95_bound).astype(np.float64), norads, np.mean, seed=seed)
    return {
        "n": int(len(rtn_err)),
        "objects": int(len(np.unique(norads))),
        "coverage95Ellipsoid": round(c_est, 4),
        "coverage95Ellipsoid_95": [round(c_lo, 4), round(c_hi, 4)],
        "coverage95Ball": round(b_est, 4),
        "coverage95Ball_95": [round(b_lo, 4), round(b_hi, 4)],
        "meanD2Over3": round(m_est, 4),
        "meanD2Over3_95": [round(m_lo, 4), round(m_hi, 4)],
        "medianD2": round(float(np.median(d2)), 4),
        "medianSigma3dKm": round(float(np.median(sig3d)), 3),
        "medianR95Km": round(float(np.median(r95_bound)), 3),
    }


def cov_ap_stats(d2, sig3d, norads, seed=1446):
    if len(d2) < 10:
        return {"n": int(len(d2))}
    m_est, m_lo, m_hi = bootstrap_ci(d2 / 3.0, norads, np.mean, seed=seed)
    c_est, c_lo, c_hi = bootstrap_ci((d2 <= CHI2_3_95).astype(np.float64), norads, np.mean, seed=seed)
    return {
        "n": int(len(d2)),
        "objects": int(len(np.unique(norads))),
        "coverage95": round(c_est, 4),
        "coverage95_95": [round(c_lo, 4), round(c_hi, 4)],
        "meanD2Over3": round(m_est, 4),
        "meanD2Over3_95": [round(m_lo, 4), round(m_hi, 4)],
        "medianD2": round(float(np.median(d2)), 4),
        "medianSigma3dKm": round(float(np.median(sig3d)), 3),
    }


def train_and_predict_ric(X_tr_raw, Y_tr, X_te_raw_list, seed=1446):
    single = not isinstance(X_te_raw_list, list)
    te_list = [X_te_raw_list] if single else X_te_raw_list
    D_tr = build_design(X_tr_raw)
    D_te_list = [build_design(x) for x in te_list]
    std = Standardizer()
    Xs_tr = std.fit(D_tr)
    Xs_te_list = [std.transform(d) for d in D_te_list]

    # 1. Huber Ridge
    W_ridge = fit_huber_ridge(Xs_tr, Y_tr, alpha=300.0, delta=1.5, n_iter=4)
    preds_ridge = [predict_ridge(W_ridge, xs) for xs in Xs_te_list]

    # 2. Gradient Boosted Trees (per axis R, T, N)
    preds_gbm = [np.empty((len(d), 3), dtype=np.float64) for d in D_te_list]
    for k in range(3):
        gbm = FastHistGBM(n_trees=36, max_depth=4, lr=0.08, l2=40.0, delta=1.5, n_bins=32, min_leaf=100)
        gbm.fit(D_tr, Y_tr[:, k])
        for i, d in enumerate(D_te_list):
            preds_gbm[i][:, k] = gbm.predict(d)

    # 3. Regularized 2-layer MLP
    mlp = MLPRegressor(Xs_tr.shape[1], out_dim=3, h1=64, h2=32, lr=2e-3, wd=1e-3, delta=1.5, epochs=12, batch_size=4096, seed=seed)
    mlp.fit(Xs_tr, Y_tr)
    preds_mlp = [mlp.predict(xs) for xs in Xs_te_list]

    out = [{"ridge": preds_ridge[i], "gbm": preds_gbm[i], "mlp": preds_mlp[i]} for i in range(len(te_list))]
    return out[0] if single else out


def is_unseen_obj(norad_arr):
    out = np.empty(len(norad_arr), dtype=bool)
    cache = {}
    for i, n in enumerate(norad_arr):
        ni = int(n)
        v = cache.get(ni)
        if v is None:
            v = (int(hashlib.sha256(f"1446-step3-obj:{ni}".encode()).hexdigest()[:8], 16) % 5) == 0
            cache[ni] = v
        out[i] = v
    return out


def main():
    t0 = time.time()
    feat_path, npz_path, satcat_path, step2_rows_path, step2_tasks_path, out_path = sys.argv[1:7]

    with np.load(feat_path) as fz:
        deb_idx = fz["deb_idx"]
        X = fz["X"].astype(np.float64)

    with np.load(npz_path) as z:
        norad = z["norad"][deb_idx]
        t_arr = z["t"][deb_idx]
        age = z["age"][deb_idx]
        rtn = z["rtn"][deb_idx].astype(np.float64)
        perigee = z["perigee"][deb_idx]

    sc_rcs = {}
    with gzip.open(satcat_path) as f:
        for row in json.load(f):
            try:
                sc_rcs[int(row["NORAD_CAT_ID"])] = row.get("RCS_SIZE") or "NONE"
            except (KeyError, TypeError, ValueError):
                pass
    rcs = np.array([sc_rcs.get(int(n), "NONE") for n in norad])

    day_ord = (t_arr // 86400).astype(np.int64)
    early_mask = day_ord < EARLY_END_ORD
    late_mask = day_ord >= EARLY_END_ORD

    # (a) Full LEO debris temporal split
    preds_full = train_and_predict_ric(X[early_mask], rtn[early_mask], X[late_mask], seed=1446)
    rtn_late = rtn[late_mask]
    nor_late = norad[late_mask]
    per_late = perigee[late_mask]
    age_late = age[late_mask]
    rcs_late = rcs[late_mask]
    e3_sgp4_late = np.linalg.norm(rtn_late, axis=1)

    arms_late = {
        "sgp4": rtn_late,
        "sgp4Ridge": rtn_late - preds_full["ridge"],
        "sgp4Gbm": rtn_late - preds_full["gbm"],
        "sgp4Mlp": rtn_late - preds_full["mlp"],
    }

    def slice_block(mask):
        res = {}
        base = e3_sgp4_late[mask]
        nor_m = nor_late[mask]
        for name, arr in arms_late.items():
            res[name] = eval_arm(arr[mask], nor_m, None if name == "sgp4" else base)
        return res

    temporal_eval = {
        "trainCounts": {"rows": int(early_mask.sum()), "objects": int(len(np.unique(norad[early_mask]))), "span": "2022-11-27..2023-01-15"},
        "testCounts": {"rows": int(late_mask.sum()), "objects": int(len(np.unique(nor_late))), "span": "2023-01-16..2023-02-28"},
        "overall": slice_block(np.ones(len(nor_late), dtype=bool)),
        "byPerigeeBand": {b: slice_block((per_late >= lo) & (per_late < hi)) for b, lo, hi in BANDS},
        "byAge": {name: slice_block((age_late >= lo) & (age_late < hi)) for name, lo, hi in AGE_BINS},
        "byRcs": {rv: slice_block(rcs_late == rv) for rv in ("SMALL", "MEDIUM", "LARGE")},
    }
    print("Finished (a) full temporal split in", round(time.time() - t0, 1), "s", file=sys.stderr, flush=True)

    # (b) Doubly OOS 80/20 unseen-object split
    unseen = is_unseen_obj(norad)
    tr_seen_early = early_mask & (~unseen)
    te_late_unseen = late_mask & unseen
    te_late_seen = late_mask & (~unseen)

    preds_unseen, preds_seen = train_and_predict_ric(X[tr_seen_early], rtn[tr_seen_early], [X[te_late_unseen], X[te_late_seen]], seed=1447)

    def oos_block(mask, preds_obj):
        r_m = rtn[mask]
        n_m = norad[mask]
        b_m = np.linalg.norm(r_m, axis=1)
        return {
            "sgp4": eval_arm(r_m, n_m),
            "sgp4Ridge": eval_arm(r_m - preds_obj["ridge"], n_m, b_m),
            "sgp4Gbm": eval_arm(r_m - preds_obj["gbm"], n_m, b_m),
            "sgp4Mlp": eval_arm(r_m - preds_obj["mlp"], n_m, b_m),
        }

    unseen_eval = {
        "trainCounts": {"rows": int(tr_seen_early.sum()), "objects": int(len(np.unique(norad[tr_seen_early])))},
        "unseenLateTest": oos_block(te_late_unseen, preds_unseen),
        "seenLateTest": oos_block(te_late_seen, preds_seen),
    }
    print("Finished (b) unseen-object split in", round(time.time() - t0, 1), "s", file=sys.stderr, flush=True)

    # (c) Step 2 late-half head-to-head (2023-01-17..2023-02-26)
    with open(step2_tasks_path) as f:
        meta2 = json.load(f)
    with open(step2_rows_path) as f:
        rows2 = [json.loads(l) for l in f if l.strip()]

    # Build lookup (norad, day_str) -> index in deb_idx
    day_str_deb = [(E0 + dt.timedelta(seconds=float(tv))).date().isoformat() for tv in t_arr]
    key_to_i = {(int(n), d): i for i, (n, d) in enumerate(zip(norad, day_str_deb))}
    late_pos_by_key = {(int(norad[idx_orig]), day_str_deb[idx_orig]): k for k, idx_orig in enumerate(np.flatnonzero(late_mask))}

    common2 = [r for r in rows2 if r.get("sgp4Ok") and r.get("xpOk") and r.get("apOk")]
    c2_early = [r for r in common2 if r["day"] < STEP2_LATE_START]
    c2_late = [r for r in common2 if r["day"] >= STEP2_LATE_START]

    idx_c2_early = np.array([key_to_i[(r["norad"], r["day"])] for r in c2_early], dtype=np.int64)
    idx_c2_late = np.array([key_to_i[(r["norad"], r["day"])] for r in c2_late], dtype=np.int64)
    late_pos_c2 = np.array([late_pos_by_key[(r["norad"], r["day"])] for r in c2_late], dtype=np.int64)

    # Parity check against Step 2 sgp4RtnKm
    sgp4_c2_late = np.array([r["sgp4RtnKm"] for r in c2_late], dtype=np.float64)
    parity_max = float(np.max(np.linalg.norm(sgp4_c2_late - rtn_late[late_pos_c2], axis=1)))
    xp_c2_late = np.array([r["xpRtnKm"] for r in c2_late], dtype=np.float64)
    ap_c2_late = np.array([r["apRtnKm"] for r in c2_late], dtype=np.float64)
    ap_c2_early = np.array([r["apRtnKm"] for r in c2_early], dtype=np.float64)

    # SDN-AP learned residual correction trained ONLY on Step 2 early 5 days
    D2_tr = build_design(X[idx_c2_early])
    D2_te = build_design(X[idx_c2_late])
    std2 = Standardizer()
    Xs2_tr = std2.fit(D2_tr)
    Xs2_te = std2.transform(D2_te)
    W_ap_ridge = fit_huber_ridge(Xs2_tr, ap_c2_early, alpha=100.0, delta=1.5, n_iter=4)
    ap_ridge_pred = predict_ridge(W_ap_ridge, Xs2_te)
    ap_gbm_pred = np.empty_like(ap_ridge_pred)
    for k in range(3):
        g2 = FastHistGBM(n_trees=30, max_depth=3, lr=0.06, l2=30.0, delta=1.5, n_bins=32, min_leaf=40)
        g2.fit(D2_tr, ap_c2_early[:, k])
        ap_gbm_pred[:, k] = g2.predict(D2_te)

    nor_c2 = np.array([r["norad"] for r in c2_late], dtype=np.int64)
    band_c2 = np.array([r["objBand"] for r in c2_late])
    per_c2 = np.array([r["rowPerigee"] for r in c2_late], dtype=np.float64)
    base_c2 = np.linalg.norm(sgp4_c2_late, axis=1)

    c2_arms = {
        "sgp4": sgp4_c2_late,
        "sgp4xp": xp_c2_late,
        "sdnap": ap_c2_late,
        "sgp4Ridge": sgp4_c2_late - preds_full["ridge"][late_pos_c2],
        "sgp4Gbm": sgp4_c2_late - preds_full["gbm"][late_pos_c2],
        "sgp4Mlp": sgp4_c2_late - preds_full["mlp"][late_pos_c2],
        "sdnapRidge": ap_c2_late - ap_ridge_pred,
        "sdnapGbm": ap_c2_late - ap_gbm_pred,
    }

    def c2_slice(mask):
        out_b = {}
        n_m = nor_c2[mask]
        b_m = base_c2[mask]
        for k, arr in c2_arms.items():
            out_b[k] = eval_arm(arr[mask], n_m, None if k == "sgp4" else b_m)
        return out_b

    step2_head_to_head = {
        "earlyTrainRows": len(c2_early),
        "lateTestRows": len(c2_late),
        "lateTestObjects": int(len(np.unique(nor_c2))),
        "sgp4ParityMaxKm": round(parity_max, 6),
        "unweightedCommonPaired": c2_slice(np.ones(len(c2_late), dtype=bool)),
        "postStratifiedWeighted": {
            k: post_stratified_median(np.linalg.norm(arr, axis=1), nor_c2, band_c2, meta2["bandPopCounts"])
            for k, arr in c2_arms.items()
        },
        "lt600Km": c2_slice(per_c2 < 600.0),
        "ge600Km": c2_slice(per_c2 >= 600.0),
    }
    print("Finished (c) Step 2 head-to-head in", round(time.time() - t0, 1), "s", file=sys.stderr, flush=True)

    # (d) Uncertainty / quantile calibration on LEO debris < 600 km (and overall)
    fit_m = day_ord < FIT_END_ORD
    cal_m = (day_ord >= FIT_END_ORD) & (day_ord < EARLY_END_ORD)
    D_fit = build_design(X[fit_m])
    D_cal = build_design(X[cal_m])
    D_late = build_design(X[late_mask])

    # Fit point GBM on fit_m only (to prevent in-sample residual shrinkage before conformal calibration)
    gbm_pt_cal = []
    pred_cal = np.empty((int(cal_m.sum()), 3), dtype=np.float64)
    pred_late_pt = np.empty((int(late_mask.sum()), 3), dtype=np.float64)
    for k in range(3):
        g_pt = FastHistGBM(n_trees=36, max_depth=4, lr=0.08, l2=40.0, delta=1.5, n_bins=32, min_leaf=100)
        g_pt.fit(D_fit, rtn[fit_m, k])
        pred_cal[:, k] = g_pt.predict(D_cal)
        pred_late_pt[:, k] = g_pt.predict(D_late)
        gbm_pt_cal.append(g_pt)

    # Heteroscedastic axis scale GBM trained on fit_m log(|err| + 0.02)
    sig_raw_cal = np.empty((int(cal_m.sum()), 3), dtype=np.float64)
    sig_raw_late = np.empty((int(late_mask.sum()), 3), dtype=np.float64)
    sig_corr_cal = np.empty((int(cal_m.sum()), 3), dtype=np.float64)
    sig_corr_late = np.empty((int(late_mask.sum()), 3), dtype=np.float64)

    # Also compute fit_m residuals from point GBM? Use out-of-fold split or direct raw sgp4 error for raw scale,
    # and fit scale on fit_m raw errors for learned heteroscedastic scale, then conformalize BOTH raw & corr on cal_m!
    for k in range(3):
        y_scale = np.log(np.abs(rtn[fit_m, k]) + 0.02)
        g_sc = FastHistGBM(n_trees=30, max_depth=4, lr=0.08, l2=40.0, delta=0.5, n_bins=32, min_leaf=100)
        g_sc.fit(D_fit, y_scale)
        sig_raw_cal[:, k] = np.exp(g_sc.predict(D_cal))
        sig_raw_late[:, k] = np.exp(g_sc.predict(D_late))
        # Use same shape model for corrected residual, calibrated separately on cal_m
        sig_corr_cal[:, k] = sig_raw_cal[:, k]
        sig_corr_late[:, k] = sig_raw_late[:, k]

    # Constant baseline scale from fit_m + cal_m combined (early half): 68% quantile of |R|, |T|, |N| -> 1-sigma equiv
    early_abs_q = np.percentile(np.abs(rtn[early_mask]), 68.27, axis=0)
    const_sig_late = np.broadcast_to(early_abs_q, (int(late_mask.sum()), 3)).copy()
    const_r95_late = np.full(int(late_mask.sum()), float(np.percentile(np.linalg.norm(rtn[early_mask], axis=1), 95.0)))

    # Split-conformal calibration on cal_m separately for <600 km and >=600 km
    per_cal = perigee[cal_m]
    rtn_cal = rtn[cal_m]
    corr_cal = rtn_cal - pred_cal
    corr_late = rtn_late - pred_late_pt

    def conformal_calibrate(err_cal, sig_cal, sig_te, per_c, per_t):
        sig_out = np.empty_like(sig_te)
        r95_out = np.empty(len(sig_te), dtype=np.float64)
        for cond_c, cond_t in [(per_c < 600.0, per_t < 600.0), (per_c >= 600.0, per_t >= 600.0)]:
            d2_raw = np.sum((err_cal[cond_c] / np.maximum(sig_cal[cond_c], 1e-4)) ** 2, axis=1)
            q_d2 = float(np.percentile(d2_raw, 95.0))
            mult = math.sqrt(max(q_d2, 1e-6) / CHI2_3_95)
            sig_out[cond_t] = sig_te[cond_t] * mult
            s3_c = np.linalg.norm(sig_cal[cond_c], axis=1)
            e3_c = np.linalg.norm(err_cal[cond_c], axis=1)
            q_ball = float(np.percentile(e3_c / np.maximum(s3_c, 1e-4), 95.0))
            r95_out[cond_t] = np.linalg.norm(sig_te[cond_t], axis=1) * q_ball
        return sig_out, r95_out

    sig_raw_cal_out, r95_raw_out = conformal_calibrate(rtn_cal, sig_raw_cal, sig_raw_late, per_cal, per_late)
    sig_corr_cal_out, r95_corr_out = conformal_calibrate(corr_cal, sig_corr_cal, sig_corr_late, per_cal, per_late)

    lt600_late = per_late < 600.0
    ge600_late = per_late >= 600.0

    sgp4_unc_eval = {
        "fitDays": "2022-11-27..2023-01-04",
        "calDays": "2023-01-05..2023-01-15",
        "testDays": "2023-01-16..2023-02-28",
        "lt600Km": {
            "uncalibratedConstantEarly": cov_diag_stats(rtn_late[lt600_late], const_sig_late[lt600_late], const_r95_late[lt600_late], nor_late[lt600_late]),
            "sgp4LearnedQuantile": cov_diag_stats(rtn_late[lt600_late], sig_raw_cal_out[lt600_late], r95_raw_out[lt600_late], nor_late[lt600_late]),
            "sgp4GbmCorrectedLearnedQuantile": cov_diag_stats(corr_late[lt600_late], sig_corr_cal_out[lt600_late], r95_corr_out[lt600_late], nor_late[lt600_late]),
        },
        "ge600Km": {
            "uncalibratedConstantEarly": cov_diag_stats(rtn_late[ge600_late], const_sig_late[ge600_late], const_r95_late[ge600_late], nor_late[ge600_late]),
            "sgp4LearnedQuantile": cov_diag_stats(rtn_late[ge600_late], sig_raw_cal_out[ge600_late], r95_raw_out[ge600_late], nor_late[ge600_late]),
            "sgp4GbmCorrectedLearnedQuantile": cov_diag_stats(corr_late[ge600_late], sig_corr_cal_out[ge600_late], r95_corr_out[ge600_late], nor_late[ge600_late]),
        },
        "overall": {
            "uncalibratedConstantEarly": cov_diag_stats(rtn_late, const_sig_late, const_r95_late, nor_late),
            "sgp4LearnedQuantile": cov_diag_stats(rtn_late, sig_raw_cal_out, r95_raw_out, nor_late),
            "sgp4GbmCorrectedLearnedQuantile": cov_diag_stats(corr_late, sig_corr_cal_out, r95_corr_out, nor_late),
        },
    }

    # SDN-AP < 600 km covariance calibration on Step 2 slice (trained/calibrated ONLY on Step 2 early 5 days)
    pd_early = [r for r in c2_early if r.get("apD2") is not None and math.isfinite(r["apD2"])]
    pd_late = [r for r in c2_late if r.get("apD2") is not None and math.isfinite(r["apD2"])]
    idx_pd_e = np.array([key_to_i[(r["norad"], r["day"])] for r in pd_early], dtype=np.int64)
    idx_pd_l = np.array([key_to_i[(r["norad"], r["day"])] for r in pd_late], dtype=np.int64)
    d2_pd_e = np.array([r["apD2"] for r in pd_early], dtype=np.float64)
    d2_pd_l = np.array([r["apD2"] for r in pd_late], dtype=np.float64)
    sig_pd_l = np.array([r["apSig3dKm"] for r in pd_late], dtype=np.float64)
    per_pd_e = np.array([r["rowPerigee"] for r in pd_early], dtype=np.float64)
    per_pd_l = np.array([r["rowPerigee"] for r in pd_late], dtype=np.float64)
    nor_pd_l = np.array([r["norad"] for r in pd_late], dtype=np.int64)

    # Fit causal scale alpha(X) on early PD rows + per-regime conformal calibration targeting 95% coverage
    D_pd_e = build_design(X[idx_pd_e])
    D_pd_l = build_design(X[idx_pd_l])
    # Predict log(sqrt(d2/3)) with regularized GBM, clipped to [0, log(4.0)]
    g_ap_cov = FastHistGBM(n_trees=25, max_depth=3, lr=0.06, l2=30.0, delta=0.5, n_bins=32, min_leaf=30)
    y_cov_e = np.clip(0.5 * np.log(np.maximum(d2_pd_e / 3.0, 0.05)), -1.0, 2.0)
    g_ap_cov.fit(D_pd_e, y_cov_e)
    raw_alpha_e = np.clip(np.exp(g_ap_cov.predict(D_pd_e)), 0.8, 3.5)
    raw_alpha_l = np.clip(np.exp(g_ap_cov.predict(D_pd_l)), 0.8, 3.5)

    alpha_cal_l = np.ones_like(raw_alpha_l)
    learned_mult = {}
    for label, cond_e, cond_l in [("<600", per_pd_e < 600.0, per_pd_l < 600.0), (">=600", per_pd_e >= 600.0, per_pd_l >= 600.0)]:
        d2_scaled_e = d2_pd_e[cond_e] / (raw_alpha_e[cond_e] ** 2)
        q95_e = float(np.percentile(d2_scaled_e, 95.0))
        mult = math.sqrt(max(q95_e, 1e-6) / CHI2_3_95)
        alpha_cal_l[cond_l] = np.clip(raw_alpha_l[cond_l] * mult, 0.8, 4.0)
        learned_mult[label] = round(mult, 4)

    d2_cal_l = d2_pd_l / (alpha_cal_l ** 2)
    sig_cal_l = sig_pd_l * alpha_cal_l

    sdnap_cov_eval = {
        "trainEarlyPdRows": len(pd_early),
        "testLatePdRows": len(pd_late),
        "regimeMultipliers": learned_mult,
        "lt600Km": {
            "rawSdnap": cov_ap_stats(d2_pd_l[per_pd_l < 600.0], sig_pd_l[per_pd_l < 600.0], nor_pd_l[per_pd_l < 600.0]),
            "calibratedSdnap": cov_ap_stats(d2_cal_l[per_pd_l < 600.0], sig_cal_l[per_pd_l < 600.0], nor_pd_l[per_pd_l < 600.0]),
        },
        "ge600Km": {
            "rawSdnap": cov_ap_stats(d2_pd_l[per_pd_l >= 600.0], sig_pd_l[per_pd_l >= 600.0], nor_pd_l[per_pd_l >= 600.0]),
            "calibratedSdnap": cov_ap_stats(d2_cal_l[per_pd_l >= 600.0], sig_cal_l[per_pd_l >= 600.0], nor_pd_l[per_pd_l >= 600.0]),
        },
        "overall": {
            "rawSdnap": cov_ap_stats(d2_pd_l, sig_pd_l, nor_pd_l),
            "calibratedSdnap": cov_ap_stats(d2_cal_l, sig_cal_l, nor_pd_l),
        },
    }

    out = {
        "issue": "DigitalArsenal/spacedatanetwork-stack#1446",
        "step": "step3-learned-correction",
        "reference": "Moody, Axelrad & Russell (2026), arXiv:2602.16764",
        "hindcastNote": "Hindcast: causal GP sets and GFZ weather (< D 00:00 UTC) against Lavezzi 2024 VCM states (published 2024-10-05).",
        "temporalSplit": temporal_eval,
        "unseenObjectSplit": unseen_eval,
        "step2LateHeadToHead": step2_head_to_head,
        "uncertaintyCalibration": {
            "sgp4": sgp4_unc_eval,
            "sdnap": sdnap_cov_eval,
        },
    }
    with open(out_path, "w") as f:
        json.dump(out, f, indent=1)
    print(f"Finished Step 3 in {time.time() - t0:.1f}s -> {out_path}", file=sys.stderr)
    print(json.dumps({
        "temporalOverall": temporal_eval["overall"],
        "unseenLateTest": unseen_eval["unseenLateTest"],
        "step2Unweighted": step2_head_to_head["unweightedCommonPaired"],
        "step2Weighted": step2_head_to_head["postStratifiedWeighted"],
        "sgp4UncLt600": sgp4_unc_eval["lt600Km"],
        "sdnapCovLt600": sdnap_cov_eval["lt600Km"],
    }, indent=1))


if __name__ == "__main__":
    main()
