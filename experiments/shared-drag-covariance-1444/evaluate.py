#!/usr/bin/env python3
"""Causal rolling evaluation of condition-dependent shared-drag covariance (#1444 / #1423).

Evaluates preregistered variants (MEASURE-NAMED-FIRST-CONDITIONAL.txt) on 2025 (24 h fits)
and 2026 (24 h and 72 h fits) FFM precise-orbit flights plus regime transfers (2026 -> 2025
and 2025 -> 2026), using strictly causal inputs known at cutoff 00:00 UTC.

Emits ONLY aggregate statistics, 10-day block bootstrap CIs, effective block counts, and
provenance hashes (zero raw orbit/GP rows).

Usage:
  python3 -I evaluate.py --corr-dir <dir> --debris-dir <dir> --gfz-kp <path> --out <summary.json>
"""
import argparse
import datetime as dt
import gzip
import hashlib
import json
import math
import os
import sys
import numpy as np

LEADS = (1, 2, 3, 5, 7)
Q3 = {0.5: 2.365974, 0.9: 6.251389, 0.997: 14.156413}
BLOCK_DAYS = 10
GAP_DAYS = 8
MIN_TRAIN = 20
BOOT_DRAWS = 2000
BOOT_SEED = 1444

VARIANTS = (
    "V0_fixed",
    "V1_geomag_regime",
    "V2_geomag_kernel",
    "V3_debris_kernel",
    "V4_geomag_debris_varscale",
)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def day(c):
    return int(np.datetime64(c).astype("datetime64[D]").astype(int))


def load_flights(path):
    out = {}  # (arcH, cutoff) -> {name: (B, {lead: e[3]})}
    with open(path) as f:
        for line in f:
            if not line.strip():
                continue
            r = json.loads(line)
            if r.get("error"):
                continue
            B = next(
                (p["value"] for p in r.get("parameters", []) if p.get("kind") == "DRAG_AREA_OVER_MASS"),
                None,
            )
            if not B or B <= 0:
                continue
            e = {L: np.array(r["rtn"][r["lead"].index(24 * L)], dtype=float) for L in LEADS if 24 * L in r["lead"]}
            out.setdefault((int(r["arcH"]), r["cutoff"][:10]), {})[r["name"]] = (float(B), e)
    return out


def load_gfz_ap(path):
    ap = {}
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt") as f:
        for line in f:
            if not line.strip() or line.startswith("#"):
                continue
            parts = line.split()
            if len(parts) < 24:
                continue
            d = f"{parts[0]}-{int(parts[1]):02d}-{int(parts[2]):02d}"
            val = float(parts[23])
            if val >= 0:
                ap[d] = val
    return ap


def load_debris_signal(npz_path):
    z = np.load(npz_path)
    cutoffs = [str(c) for c in z["cutoffs"]]
    deb = (z["cls"] == 1) | (z["cls"] == 2)
    mask = deb & (z["lead"] == 1) & (z["mresL"] < 0.15) & (z["B"] > 0)
    ci_all = z["ci"][mask]
    ratio_all = z["decay"][mask] / z["dpred"][mask]
    d_deb = {}
    for idx, c in enumerate(cutoffs):
        sel = ratio_all[ci_all == idx]
        if len(sel) >= 15:
            d_deb[c] = float(np.median(sel))
    # Trailing RMS over [c - 4d, c - 2d] strictly prior to c (at lead=1, sets created <= x+1.25d <= c-0.75d < c)
    all_days = sorted({c for c in cutoffs})
    d_by_day = {day(c): d_deb[c] for c in d_deb}
    u_deb = {}
    for c in all_days:
        dc = day(c)
        vals = [d_by_day[dc - k] for k in (2, 3, 4) if (dc - k) in d_by_day]
        if vals:
            u_deb[c] = float(math.sqrt(sum(v * v for v in vals) / len(vals)))
        else:
            u_deb[c] = float("nan")
    return u_deb


