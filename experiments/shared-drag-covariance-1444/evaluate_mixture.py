#!/usr/bin/env python3
"""Strictly causal evaluation of heavy-tailed / 2-component GMM & Student-t shared-drag models (#1444).

Evaluates preregistered variants (MEASURE-NAMED-FIRST-MIXTURE.txt):
  - M0_single_gaussian_v4
  - M1_two_comp_gmm_shared
  - M2_student_t_shared
  - M3_gmm_cond_varscale

Uses exact highest-density credible region / radial PIT calibration at 50%, 90%, 99.7%,
10-day calendar-block cluster bootstrap (2000 draws, seed 1444), regime transfers,
2026 rolling diagnostics, and the worked-example 2D encounter-plane Pc comparison.

Usage:
  python3 -I evaluate_mixture.py --self-test
  python3 -I evaluate_mixture.py --corr-dir <dir> --debris-dir <dir> --gfz-kp <path> --out <mixture-summary.json>
"""
import argparse
import json
import math
import os
import sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import evaluate as base  # noqa: E402

LEVELS = (0.5, 0.9, 0.997)
VARIANTS = (
    "M0_single_gaussian_v4",
    "M1_two_comp_gmm_shared",
    "M2_student_t_shared",
    "M3_gmm_cond_varscale",
)
EM_ITERS = 25
NU_MIN = 2.2
NU_MAX = 50.0
NU_GRID = np.geomspace(NU_MIN, NU_MAX, 40)


def chi2_3_cdf(q):
    if q <= 0.0:
        return 0.0
    return math.erf(math.sqrt(0.5 * q)) - math.sqrt(2.0 * q / math.pi) * math.exp(-0.5 * q)


def _betacf(a, b, x):
    MAXIT = 200
    EPS = 3e-14
    FPMIN = 1e-300
    qab = a + b
    qap = a + 1.0
    qam = a - 1.0
    c = 1.0
    d = 1.0 - qab * x / qap
    if abs(d) < FPMIN:
        d = FPMIN
    d = 1.0 / d
    h = d
    for m in range(1, MAXIT + 1):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < FPMIN:
            d = FPMIN
        c = 1.0 + aa / c
        if abs(c) < FPMIN:
            c = FPMIN
        d = 1.0 / d
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < FPMIN:
            d = FPMIN
        c = 1.0 + aa / c
        if abs(c) < FPMIN:
            c = FPMIN
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < EPS:
            break
    return h


def betainc(a, b, x):
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    bt = math.exp(
        math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(1.0 - x)
    )
    if x < (a + 1.0) / (a + b + 2.0):
        return bt * _betacf(a, b, x) / a
    return 1.0 - bt * _betacf(b, a, 1.0 - x) / b


def f_3_nu_cdf(q, nu):
    if q <= 0.0:
        return 0.0
    return betainc(1.5, 0.5 * nu, q / (q + nu))


def student_t_3pt_gmm(nu):
    """3-point generalized Gauss-Laguerre quadrature (alpha = nu/2 - 1) via Golub-Welsch."""
    alpha = 0.5 * nu - 1.0
    j = np.arange(3, dtype=float)
    diag = 2.0 * j + alpha + 1.0
    off = np.sqrt(np.arange(1, 3, dtype=float) * (np.arange(1, 3, dtype=float) + alpha))
    J = np.diag(diag) + np.diag(off, 1) + np.diag(off, -1)
    evals, evecs = np.linalg.eigh(J)
    weights = evecs[0, :] ** 2
    weights = weights / np.sum(weights)
    scales = nu / (2.0 * evals)
    return [(float(w), float(k)) for w, k in zip(weights, scales)]


def sigmoid(z):
    if z >= 0.0:
        return 1.0 / (1.0 + math.exp(-z))
    ez = math.exp(z)
    return ez / (1.0 + ez)


def ensure_pd_pair(cs, cr, cs_all, cr_all):
    cs = 0.5 * (cs + cs.T)
    cs[2, :] = cs[:, 2] = 0.0
    cr = 0.5 * (cr + cr.T)
    if base.is_pd_cov(cs, cr):
        return cs, cr
    cs_b = 0.98 * cs + 0.02 * cs_all
    cs_b[2, :] = cs_b[:, 2] = 0.0
    cr_b = 0.98 * cr + 0.02 * cr_all
    if base.is_pd_cov(cs_b, cr_b):
        return cs_b, cr_b
    return cs_all.copy(), cr_all.copy()


def z_stats(arr):
    fin = [v for v in arr if math.isfinite(v)]
    if len(fin) < 2:
        return 0.0, 1.0
    m = float(np.mean(fin))
    sd = float(np.std(fin))
    return m, (sd if sd > 1e-12 else 1.0)


