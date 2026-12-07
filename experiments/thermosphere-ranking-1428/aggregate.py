#!/usr/bin/env python3
"""Aggregate Stage 1 (#1428 / #1423) measured-density and strong-drag orbit benchmarks.

Reads private density-bench-1423 aggregates (results.json, results-slices.json) and
private orbit-test variant JSONL files alongside stored numerical rows, and emits ONLY
aggregate statistics, bootstrap confidence intervals, effective sample sizes, and
provenance hashes (zero raw GP/OMM/VCM rows, zero per-window tables, zero licensed code).

Usage:
  python3 -I aggregate.py --bench-dir <dir> --out <summary.json> [--store <stored-dir>]
"""
import argparse
import collections
import datetime as dt
import glob
import hashlib
import json
import math
import os
import random
import statistics
import sys


SATS_DENSITY = ["Swarm A", "Swarm B", "Swarm C", "GRACE-FO 1"]
MODELS_DENSITY = [
    "NRLMSISE-00",
    "NRLMSIS 2.0",
    "NRLMSIS 2.1",
    "DTM2020 operational",
    "DTM2020 research",
    "JB2008",
]


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def block_id(day_str, block_days):
    return dt.date.fromisoformat(day_str).toordinal() // block_days


def pct_percentile(sorted_vals, pct):
    if not sorted_vals:
        return None
    idx = min(len(sorted_vals) - 1, max(0, int(pct * len(sorted_vals))))
    return sorted_vals[idx]


def cluster_boot_median_ratio_pct(pairs, block_days, draws=2000, seed=1428):
    """pairs: list of (day_str, cand_val, base_val). Returns (pct_change, lo_pct, hi_pct, n_blocks)."""
    by_blk = {}
    for day, c, b in pairs:
        by_blk.setdefault(block_id(day, block_days), []).append((c, b))
    clusters = list(by_blk.values())
    med_c = statistics.median(c for _, c, _ in pairs)
    med_b = statistics.median(b for _, _, b in pairs)
    est = (med_c / med_b - 1.0) * 100.0
    rng = random.Random(seed)
    boots = []
    n_c = len(clusters)
    for _ in range(draws):
        sample = [item for cl in (clusters[rng.randrange(n_c)] for _ in range(n_c)) for item in cl]
        mc = statistics.median(x[0] for x in sample)
        mb = statistics.median(x[1] for x in sample)
        boots.append((mc / mb - 1.0) * 100.0)
    boots.sort()
    return {
        "pctChange": round(est, 2),
        "ci95LowPct": round(boots[int(0.025 * draws)], 2),
        "ci95HighPct": round(boots[int(0.975 * draws) - 1], 2),
        "blockDays": block_days,
        "effectiveBlocks": len(clusters),
    }


def cluster_boot_geomean_ratio(pairs, block_days, draws=2000, seed=1428):
    """pairs: list of (day_str, base_e, cand_e). Returns geometric mean cand/base with CI."""
    by_blk = {}
    lrs = []
    for day, base_e, cand_e in pairs:
        if base_e > 0 and cand_e > 0:
            lr = math.log(cand_e / base_e)
            lrs.append(lr)
            by_blk.setdefault(block_id(day, block_days), []).append(lr)
    clusters = list(by_blk.values())
    est = math.exp(sum(lrs) / len(lrs))
    rng = random.Random(seed)
    n_c = len(clusters)
    boots = []
    for _ in range(draws):
        sample = [lr for cl in (clusters[rng.randrange(n_c)] for _ in range(n_c)) for lr in cl]
        boots.append(math.exp(sum(sample) / len(sample)))
    boots.sort()
    return {
        "ratio": round(est, 4),
        "ci95Low": round(boots[int(0.025 * draws)], 4),
        "ci95High": round(boots[int(0.975 * draws) - 1], 4),
        "blockDays": block_days,
        "effectiveBlocks": len(clusters),
    }