def build_causal_features(cuts, drivers_path, gfz_ap, u_deb_map):
    drivers = json.load(open(drivers_path))
    feats = {}
    for c in cuts:
        dc = day(c)
        drv = {r["DATE"]: float(r["AP_AVG"]) for r in drivers.get(c, [])}
        # Trailing observed Ap strictly < c: [c-2d, c-1d]
        trail_vals = []
        for k in (1, 2):
            d_str = str(np.datetime64("1970-01-01") + np.timedelta64(dc - k, "D"))
            if d_str in gfz_ap:
                trail_vals.append(gfz_ap[d_str])
            elif d_str in drv:
                trail_vals.append(drv[d_str])
        ap_trail2 = max(trail_vals) if trail_vals else float("nan")

        # Forecast Ap issued at c for [c, c + L - 1]
        ap_fcst_by_L = {}
        for L in LEADS:
            fvals = []
            for k in range(L):
                d_str = str(np.datetime64("1970-01-01") + np.timedelta64(dc + k, "D"))
                if d_str in drv:
                    fvals.append(drv[d_str])
            ap_fcst = max(fvals) if fvals else ap_trail2
            ap_eff = 0.5 * ap_trail2 + 0.5 * ap_fcst if math.isfinite(ap_trail2) and math.isfinite(ap_fcst) else float("nan")
            ap_fcst_by_L[L] = ap_eff

        u_deb = u_deb_map.get(c, float("nan"))
        feats[c] = {
            "ap_trail2": ap_trail2,
            "ap_eff": ap_fcst_by_L,
            "u_deb": u_deb,
        }
    return feats


def shared_mode(flights, L, need=3):
    v = [(B, e[L]) for B, e in flights.values() if L in e]
    if len(v) < need:
        return None
    return np.array([np.median([x[1][0] / x[0] for x in v]), np.median([x[1][1] / x[0] for x in v]), 0.0], dtype=float)


def collect_training(data, arc, cuts, L):
    """Collect shared modes and leave-one-out residuals per training cutoff."""
    S_rows = []  # (cutoff, s[3])
    R_rows = []  # (cutoff, r[3])
    for c in cuts:
        fl = data.get((arc, c))
        if not fl:
            continue
        s = shared_mode(fl, L, 3)
        if s is None:
            continue
        S_rows.append((c, s))
        for n, (B, e) in fl.items():
            if L not in e:
                continue
            others = {k: v for k, v in fl.items() if k != n}
            s_o = shared_mode(others, L, 2) if len(others) >= 2 else None
            if s_o is not None:
                R_rows.append((c, e[L] - B * s_o))
    if len(S_rows) < MIN_TRAIN or len(R_rows) < MIN_TRAIN:
        return None
    S = np.array([r[1] for r in S_rows], dtype=float)
    R = np.array([r[1] for r in R_rows], dtype=float)
    cs = np.cov(S.T)
    cs[2, :] = cs[:, 2] = 0.0
    cr = np.cov(R.T)
    if not (np.all(np.isfinite(cs)) and np.all(np.isfinite(cr))):
        return None
    if np.min(np.linalg.eigvalsh(cs[:2, :2])) <= 1e-15 or np.min(np.linalg.eigvalsh(cr)) <= 1e-15:
        return None
    return {
        "S_rows": S_rows,
        "R_rows": R_rows,
        "S": S,
        "R": R,
        "cs_all": cs,
        "cr_all": cr,
    }


def weighted_cov(X, w):
    w = np.asarray(w, dtype=float)
    v1 = float(np.sum(w))
    v2 = float(np.sum(w * w))
    denom = v1 - (v2 / v1 if v1 > 0 else 0.0)
    if v1 <= 0 or denom <= 1e-12:
        return None
    mu = np.sum(X * w[:, None], axis=0) / v1
    D = X - mu[None, :]
    cov = (D * w[:, None]).T @ D / denom
    return cov


def is_pd_cov(cs, cr):
    return (
        cs is not None
        and cr is not None
        and np.all(np.isfinite(cs))
        and np.all(np.isfinite(cr))
        and np.min(np.linalg.eigvalsh(cs[:2, :2])) > 1e-15
        and np.min(np.linalg.eigvalsh(cr)) > 1e-15
    )


