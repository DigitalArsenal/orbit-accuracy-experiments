#!/usr/bin/env python3
"""Strictly causal evaluation of factorized separate-tail shared-drag models (#1444).

Evaluates preregistered variants (MEASURE-NAMED-FIRST-FACTORIZED.txt):
  - M2_student_t_shared (tied-tail reference from #117)
  - M4_factorized_t_shared (independent nu_s for shared mode s, nu_r for residual r)
  - M5_factorized_gmm_cond (factorized separate-tail + causal V4 variance scale on Sigma_s)

Uses exact 3x3 = 9-component Gauss-Laguerre quadrature, exact 3D highest-density
credible region (HDR) / radial PIT calibration at 50%, 90%, 99.7%, 10-day calendar-block
cluster bootstrap (2000 draws, seed 1444), regime transfers, 2026 rolling diagnostics,
and worked-example 2D encounter-plane Pc comparing exact 16x16 Gauss-Laguerre
continuous 2-factor Student-t Pc vs 9-component GMM Pc.

Usage:
  python3 -I evaluate_factorized.py --self-test
  python3 -I evaluate_factorized.py --corr-dir <dir> --debris-dir <dir> --gfz-kp <path> --out <factorized-summary.json>
"""
import argparse
import json
import math
import os
import sys
import time
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import evaluate as base  # noqa: E402
import evaluate_mixture as mix  # noqa: E402

LEVELS = mix.LEVELS
VARIANTS = (
    "M2_student_t_shared",
    "M4_factorized_t_shared",
    "M5_factorized_gmm_cond",
)

# Antipodal-symmetric Gauss-Legendre x Trapezoidal quadrature over upper hemisphere S^2_+
_NZ = 10
_NPHI = 20
_z_all, _wz_all = np.polynomial.legendre.leggauss(2 * _NZ)
_pos_mask = _z_all > 0.0
_z_nodes = _z_all[_pos_mask]
_wz_nodes = _wz_all[_pos_mask]  # sums to 1.0 over upper hemisphere
_phi_nodes = np.linspace(0.0, 2.0 * math.pi, _NPHI, endpoint=False)
_Z_GRID, _PHI_GRID = np.meshgrid(_z_nodes, _phi_nodes, indexing="ij")
_RXY_GRID = np.sqrt(np.maximum(0.0, 1.0 - _Z_GRID * _Z_GRID))
OMEGA = np.column_stack([
    (_RXY_GRID * np.cos(_PHI_GRID)).ravel(),
    (_RXY_GRID * np.sin(_PHI_GRID)).ravel(),
    _Z_GRID.ravel(),
])  # (_NZ * _NPHI, 3)
OMEGA_W = (np.broadcast_to(_wz_nodes[:, None], _Z_GRID.shape).ravel()) / _NPHI  # sums to 1.0


def _erf_vec(x):
    """Abramowitz & Stegun 7.1.26 vectorized erf (max abs error <= 1.5e-7)."""
    ax = np.abs(x)
    t = 1.0 / (1.0 + 0.3275911 * ax)
    poly = (
        ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592)
        * t
    )
    res = 1.0 - poly * np.exp(-ax * ax)
    return np.where(x >= 0.0, res, -res)


def chi2_3_cdf_vec(q):
    q_pos = np.maximum(q, 0.0)
    x = np.sqrt(0.5 * q_pos)
    return np.clip(_erf_vec(x) - np.sqrt(2.0 * q_pos / math.pi) * np.exp(-0.5 * q_pos), 0.0, 1.0)


def student_t_npt_gmm(nu, n_pts=3):
    """n-point generalized Gauss-Laguerre quadrature (alpha = nu/2 - 1) via Golub-Welsch."""
    alpha = 0.5 * nu - 1.0
    j = np.arange(n_pts, dtype=float)
    diag = 2.0 * j + alpha + 1.0
    k_idx = np.arange(1, n_pts, dtype=float)
    off = np.sqrt(k_idx * (k_idx + alpha))
    J = np.diag(diag) + np.diag(off, 1) + np.diag(off, -1)
    evals, evecs = np.linalg.eigh(J)
    weights = evecs[0, :] ** 2
    weights = weights / np.sum(weights)
    scales = nu / (2.0 * evals)
    return [(float(w), float(k)) for w, k in zip(weights, scales)]