def load_density(bench_dir):
    res_path = os.path.join(bench_dir, "results.json")
    slices_path = os.path.join(bench_dir, "results-slices.json")
    with open(res_path) as f:
        r = json.load(f)
    slices = None
    if os.path.exists(slices_path):
        with open(slices_path) as f:
            slices = json.load(f)

    # Observed summary
    obs_table = {}
    for sat in SATS_DENSITY:
        obs_table[sat] = {}
        for m in MODELS_DENSITY:
            obs_table[sat][m] = {}
            for regime in ["all", "quiet (daily Ap < 15)", "active (daily Ap >= 15)"]:
                d = r["observed"][sat][m][regime]
                obs_table[sat][m][regime] = {
                    "n": d["n"],
                    "meanRatio": round(d["mean_ratio"], 4),
                    "sdRatioPct": round(d["sd_ratio_pct"], 2),
                    "medianRatio": round(d["median_ratio"], 4),
                    "meanLn": round(d["mean_ln"], 4),
                    "sdLn": round(d["sd_ln"], 4),
                    "robustSdLn": round(d["robust_sd_ln"], 4),
                }

    # Forecast summary & paired comparison vs NRLMSISE-00 frozen
    def collect_fc(mode, model, span):
        out = {}
        for sat in SATS_DENSITY:
            for day, cum, arc in r["forecast"][mode][sat][model][span]["rows"]:
                if arc is not None:
                    out[(day, sat)] = abs(cum - arc)
        return out

    fc_summary = {}
    fc_paired = {}
    spans = ["days 1-1", "days 1-3", "days 1-5"]
    for mode in ["frozen", "issued"]:
        fc_summary[mode] = {}
        fc_paired[mode] = {}
        for m in MODELS_DENSITY:
            fc_summary[mode][m] = {}
            fc_paired[mode][m] = {}
            for sp in spans:
                cand_map = collect_fc(mode, m, sp)
                base_map = collect_fc("frozen", "NRLMSISE-00", sp)
                vals = sorted(cand_map.values())
                fc_summary[mode][m][sp] = {
                    "n": len(vals),
                    "medianAbsRelPct": round(statistics.median(vals) * 100.0, 2),
                    "p95AbsRelPct": round(pct_percentile(vals, 0.95) * 100.0, 2),
                }
                if mode == "frozen" and m == "NRLMSISE-00":
                    continue
                keys = sorted(set(cand_map) & set(base_map))
                pairs = [(k[0], cand_map[k], base_map[k]) for k in keys]
                wins = sum(1 for _, c, b in pairs if c < b)
                fc_paired[mode][m][sp] = {
                    "n": len(pairs),
                    "winRatePct": round(100.0 * wins / len(pairs), 1),
                    "block8d": cluster_boot_median_ratio_pct(pairs, 8),
                    "cutoff1d": cluster_boot_median_ratio_pct(pairs, 1),
                }

    pooled_slices = {}
    if slices:
        for m, sl_dict in slices["pooled"].items():
            pooled_slices[m] = {}
            for sl, d in sl_dict.items():
                if d:
                    pooled_slices[m][sl] = {
                        "n": d["n"],
                        "meanRatio": round(d["mean_ratio"], 4),
                        "sdRatioPct": round(d["sd_ratio_pct"], 2),
                        "medianRatio": round(d["median_ratio"], 4),
                        "sdLn": round(d["sd_ln"], 4),
                        "robustSdLn": round(d["robust_sd_ln"], 4),
                    }

    return {
        "inputHashes": {
            "results.json": sha256_file(res_path),
            **({"results-slices.json": sha256_file(slices_path)} if slices else {}),
        },
        "drivers": r["drivers"],
        "clsIssuedFiles": r.get("cls_issued_files"),
        "period": r["period"],
        "altitudeKmP5P95": r["altitude_km"],
        "observed": obs_table,
        "pooledSlices": pooled_slices,
        "forecastAbsRelError": fc_summary,
        "forecastPairedVsNrlmsise00Frozen": fc_paired,
        "nrlmsis21Note": (
            "In pymsis 0.13.0 at 417-511 km, NRLMSIS 2.1 total mass density is identical to NRLMSIS 2.0 "
            "(NRLMSIS 2.1 updated nitric oxide NO only; total mass density is unchanged)."
        ),
    }


