#!/usr/bin/env python3
"""#1446 census & uncertainty aggregates from derived Lavezzi VCM outputs (zero raw VCM/GP rows).
Usage: python3 -I census_uncertainty.py <census-objects.jsonl> <gp-vs-vcm.npz> <satcat.json.gz> <out.json>
"""
import gzip
import json
import sys
import numpy as np


def quantiles(vals):
    if not vals:
        return {"objects": 0}
    a = np.asarray(vals, dtype=float)
    return {
        "objects": int(len(a)),
        "p50": round(float(np.percentile(a, 50)), 4),
        "p95": round(float(np.percentile(a, 95)), 4),
    }


def summarize_group(rows, rcs_map=None):
    if not rows:
        return {"objects": 0, "messages": 0}
    su = [r["sigU"] for r in rows if r.get("sigU") is not None]
    sv = [r["sigV"] for r in rows if r.get("sigV") is not None]
    sw = [r["sigW"] for r in rows if r.get("sigW") is not None]
    s3 = [
        (r["sigU"] ** 2 + r["sigV"] ** 2 + r["sigW"] ** 2) ** 0.5
        for r in rows
        if r.get("sigU") is not None and r.get("sigV") is not None and r.get("sigW") is not None
    ]
    lat = [r["latencyH"] for r in rows if r.get("latencyH") is not None]
    return {
        "objects": int(len(rows)),
        "messages": int(sum(r.get("n", 0) for r in rows)),
        "medianLatencyHours": round(float(np.median(lat)), 3) if lat else None,
        "sigU_km": quantiles(su),
        "sigV_km": quantiles(sv),
        "sigW_km": quantiles(sw),
        "sig3d_km": quantiles(s3),
        "sig3dOver10KmObjects": int(sum(1 for x in s3 if x > 10.0)),
    }


def main():
    census_path, npz_path, satcat_path, out_path = sys.argv[1:5]
    sc = {}
    with gzip.open(satcat_path) as gz:
        for x in json.load(gz):
            try:
                sc[int(x["NORAD_CAT_ID"])] = (x.get("OBJECT_TYPE") or "NONE", x.get("RCS_SIZE") or "NONE")
            except (KeyError, TypeError, ValueError):
                pass

    with open(census_path) as f:
        census = [json.loads(line) for line in f if line.strip()]
    nonempty = [r for r in census if r.get("n", 0) > 0]

    by_class = {}
    for r in nonempty:
        cls, rcs = sc.get(int(r["norad"]), ("NONE", "NONE"))
        by_class.setdefault(cls, []).append((r, rcs))

    classes_out = {}
    for cls in sorted(by_class.keys()):
        all_rows = [r for r, _ in by_class[cls]]
        leo_rows = [r for r, _ in by_class[cls] if r.get("apogee") is not None and r["apogee"] < 2000]
        classes_out[cls] = {
            "all": summarize_group(all_rows),
            "leo": summarize_group(leo_rows),
        }

    deb_leo = [(r, rcs) for r, rcs in by_class.get("DEBRIS", []) if r.get("apogee") is not None and r["apogee"] < 2000]
    perigee_bands = {
        "<400": (0, 400),
        "400-500": (400, 500),
        "500-600": (500, 600),
        "600-800": (600, 800),
        "800-1000": (800, 1000),
        "1000-2000": (1000, 2000),
    }
    deb_by_perigee = {
        b: summarize_group([r for r, _ in deb_leo if r.get("perigee") is not None and lo <= r["perigee"] < hi])
        for b, (lo, hi) in perigee_bands.items()
    }
    deb_by_rcs = {
        size: summarize_group([r for r, rcs in deb_leo if rcs == size])
        for size in ("SMALL", "MEDIUM", "LARGE", "NONE")
    }

    with np.load(npz_path) as z:
        norad = z["norad"]
        apogee = z["apogee"]
        rtn = z["rtn"]
        sig = z["sig"]

    typ = np.array([sc.get(int(n), ("NONE", "NONE"))[0] for n in norad])
    e3 = np.linalg.norm(rtn, axis=1)
    sig3 = np.linalg.norm(sig, axis=1)

    ratio_out = {}
    for label, mask in (
        ("leoDebris", (typ == "DEBRIS") & (apogee < 2000)),
        ("leoPayload", (typ == "PAYLOAD") & (apogee < 2000)),
        ("leoRocketBody", (typ == "ROCKET BODY") & (apogee < 2000)),
    ):
        valid = mask & (sig3 > 0)
        ratio = e3[valid] / sig3[valid]
        ratio_out[label] = {
            "nValid": int(valid.sum()),
            "nZeroSigma": int((mask & (sig3 == 0)).sum()),
            "medianErrorToSigma3d": round(float(np.median(ratio)), 3) if valid.sum() else None,
            "p95ErrorToSigma3d": round(float(np.percentile(ratio, 95)), 3) if valid.sum() else None,
        }

    out = {
        "dataset": "doi:10.5281/zenodo.13892132",
        "census": {
            "vcmFilesWithMessages": int(len(nonempty)),
            "totalMessages": int(sum(r["n"] for r in nonempty)),
            "covMatrixLines": int(sum(r.get("covLines", 0) for r in nonempty)),
            "velSigmaAllZeroMessages": int(sum(r.get("velSigmaAllZero", 0) for r in nonempty)),
            "firstEpochUtc": min(r["first"] for r in nonempty),
            "lastEpochUtc": max(r["last"] for r in nonempty),
        },
        "byClass": classes_out,
        "leoDebrisByPerigee": deb_by_perigee,
        "leoDebrisByRcs": deb_by_rcs,
        "gpErrorToVcmSigma3d": ratio_out,
    }
    with open(out_path, "w") as f:
        json.dump(out, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main()
