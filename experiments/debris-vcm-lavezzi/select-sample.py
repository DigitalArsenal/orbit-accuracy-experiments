#!/usr/bin/env python3
"""#1446 step 2: deterministic stratified sample of 600 LEO debris objects across 10 spaced UTC days.
Usage: python3 -I select-sample.py <gp-vs-vcm.npz> <daily-states.npz> <satcat.json.gz> <out.json>
"""
import datetime as dt
import gzip
import hashlib
import json
import sys
import numpy as np

BANDS = [
    ("<400", 0.0, 400.0, 40),
    ("400-500", 400.0, 500.0, 50),
    ("500-600", 500.0, 600.0, 70),
    ("600-800", 600.0, 800.0, 200),
    ("800-1000", 800.0, 1000.0, 150),
    ("1000-2000", 1000.0, 2000.0, 90),
]
DAYS = [(dt.date(2022, 11, 28) + dt.timedelta(days=10 * k)).isoformat() for k in range(10)]
E0 = dt.datetime(1970, 1, 1)


def band_of(perigee):
    for name, lo, hi, _ in BANDS:
        if lo <= perigee < hi:
            return name
    return None


def main():
    gp_npz, ds_npz, satcat_gz, out_json = sys.argv[1:5]

    sc = {}
    with gzip.open(satcat_gz) as gz:
        for x in json.load(gz):
            try:
                sc[int(x["NORAD_CAT_ID"])] = (x.get("OBJECT_TYPE") or "NONE", x.get("RCS_SIZE") or "NONE")
            except (KeyError, TypeError, ValueError):
                pass

    with np.load(gp_npz) as z:
        norad = z["norad"]
        t = z["t"]
        age = z["age"]
        rtn = z["rtn"]
        perigee = z["perigee"]
        apogee = z["apogee"]
        sig = z["sig"]

    typ = np.array([sc.get(int(n), ("NONE", "NONE"))[0] for n in norad])
    leo_deb = (typ == "DEBRIS") & (apogee < 2000.0)

    deb_nor = norad[leo_deb]
    deb_per = perigee[leo_deb]
    u_objs, inv = np.unique(deb_nor, return_inverse=True)
    med_per = np.array([float(np.median(deb_per[inv == i])) for i in range(len(u_objs))])

    by_band = {b: [] for b, _, _, _ in BANDS}
    for obj_id, mp in zip(u_objs, med_per):
        b = band_of(mp)
        if b is not None:
            by_band[b].append(int(obj_id))

    band_pop_counts = {b: len(v) for b, v in by_band.items()}
    selected_band = {}
    band_sample_counts = {}
    for b, _, _, quota in BANDS:
        ranked = sorted(by_band[b], key=lambda n: hashlib.sha256(f"1446-step2:{n}".encode()).hexdigest())
        chosen = ranked[:quota]
        band_sample_counts[b] = len(chosen)
        for n in chosen:
            selected_band[n] = b

    target_day_ints = {d: (dt.datetime.fromisoformat(d) - E0).days for d in DAYS}
    int_to_day = {v: k for k, v in target_day_ints.items()}
    row_day_int = (t // 86400).astype(np.int64)
    wanted_mask = leo_deb & np.isin(row_day_int, list(target_day_ints.values()))

    idx = np.flatnonzero(wanted_mask)
    sampled_idx = [int(i) for i in idx if int(norad[i]) in selected_band]

    # Map (norad, t) -> index in daily-states.npz for VCM TEME ECI states
    sampled_norads = set(selected_band.keys())
    with np.load(ds_npz) as d:
        d_nor = d["norad"]
        d_t = d["t"]
        d_eci = d["eci"]
        d_sig = d["sig"]
    vcm_map = {}
    for j in range(len(d_nor)):
        n = int(d_nor[j])
        if n in sampled_norads:
            vcm_map[(n, float(d_t[j]))] = (d_eci[j].tolist(), d_sig[j].tolist())

    tasks = []
    missing_vcm = 0
    for i in sampled_idx:
        n = int(norad[i])
        ti = float(t[i])
        key = (n, ti)
        if key not in vcm_map:
            missing_vcm += 1
            continue
        eci, vsig = vcm_map[key]
        d_str = int_to_day[int(row_day_int[i])]
        tasks.append({
            "norad": n,
            "day": d_str,
            "tUnix": ti,
            "eci": eci,
            "vcmSig": vsig,
            "objBand": selected_band[n],
            "rowPerigee": float(perigee[i]),
            "rowApogee": float(apogee[i]),
            "rcs": sc.get(n, ("NONE", "NONE"))[1],
            "refSgp4AgeDays": float(age[i]),
            "refSgp4RtnKm": [float(x) for x in rtn[i]],
            "refSgp4Err3dKm": float(np.linalg.norm(rtn[i])),
        })

    payload = {
        "seed": "1446-step2",
        "days": DAYS,
        "bandPopCounts": band_pop_counts,
        "bandSampleCounts": band_sample_counts,
        "missingVcm": missing_vcm,
        "tasks": tasks,
    }
    with open(out_json, "w") as f:
        json.dump(payload, f)

    print("bandPopCounts:", band_pop_counts)
    print("bandSampleCounts:", band_sample_counts)
    print("tasks:", len(tasks), "missingVcm:", missing_vcm)


if __name__ == "__main__":
    main()