def build_feature_matrix(cuts, feats, L):
    geo_vals = [
        math.log(1.0 + feats[c]["ap_eff"][L]) if math.isfinite(feats[c]["ap_eff"][L]) else float("nan")
        for c in cuts
    ]
    deb_vals = [
        math.log(0.05 + feats[c]["u_deb"]) if math.isfinite(feats[c]["u_deb"]) else float("nan")
        for c in cuts
    ]
    mg, sg = z_stats(geo_vals)
    md, sd = z_stats(deb_vals)

    def vec(fobj):
        g = math.log(1.0 + fobj["ap_eff"][L]) if math.isfinite(fobj["ap_eff"][L]) else mg
        d = math.log(0.05 + fobj["u_deb"]) if math.isfinite(fobj["u_deb"]) else md
        zg = (g - mg) / sg if sg > 1e-12 else 0.0
        zd = (d - md) / sd if sd > 1e-12 else 0.0
        return np.array([1.0, zg, zd], dtype=float)

    X = np.array([vec(feats[c]) for c in cuts], dtype=float)
    return X, vec


def prepare_training(data, arc, cuts, L, feats_src):
    tr = base.collect_training(data, arc, cuts, L)
    if tr is None:
        return None
    S_rows = tr["S_rows"]
    R_rows = tr["R_rows"]
    cs_all = tr["cs_all"]
    cr_all = tr["cr_all"]

    r_by_cut = {}
    for cx, r in R_rows:
        r_by_cut.setdefault(cx, []).append(r)
    joint_cuts = [cx for cx, _ in S_rows if cx in r_by_cut]
    if len(joint_cuts) < base.MIN_TRAIN:
        return None
    s_map = {cx: s for cx, s in S_rows}
    S_joint = np.array([s_map[cx][:2] for cx in joint_cuts], dtype=float)
    mu_s = np.mean(S_joint, axis=0)
    dS = S_joint - mu_s[None, :]

    R_list = []
    r_cut_idx = []
    r_counts = np.zeros(len(joint_cuts), dtype=float)
    for idx, cx in enumerate(joint_cuts):
        rows = r_by_cut[cx]
        r_counts[idx] = float(len(rows))
        for r in rows:
            R_list.append(r)
            r_cut_idx.append(idx)
    R_joint = np.array(R_list, dtype=float)
    mu_r = np.mean(R_joint, axis=0)
    dR = R_joint - mu_r[None, :]
    r_cut_idx = np.array(r_cut_idx, dtype=np.int64)

    X_cuts, feat_fn = build_feature_matrix(joint_cuts, feats_src, L)
    return {
        "tr": tr,
        "cuts": joint_cuts,
        "dS": dS,
        "dR": dR,
        "r_cut_idx": r_cut_idx,
        "r_counts": r_counts,
        "cs_all": cs_all,
        "cr_all": cr_all,
        "X_cuts": X_cuts,
        "feat_fn": feat_fn,
    }


def fit_logistic_irwls(X, y, lam=2.0, n_iter=15):
    p0 = float(np.clip(np.mean(y), 0.02, 0.80))
    beta = np.array([math.log(p0 / (1.0 - p0)), 0.0, 0.0], dtype=float)
    pen_diag = np.array([0.0, lam, lam], dtype=float)
    pen_mat = np.diag(pen_diag) + 1e-8 * np.eye(3)
    for _ in range(n_iter):
        eta = np.clip(X @ beta, -15.0, 15.0)
        p = 1.0 / (1.0 + np.exp(-eta))
        w = np.maximum(p * (1.0 - p), 1e-6)
        g = X.T @ (p - y) + pen_diag * beta
        H = (X * w[:, None]).T @ X + pen_mat
        step = np.linalg.solve(H, g)
        beta -= step
        if float(np.max(np.abs(step))) < 1e-7:
            break
    return beta


def fit_two_comp_gmm(dS, dR, r_cut_idx, r_counts, cs_all, cr_all, X_cuts):
    N_c = len(dS)
    N_r = len(dR)
    cs_q = 0.5 * cs_all.copy()
    cs_q[2, :] = cs_q[:, 2] = 0.0
    cr_q = 0.5 * cr_all.copy()
    k = 6.0
    pi = 0.20
    gamma = np.full(N_c, pi, dtype=float)

    for _ in range(EM_ITERS):
        qs = np.sum(dS * np.linalg.solve(cs_q[:2, :2], dS.T).T, axis=1)
        qr_each = np.sum(dR * np.linalg.solve(cr_q, dR.T).T, axis=1)
        q_cut = qs + np.bincount(r_cut_idx, weights=qr_each, minlength=N_c) / r_counts

        l0 = -0.5 * q_cut
        l1 = -2.5 * math.log(k) - 0.5 * q_cut / k
        a0 = math.log(1.0 - pi) + l0
        a1 = math.log(pi) + l1
        mmax = np.maximum(a0, a1)
        e0 = np.exp(a0 - mmax)
        e1 = np.exp(a1 - mmax)
        gamma = np.clip(e1 / (e0 + e1), 1e-6, 1.0 - 1e-6)

        tau = (1.0 - gamma) + gamma / k
        cs_2 = (dS * tau[:, None]).T @ dS / N_c
        cs_new = np.zeros((3, 3), dtype=float)
        cs_new[:2, :2] = cs_2
        tau_r = tau[r_cut_idx]
        cr_new = (dR * tau_r[:, None]).T @ dR / N_r
        cs_q, cr_q = ensure_pd_pair(cs_new, cr_new, cs_all, cr_all)

        sg = float(np.sum(gamma))
        if sg > 1e-6:
            k = float(np.clip(np.sum(gamma * q_cut) / (5.0 * sg), 2.0, 50.0))
        else:
            k = 6.0
        pi = float(np.clip(sg / N_c, 0.02, 0.50))

    beta = fit_logistic_irwls(X_cuts, gamma, lam=2.0)
    return cs_q, cr_q, k, beta


