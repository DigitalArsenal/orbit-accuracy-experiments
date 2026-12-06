#!/usr/bin/env python3
"""#1446 Step 2: Aggregate SGP4 vs SGP4-XP vs SDN-AP against Lavezzi VCM truth.
Usage: python3 -I aggregate-step2.py <step2-xp-ap-rows.jsonl> <step2-sample-tasks.json> <out.json>
"""
import json
import sys
import numpy as np

CHI2_3_95 = 7.814727903251178
BAND_NAMES = ("<400", "400-500", "500-600", "600-800", "800-1000", "1000-2000")
AGE_BINS = [("0-1", -1.0, 1.0), ("1-2", 1.0, 2.0), ("2-3", 2.0, 3.0), ("3-7", 3.0, 7.0), (">7", 7.0, 1e9)]


def bootstrap_ci(vals, norads, stat_fn, seed=1446, draws=1000):
    rng = np.random.default_rng(seed)
    objs, inv = np.unique(norads, return_inverse=True)
    groups = [np.flatnonzero(inv == i) for i in range(len(objs))]
    est = float(stat_fn(vals))
    bs = []
    n_obj = len(objs)
    for _ in range(draws):
        pick = rng.integers(0, n_obj, n_obj)
        idx = np.concatenate([groups[i] for i in pick])
        bs.append(float(stat_fn(vals[idx])))
    lo, hi = np.percentile(bs, [2.5, 97.5])
    return est, float(lo), float(hi)


def arm_stats(rows, arm_err_key, arm_rtn_key, seed=1446):
    if len(rows) < 10:
        return {"n": len(rows), "objects": len({r["norad"] for r in rows})}
    e3 = np.array([r[arm_err_key] for r in rows], dtype=float)
    rtn = np.array([r[arm_rtn_key] for r in rows], dtype=float)
    nor = np.array([r["norad"] for r in rows], dtype=np.int64)
    med, lo, hi = bootstrap_ci(e3, nor, np.median, seed=seed)
    return {
        "n": int(len(rows)),
        "objects": int(len(np.unique(nor))),
        "median3dKm": round(med, 3),
        "median95": [round(lo, 3), round(hi, 3)],
        "p95_3dKm": round(float(np.percentile(e3, 95)), 2),
        "medAbsRadialKm": round(float(np.median(np.abs(rtn[:, 0]))), 3),
        "medAbsAlongKm": round(float(np.median(np.abs(rtn[:, 1]))), 3),
        "medAbsCrossKm": round(float(np.median(np.abs(rtn[:, 2]))), 3),
    }


def ratio_stats(rows, num_key, den_key, seed=1446):
    if len(rows) < 10:
        return {"n": len(rows)}
    num = np.array([r[num_key] for r in rows], dtype=float)
    den = np.array([r[den_key] for r in rows], dtype=float)
    valid = den > 0
    num, den = num[valid], den[valid]
    nor = np.array([r["norad"] for r, v in zip(rows, valid) if v], dtype=np.int64)
    ratio = num / den
    med, lo, hi = bootstrap_ci(ratio, nor, np.median, seed=seed)
    win = float(np.mean(num < den))
    return {
        "n": int(len(ratio)),
        "objects": int(len(np.unique(nor))),
        "medianPairRatio": round(med, 4),
        "medianPairRatio95": [round(lo, 4), round(hi, 4)],
        "fracCloser": round(win, 4),
    }


def weighted_median(vals, weights):
    order = np.argsort(vals)
    v = vals[order]
    w = weights[order]
    cum = np.cumsum(w) / np.sum(w)
    idx = np.searchsorted(cum, 0.5)
    return float(v[min(idx, len(v) - 1)])