def model_for_cutoff(variant, train, feats_src, feats_dst, c, L):
    if train is None:
        return None
    cs_all, cr_all = train["cs_all"], train["cr_all"]
    if variant == "V0_fixed":
        return cs_all, cr_all

    fc = feats_dst[c]
    S_rows = train["S_rows"]
    R_rows = train["R_rows"]

    if variant == "V1_geomag_regime":
        ap_c = fc["ap_trail2"]
        if not math.isfinite(ap_c):
            return cs_all, cr_all
        active_c = ap_c >= 15.0
        S_sub = np.array(
            [s for cx, s in S_rows if math.isfinite(feats_src[cx]["ap_trail2"]) and (feats_src[cx]["ap_trail2"] >= 15.0) == active_c],
            dtype=float,
        )
        R_sub = np.array(
            [r for cx, r in R_rows if math.isfinite(feats_src[cx]["ap_trail2"]) and (feats_src[cx]["ap_trail2"] >= 15.0) == active_c],
            dtype=float,
        )
        n_reg = len(S_sub)
        if n_reg < 3 or len(R_sub) < 6:
            return cs_all, cr_all
        cs_reg = np.cov(S_sub.T)
        cs_reg[2, :] = cs_reg[:, 2] = 0.0
        cr_reg = np.cov(R_sub.T)
        if not is_pd_cov(cs_reg, cr_reg):
            return cs_all, cr_all
        w = n_reg / (n_reg + 10.0)
        cs = w * cs_reg + (1.0 - w) * cs_all
        cs[2, :] = cs[:, 2] = 0.0
        cr = w * cr_reg + (1.0 - w) * cr_all
        return cs, cr

    if variant == "V2_geomag_kernel":
        ap_c = fc["ap_eff"][L]
        if not math.isfinite(ap_c):
            return cs_all, cr_all
        xc = math.log(1.0 + ap_c)
        w_cut = {}
        ws = []
        for cx, _ in S_rows:
            ap_x = feats_src[cx]["ap_eff"][L]
            if math.isfinite(ap_x):
                xx = math.log(1.0 + ap_x)
                w = math.exp(-0.5 * ((xx - xc) / 0.6) ** 2)
            else:
                w = 0.0
            w_cut[cx] = w
            ws.append(w)
        ws = np.array(ws, dtype=float)
        sw = float(np.sum(ws))
        sw2 = float(np.sum(ws * ws))
        n_eff = (sw * sw / sw2) if sw2 > 0 else 0.0
        if n_eff < 10.0:
            return cs_all, cr_all
        cs_w = weighted_cov(train["S"], ws)
        wr = np.array([w_cut.get(cx, 0.0) for cx, _ in R_rows], dtype=float)
        cr_w = weighted_cov(train["R"], wr)
        if cs_w is None or cr_w is None:
            return cs_all, cr_all
        cs_w[2, :] = cs_w[:, 2] = 0.0
        if not is_pd_cov(cs_w, cr_w):
            return cs_all, cr_all
        cs = 0.95 * cs_w + 0.05 * cs_all
        cs[2, :] = cs[:, 2] = 0.0
        cr = 0.95 * cr_w + 0.05 * cr_all
        return cs, cr

    if variant == "V3_debris_kernel":
        u_c = fc["u_deb"]
        if not math.isfinite(u_c):
            return cs_all, cr_all
        xc = math.log(0.05 + u_c)
        w_cut = {}
        ws = []
        for cx, _ in S_rows:
            u_x = feats_src[cx]["u_deb"]
            if math.isfinite(u_x):
                xx = math.log(0.05 + u_x)
                w = math.exp(-0.5 * ((xx - xc) / 0.5) ** 2)
            else:
                w = 0.0
            w_cut[cx] = w
            ws.append(w)
        ws = np.array(ws, dtype=float)
        sw = float(np.sum(ws))
        sw2 = float(np.sum(ws * ws))
        n_eff = (sw * sw / sw2) if sw2 > 0 else 0.0
        if n_eff < 10.0:
            return cs_all, cr_all
        cs_w = weighted_cov(train["S"], ws)
        wr = np.array([w_cut.get(cx, 0.0) for cx, _ in R_rows], dtype=float)
        cr_w = weighted_cov(train["R"], wr)
        if cs_w is None or cr_w is None:
            return cs_all, cr_all
        cs_w[2, :] = cs_w[:, 2] = 0.0
        if not is_pd_cov(cs_w, cr_w):
            return cs_all, cr_all
        cs = 0.95 * cs_w + 0.05 * cs_all
        cs[2, :] = cs[:, 2] = 0.0
        cr = 0.95 * cr_w + 0.05 * cr_all
        return cs, cr

    if variant == "V4_geomag_debris_varscale":
        S = train["S"]
        R = train["R"]
        mu_s = np.mean(S[:, :2], axis=0)
        cs_2 = cs_all[:2, :2]
        mu_r = np.mean(R, axis=0)

        # Per-cutoff raw features
        geo_vals = [math.log(1.0 + feats_src[cx]["ap_eff"][L]) if math.isfinite(feats_src[cx]["ap_eff"][L]) else float("nan") for cx, _ in S_rows]
        deb_vals = [math.log(0.05 + feats_src[cx]["u_deb"]) if math.isfinite(feats_src[cx]["u_deb"]) else float("nan") for cx, _ in S_rows]

        def z_stats(arr):
            fin = [v for v in arr if math.isfinite(v)]
            if len(fin) < 2:
                return 0.0, 1.0
            m = float(np.mean(fin))
            sd = float(np.std(fin))
            return m, (sd if sd > 1e-12 else 1.0)

        mg, sg = z_stats(geo_vals)
        md, sd = z_stats(deb_vals)

        def feat_vec(fobj):
            g = math.log(1.0 + fobj["ap_eff"][L]) if math.isfinite(fobj["ap_eff"][L]) else mg
            d = math.log(0.05 + fobj["u_deb"]) if math.isfinite(fobj["u_deb"]) else md
            zg = (g - mg) / sg if sg > 1e-12 else 0.0
            zd = (d - md) / sd if sd > 1e-12 else 0.0
            return np.array([1.0, zg, zd], dtype=float)

        X_s = np.array([feat_vec(feats_src[cx]) for cx, _ in S_rows], dtype=float)
        diff_s = S[:, :2] - mu_s[None, :]
        q_s = 0.5 * np.sum(diff_s * np.linalg.solve(cs_2, diff_s.T).T, axis=1)

        # Group residuals by cutoff
        r_by_cut = {}
        for cx, r in R_rows:
            dr = r - mu_r
            qr_i = float(dr @ np.linalg.solve(cr_all, dr)) / 3.0
            r_by_cut.setdefault(cx, []).append(qr_i)
        r_cuts = [cx for cx, _ in S_rows if cx in r_by_cut]
        if len(r_cuts) < MIN_TRAIN:
            return cs_all, cr_all
        X_r = np.array([feat_vec(feats_src[cx]) for cx in r_cuts], dtype=float)
        q_r = np.array([float(np.mean(r_by_cut[cx])) for cx in r_cuts], dtype=float)

        def fit_scale(X, q, x_test):
            y = np.log(q + 0.05)
            pen = np.diag([0.0, 1.0, 1.0])
            beta = np.linalg.solve(X.T @ X + pen, X.T @ y)
            eta_tr = np.clip(X @ beta, -10.0, 10.0)
            raw_tr = np.exp(eta_tr)
            calib = float(np.mean(q / raw_tr))
            if not math.isfinite(calib) or calib <= 0:
                calib = 1.0
            eta_te = float(np.clip(x_test @ beta, -10.0, 10.0))
            return float(np.clip(math.exp(eta_te) * calib, 0.1, 25.0))

        x_c = feat_vec(fc)
        sc_s = fit_scale(X_s, q_s, x_c)
        sc_r = fit_scale(X_r, q_r, x_c)
        cs = sc_s * cs_all
        cs[2, :] = cs[:, 2] = 0.0
        cr = sc_r * cr_all
        return cs, cr

    raise ValueError(f"unknown variant {variant}")