def _student_t_ll(nu, q_cut):
    n = len(q_cut)
    c = math.lgamma(0.5 * (nu + 5.0)) - math.lgamma(0.5 * nu) - 2.5 * math.log(nu)
    return n * c - 0.5 * (nu + 5.0) * float(np.sum(np.log1p(q_cut / nu)))


def _max_nu(q_cut):
    best_i = int(np.argmax([_student_t_ll(float(g), q_cut) for g in NU_GRID]))
    lo = float(NU_GRID[max(0, best_i - 1)])
    hi = float(NU_GRID[min(len(NU_GRID) - 1, best_i + 1)])
    gr = (math.sqrt(5.0) - 1.0) / 2.0
    c = hi - gr * (hi - lo)
    d = lo + gr * (hi - lo)
    fc = _student_t_ll(c, q_cut)
    fd = _student_t_ll(d, q_cut)
    for _ in range(12):
        if fc < fd:
            lo = c
            c = d
            fc = fd
            d = lo + gr * (hi - lo)
            fd = _student_t_ll(d, q_cut)
        else:
            hi = d
            d = c
            fd = fc
            c = hi - gr * (hi - lo)
            fc = _student_t_ll(c, q_cut)
    return 0.5 * (lo + hi)


def fit_student_t_ecm(dS, dR, r_cut_idx, r_counts, cs_all, cr_all):
    N_c = len(dS)
    N_r = len(dR)
    sig_s = cs_all.copy()
    sig_s[2, :] = sig_s[:, 2] = 0.0
    sig_r = cr_all.copy()
    nu = 5.0

    for _ in range(EM_ITERS):
        qs = np.sum(dS * np.linalg.solve(sig_s[:2, :2], dS.T).T, axis=1)
        qr_each = np.sum(dR * np.linalg.solve(sig_r, dR.T).T, axis=1)
        q_cut = qs + np.bincount(r_cut_idx, weights=qr_each, minlength=N_c) / r_counts
        u = (nu + 5.0) / (nu + q_cut)

        sig_2 = (dS * u[:, None]).T @ dS / N_c
        sig_s_new = np.zeros((3, 3), dtype=float)
        sig_s_new[:2, :2] = sig_2
        u_r = u[r_cut_idx]
        sig_r_new = (dR * u_r[:, None]).T @ dR / N_r
        sig_s, sig_r = ensure_pd_pair(sig_s_new, sig_r_new, cs_all, cr_all)

        qs_new = np.sum(dS * np.linalg.solve(sig_s[:2, :2], dS.T).T, axis=1)
        qr_each_new = np.sum(dR * np.linalg.solve(sig_r, dR.T).T, axis=1)
        q_cut_new = qs_new + np.bincount(r_cut_idx, weights=qr_each_new, minlength=N_c) / r_counts
        nu = _max_nu(q_cut_new)

    return sig_s, sig_r, float(nu)


def fit_v4_scales(X_cuts, dS, dR, r_cut_idx, r_counts, cs_all, cr_all):
    N_c = len(dS)
    qs = 0.5 * np.sum(dS * np.linalg.solve(cs_all[:2, :2], dS.T).T, axis=1)
    qr_each = np.sum(dR * np.linalg.solve(cr_all, dR.T).T, axis=1) / 3.0
    qr = np.bincount(r_cut_idx, weights=qr_each, minlength=N_c) / r_counts
    pen = np.diag([0.0, 1.0, 1.0])
    xtx_inv = np.linalg.inv(X_cuts.T @ X_cuts + pen)

    def fit_one(q):
        beta = xtx_inv @ (X_cuts.T @ np.log(q + 0.05))
        eta = np.clip(X_cuts @ beta, -10.0, 10.0)
        calib = float(np.mean(q / np.exp(eta)))
        if not math.isfinite(calib) or calib <= 0.0:
            calib = 1.0
        sc_tr = np.clip(np.exp(eta) * calib, 0.1, 25.0)
        return beta, calib, sc_tr

    bs, cals, sc_s_tr = fit_one(qs)
    br, calr, sc_r_tr = fit_one(qr)
    return (bs, cals, sc_s_tr), (br, calr, sc_r_tr)