def _student_t_ll_dim(nu, q, dim):
    n = len(q)
    c = math.lgamma(0.5 * (nu + dim)) - math.lgamma(0.5 * nu) - 0.5 * dim * math.log(nu)
    return n * c - 0.5 * (nu + dim) * float(np.sum(np.log1p(q / nu)))


def _max_nu_dim(q, dim):
    best_i = int(np.argmax([_student_t_ll_dim(float(g), q, dim) for g in mix.NU_GRID]))
    lo = float(mix.NU_GRID[max(0, best_i - 1)])
    hi = float(mix.NU_GRID[min(len(mix.NU_GRID) - 1, best_i + 1)])
    gr = (math.sqrt(5.0) - 1.0) / 2.0
    c = hi - gr * (hi - lo)
    d = lo + gr * (hi - lo)
    fc = _student_t_ll_dim(c, q, dim)
    fd = _student_t_ll_dim(d, q, dim)
    for _ in range(12):
        if fc < fd:
            lo = c
            c = d
            fc = fd
            d = lo + gr * (hi - lo)
            fd = _student_t_ll_dim(d, q, dim)
        else:
            hi = d
            d = c
            fd = fc
            c = hi - gr * (hi - lo)
            fc = _student_t_ll_dim(c, q, dim)
    return 0.5 * (lo + hi)


def _ensure_pd_single(mat, fallback):
    mat = 0.5 * (mat + mat.T)
    if np.all(np.isfinite(mat)) and np.min(np.linalg.eigvalsh(mat)) > 1e-15:
        return mat
    blended = 0.98 * mat + 0.02 * fallback
    blended = 0.5 * (blended + blended.T)
    if np.all(np.isfinite(blended)) and np.min(np.linalg.eigvalsh(blended)) > 1e-15:
        return blended
    return fallback.copy()


def fit_student_t_single(dX, c_all, dim):
    """Fit separate Student-t ECM on dX (dim=2 for s_T, dim=3 for r_T)."""
    N = len(dX)
    sig = c_all.copy()
    nu = 5.0
    for _ in range(mix.EM_ITERS):
        q = np.sum(dX * np.linalg.solve(sig, dX.T).T, axis=1)
        u = (nu + dim) / (nu + q)
        sig_new = (dX * u[:, None]).T @ dX / N
        sig = _ensure_pd_single(sig_new, c_all)
        q_new = np.sum(dX * np.linalg.solve(sig, dX.T).T, axis=1)
        nu = _max_nu_dim(q_new, dim)
    return sig, float(nu)


def fit_v4_s_scale(X_cuts, dS, cs_all):
    """Fit causal V4 log-linear ridge scale on shared atmospheric mode s only."""
    qs = 0.5 * np.sum(dS * np.linalg.solve(cs_all[:2, :2], dS.T).T, axis=1)
    pen = np.diag([0.0, 1.0, 1.0])
    xtx_inv = np.linalg.inv(X_cuts.T @ X_cuts + pen)
    bs = xtx_inv @ (X_cuts.T @ np.log(qs + 0.05))
    eta = np.clip(X_cuts @ bs, -10.0, 10.0)
    cals = float(np.mean(qs / np.exp(eta)))
    if not math.isfinite(cals) or cals <= 0.0:
        cals = 1.0
    sc_s_tr = np.clip(np.exp(eta) * cals, 0.1, 25.0)
    return bs, cals, sc_s_tr