def post_stratified_medians(rows, pop_counts, seed=1446):
    # Weight each sampled row in band b by N_b / n_b_rows so perigee-band shares match the full 9,169-object population.
    band_n = {b: sum(1 for r in rows if r["objBand"] == b) for b in BAND_NAMES}
    w = np.array([pop_counts[r["objBand"]] / max(1, band_n[r["objBand"]]) for r in rows], dtype=float)
    nor = np.array([r["norad"] for r in rows], dtype=np.int64)
    bands = np.array([r["objBand"] for r in rows])
    rng = np.random.default_rng(seed)

    # Stratified object-cluster bootstrap (resample objects within each perigee band)
    band_obj_groups = {}
    for b in BAND_NAMES:
        b_idx = np.flatnonzero(bands == b)
        b_nor = nor[b_idx]
        u, inv = np.unique(b_nor, return_inverse=True)
        band_obj_groups[b] = [b_idx[inv == i] for i in range(len(u))]

    out = {}
    for label, key in [("sgp4", "sgp4Err3dKm"), ("sgp4xp", "xpErr3dKm"), ("sdnap", "apErr3dKm")]:
        arr = np.array([r[key] for r in rows], dtype=float)
        est = weighted_median(arr, w)
        bs = []
        for _ in range(1000):
            picked_idx = []
            for b in BAND_NAMES:
                groups = band_obj_groups[b]
                if not groups:
                    continue
                pick = rng.integers(0, len(groups), len(groups))
                picked_idx.append(np.concatenate([groups[i] for i in pick]))
            idx = np.concatenate(picked_idx)
            bs.append(weighted_median(arr[idx], w[idx]))
        lo, hi = np.percentile(bs, [2.5, 97.5])
        out[label] = {"weightedMedian3dKm": round(est, 3), "weightedMedian95": [round(float(lo), 3), round(float(hi), 3)]}
    return out


def cov_stats(rows, seed=1446):
    ap_ok = [r for r in rows if r.get("apOk")]
    usable = [r for r in ap_ok if r.get("apD2") is not None and np.isfinite(r["apD2"])]
    non_pd = len(ap_ok) - len(usable)
    if len(usable) < 10:
        return {"n": len(usable), "nonPd": non_pd}
    d2 = np.array([r["apD2"] for r in usable], dtype=float)
    sig = np.array([r["apSig3dKm"] for r in usable], dtype=float)
    nor = np.array([r["norad"] for r in usable], dtype=np.int64)
    m_est, m_lo, m_hi = bootstrap_ci(d2 / 3.0, nor, np.mean, seed=seed)
    c_est, c_lo, c_hi = bootstrap_ci((d2 <= CHI2_3_95).astype(float), nor, np.mean, seed=seed)
    return {
        "n": int(len(usable)),
        "objects": int(len(np.unique(nor))),
        "nonPd": int(non_pd),
        "meanD2Over3": round(m_est, 4),
        "meanD2Over3_95": [round(m_lo, 4), round(m_hi, 4)],
        "coverage95": round(c_est, 4),
        "coverage95_95": [round(c_lo, 4), round(c_hi, 4)],
        "medianD2": round(float(np.median(d2)), 4),
        "medianSigma3dKm": round(float(np.median(sig)), 3),
    }


def three_arm_block(rows):
    return {
        "sgp4": arm_stats(rows, "sgp4Err3dKm", "sgp4RtnKm"),
        "sgp4xp": arm_stats(rows, "xpErr3dKm", "xpRtnKm"),
        "sdnap": arm_stats(rows, "apErr3dKm", "apRtnKm"),
        "ratios": {
            "xpOverSgp4": ratio_stats(rows, "xpErr3dKm", "sgp4Err3dKm"),
            "apOverSgp4": ratio_stats(rows, "apErr3dKm", "sgp4Err3dKm"),
            "apOverXp": ratio_stats(rows, "apErr3dKm", "xpErr3dKm"),
        },
    }