def fit_variant_params(variant, prep):
    if prep is None:
        return None
    if variant == "M0_single_gaussian_v4":
        return {"variant": variant, "tr": prep["tr"]}
    if variant == "M1_two_comp_gmm_shared":
        cs_q, cr_q, k, beta = fit_two_comp_gmm(
            prep["dS"], prep["dR"], prep["r_cut_idx"], prep["r_counts"],
            prep["cs_all"], prep["cr_all"], prep["X_cuts"],
        )
        return {"variant": variant, "cs_q": cs_q, "cr_q": cr_q, "k": k, "beta": beta, "feat_fn": prep["feat_fn"]}
    if variant == "M2_student_t_shared":
        sig_s, sig_r, nu = fit_student_t_ecm(
            prep["dS"], prep["dR"], prep["r_cut_idx"], prep["r_counts"],
            prep["cs_all"], prep["cr_all"],
        )
        return {"variant": variant, "sig_s": sig_s, "sig_r": sig_r, "nu": nu}
    if variant == "M3_gmm_cond_varscale":
        (bs, cals, sc_s_tr), (br, calr, sc_r_tr) = fit_v4_scales(
            prep["X_cuts"], prep["dS"], prep["dR"], prep["r_cut_idx"], prep["r_counts"],
            prep["cs_all"], prep["cr_all"],
        )
        dS_t = prep["dS"] / np.sqrt(sc_s_tr)[:, None]
        dR_t = prep["dR"] / np.sqrt(sc_r_tr[prep["r_cut_idx"]])[:, None]
        cs_t_all = np.zeros((3, 3), dtype=float)
        cs_t_all[:2, :2] = (dS_t.T @ dS_t) / max(len(dS_t) - 1, 1)
        cr_t_all = (dR_t.T @ dR_t) / max(len(dR_t) - 1, 1)
        cs_t_all, cr_t_all = ensure_pd_pair(cs_t_all, cr_t_all, prep["cs_all"], prep["cr_all"])
        cs_q, cr_q, k, beta = fit_two_comp_gmm(
            dS_t, dR_t, prep["r_cut_idx"], prep["r_counts"], cs_t_all, cr_t_all, prep["X_cuts"],
        )
        return {
            "variant": variant,
            "bs": bs,
            "cals": cals,
            "br": br,
            "calr": calr,
            "cs_q": cs_q,
            "cr_q": cr_q,
            "k": k,
            "beta": beta,
            "feat_fn": prep["feat_fn"],
        }
    raise ValueError(f"unknown variant {variant}")


def eval_params_at_cutoff(params, feats_src, feats_dst, c, L):
    if params is None:
        return None
    v = params["variant"]
    if v == "M0_single_gaussian_v4":
        cs, cr = base.model_for_cutoff("V4_geomag_debris_varscale", params["tr"], feats_src, feats_dst, c, L)
        return {"kind": "gaussian", "cs": cs, "cr": cr}
    if v == "M1_two_comp_gmm_shared":
        xc = params["feat_fn"](feats_dst[c])
        w_storm = float(np.clip(sigmoid(float(xc @ params["beta"])), 0.02, 0.80))
        return {"kind": "gmm", "cs": params["cs_q"], "cr": params["cr_q"], "k": params["k"], "w": w_storm}
    if v == "M2_student_t_shared":
        return {"kind": "student_t", "cs": params["sig_s"], "cr": params["sig_r"], "nu": params["nu"]}
    if v == "M3_gmm_cond_varscale":
        xc = params["feat_fn"](feats_dst[c])
        sc_s = float(np.clip(math.exp(float(np.clip(xc @ params["bs"], -10.0, 10.0))) * params["cals"], 0.1, 25.0))
        sc_r = float(np.clip(math.exp(float(np.clip(xc @ params["br"], -10.0, 10.0))) * params["calr"], 0.1, 25.0))
        cs = sc_s * params["cs_q"]
        cs[2, :] = cs[:, 2] = 0.0
        cr = sc_r * params["cr_q"]
        w_storm = float(np.clip(sigmoid(float(xc @ params["beta"])), 0.02, 0.80))
        return {"kind": "gmm", "cs": cs, "cr": cr, "k": params["k"], "w": w_storm}
    raise ValueError(f"unknown variant {v}")


def pit_value(q, spec):
    kind = spec["kind"]
    if kind == "gaussian":
        return chi2_3_cdf(q)
    if kind == "gmm":
        w = spec["w"]
        k = spec["k"]
        return (1.0 - w) * chi2_3_cdf(q) + w * chi2_3_cdf(q / k)
    if kind == "student_t":
        return f_3_nu_cdf(q, spec["nu"])
    raise ValueError(f"unknown kind {kind}")


