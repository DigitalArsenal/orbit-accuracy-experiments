#!/usr/bin/env python3
"""#1446 Step 3: Build strictly causal (< D 00:00 UTC) feature cache for LEO debris in gp-vs-vcm.npz.
Usage: python3 -I step3-build-features.py <gp-vs-vcm.npz> <satcat.json.gz> <gp_history/by-creation dir> <gfz_file> <out.npz>
Reads only CC BY 4.0 GFZ columns (Kp, ap, Ap, F10.7_obs; never SN). Local derived cache only; never commit raw rows.
"""
import datetime as dt
import glob
import gzip
import json
import math
import os
import sys
import time
import numpy as np
from sgp4.api import Satrec, jday

MU = 398600.4418
RE_WGS84 = 6378.137
E0 = dt.datetime(1970, 1, 1)
RCS_MAP = {"NONE": 0, "SMALL": 1, "MEDIUM": 2, "LARGE": 3}


def ts(s):
    s = s.rstrip("Z")
    return (dt.datetime.fromisoformat(s) - E0).total_seconds()


def parse_gfz(path):
    """Read ONLY CC BY 4.0 columns: date, Kp1..Kp8 (7..14), Ap (23), F10.7_obs (25). Never col 24 (SN)."""
    by_ord = {}
    with open(path, encoding="latin1") as f:
        for line in f:
            if not line or line.startswith("#"):
                continue
            p = line.strip().split()
            if len(p) < 26:
                continue
            y, m, d = int(p[0]), int(p[1]), int(p[2])
            if y < 2022 or y > 2023:
                continue
            day_ord = (dt.date(y, m, d) - dt.date(1970, 1, 1)).days
            kp_vals = [float(x) for x in p[7:15]]
            ap = float(p[23])
            f107 = float(p[25])
            if f107 > 0 and ap >= 0:
                kp_max = max(v for v in kp_vals if v >= 0) if any(v >= 0 for v in kp_vals) else 0.0
                by_ord[day_ord] = (f107, ap, kp_max)
    return by_ord


def rtn_diff(r_prev, r_cur, v_cur):
    rp = math.sqrt(r_cur[0] ** 2 + r_cur[1] ** 2 + r_cur[2] ** 2)
    R = (r_cur[0] / rp, r_cur[1] / rp, r_cur[2] / rp)
    nx = r_cur[1] * v_cur[2] - r_cur[2] * v_cur[1]
    ny = r_cur[2] * v_cur[0] - r_cur[0] * v_cur[2]
    nz = r_cur[0] * v_cur[1] - r_cur[1] * v_cur[0]
    nn = math.sqrt(nx * nx + ny * ny + nz * nz)
    N = (nx / nn, ny / nn, nz / nn)
    T = (N[1] * R[2] - N[2] * R[1], N[2] * R[0] - N[0] * R[2], N[0] * R[1] - N[1] * R[0])
    dx = (r_prev[0] - r_cur[0], r_prev[1] - r_cur[1], r_prev[2] - r_cur[2])
    return (
        dx[0] * R[0] + dx[1] * R[1] + dx[2] * R[2],
        dx[0] * T[0] + dx[1] * T[1] + dx[2] * T[2],
        dx[0] * N[0] + dx[1] * N[1] + dx[2] * N[2],
    )