def main():
    rows_path, tasks_path, out_path = sys.argv[1:4]
    with open(tasks_path) as f:
        meta = json.load(f)
    with open(rows_path) as f:
        rows = [json.loads(line) for line in f if line.strip()]

    sgp4_ok = [r for r in rows if r.get("sgp4Ok")]
    common = [r for r in sgp4_ok if r.get("xpOk") and r.get("apOk")]

    # Fallback rows (if XP or AP refused, substitute SGP4)
    fallback_rows = []
    for r in sgp4_ok:
        fb = dict(r)
        if not fb.get("xpOk"):
            fb["xpErr3dKm"] = fb["sgp4Err3dKm"]
            fb["xpRtnKm"] = fb["sgp4RtnKm"]
        if not fb.get("apOk"):
            fb["apErr3dKm"] = fb["sgp4Err3dKm"]
            fb["apRtnKm"] = fb["sgp4RtnKm"]
        fallback_rows.append(fb)

    parity = np.array([r["sgp4ParityKm"] for r in sgp4_ok], dtype=float)
    d5_count = sum(1 for r in sgp4_ok if r.get("armUsed") == "D5")
    b3_count = sum(1 for r in sgp4_ok if r.get("armUsed") == "B3")

    out = {
        "issue": "DigitalArsenal/spacedatanetwork-stack#1446",
        "step": "step2-xp-ap-vs-vcm",
        "module": "propagator/sdn-ap@0.7.11",
        "seed": meta["seed"],
        "days": meta["days"],
        "bandPopCounts": meta["bandPopCounts"],
        "bandSampleCounts": meta["bandSampleCounts"],
        "counts": {
            "totalTasks": len(meta["tasks"]),
            "evaluatedRows": len(rows),
            "sgp4Ok": len(sgp4_ok),
            "xpOk": sum(1 for r in sgp4_ok if r.get("xpOk")),
            "xpRefused": sum(1 for r in sgp4_ok if not r.get("xpOk")),
            "apOk": sum(1 for r in sgp4_ok if r.get("apOk")),
            "apRefused": sum(1 for r in sgp4_ok if not r.get("apOk")),
            "commonPaired": len(common),
            "commonObjects": len({r["norad"] for r in common}),
            "pseudoEphemerisD5": d5_count,
            "pseudoEphemerisB3": b3_count,
        },
        "sgp4ParityVsNpzKm": {
            "median": round(float(np.median(parity)), 6),
            "p95": round(float(np.percentile(parity, 95)), 6),
            "max": round(float(np.max(parity)), 6),
        },
        "commonPaired": three_arm_block(common),
        "postStratifiedWeighted": post_stratified_medians(common, meta["bandPopCounts"]),
        "fullSampleWithSgp4Fallback": three_arm_block(fallback_rows),
        "byPerigeeBand": {
            b: three_arm_block([r for r in common if b == ("<400" if r["rowPerigee"] < 400 else "400-500" if r["rowPerigee"] < 500 else "500-600" if r["rowPerigee"] < 600 else "600-800" if r["rowPerigee"] < 800 else "800-1000" if r["rowPerigee"] < 1000 else "1000-2000")])
            for b in BAND_NAMES
        },
        "byAge": {
            name: three_arm_block([r for r in common if lo <= r["ageDays"] < hi])
            for name, lo, hi in AGE_BINS
        },
        "byRcs": {
            rcs: three_arm_block([r for r in common if r["rcs"] == rcs])
            for rcs in ("SMALL", "MEDIUM", "LARGE")
        },
        "sdnapCovarianceRealism": {
            "overall": cov_stats(common),
            "byPerigeeBand": {
                b: cov_stats([r for r in common if b == ("<400" if r["rowPerigee"] < 400 else "400-500" if r["rowPerigee"] < 500 else "500-600" if r["rowPerigee"] < 600 else "600-800" if r["rowPerigee"] < 800 else "800-1000" if r["rowPerigee"] < 1000 else "1000-2000")])
                for b in BAND_NAMES
            },
            "byAge": {
                name: cov_stats([r for r in common if lo <= r["ageDays"] < hi])
                for name, lo, hi in AGE_BINS
            },
        },
    }

    with open(out_path, "w") as f:
        json.dump(out, f, indent=1)
    print(json.dumps({k: out[k] for k in ("counts", "sgp4ParityVsNpzKm", "commonPaired", "postStratifiedWeighted", "fullSampleWithSgp4Fallback", "sdnapCovarianceRealism")}, indent=1))


if __name__ == "__main__":
    main()