def score_pit(test_data, arc, L, model_of):
    one, ind, sh = [], [], []
    diag_w, diag_k, diag_nu = [], [], []
    for (a, c), fl in sorted(test_data.items()):
        if a != arc:
            continue
        spec = model_of(c)
        if spec is None:
            continue
        cs, cr = spec["cs"], spec["cr"]
        if spec["kind"] == "gmm":
            diag_w.append(spec["w"])
            diag_k.append(spec["k"])
        elif spec["kind"] == "student_t":
            diag_nu.append(spec["nu"])
        items = [(n, B, e[L]) for n, (B, e) in fl.items() if L in e]
        for _, B, e in items:
            C = B * B * cs + cr
            one.append((c, pit_value(float(e @ np.linalg.solve(C, e)), spec)))
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                (_, Bi, ei), (_, Bj, ej) = items[i], items[j]
                d = ei - ej
                Ci, Cj = Bi * Bi * cs + cr, Bj * Bj * cs + cr
                ind.append((c, pit_value(float(d @ np.linalg.solve(Ci + Cj, d)), spec)))
                sh.append((c, pit_value(float(d @ np.linalg.solve(Ci + Cj - 2.0 * Bi * Bj * cs, d)), spec)))
    diag = {}
    if diag_w:
        diag["wStormMedian"] = round(float(np.median(diag_w)), 4)
        diag["wStormRange"] = [round(float(np.min(diag_w)), 4), round(float(np.max(diag_w)), 4)]
        diag["kStormMedian"] = round(float(np.median(diag_k)), 3)
    if diag_nu:
        diag["nuMedian"] = round(float(np.median(diag_nu)), 3)
        diag["nuRange"] = [round(float(np.min(diag_nu)), 3), round(float(np.max(diag_nu)), 3)]
    return one, ind, sh, diag