def load_orbit_rows(path_spec, stored_dir, groups_filter=None, pass_filter=None):
    rows = {}
    if path_spec == "stored":
        files = sorted(glob.glob(os.path.join(stored_dir, "rows-truth-*.jsonl")))
    else:
        files = sorted(glob.glob(os.path.join(path_spec, "rows-variant-*.jsonl")))
    for f in files:
        with open(f) as fh:
            for line in fh:
                try:
                    r = json.loads(line)
                except ValueError:
                    continue
                if groups_filter and r.get("group") not in groups_filter:
                    continue
                if pass_filter and r.get("pass", "first") != pass_filter:
                    continue
                k = (r["key"], r["arcH"])
                if path_spec != "stored" or k not in rows or (rows[k].get("error") and not r.get("error")):
                    rows[k] = r
    ok_rows = {k: r for k, r in rows.items() if r.get("arms", {}).get("FFMq", {}).get("ok")}
    shas = sorted({r.get("env", {}).get("ffm", {}).get("ffm", {}).get("sha256", "")[:16] for r in ok_rows.values()})
    return ok_rows, len(files), len(rows), shas


def drag_val(q):
    for p in q.get("parameters", []):
        if (p.get("kind") or p.get("KIND")) == "DRAG_AREA_OVER_MASS":
            return p.get("value", p.get("VALUE"))
    return None