def fit_variant_params(variant, prep):
    if prep is None:
        return None
    if variant == "M2_student_t_shared":
        return mix.fit_variant_params(variant, prep)
    if variant == "M4_factorized_t_shared":
        sig_s2, nu_s = fit_student_t_single(prep["dS"], prep["cs_all"][:2, :2], 2)
        sig_s = np.zeros((3, 3), dtype=float)
        sig_s[:2, :2] = sig_s2
        sig_r, nu_r = fit_student_t_single(prep["dR"], prep["cr_all"], 3)
        return {
            "variant": variant,
            "sig_s": sig_s,
            "sig_r": sig_r,
            "nu_s": nu_s,
            "nu_r": nu_r,
        }
    if variant == "M5_factorized_gmm_cond":
        bs, cals, sc_s_tr = fit_v4_s_scale(prep["X_cuts"], prep["dS"], prep["cs_all"])
        dS_t = prep["dS"] / np.sqrt(sc_s_tr)[:, None]
        cs_t_raw = (dS_t.T @ dS_t) / max(len(dS_t) - 1, 1)
        cs_t_all = _ensure_pd_single(cs_t_raw, prep["cs_all"][:2, :2])
        sig_s2, nu_s = fit_student_t_single(dS_t, cs_t_all, 2)
        sig_s = np.zeros((3, 3), dtype=float)
        sig_s[:2, :2] = sig_s2
        sig_r, nu_r = fit_student_t_single(prep["dR"], prep["cr_all"], 3)
        return {
            "variant": variant,
            "bs": bs,
            "cals": cals,
            "sig_s": sig_s,
            "sig_r": sig_r,
            "nu_s": nu_s,
            "nu_r": nu_r,
            "feat_fn": prep["feat_fn"],
        }
    raise ValueError(f"unknown variant {variant}")


def eval_params_at_cutoff(params, feats_src, feats_dst, c, L):
    if params is None:
        return None
    v = params["variant"]
    if v == "M2_student_t_shared":
        return mix.eval_params_at_cutoff(params, feats_src, feats_dst, c, L)
    if v == "M4_factorized_t_shared":
        gmm_s = student_t_npt_gmm(params["nu_s"], 3)
        gmm_r = student_t_npt_gmm(params["nu_r"], 3)
        return {
            "kind": "factorized_gmm",
            "cs": params["sig_s"],
            "cr": params["sig_r"],
            "nu_s": params["nu_s"],
            "nu_r": params["nu_r"],
            "gmm_s": gmm_s,
            "gmm_r": gmm_r,
            "sc_s": 1.0,
        }
    if v == "M5_factorized_gmm_cond":
        xc = params["feat_fn"](feats_dst[c])
        sc_s = float(np.clip(math.exp(float(np.clip(xc @ params["bs"], -10.0, 10.0))) * params["cals"], 0.1, 25.0))
        cs = sc_s * params["sig_s"]
        cs[2, :] = cs[:, 2] = 0.0
        gmm_s = student_t_npt_gmm(params["nu_s"], 3)
        gmm_r = student_t_npt_gmm(params["nu_r"], 3)
        return {
            "kind": "factorized_gmm",
            "cs": cs,
            "cr": params["sig_r"],
            "nu_s": params["nu_s"],
            "nu_r": params["nu_r"],
            "gmm_s": gmm_s,
            "gmm_r": gmm_r,
            "sc_s": sc_s,
        }
    raise ValueError(f"unknown variant {v}")


def factorized_9_gmm(cs, cr, gmm_s, gmm_r, s_coeff, r_coeff):
    """Build weights (9,) and covariances (9, 3, 3) for s_coeff*s + r_coeff*r."""
    weights = np.empty(9, dtype=float)
    covs = np.empty((9, 3, 3), dtype=float)
    idx = 0
    for ws, ks in gmm_s:
        s_mat = (s_coeff * ks) * cs
        for wr, kr in gmm_r:
            weights[idx] = ws * wr
            covs[idx] = s_mat + (r_coeff * kr) * cr
            idx += 1
    return weights, covs