def score(test_data, arc, L, model_of):
    one, ind, sh = [], [], []
    for (a, c), fl in sorted(test_data.items()):
        if a != arc:
            continue
        m = model_of(c)
        if m is None:
            continue
        cs, cr = m
        items = [(n, B, e[L]) for n, (B, e) in fl.items() if L in e]
        for _, B, e in items:
            C = B * B * cs + cr
            one.append((c, float(e @ np.linalg.solve(C, e))))
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                (_, Bi, ei), (_, Bj, ej) = items[i], items[j]
                d = ei - ej
                Ci, Cj = Bi * Bi * cs + cr, Bj * Bj * cs + cr
                ind.append((c, float(d @ np.linalg.solve(Ci + Cj, d))))
                sh.append((c, float(d @ np.linalg.solve(Ci + Cj - 2.0 * Bi * Bj * cs, d))))
    return one, ind, sh


def fractions(rows, rng):
    if len(rows) < 30:
        return None
    cut = np.array([day(c) // BLOCK_DAYS for c, _ in rows])
    m2 = np.array([x for _, x in rows], dtype=float)
    blocks = np.unique(cut)
    members = [np.flatnonzero(cut == b) for b in blocks]
    n_b = len(blocks)
    levels = {}
    for p, q in Q3.items():
        f = float(np.mean(m2 < q))
        boots = [
            float(np.mean(m2[np.concatenate([members[i] for i in rng.integers(0, n_b, n_b)])] < q))
            for _ in range(BOOT_DRAWS)
        ]
        lo, hi = np.percentile(boots, [2.5, 97.5])
        levels[str(p)] = {
            "fraction": round(f, 4),
            "ci95Low": round(float(lo), 4),
            "ci95High": round(float(hi), 4),
            "pass": bool(lo <= p <= hi),
        }
    return {
        "n": int(len(m2)),
        "effectiveBlocks": int(n_b),
        "blockDays": BLOCK_DAYS,
        "levels": levels,
        "allLevelsPass": bool(all(v["pass"] for v in levels.values())),
    }


def eval_variant(variant, P, T, feats_P, feats_T):
    rng = np.random.default_rng(BOOT_SEED)
    rolling = {}
    for name, data, feats, arcs in (("2026", P, feats_P, (24, 72)), ("2025", T, feats_T, (24,))):
        rolling[name] = {}
        for arc in arcs:
            arc_key = f"{arc}h"
            rolling[name][arc_key] = {}
            cuts = sorted({c for a, c in data if a == arc})
            for L in LEADS:
                cache = {}

                def model_of(c):
                    if c not in cache:
                        tr_cuts = [x for x in cuts if day(c) - day(x) >= GAP_DAYS]
                        tr = collect_training(data, arc, tr_cuts, L)
                        cache[c] = model_for_cutoff(variant, tr, feats, feats, c, L)
                    return cache[c]

                one, ind, sh = score(data, arc, L, model_of)
                rolling[name][arc_key][f"d{L}"] = {
                    "oneObject": fractions(one, rng),
                    "pairsIndependent": fractions(ind, rng),
                    "pairsShared": fractions(sh, rng),
                }

    transfer = {}
    for src_name, src, src_f, dst_name, dst, dst_f in (
        ("2026", P, feats_P, "2025", T, feats_T),
        ("2025", T, feats_T, "2026", P, feats_P),
    ):
        tkey = f"{src_name}_to_{dst_name}_24h"
        transfer[tkey] = {}
        src_cuts = sorted({c for a, c in src if a == 24})
        for L in LEADS:
            tr = collect_training(src, 24, src_cuts, L)
            one, ind, sh = score(dst, 24, L, lambda c: model_for_cutoff(variant, tr, src_f, dst_f, c, L))
            transfer[tkey][f"d{L}"] = {
                "oneObject": fractions(one, rng),
                "pairsIndependent": fractions(ind, rng),
                "pairsShared": fractions(sh, rng),
            }

    # Gate verdict on 2025 24h rolling
    r25 = rolling["2025"]["24h"]
    one_all_pass = all(r25[f"d{L}"]["oneObject"]["allLevelsPass"] for L in LEADS)
    sh_all_pass = all(r25[f"d{L}"]["pairsShared"]["allLevelsPass"] for L in LEADS)
    ind_overwide = all(r25[f"d{L}"]["pairsIndependent"]["levels"]["0.5"]["fraction"] > 0.5 and not r25[f"d{L}"]["pairsIndependent"]["levels"]["0.5"]["pass"] for L in (2, 3, 5, 7))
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


def compute_tail_diagnostics(T, feats_T):
    """Aggregate kurtosis & SD/MAD diagnostics on 2025 24h shared mode s_T and residual r_T."""
    cuts = sorted({c for a, c in T if a == 24})
    out = {}
    for L in (1, 3, 5, 7):
        sq, sa, rall = [], [], []
        for c in cuts:
            fl = T.get((24, c))
            if not fl:
                continue
            s = shared_mode(fl, L, 3)
            if s is None:
                continue
            ap = feats_T[c]["ap_trail2"]
            (sa if (math.isfinite(ap) and ap >= 15.0) else sq).append(float(s[1]))
            for n, (B, e) in fl.items():
                if L not in e:
                    continue
                others = {k: v for k, v in fl.items() if k != n}
                s_o = shared_mode(others, L, 2) if len(others) >= 2 else None
                if s_o is not None:
                    rall.append(float(e[L][1] - B * s_o[1]))

        def stats_1d(arr):
            a = np.asarray(arr, dtype=float)
            mad = float(np.median(np.abs(a - np.median(a))) * 1.4826)
            sd = float(np.std(a))
            kurt = float(np.mean(((a - np.mean(a)) / sd) ** 4) - 3.0) if sd > 0 else 0.0
            return {
                "n": int(len(a)),
                "madSigma": round(mad, 3),
                "sd": round(sd, 3),
                "sdOverMad": round(sd / mad, 3) if mad > 0 else None,
                "excessKurtosis": round(kurt, 3),
            }

        out[f"d{L}"] = {
            "sT_quiet_ap_lt_15": stats_1d(sq),
            "sT_active_ap_ge_15": stats_1d(sa),
            "rT_all": stats_1d(rall),
        }
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--corr-dir", required=True)
    ap.add_argument("--debris-dir", required=True)
    ap.add_argument("--gfz-kp", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    p_path = os.path.join(args.corr_dir, "signed-P.jsonl")
    t_path = os.path.join(args.corr_dir, "signed-T.jsonl")
    dp_path = os.path.join(args.debris_dir, "drivers-P.json")
    dt_path = os.path.join(args.debris_dir, "drivers-T.json")
    np_path = os.path.join(args.debris_dir, "ourway-P-causal.npz")
    nt_path = os.path.join(args.debris_dir, "ourway-T-causal.npz")

    P = load_flights(p_path)
    T = load_flights(t_path)
    gfz_ap = load_gfz_ap(args.gfz_kp)
    u_deb_P = load_debris_signal(np_path)
    u_deb_T = load_debris_signal(nt_path)

    p_cuts = sorted({c for _, c in P})
    t_cuts = sorted({c for _, c in T})
    feats_P = build_causal_features(p_cuts, dp_path, gfz_ap, u_deb_P)
    feats_T = build_causal_features(t_cuts, dt_path, gfz_ap, u_deb_T)

    results = {}
    for v in VARIANTS:
        results[v] = eval_variant(v, P, T, feats_P, feats_T)

    summary = {
        "issue": "DigitalArsenal/spacedatanetwork-stack#1444",
        "parentIssue": "DigitalArsenal/spacedatanetwork-stack#1423",
        "preregistration": "experiments/shared-drag-covariance-1444/MEASURE-NAMED-FIRST-CONDITIONAL.txt",
        "measure": {
            "headline": "Fraction of squared Mahalanobis distances m^2 below chi-square(3) 50%, 90%, and 99.7% quantiles",
            "quantiles": Q3,
            "bootstrap": {"blockDays": BLOCK_DAYS, "draws": BOOT_DRAWS, "seed": BOOT_SEED},
            "rollingRule": {"gapDays": GAP_DAYS, "minTrain": MIN_TRAIN},
        },
        "inputProvenance": {
            "signed-P.jsonl": sha256_file(p_path),
            "signed-T.jsonl": sha256_file(t_path),
            "drivers-P.json": sha256_file(dp_path),
            "drivers-T.json": sha256_file(dt_path),
            "ourway-P-causal.npz": sha256_file(np_path),
            "ourway-T-causal.npz": sha256_file(nt_path),
            "Kp_ap_Ap_SN_F107_since_1932.txt.gz": sha256_file(args.gfz_kp),
        },
        "variants": results,
        "postHocTailDiagnostics2025": compute_tail_diagnostics(T, feats_T),
    }

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