def fractions_pit(rows, rng):
    if len(rows) < 30:
        return None
    cut = np.array([base.day(c) // base.BLOCK_DAYS for c, _ in rows])
    pits = np.array([u for _, u in rows], dtype=float)
    blocks = np.unique(cut)
    members = [np.flatnonzero(cut == b) for b in blocks]
    n_b = len(blocks)
    boot_idx = [np.concatenate([members[i] for i in rng.integers(0, n_b, n_b)]) for _ in range(base.BOOT_DRAWS)]
    levels = {}
    for p in LEVELS:
        f = float(np.mean(pits < p))
        boots = [float(np.mean(pits[idx] < p)) for idx in boot_idx]
        lo, hi = np.percentile(boots, [2.5, 97.5])
        levels[str(p)] = {
            "fraction": round(f, 4),
            "ci95Low": round(float(lo), 4),
            "ci95High": round(float(hi), 4),
            "pass": bool(lo <= p <= hi),
        }
    return {
        "n": int(len(pits)),
        "effectiveBlocks": int(n_b),
        "blockDays": base.BLOCK_DAYS,
        "levels": levels,
        "allLevelsPass": bool(all(v["pass"] for v in levels.values())),
    }


def eval_variant(variant, P, T, feats_P, feats_T):
    rng = np.random.default_rng(base.BOOT_SEED)
    rolling = {}
    for name, data, feats, arcs in (("2026", P, feats_P, (24, 72)), ("2025", T, feats_T, (24,))):
        rolling[name] = {}
        for arc in arcs:
            arc_key = f"{arc}h"
            rolling[name][arc_key] = {}
            cuts = sorted({c for a, c in data if a == arc})
            for L in base.LEADS:
                cache = {}

                def model_of(c):
                    if c not in cache:
                        tr_cuts = [x for x in cuts if base.day(c) - base.day(x) >= base.GAP_DAYS]
                        prep = prepare_training(data, arc, tr_cuts, L, feats)
                        params = fit_variant_params(variant, prep)
                        cache[c] = eval_params_at_cutoff(params, feats, feats, c, L)
                    return cache[c]

                one, ind, sh, diag = score_pit(data, arc, L, model_of)
                entry = {
                    "oneObject": fractions_pit(one, rng),
                    "pairsIndependent": fractions_pit(ind, rng),
                    "pairsShared": fractions_pit(sh, rng),
                }
                if diag:
                    entry["paramSummary"] = diag
                rolling[name][arc_key][f"d{L}"] = entry

    transfer = {}
    for src_name, src, src_f, dst_name, dst, dst_f in (
        ("2026", P, feats_P, "2025", T, feats_T),
        ("2025", T, feats_T, "2026", P, feats_P),
    ):
        tkey = f"{src_name}_to_{dst_name}_24h"
        transfer[tkey] = {}
        src_cuts = sorted({c for a, c in src if a == 24})
        for L in base.LEADS:
            prep = prepare_training(src, 24, src_cuts, L, src_f)
            params = fit_variant_params(variant, prep)
            one, ind, sh, diag = score_pit(
                dst, 24, L, lambda c: eval_params_at_cutoff(params, src_f, dst_f, c, L)
            )
            entry = {
                "oneObject": fractions_pit(one, rng),
                "pairsIndependent": fractions_pit(ind, rng),
                "pairsShared": fractions_pit(sh, rng),
            }
            if diag:
                entry["paramSummary"] = diag
            transfer[tkey][f"d{L}"] = entry

    r25 = rolling["2025"]["24h"]
    one_all_pass = all(r25[f"d{L}"]["oneObject"]["allLevelsPass"] for L in base.LEADS)
    sh_all_pass = all(r25[f"d{L}"]["pairsShared"]["allLevelsPass"] for L in base.LEADS)
    ind_overwide = all(
        r25[f"d{L}"]["pairsIndependent"]["levels"]["0.5"]["fraction"] > 0.5
        and not r25[f"d{L}"]["pairsIndependent"]["levels"]["0.5"]["pass"]
        for L in (2, 3, 5, 7)
    )
    gate_pass = bool(one_all_pass and sh_all_pass and ind_overwide)
    return {
        "rolling": rolling,
        "transfer": transfer,
        "gate2025": {
            "oneObjectAllLeadsPass": one_all_pass,
            "pairsSharedAllLeadsPass": sh_all_pass,
            "pairsIndependentOverwideD2toD7": ind_overwide,
            "verdict": "PASS" if gate_pass else "FAIL",
        },
    }


def _pc_gauss_2d(d, se, sz, hbr=0.010, n=401):
    xs = np.linspace(-hbr, hbr, n)
    X, Z = np.meshgrid(xs, xs)
    inside = X ** 2 + Z ** 2 <= hbr ** 2
    f = np.exp(-0.5 * ((X + d) / se) ** 2 - 0.5 * (Z / sz) ** 2) / (2.0 * math.pi * se * sz)
    return float(np.sum(f[inside]) * (xs[1] - xs[0]) ** 2)


def _pc_student_t_2d(d, se, sz, nu, hbr=0.010, n=401):
    xs = np.linspace(-hbr, hbr, n)
    X, Z = np.meshgrid(xs, xs)
    inside = X ** 2 + Z ** 2 <= hbr ** 2
    q2 = ((X + d) / se) ** 2 + (Z / sz) ** 2
    f = (1.0 + q2 / nu) ** (-0.5 * (nu + 2.0)) / (2.0 * math.pi * se * sz)
    return float(np.sum(f[inside]) * (xs[1] - xs[0]) ** 2)


def _pc_gmm_2d(d, se, sz, comps, hbr=0.010, n=401):
    return float(sum(w * _pc_gauss_2d(d, se * math.sqrt(k), sz * math.sqrt(k), hbr=hbr, n=n) for w, k in comps))


def compute_worked_pc_example(T, feats_T):
    """Worked-example 2D encounter-plane Pc comparison at day 3 (24h fits, HBR=10 m)."""
    L = 3
    cuts = sorted({c for a, c in T if a == 24})
    prep = prepare_training(T, 24, cuts, L, feats_T)

    # Mean drag coefficient B per spacecraft across 2025 24h d3 flights
    b_map = {}
    for (_, c), fl in T.items():
        if c not in cuts:
            continue
        for name, (B, e) in fl.items():
            if L in e:
                b_map.setdefault(name, []).append(B)
    b_mean = {k: float(np.mean(v)) for k, v in b_map.items()}

    # Representative median causal condition in 2025 (strictly from training cutoffs)
    med_ap = float(np.nanmedian([feats_T[c]["ap_eff"][L] for c in cuts]))
    med_deb = float(np.nanmedian([feats_T[c]["u_deb"] for c in cuts]))
    rep_feat = {"__median__": {"ap_trail2": med_ap, "ap_eff": {L: med_ap}, "u_deb": med_deb}}

    specs = {}
    for v in VARIANTS:
        params = fit_variant_params(v, prep)
        specs[v] = eval_params_at_cutoff(params, feats_T, rep_feat, "__median__", L)

    out = {
        "leadDays": L,
        "arcHours": 24,
        "hbrKm": 0.010,
        "gridN": 401,
        "trainedOn": "2025_24h_all_cutoffs",
        "conditionEvaluated": {
            "medianApEff": round(med_ap, 3),
            "medianUdeb": round(med_deb, 4),
        },
        "pairs": {},
    }

    for pair_key, Ba, Bb, label in (
        ("GRACE-FO 1__vs__Swarm B", b_mean["GRACE-FO 1"], b_mean["Swarm B"], "similar_drag_catalog"),
        ("GRACE-FO 1__vs__Swarm A", b_mean["GRACE-FO 1"], b_mean["Swarm A"], "1.45x_drag_catalog"),
        ("GRACE-FO 1__vs__2.5x_drag_object", b_mean["GRACE-FO 1"], 2.5 * b_mean["GRACE-FO 1"], "2.5x_drag_parametric"),
    ):
        pair_out = {
            "dragRole": label,
            "B1": round(Ba, 5),
            "B2": round(Bb, 5),
            "dragRatio": round(max(Ba, Bb) / min(Ba, Bb), 3),
            "crossingAnglesDeg": {},
        }
        for theta in (30, 90, 150):
            c_th = math.cos(math.radians(0.5 * theta))
            s_th = math.sin(math.radians(0.5 * theta))
            ang_out = {}
            for d_km in (0.1, 0.5, 2.0):
                d_key = f"miss_{d_km:.1f}km"
                ang_out[d_key] = {}
                for v in VARIANTS:
                    sp = specs[v]
                    cs, cr = sp["cs"], sp["cr"]
                    Ca = Ba * Ba * cs + cr
                    Cb = Bb * Bb * cs + cr
                    C_ind = Ca + Cb
                    C_sh = Ca + Cb - 2.0 * Ba * Bb * cs

                    def sigs(C):
                        se = math.sqrt((c_th ** 2) * C[1, 1] + (s_th ** 2) * C[2, 2])
                        sz = math.sqrt(C[0, 0])
                        return se, sz

                    se_ind, sz_ind = sigs(C_ind)
                    se_sh, sz_sh = sigs(C_sh)

                    if sp["kind"] == "gaussian":
                        pc_ind = _pc_gauss_2d(d_km, se_ind, sz_ind)
                        pc_sh = _pc_gauss_2d(d_km, se_sh, sz_sh)
                        ang_out[d_key][v] = {
                            "independent": {"sigmaE_km": round(se_ind, 4), "sigmaZ_km": round(sz_ind, 4), "Pc": pc_ind},
                            "shared": {"sigmaE_km": round(se_sh, 4), "sigmaZ_km": round(sz_sh, 4), "Pc": pc_sh},
                        }
                    elif sp["kind"] == "gmm":
                        comps = [(1.0 - sp["w"], 1.0), (sp["w"], sp["k"])]
                        pc_ind = _pc_gmm_2d(d_km, se_ind, sz_ind, comps)
                        pc_sh = _pc_gmm_2d(d_km, se_sh, sz_sh, comps)
                        ang_out[d_key][v] = {
                            "wStorm": round(sp["w"], 4),
                            "kStorm": round(sp["k"], 3),
                            "independent": {"sigmaE_quiet_km": round(se_ind, 4), "sigmaZ_quiet_km": round(sz_ind, 4), "Pc": pc_ind},
                            "shared": {"sigmaE_quiet_km": round(se_sh, 4), "sigmaZ_quiet_km": round(sz_sh, 4), "Pc": pc_sh},
                        }
                    elif sp["kind"] == "student_t":
                        nu = sp["nu"]
                        gmm3 = student_t_3pt_gmm(nu)
                        pc_ind_ex = _pc_student_t_2d(d_km, se_ind, sz_ind, nu)
                        pc_sh_ex = _pc_student_t_2d(d_km, se_sh, sz_sh, nu)
                        pc_ind_g3 = _pc_gmm_2d(d_km, se_ind, sz_ind, gmm3)
                        pc_sh_g3 = _pc_gmm_2d(d_km, se_sh, sz_sh, gmm3)
                        ang_out[d_key][v] = {
                            "nu": round(nu, 3),
                            "gmm3Components": [{"weight": round(w, 5), "kScale": round(k, 4)} for w, k in gmm3],
                            "independent": {
                                "scaleE_km": round(se_ind, 4),
                                "scaleZ_km": round(sz_ind, 4),
                                "Pc_exact": pc_ind_ex,
                                "Pc_gmm3": pc_ind_g3,
                            },
                            "shared": {
                                "scaleE_km": round(se_sh, 4),
                                "scaleZ_km": round(sz_sh, 4),
                                "Pc_exact": pc_sh_ex,
                                "Pc_gmm3": pc_sh_g3,
                            },
                        }
            pair_out["crossingAnglesDeg"][str(theta)] = ang_out
        out["pairs"][pair_key] = pair_out
    return out


def run_self_test():
    # 1. Exact chi2(3) CDF against known quantiles
    assert abs(chi2_3_cdf(2.365974) - 0.5) < 1e-6
    assert abs(chi2_3_cdf(6.251389) - 0.9) < 1e-6
    assert abs(chi2_3_cdf(14.156413) - math.erf(3.0 / math.sqrt(2.0))) < 1e-6
    # 2. Exact F(3, nu) CDF: analytical F(3, 2) = (3q / (3q + 2))^(3/2) wait -> F(3, 2) at x=f:
    # For nu=2, I_u(3/2, 1) = u^(3/2) where u = q / (q + 2), since B(3/2, 1) = 2/3 and int_0^u t^(1/2) dt = (2/3) u^(3/2)
    for q_test in (0.5, 2.0, 5.0, 20.0):
        u = q_test / (q_test + 2.0)
        assert abs(f_3_nu_cdf(q_test, 2.0) - (u ** 1.5)) < 1e-12
    # Also large nu converges to chi2(3)
    assert abs(f_3_nu_cdf(2.365974, 1e4) - 0.5) < 2e-4
    assert abs(f_3_nu_cdf(6.251389, 1e4) - 0.9) < 2e-4
    # 3. 3-pt Gauss-Laguerre quadrature exact up to degree 5 for E[s^m] of Gamma(nu/2, 1)
    nu_t = 6.0
    comps = student_t_3pt_gmm(nu_t)
    assert abs(sum(w for w, _ in comps) - 1.0) < 1e-12
    # Check E[tau^{-1}] = 1 and E[tau^{-2}] = (nu/2 + 1)/(nu/2) = 4/3 for nu=6, where tau^{-1} = 1/k
    e_inv_tau = sum(w * (1.0 / k) for w, k in comps)
    e_inv_tau2 = sum(w * (1.0 / k) ** 2 for w, k in comps)
    assert abs(e_inv_tau - 1.0) < 1e-12
    assert abs(e_inv_tau2 - (0.5 * nu_t + 1.0) / (0.5 * nu_t)) < 1e-12
    # 4. Compare exact Student-t 2D Pc vs 3-comp GMM Pc at representative scales
    pc_ex = _pc_student_t_2d(0.1, 1.0, 0.05, 4.5)
    pc_g3 = _pc_gmm_2d(0.1, 1.0, 0.05, student_t_3pt_gmm(4.5))
    assert abs(pc_ex - pc_g3) / pc_ex < 0.02
    print("evaluate_mixture.py --self-test PASSED")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("--corr-dir")
    ap.add_argument("--debris-dir")
    ap.add_argument("--gfz-kp")
    ap.add_argument("--out")
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return
    if not (args.corr_dir and args.debris_dir and args.gfz_kp and args.out):
        ap.error("--corr-dir, --debris-dir, --gfz-kp, and --out are required unless --self-test")

    p_path = os.path.join(args.corr_dir, "signed-P.jsonl")
    t_path = os.path.join(args.corr_dir, "signed-T.jsonl")
    dp_path = os.path.join(args.debris_dir, "drivers-P.json")
    dt_path = os.path.join(args.debris_dir, "drivers-T.json")
    np_path = os.path.join(args.debris_dir, "ourway-P-causal.npz")
    nt_path = os.path.join(args.debris_dir, "ourway-T-causal.npz")

    P = base.load_flights(p_path)
    T = base.load_flights(t_path)
    gfz_ap = base.load_gfz_ap(args.gfz_kp)
    u_deb_P = base.load_debris_signal(np_path)
    u_deb_T = base.load_debris_signal(nt_path)

    p_cuts = sorted({c for _, c in P})
    t_cuts = sorted({c for _, c in T})
    feats_P = base.build_causal_features(p_cuts, dp_path, gfz_ap, u_deb_P)
    feats_T = base.build_causal_features(t_cuts, dt_path, gfz_ap, u_deb_T)

    results = {}
    for v in VARIANTS:
        results[v] = eval_variant(v, P, T, feats_P, feats_T)

    summary = {
        "issue": "DigitalArsenal/spacedatanetwork-stack#1444",
        "parentIssue": "DigitalArsenal/spacedatanetwork-stack#1423",
        "preregistration": "experiments/shared-drag-covariance-1444/MEASURE-NAMED-FIRST-MIXTURE.txt",
        "measure": {
            "headline": "Exact predictive 50%, 90%, and 99.7% highest-density credible region / radial PIT calibration",
            "nominalLevels": list(LEVELS),
            "bootstrap": {"blockDays": base.BLOCK_DAYS, "draws": base.BOOT_DRAWS, "seed": base.BOOT_SEED},
            "rollingRule": {"gapDays": base.GAP_DAYS, "minTrain": base.MIN_TRAIN},
        },
        "inputProvenance": {
            "signed-P.jsonl": base.sha256_file(p_path),
            "signed-T.jsonl": base.sha256_file(t_path),
            "drivers-P.json": base.sha256_file(dp_path),
            "drivers-T.json": base.sha256_file(dt_path),
            "ourway-P-causal.npz": base.sha256_file(np_path),
            "ourway-T-causal.npz": base.sha256_file(nt_path),
            "Kp_ap_Ap_SN_F107_since_1932.txt.gz": base.sha256_file(args.gfz_kp),
        },
        "variants": results,
        "workedExamplePc": compute_worked_pc_example(T, feats_T),
    }

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