def gmm_hdr_pit(y, weights, covs):
    """Exact 3D HDR probability P_{Y ~ GMM}(p(Y) >= p(y)) via whitened spherical quadrature."""
    c_bar = np.tensordot(weights, covs, axes=(0, 0))
    L_bar = np.linalg.cholesky(0.5 * (c_bar + c_bar.T))
    inv_L = np.linalg.inv(L_bar)
    y_z = inv_L @ y
    covs_z = inv_L @ covs @ inv_L.T

    inv_covs = np.linalg.inv(covs_z)  # (M, 3, 3)
    _, logdet = np.linalg.slogdet(covs_z)  # (M,)
    coef = weights * np.exp(-0.5 * logdet)  # (M,)
    y_q = np.sum((inv_covs @ y_z) * y_z[None, :], axis=1)  # (M,)
    f0 = float(np.sum(coef * np.exp(-0.5 * y_q)))
    f_max = float(np.sum(coef))
    if f0 >= f_max * (1.0 - 1e-14):
        return 0.0
    if f0 <= 1e-300:
        return 1.0

    # q_dir[d, m] = OMEGA[d]^T inv_covs[m] OMEGA[d], shape (N_dir, M)
    q_dir = np.sum(np.matmul(OMEGA[None, :, :], inv_covs) * OMEGA[None, :, :], axis=2).T
    q_min = np.min(q_dir, axis=1)
    q_max = np.max(q_dir, axis=1)
    log_ratio = math.log(f_max / f0)
    r_lo = np.sqrt(2.0 * log_ratio / q_max)
    r_hi = np.sqrt(2.0 * log_ratio / q_min) * 1.0001 + 1e-9

    for _ in range(30):
        r_mid = 0.5 * (r_lo + r_hi)
        f_mid = np.exp(-0.5 * (r_mid[:, None] ** 2) * q_dir) @ coef
        mask = f_mid >= f0
        r_lo = np.where(mask, r_mid, r_lo)
        r_hi = np.where(mask, r_hi, r_mid)

    r_star = 0.5 * (r_lo + r_hi)
    rq = (r_star[:, None] ** 2) * q_dir
    cdf_val = chi2_3_cdf_vec(rq)
    integrand = np.sum(cdf_val * (coef[None, :] * (q_dir ** -1.5)), axis=1)
    return float(np.clip(np.sum(OMEGA_W * integrand), 0.0, 1.0))