def compare_orbit_pair(base_rows, cand_rows, split_fn=None):
    keys = sorted(set(base_rows) & set(cand_rows))
    arcs = sorted({k[1] for k in keys})
    out = {"totalPairs": len(keys), "cutoffDays": len({base_rows[k]["cutoff"][:10] for k in keys}), "byArc": {}}
    parts = [("all", lambda k: True)]
    if split_fn:
        parts.extend(split_fn())

    for arc in arcs:
        # Block length >= fit_span + max_lead (7 d) per 2026-11-30 claims rule
        block_days = (arc // 24) + 7
        out["byArc"][str(arc)] = {}
        for part_name, pred in parts:
            part_keys = [k for k in keys if k[1] == arc and pred(k)]
            if not part_keys:
                continue
            by_day = {}
            for d in ["1", "2", "3", "5", "7"]:
                ps = []
                for k in part_keys:
                    bd = base_rows[k]["arms"]["FFMq"]["days"]
                    cd = cand_rows[k]["arms"]["FFMq"]["days"]
                    if d in bd and d in cd and bd[d]["e"] > 0 and cd[d]["e"] > 0:
                        ps.append((base_rows[k]["cutoff"][:10], bd[d]["e"], cd[d]["e"]))
                if not ps:
                    continue
                wins = sum(1 for _, b, c in ps if c < b)
                by_day[f"day{d}"] = {
                    "n": len(ps),
                    "medianBaseKm": round(statistics.median(b for _, b, _ in ps), 4),
                    "medianCandKm": round(statistics.median(c for _, _, c in ps), 4),
                    "candBetterPct": round(100.0 * wins / len(ps), 1),
                    "block": cluster_boot_geomean_ratio(ps, block_days),
                    "cutoff1d": cluster_boot_geomean_ratio(ps, 1),
                }
            # Per-satellite breakdown (days 1, 3, 5, 7 + drag ratio)
            per_sat = {}
            if part_name == "all":
                sats = sorted({base_rows[k].get("satellite") or base_rows[k].get("name") for k in part_keys})
                for sat in sats:
                    sk = [k for k in part_keys if (base_rows[k].get("satellite") or base_rows[k].get("name")) == sat]
                    s_entry = {"n": len(sk), "ratios": {}}
                    for d in ["1", "3", "5", "7"]:
                        lrs = [
                            math.log(cand_rows[k]["arms"]["FFMq"]["days"][d]["e"] / base_rows[k]["arms"]["FFMq"]["days"][d]["e"])
                            for k in sk
                            if d in base_rows[k]["arms"]["FFMq"]["days"]
                            and d in cand_rows[k]["arms"]["FFMq"]["days"]
                            and base_rows[k]["arms"]["FFMq"]["days"][d]["e"] > 0
                            and cand_rows[k]["arms"]["FFMq"]["days"][d]["e"] > 0
                        ]
                        if lrs:
                            s_entry["ratios"][f"day{d}"] = round(math.exp(sum(lrs) / len(lrs)), 3)
                    drs = [
                        drag_val(cand_rows[k]["arms"]["FFMq"]) / drag_val(base_rows[k]["arms"]["FFMq"])
                        for k in sk
                        if drag_val(base_rows[k]["arms"]["FFMq"]) and drag_val(cand_rows[k]["arms"]["FFMq"])
                    ]
                    if drs:
                        s_entry["medianDragRatio"] = round(statistics.median(drs), 3)
                    per_sat[sat] = s_entry
            out["byArc"][str(arc)][part_name] = {
                "pairs": len(part_keys),
                "days": by_day,
                **({"perSatellite": per_sat} if per_sat else {}),
            }
    return out


def ap_day_before_split(ap_map):
    return [
        ("quiet_apDayBefore_lt_16", lambda k: ap_map.get(k) is not None and ap_map[k] < 16),
        ("active_apDayBefore_ge_16", lambda k: ap_map.get(k) is not None and ap_map[k] >= 16),
    ]


def build_orbit_summary(bench_dir, stored_dir):
    orbit_dir = os.path.join(bench_dir, "orbit-test")
    stored_P_first, _, _, sha_P = load_orbit_rows("stored", stored_dir, groups_filter={"P"}, pass_filter="first")
    stored_P_all, _, _, _ = load_orbit_rows("stored", stored_dir, groups_filter={"P"})
    stored_T, _, _, sha_T = load_orbit_rows("stored", stored_dir, groups_filter={"T"})

    arm_dirs = {
        "dtm2020-P": ("P", "first"),
        "dtm2020-P-kp": ("P", None),
        "msis-aphold-P": ("P", "first"),
        "msis-aphold3-P": ("P", "first"),
        "dtm2020-T": ("T", "first"),
        "dtm2020-T-daily": ("T", "first"),
        "msis-aphold3-T": ("T", "first"),
    }
    loaded = {}
    inventory = {
        "stored-P-first": {"count": len(stored_P_first), "ffmSha16": sha_P},
        "stored-P-all": {"count": len(stored_P_all), "ffmSha16": sha_P},
        "stored-T": {"count": len(stored_T), "ffmSha16": sha_T},
    }
    for name, (grp, pf) in arm_dirs.items():
        p = os.path.join(orbit_dir, name)
        if not os.path.isdir(p):
            continue
        ok_rows, n_files, n_total, shas = load_orbit_rows(p, stored_dir, groups_filter={grp}, pass_filter=pf)
        if not ok_rows:
            continue
        loaded[name] = ok_rows
        if grp == "P":
            passes = dict(collections.Counter(stored_P_all.get(k, {}).get("pass", "first") for k in ok_rows))
        else:
            passes = dict(collections.Counter(r.get("pass", "first") for r in ok_rows.values()))
        inventory[name] = {"files": n_files, "totalRows": n_total, "okRows": len(ok_rows), "passes": passes, "ffmSha16": shas}

    ap_map = {}
    for d in loaded.values():
        for k, r in d.items():
            if r.get("apDayBefore") is not None:
                ap_map[k] = r["apDayBefore"]
    ap_split = lambda: ap_day_before_split(ap_map)

    comparisons = {}
    # 2026 Group P first-pass comparisons (510 arcs)
    for name in ["dtm2020-P", "msis-aphold-P", "msis-aphold3-P"]:
        if name in loaded:
            comparisons[f"{name}_vs_stored_P_first"] = compare_orbit_pair(stored_P_first, loaded[name], ap_split)
    if "dtm2020-P-kp" in loaded:
        kp_first = {k: r for k, r in loaded["dtm2020-P-kp"].items() if stored_P_all.get(k, {}).get("pass", "first") == "first"}
        comparisons["dtm2020-P-kp_first_vs_stored_P_first"] = compare_orbit_pair(stored_P_first, kp_first, ap_split)
        if len(loaded["dtm2020-P-kp"]) > len(kp_first):
            comparisons["dtm2020-P-kp_all_vs_stored_P_all"] = compare_orbit_pair(stored_P_all, loaded["dtm2020-P-kp"], ap_split)
            kp_second = {k: r for k, r in loaded["dtm2020-P-kp"].items() if stored_P_all.get(k, {}).get("pass", "first") == "second"}
            stored_P_second = {k: r for k, r in stored_P_all.items() if r.get("pass", "first") == "second"}
            comparisons["dtm2020-P-kp_second_vs_stored_P_second"] = compare_orbit_pair(stored_P_second, kp_second)
        if "msis-aphold-P" in loaded:
            comparisons["dtm2020-P-kp_first_vs_msis-aphold-P"] = compare_orbit_pair(loaded["msis-aphold-P"], kp_first)
        if "msis-aphold3-P" in loaded:
            comparisons["dtm2020-P-kp_first_vs_msis-aphold3-P"] = compare_orbit_pair(loaded["msis-aphold3-P"], kp_first)

    # 2025 Group T comparisons (944 arcs)
    for name in ["dtm2020-T", "dtm2020-T-daily", "msis-aphold3-T"]:
        if name in loaded:
            comparisons[f"{name}_vs_stored_T"] = compare_orbit_pair(stored_T, loaded[name], ap_split)
    if "dtm2020-T" in loaded and "msis-aphold3-T" in loaded:
        comparisons["dtm2020-T_vs_msis-aphold3-T"] = compare_orbit_pair(loaded["msis-aphold3-T"], loaded["dtm2020-T"], ap_split)
    if "dtm2020-T-daily" in loaded and "dtm2020-T" in loaded:
        comparisons["dtm2020-T_vs_dtm2020-T-daily"] = compare_orbit_pair(loaded["dtm2020-T-daily"], loaded["dtm2020-T"], ap_split)

    return {
        "inventory": inventory,
        "comparisons": comparisons,
        "orbitCoverageNotes": {
            "NRLMSIS_2_1": "Not run in FFM orbits: no NRLMSIS 2.1 C++ implementation exists in space-data-network-modules or space-data-network-closed-modules yet, and in the 2026 density benchmark pymsis total mass density at 417-511 km matches NRLMSIS 2.0 identically and shows only -1.1% to -2.5% vs NRLMSISE-00.",
            "JB2008": "Not run in FFM orbits: although FFM 2.2.0 contains JB2008 C++ support, no archived daily causal SET SOLFSMY/DTCFILE forecast stream exists for the 2025-2026 headline-loop cutoffs, and JB2008 showed no day 1-3 density forecast gain (+6.4% day 1, +1.1% days 1-3) over NRLMSISE-00.",
        },
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bench-dir", default=os.environ.get("DENSITY_BENCH_DIR", ""))
    ap.add_argument("--store", default=os.environ.get("HEADLINE_LOOP_STORE", "/opt/data/sdn-archive/headline-loop/f0b8352a43f3"))
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    if not args.bench_dir or not os.path.isdir(args.bench_dir):
        raise SystemExit("Pass --bench-dir <density-bench-1423> or set DENSITY_BENCH_DIR")

    summary = {
        "issue": "DigitalArsenal/spacedatanetwork-stack#1428",
        "parentIssue": "DigitalArsenal/spacedatanetwork-stack#1423",
        "preregistration": "experiments/thermosphere-ranking-1428/MEASURE-NAMED-FIRST.txt",
        "claimsCompliance": {
            "inputAvailabilityNote": (
                "Observed-driver density scores and 3-hour GFZ Kp orbit runs use final/definitive GFZ Kp and NOAA/ESA data "
                "(hindcast / model attribution; note HL_VARIANT_KP=1 holds 21-24 UTC Kp ending at 00:00 UTC cutoff, "
                "which operationally arrives as a nowcast shortly after 00:00 UTC). Frozen-driver density forecasts, "
                "CLS issued-flux forecasts, stored NOAA Ap orbit fits, dtm2020-P daily fits, dtm2020-T-daily fits, "
                "and msis-aphold3 (18-21 UTC Ap) use only drivers available prior to the 00:00 UTC cutoff."
            ),
            "bootstrapBlocks": (
                "Overlapping-window intervals use calendar blocks of length >= fit_span + max_lead: "
                "8-day blocks for 24h orbit fits (1d+7d) and density forecasts (3d+5d), and 10-day blocks for 72h orbit fits (3d+7d), "
                "reporting exact effectiveBlocks alongside 1-day cutoff-day intervals."
            ),
        },
        "density": load_density(args.bench_dir),
        "orbits": build_orbit_summary(args.bench_dir, args.store),
    }

    with open(args.out, "w") as f:
        json.dump(summary, f, indent=2, sort_keys=True)
        f.write("\n")
    print("written", args.out)


if __name__ == "__main__":
    main()