def main():
    t0_wall = time.time()
    npz_path, satcat_path, gp_dir, gfz_path, out_path = sys.argv[1:6]

    with np.load(npz_path) as z:
        norad_all = z["norad"]
        t_all = z["t"]
        age_all = z["age"]
        apogee_all = z["apogee"]
        perigee_all = z["perigee"]

    sc = {}
    with gzip.open(satcat_path) as f:
        for x in json.load(f):
            try:
                sc[int(x["NORAD_CAT_ID"])] = (x.get("OBJECT_TYPE"), x.get("RCS_SIZE") or "NONE")
            except (KeyError, TypeError, ValueError):
                pass

    is_debris = np.array([sc.get(int(n), (None, "NONE"))[0] == "DEBRIS" for n in norad_all], dtype=bool)
    deb_mask = is_debris & (apogee_all < 2000.0)
    deb_idx = np.flatnonzero(deb_mask)
    n_deb = len(deb_idx)
    deb_norad = norad_all[deb_idx]
    deb_t = t_all[deb_idx]
    deb_age = age_all[deb_idx]
    deb_rcs = np.array([RCS_MAP.get(sc.get(int(n), (None, "NONE"))[1], 0) for n in deb_norad], dtype=np.int8)
    deb_set = set(int(n) for n in np.unique(deb_norad))
    print(f"Target LEO debris rows: {n_deb}, unique objects: {len(deb_set)}", file=sys.stderr, flush=True)

    gfz = parse_gfz(gfz_path)
    day_all_deb = (deb_t // 86400).astype(np.int64)
    min_ord = int(day_all_deb.min())
    max_ord = int(day_all_deb.max())

    # Precompute daily causal GFZ summaries (< D 00:00 UTC => day_ord <= D - 1)
    gfz_daily = {}
    for d_ord in range(min_ord, max_ord + 1):
        d1 = d_ord - 1
        f107_d1, ap_d1, _ = gfz[d1]
        f107_3d = float(np.mean([gfz[k][0] for k in range(d_ord - 3, d_ord)]))
        f107_27d = float(np.mean([gfz[k][0] for k in range(d_ord - 27, d_ord)]))
        f107_81d = float(np.mean([gfz[k][0] for k in range(d_ord - 81, d_ord)]))
        ap_3d = float(np.mean([gfz[k][1] for k in range(d_ord - 3, d_ord)]))
        kp_max_3d = float(max(gfz[k][2] for k in range(d_ord - 3, d_ord)))
        gfz_daily[d_ord] = (f107_d1, f107_3d, f107_27d, f107_81d, ap_d1, ap_3d, kp_max_3d)

    # Group deb rows by day_ord
    order = np.argsort(day_all_deb, kind="mergesort")
    sorted_days = day_all_deb[order]
    day_bounds = {}
    uniq_days, starts, counts = np.unique(sorted_days, return_index=True, return_counts=True)
    for d_ord, s, c in zip(uniq_days, starts, counts):
        day_bounds[int(d_ord)] = order[s : s + c]

    # Feature columns (26 float32 features)
    FEAT_NAMES = [
        "age_days",          # 0
        "a_km",              # 1
        "e",                 # 2
        "inc_deg",           # 3
        "hp_km",             # 4
        "ha_km",             # 5
        "bstar",             # 6
        "ndot",              # 7
        "n_rev",             # 8
        "rcs_code",          # 9
        "f107_d1",           # 10
        "f107_3d",           # 11
        "f107_27d",          # 12
        "f107_81d",          # 13
        "ap_d1",             # 14
        "ap_3d",             # 15
        "kp_max_3d",         # 16
        "f107_gp_persist",   # 17
        "ap_gp_persist",     # 18
        "n_sets_14d",        # 19
        "has_prev",          # 20
        "dt_prev_days",      # 21
        "prev_R_km",         # 22
        "prev_T_km",         # 23
        "prev_N_km",         # 24
        "prev_T_rate_km_d",  # 25
        "da_dt_km_d",        # 26
        "bstar_diff",        # 27
    ]
    X = np.zeros((n_deb, len(FEAT_NAMES)), dtype=np.float32)

    files = sorted(glob.glob(f"{gp_dir}/2022/*.json.gz") + glob.glob(f"{gp_dir}/2023/*.json.gz"))
    fi = 0
    # Per object: history list of (epoch_s, satrec, a_km, e, inc, hp, ha, bstar, ndot, n_rev)
    # and cached drift features for current latest
    hist = {}
    drift_cache = {}  # norad -> (cur_epoch, dt_prev, prev_R, prev_T, prev_N, prev_T_rate, da_dt, bstar_diff)

    first_date = dt.date(1970, 1, 1) + dt.timedelta(days=min_ord)
    last_date = dt.date(1970, 1, 1) + dt.timedelta(days=max_ord)
    d = dt.date(2022, 11, 1)
    max_age_diff = 0.0

    while d <= last_date:
        key = d.isoformat()
        updated_norads = set()
        while fi < len(files) and os.path.basename(files[fi])[:10] < key:
            with gzip.open(files[fi]) as gz:
                rows = json.load(gz)
            for x in rows:
                try:
                    n = int(x["NORAD_CAT_ID"])
                    if n not in deb_set:
                        continue
                    ep_s = ts(x["EPOCH"])
                    l1 = x.get("TLE_LINE1")
                    l2 = x.get("TLE_LINE2")
                    if not l1 or not l2:
                        continue
                    n_rev = float(x["MEAN_MOTION"])
                    ecc = float(x["ECCENTRICITY"])
                    inc = float(x["INCLINATION"])
                    bstar = float(x["BSTAR"])
                    ndot = float(x["MEAN_MOTION_DOT"])
                except (KeyError, TypeError, ValueError):
                    continue
                rad_s = n_rev * 2.0 * math.pi / 86400.0
                a_km = (MU / (rad_s * rad_s)) ** (1.0 / 3.0)
                hp_km = a_km * (1.0 - ecc) - RE_WGS84
                ha_km = a_km * (1.0 + ecc) - RE_WGS84
                sat = Satrec.twoline2rv(l1, l2)
                rec = (ep_s, sat, a_km, ecc, inc, hp_km, ha_km, bstar, ndot, n_rev)
                lst = hist.get(n)
                if lst is None:
                    hist[n] = [rec]
                    updated_norads.add(n)
                else:
                    # Match gp-vs-vcm.py: keep latest epoch; retain up to 21d history of distinct epochs
                    if ep_s > lst[-1][0]:
                        lst.append(rec)
                        # Trim older than 25 days before latest
                        cutoff_trim = ep_s - 25.0 * 86400.0
                        while len(lst) > 1 and lst[0][0] < cutoff_trim:
                            lst.pop(0)
                        updated_norads.add(n)
            fi += 1

        # Recompute drift cache only for objects whose latest GP updated before day d
        for n in updated_norads:
            lst = hist[n]
            cur = lst[-1]
            cur_ep = cur[0]
            # Find previous distinct GP (> 0.05 days earlier, within 21 days)
            prev = None
            for rec in reversed(lst[:-1]):
                dt_d = (cur_ep - rec[0]) / 86400.0
                if 0.05 <= dt_d <= 21.0:
                    prev = rec
                    break
            if prev is None:
                drift_cache[n] = (cur_ep, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
            else:
                dt_d = (cur_ep - prev[0]) / 86400.0
                t_dt = E0 + dt.timedelta(seconds=cur_ep)
                jd, fr = jday(t_dt.year, t_dt.month, t_dt.day, t_dt.hour, t_dt.minute, t_dt.second + t_dt.microsecond / 1e6)
                e1, r_cur, v_cur = cur[1].sgp4(jd, fr)
                e2, r_prev, _ = prev[1].sgp4(jd, fr)
                if e1 == 0 and e2 == 0:
                    pR, pT, pN = rtn_diff(r_prev, r_cur, v_cur)
                    if not (math.isfinite(pR) and math.isfinite(pT) and math.isfinite(pN)):
                        pR = pT = pN = 0.0
                    pT_rate = pT / max(dt_d, 0.25)
                    da_dt = (cur[2] - prev[2]) / dt_d
                    dbstar = cur[7] - prev[7]
                    drift_cache[n] = (cur_ep, 1.0, dt_d, pR, pT, pN, pT_rate, da_dt, dbstar)
                else:
                    drift_cache[n] = (cur_ep, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)

        d_ord = (d - dt.date(1970, 1, 1)).days
        if d_ord in day_bounds:
            f107_d1, f107_3d, f107_27d, f107_81d, ap_d1, ap_3d, kp_max_3d = gfz_daily[d_ord]
            idxs = day_bounds[d_ord]
            for j in idxs:
                n = int(deb_norad[j])
                lst = hist[n]
                cur = lst[-1]
                cur_ep = cur[0]
                age_check = (float(deb_t[j]) - cur_ep) / 86400.0
                max_age_diff = max(max_age_diff, abs(age_check - float(deb_age[j])))

                # GP-age persistence weather over [day(cur_ep), d_ord], clamping >= d_ord to d_ord - 1
                gp_ord = int(cur_ep // 86400)
                if gp_ord >= d_ord:
                    f107_p, ap_p = f107_d1, ap_d1
                else:
                    # Causal observation for days < d_ord, D-1 persistence for day d_ord
                    s_f = 0.0
                    s_a = 0.0
                    cnt = 0
                    for k_ord in range(max(gp_ord, d_ord - 30), d_ord + 1):
                        use_ord = k_ord if k_ord < d_ord else (d_ord - 1)
                        fv, av, _ = gfz[use_ord]
                        s_f += fv
                        s_a += av
                        cnt += 1
                    f107_p = s_f / cnt
                    ap_p = s_a / cnt

                n14 = sum(1 for rec in lst if cur_ep - 14.0 * 86400.0 <= rec[0] <= cur_ep)
                _, has_prev, dt_prev, pR, pT, pN, pT_rate, da_dt, dbstar = drift_cache[n]

                X[j, 0] = age_check
                X[j, 1] = cur[2]
                X[j, 2] = cur[3]
                X[j, 3] = cur[4]
                X[j, 4] = cur[5]
                X[j, 5] = cur[6]
                X[j, 6] = cur[7]
                X[j, 7] = cur[8]
                X[j, 8] = cur[9]
                X[j, 9] = float(deb_rcs[j])
                X[j, 10] = f107_d1
                X[j, 11] = f107_3d
                X[j, 12] = f107_27d
                X[j, 13] = f107_81d
                X[j, 14] = ap_d1
                X[j, 15] = ap_3d
                X[j, 16] = kp_max_3d
                X[j, 17] = f107_p
                X[j, 18] = ap_p
                X[j, 19] = float(n14)
                X[j, 20] = has_prev
                X[j, 21] = dt_prev
                X[j, 22] = pR
                X[j, 23] = pT
                X[j, 24] = pN
                X[j, 25] = pT_rate
                X[j, 26] = da_dt
                X[j, 27] = dbstar
        d += dt.timedelta(days=1)

    print(f"Max GP age parity diff vs gp-vs-vcm.npz: {max_age_diff:.3e} days (elapsed {time.time()-t0_wall:.1f}s)", file=sys.stderr, flush=True)
    if max_age_diff > 1e-6:
        raise SystemExit(f"ERROR: age parity mismatch {max_age_diff}")

    np.savez_compressed(
        out_path,
        deb_idx=deb_idx.astype(np.int64),
        feature_names=np.array(FEAT_NAMES),
        X=X,
    )
    print(f"Wrote {out_path} shape={X.shape} in {time.time()-t0_wall:.1f}s", file=sys.stderr)


if __name__ == "__main__":
    main()