def score_pit(test_data, arc, L, model_of):
    one, ind, sh = [], [], []
    diag_nu, diag_nu_s, diag_nu_r, diag_scs = [], [], [], []
    for (a, c), fl in sorted(test_data.items()):
        if a != arc:
            continue
        spec = model_of(c)
        if spec is None:
            continue
        cs, cr = spec["cs"], spec["cr"]
        kind = spec["kind"]
        if kind == "student_t":
            diag_nu.append(spec["nu"])
        elif kind == "factorized_gmm":
            diag_nu_s.append(spec["nu_s"])
            diag_nu_r.append(spec["nu_r"])
            diag_scs.append(spec["sc_s"])

        items = [(n, B, e[L]) for n, (B, e) in fl.items() if L in e]
        if kind == "student_t":
            for _, B, e in items:
                C = B * B * cs + cr
                one.append((c, mix.pit_value(float(e @ np.linalg.solve(C, e)), spec)))
            for i in range(len(items)):
                for j in range(i + 1, len(items)):
                    (_, Bi, ei), (_, Bj, ej) = items[i], items[j]
                    d = ei - ej
                    Ci, Cj = Bi * Bi * cs + cr, Bj * Bj * cs + cr
                    ind.append((c, mix.pit_value(float(d @ np.linalg.solve(Ci + Cj, d)), spec)))
                    sh.append((c, mix.pit_value(float(d @ np.linalg.solve(Ci + Cj - 2.0 * Bi * Bj * cs, d)), spec)))
        else:
            gmm_s, gmm_r = spec["gmm_s"], spec["gmm_r"]
            for _, B, e in items:
                w, covs = factorized_9_gmm(cs, cr, gmm_s, gmm_r, B * B, 1.0)
                one.append((c, gmm_hdr_pit(e, w, covs)))
            for i in range(len(items)):
                for j in range(i + 1, len(items)):
                    (_, Bi, ei), (_, Bj, ej) = items[i], items[j]
                    d = ei - ej
                    w_ind, covs_ind = factorized_9_gmm(cs, cr, gmm_s, gmm_r, Bi * Bi + Bj * Bj, 2.0)
                    w_sh, covs_sh = factorized_9_gmm(cs, cr, gmm_s, gmm_r, (Bi - Bj) ** 2, 2.0)
                    ind.append((c, gmm_hdr_pit(d, w_ind, covs_ind)))
                    sh.append((c, gmm_hdr_pit(d, w_sh, covs_sh)))

    diag = {}
    if diag_nu:
        diag["nuMedian"] = round(float(np.median(diag_nu)), 3)
        diag["nuRange"] = [round(float(np.min(diag_nu)), 3), round(float(np.max(diag_nu)), 3)]
    if diag_nu_s:
        diag["nuSMedian"] = round(float(np.median(diag_nu_s)), 3)
        diag["nuSRange"] = [round(float(np.min(diag_nu_s)), 3), round(float(np.max(diag_nu_s)), 3)]
        diag["nuRMedian"] = round(float(np.median(diag_nu_r)), 3)
        diag["nuRRange"] = [round(float(np.min(diag_nu_r)), 3), round(float(np.max(diag_nu_r)), 3)]
        if any(abs(s - 1.0) > 1e-6 for s in diag_scs):
            diag["scSMedian"] = round(float(np.median(diag_scs)), 3)
            diag["scSRange"] = [round(float(np.min(diag_scs)), 3), round(float(np.max(diag_scs)), 3)]
    return one, ind, sh, diag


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
                        prep = mix.prepare_training(data, arc, tr_cuts, L, feats)
                        params = fit_variant_params(variant, prep)
                        cache[c] = eval_params_at_cutoff(params, feats, feats, c, L)
                    return cache[c]

                one, ind, sh, diag = score_pit(data, arc, L, model_of)
                entry = {
                    "oneObject": mix.fractions_pit(one, rng),
                    "pairsIndependent": mix.fractions_pit(ind, rng),
                    "pairsShared": mix.fractions_pit(sh, rng),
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
            prep = mix.prepare_training(src, 24, src_cuts, L, src_f)
            params = fit_variant_params(variant, prep)
            one, ind, sh, diag = score_pit(
                dst, 24, L, lambda c: eval_params_at_cutoff(params, src_f, dst_f, c, L)
            )
            entry = {
                "oneObject": mix.fractions_pit(one, rng),
                "pairsIndependent": mix.fractions_pit(ind, rng),
                "pairsShared": mix.fractions_pit(sh, rng),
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


def _pc_factorized_2d(d, cs, cr, s_coeff, r_coeff, c_th, s_th, nu_s, nu_r, n_gl, hbr=0.010, n=401):
    """2D encounter-plane Pc via (n_gl x n_gl) Gauss-Laguerre quadrature for factorized Student-t."""
    gs = student_t_npt_gmm(nu_s, n_gl)
    gr = student_t_npt_gmm(nu_r, n_gl)
    total = 0.0
    c_th2 = c_th * c_th
    s_th2 = s_th * s_th
    s11, s22, s00 = cs[1, 1], cs[2, 2], cs[0, 0]
    r11, r22, r00 = cr[1, 1], cr[2, 2], cr[0, 0]
    for ws, ks in gs:
        a_s = s_coeff * ks
        for wr, kr in gr:
            a_r = r_coeff * kr
            c11 = a_s * s11 + a_r * r11
            c22 = a_s * s22 + a_r * r22
            c00 = a_s * s00 + a_r * r00
            se = math.sqrt(c_th2 * c11 + s_th2 * c22)
            sz = math.sqrt(c00)
            total += (ws * wr) * mix._pc_gauss_2d(d, se, sz, hbr=hbr, n=n)
    return float(total)


def compute_worked_pc_example(T, feats_T):
    """Worked-example 2D encounter-plane Pc comparison at day 3 (24h fits, HBR=10 m)."""
    L = 3
    cuts = sorted({c for a, c in T if a == 24})
    prep = mix.prepare_training(T, 24, cuts, L, feats_T)

    b_map = {}
    for (_, c), fl in T.items():
        if c not in cuts:
            continue
        for name, (B, e) in fl.items():
            if L in e:
                b_map.setdefault(name, []).append(B)
    b_mean = {k: float(np.mean(v)) for k, v in b_map.items()}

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
        s_ind_c = Ba * Ba + Bb * Bb
        s_sh_c = (Ba - Bb) ** 2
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

                    if sp["kind"] == "student_t":
                        nu = sp["nu"]
                        gmm3 = student_t_npt_gmm(nu, 3)
                        pc_ind_ex = mix._pc_student_t_2d(d_km, se_ind, sz_ind, nu)
                        pc_sh_ex = mix._pc_student_t_2d(d_km, se_sh, sz_sh, nu)
                        pc_ind_g3 = mix._pc_gmm_2d(d_km, se_ind, sz_ind, gmm3)
                        pc_sh_g3 = mix._pc_gmm_2d(d_km, se_sh, sz_sh, gmm3)
                        ang_out[d_key][v] = {
                            "nu": round(nu, 3),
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
                    else:
                        nu_s, nu_r = sp["nu_s"], sp["nu_r"]
                        pc_ind_ex = _pc_factorized_2d(d_km, cs, cr, s_ind_c, 2.0, c_th, s_th, nu_s, nu_r, 16)
                        pc_sh_ex = _pc_factorized_2d(d_km, cs, cr, s_sh_c, 2.0, c_th, s_th, nu_s, nu_r, 16)
                        pc_ind_g9 = _pc_factorized_2d(d_km, cs, cr, s_ind_c, 2.0, c_th, s_th, nu_s, nu_r, 3)
                        pc_sh_g9 = _pc_factorized_2d(d_km, cs, cr, s_sh_c, 2.0, c_th, s_th, nu_s, nu_r, 3)
                        ang_out[d_key][v] = {
                            "nuS": round(nu_s, 3),
                            "nuR": round(nu_r, 3),
                            "scS": round(sp["sc_s"], 3),
                            "gmmS3": [{"weight": round(w, 5), "kScale": round(k, 4)} for w, k in sp["gmm_s"]],
                            "gmmR3": [{"weight": round(w, 5), "kScale": round(k, 4)} for w, k in sp["gmm_r"]],
                            "independent": {
                                "scaleE_km": round(se_ind, 4),
                                "scaleZ_km": round(sz_ind, 4),
                                "Pc_exact_16x16": pc_ind_ex,
                                "Pc_gmm9": pc_ind_g9,
                            },
                            "shared": {
                                "scaleE_km": round(se_sh, 4),
                                "scaleZ_km": round(sz_sh, 4),
                                "Pc_exact_16x16": pc_sh_ex,
                                "Pc_gmm9": pc_sh_g9,
                            },
                        }
            pair_out["crossingAnglesDeg"][str(theta)] = ang_out
        out["pairs"][pair_key] = pair_out
    return out


def run_self_test():
    # (a) gmm_hdr_pit matches chi2_3_cdf when all 9 covs are equal
    C0 = np.array([[0.4, 0.05, -0.02], [0.05, 1.8, 0.04], [-0.02, 0.04, 0.2]])
    g1 = [(0.2, 1.0), (0.5, 1.0), (0.3, 1.0)]
    w_eq, covs_eq = factorized_9_gmm(np.zeros((3, 3)), C0, g1, g1, 0.0, 1.0)
    rng = np.random.default_rng(42)
    for _ in range(10):
        y = rng.normal(size=3) * 0.7
        q = float(y @ np.linalg.solve(C0, y))
        u_hdr = gmm_hdr_pit(y, w_eq, covs_eq)
        u_chi = mix.chi2_3_cdf(q)
        assert abs(u_hdr - u_chi) < 1e-4, f"equal-cov mismatch: {u_hdr} vs {u_chi}"

    # (b) gmm_hdr_pit matches proportional 3-pt Gauss-Laguerre GMM radial PIT when Sigma_s = 0
    nu_r = 4.0
    gmm_r = student_t_npt_gmm(nu_r, 3)
    w_prop, covs_prop = factorized_9_gmm(np.zeros((3, 3)), C0, g1, gmm_r, 0.0, 1.0)
    for _ in range(10):
        y = rng.normal(size=3) * 0.9
        q = float(y @ np.linalg.solve(C0, y))
        u_hdr = gmm_hdr_pit(y, w_prop, covs_prop)
        u_rad = sum(wr * mix.chi2_3_cdf(q / kr) for wr, kr in gmm_r)
        assert abs(u_hdr - u_rad) < 1e-4, f"proportional-cov mismatch: {u_hdr} vs {u_rad}"

    # (c) gmm_hdr_pit matches 200,000-draw Monte Carlo HDR on an anisotropic non-proportional 9-comp GMM
    cs_test = np.array([[0.15, 0.08, 0.0], [0.08, 2.5, 0.0], [0.0, 0.0, 0.0]])
    cr_test = np.array([[0.25, -0.04, 0.02], [-0.04, 0.6, -0.01], [0.02, -0.01, 0.12]])
    gmm_s = student_t_npt_gmm(6.5, 3)
    gmm_r2 = student_t_npt_gmm(3.0, 3)
    w_aniso, covs_aniso = factorized_9_gmm(cs_test, cr_test, gmm_s, gmm_r2, 1.0, 1.0)
    inv_c = np.linalg.inv(covs_aniso)
    _, ld = np.linalg.slogdet(covs_aniso)
    coef = w_aniso * np.exp(-0.5 * ld)

    n_mc = 200000
    comp_idx = rng.choice(9, size=n_mc, p=w_aniso)
    L_mats = np.linalg.cholesky(covs_aniso)
    z_mc = rng.normal(size=(n_mc, 3))
    y_mc = np.einsum("nij,nj->ni", L_mats[comp_idx], z_mc)
    # p_mc proportional to sum_m coef_m * exp(-0.5 * y^T C_m^{-1} y)
    q_mc = np.einsum("ni,mij,nj->nm", y_mc, inv_c, y_mc)
    p_mc = np.exp(-0.5 * q_mc) @ coef
    for scale in (0.5, 1.1, 2.4):
        y_probe = np.array([0.25, 0.9, -0.15]) * scale
        q_p = np.einsum("i,mij,j->m", y_probe, inv_c, y_probe)
        p_probe = float(np.sum(coef * np.exp(-0.5 * q_p)))
        u_mc = float(np.mean(p_mc >= p_probe))
        u_hdr = gmm_hdr_pit(y_probe, w_aniso, covs_aniso)
        assert abs(u_hdr - u_mc) < 0.004, f"aniso HDR vs MC mismatch: {u_hdr} vs {u_mc}"

    # (d) 16x16 Gauss-Laguerre 2-factor continuous Pc matches 24x24 (<1e-5 rel) and 9-comp GMM Pc closely
    c_th, s_th = math.cos(math.radians(45.0)), math.sin(math.radians(45.0))
    pc_16 = _pc_factorized_2d(0.1, cs_test, cr_test, 0.1, 2.0, c_th, s_th, 6.5, 3.0, 16)
    pc_24 = _pc_factorized_2d(0.1, cs_test, cr_test, 0.1, 2.0, c_th, s_th, 6.5, 3.0, 24)
    pc_9 = _pc_factorized_2d(0.1, cs_test, cr_test, 0.1, 2.0, c_th, s_th, 6.5, 3.0, 3)
    assert abs(pc_16 - pc_24) / pc_24 < 5e-5, f"16x16 vs 24x24 Pc mismatch: {pc_16} vs {pc_24}"
    assert abs(pc_16 - pc_9) / pc_16 < 0.05, f"16x16 vs 3x3 Pc mismatch: {pc_16} vs {pc_9}"

    print("evaluate_factorized.py --self-test PASSED")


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

    t0 = time.time()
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
        vt0 = time.time()
        results[v] = eval_variant(v, P, T, feats_P, feats_T)
        print(f"Evaluated {v} in {time.time() - vt0:.2f}s", file=sys.stderr)

    summary = {
        "issue": "DigitalArsenal/spacedatanetwork-stack#1444",
        "parentIssue": "DigitalArsenal/spacedatanetwork-stack#1423",
        "preregistration": "experiments/shared-drag-covariance-1444/MEASURE-NAMED-FIRST-FACTORIZED.txt",
        "measure": {
            "headline": "Exact predictive 50%, 90%, and 99.7% 3D highest-density credible region (HDR / radial PIT) calibration",
            "nominalLevels": list(LEVELS),
            "quadratureDirectionsHemisphere": len(OMEGA),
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
    print(f"Total elapsed: {time.time() - t0:.2f}s", file=sys.stderr)


if __name__ == "__main__":
    main()
