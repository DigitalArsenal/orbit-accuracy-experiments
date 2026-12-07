#!/usr/bin/env python3
"""#1445 fourth registered test: aggregate verdict and secondary sensitivities.
Usage: python3 -I aggregate-fourth-test.py <ourway-F4-causal.npz> <ourway-F4-lookahead.npz> <signed-F4.jsonl> <out.json>
"""
import json
import math
import sys
import numpy as np

REF = {39452: "Swarm A", 39451: "Swarm B", 39453: "Swarm C", 43476: "GRACE-FO 1", 43477: "GRACE-FO 2"}
TARGETS = list(REF.values())
LEADS = (1, 2, 3, 5)
BANDS = {"350-450 km": (350.0, 450.0), "450-550 km": (450.0, 550.0)}
BLOCK_DAYS = 10


def rms(v):
    return float(math.sqrt(np.mean(np.square(v))))


def boot_block(fn, n, cis, cutoffs, rng, draws=2000):
    blk = np.array([int(np.datetime64(cutoffs[ci]).astype("datetime64[D]").astype(int)) // BLOCK_DAYS for ci in cis])
    ub = np.unique(blk)
    members = [np.flatnonzero(blk == b) for b in ub]
    vals = [fn(np.concatenate([members[i] for i in rng.integers(0, len(ub), len(ub))])) for _ in range(draws)]
    lo, hi = np.percentile(vals, [2.5, 97.5])
    return int(len(ub)), float(lo), float(hi)


def load_ffm(signed_path, cutoffs):
    ffm = {}
    fdrag = {}
    counts = {"totalRows": 0, "okRows": 0, "errorRows": 0}
    c_idx = {c: i for i, c in enumerate(cutoffs)}
    with open(signed_path) as f:
        for line in f:
            if not line.strip():
                continue
            r = json.loads(line)
            counts["totalRows"] += 1
            if r.get("error") or r.get("arcH") != 24:
                counts["errorRows"] += 1
                continue
            c = r["cutoff"][:10]
            if c not in c_idx:
                continue
            counts["okRows"] += 1
            ci = c_idx[c]
            for L in LEADS:
                if 24 * L in r["lead"]:
                    ffm[(r["name"], L, ci)] = float(r["rtn"][r["lead"].index(24 * L)][1])
            for p in r.get("parameters", []):
                if (p.get("kind") or p.get("KIND")) == "DRAG_AREA_OVER_MASS":
                    fdrag[(r["name"], ci)] = float(p.get("value", p.get("VALUE")))
    return ffm, fdrag, counts


def evaluate_npz(npz_path, ffm, fdrag, causal=True):
    z = np.load(npz_path)
    d = {k: z[k] for k in z.files}
    cutoffs = list(d["cutoffs"])
    rng = np.random.default_rng(14453)

    ref = {}
    for n, name in REF.items():
        for i in np.flatnonzero((d["cls"] == 3) & (d["norad"] == n)):
            L = int(d["lead"][i])
            ci = int(d["ci"][i])
            for kind in ("sgp4", "pos", "decay", "dpred", "B"):
                ref[(kind, name, L, ci)] = float(d[kind][i])

    # Checks A: same satellite drag & rebuilt error correlation
    drag_checks = {}
    for name in TARGETS:
        cis = [ci for ci in range(len(cutoffs)) if ("B", name, 1, ci) in ref and (name, ci) in fdrag]
        if len(cis) < 10:
            drag_checks[name] = {"n": len(cis)}
        else:
            x = np.array([ref[("B", name, 1, ci)] for ci in cis])
            y = np.array([fdrag[(name, ci)] for ci in cis])
            nz = y > 0
            sx, sy = float(np.std(x)), float(np.std(y))
            drag_checks[name] = {
                "n": len(cis),
                "nPositiveFfmDrag": int(nz.sum()),
                "corr": round(float(np.corrcoef(x, y)[0, 1]), 4) if sx > 0 and sy > 0 else 0.0,
                "medianRatioBOverFfm": round(float(np.median(x[nz] / y[nz])), 4) if np.any(nz) else None,
            }

    rebuilt_checks = {}
    for name in TARGETS:
        rebuilt_checks[name] = {}
        for kind in ("sgp4", "pos", "decay"):
            rebuilt_checks[name][kind] = {}
            for L in LEADS:
                cis = [ci for ci in range(len(cutoffs)) if (kind, name, L, ci) in ref and (name, L, ci) in ffm]
                if len(cis) < 15:
                    rebuilt_checks[name][kind][f"d{L}"] = {"n": len(cis)}
                    continue
                x = np.array([ref[(kind, name, L, ci)] for ci in cis])
                y = np.array([ffm[(name, L, ci)] for ci in cis])
                n_blk, lo, hi = boot_block(lambda k: float(np.corrcoef(x[k], y[k])[0, 1]) if np.std(x[k]) > 0 and np.std(y[k]) > 0 else 0.0, len(x), cis, cutoffs, rng)
                rebuilt_checks[name][kind][f"d{L}"] = {
                    "n": len(cis),
                    "blocks": n_blk,
                    "corr": round(float(np.corrcoef(x, y)[0, 1]), 4) if np.std(x) > 0 and np.std(y) > 0 else 0.0,
                    "corr95": [round(lo, 4), round(hi, 4)],
                    "rmsRebuiltKm": round(rms(x), 3),
                    "rmsFfmKm": round(rms(y), 3),
                }

    # Band fractional density error signals
    deb = (d["cls"] == 1) | (d["cls"] == 2)
    mres_col = d["mresL"] if causal else d["mres"]
    sig = {}
    obj_counts = {}
    for band, (lo_a, hi_a) in BANDS.items():
        m0 = deb & (d["alt"] >= lo_a) & (d["alt"] < hi_a) & (mres_col < 0.15) & (d["B"] > 0)
        obj_counts[band] = {}
        for L in LEADS:
            cnts = []
            for ci in range(len(cutoffs)):
                k = m0 & (d["lead"] == L) & (d["ci"] == ci)
                if k.sum() < 15:
                    continue
                sig[(band, L, ci)] = float(np.median(d["decay"][k] / d["dpred"][k]))
                cnts.append(int(k.sum()))
            obj_counts[band][f"d{L}"] = {
                "usableCutoffs": len(cnts),
                "medianObjects": int(np.median(cnts)) if cnts else 0,
                "minObjects": min(cnts) if cnts else 0,
            }

    def eval_no_scale(band, L_sig, L_tgt, lag_days=0):
        res_by_target = {}
        for tg in TARGETS:
            cis = [
                ci for ci in range(len(cutoffs))
                if (band, L_sig, ci) in sig and ("dpred", tg, L_tgt, ci) in ref and (tg, L_tgt, ci) in ffm
            ]
            if len(cis) < 15:
                res_by_target[tg] = {"n": len(cis), "usable": False}
                continue
            x = np.array([sig[(band, L_sig, ci)] * ref[("dpred", tg, L_tgt, ci)] for ci in cis])
            y = np.array([ffm[(tg, L_tgt, ci)] for ci in cis])
            res = y - x
            r_before = rms(y)
            r_after = rms(res)
            n_blk, lo, hi = boot_block(lambda k: rms(res[k]) / rms(y[k]), len(y), cis, cutoffs, rng)
            corr = float(np.corrcoef(x, y)[0, 1])
            res_by_target[tg] = {
                "n": len(cis),
                "usable": True,
                "blocks": n_blk,
                "rmsBeforeKm": round(r_before, 3),
                "rmsAfterKm": round(r_after, 3),
                "ratio": round(r_after / r_before, 4),
                "ratio95": [round(lo, 4), round(hi, 4)],
                "corr": round(corr, 4),
                "below1_95": bool(hi < 1.0),
            }
        return res_by_target

    bands_out = {}
    for band in BANDS:
        bands_out[band] = {f"d{L}": eval_no_scale(band, L, L) for L in LEADS}

    lagged_350_450 = {
        "d3_from_d2": eval_no_scale("350-450 km", 2, 3),
        "d5_from_d3": eval_no_scale("350-450 km", 3, 5),
    }

    return {
        "bandObjectCounts": obj_counts,
        "dragChecks": drag_checks,
        "rebuiltErrorChecks": rebuilt_checks,
        "noScale": bands_out,
        "lagged_350_450": lagged_350_450,
    }


def main():
    causal_npz, look_npz, signed_path, out_path = sys.argv[1:5]
    with np.load(causal_npz) as z:
        cutoffs = list(z["cutoffs"])
    ffm, fdrag, ffm_counts = load_ffm(signed_path, cutoffs)

    causal_res = evaluate_npz(causal_npz, ffm, fdrag, causal=True)
    look_res = evaluate_npz(look_npz, ffm, fdrag, causal=False)

    # Primary verdict: 350-450 km, no scale, unlagged causal, days 3 and 5
    primary_d3 = causal_res["noScale"]["350-450 km"]["d3"]
    primary_d5 = causal_res["noScale"]["350-450 km"]["d5"]
    usable_checks = []
    for L_label, blk in [("d3", primary_d3), ("d5", primary_d5)]:
        for tg, st in blk.items():
            if st.get("usable"):
                usable_checks.append({"target": tg, "lead": L_label, "ratio": st["ratio"], "ratio95": st["ratio95"], "passes": st["below1_95"]})

    verdict = "REPLICATED" if (usable_checks and all(c["passes"] for c in usable_checks)) else "REFUTED"

    # Post-hoc maneuver split diagnostic for Swarm A & C (NOT part of preregistered primary decision)
    with np.load(causal_npz) as z:
        d_c = {k: z[k] for k in z.files}
    deb = (d_c["cls"] == 1) | (d_c["cls"] == 2)
    post_hoc_diag = {}
    for sat, nid in [("Swarm A", 39452), ("Swarm C", 39453)]:
        post_hoc_diag[sat] = {}
        ref_dpred = {(int(d_c["lead"][i]), int(d_c["ci"][i])): float(d_c["dpred"][i]) for i in np.flatnonzero((d_c["cls"] == 3) & (d_c["norad"] == nid))}
        for L in (3, 5):
            m0 = deb & (d_c["alt"] >= 350.0) & (d_c["alt"] < 450.0) & (d_c["mresL"] < 0.15) & (d_c["B"] > 0) & (d_c["lead"] == L)
            sig_L = {}
            for ci in range(len(cutoffs)):
                k = m0 & (d_c["ci"] == ci)
                if k.sum() >= 15:
                    sig_L[ci] = float(np.median(d_c["decay"][k] / d_c["dpred"][k]))
            for lbl, cond in [("pre_2026_07_16", lambda c: c < "2026-07-16"), ("from_2026_07_16", lambda c: c >= "2026-07-16")]:
                cis = [ci for ci in range(len(cutoffs)) if ci in sig_L and (L, ci) in ref_dpred and (sat, L, ci) in ffm and cond(cutoffs[ci])]
                if not cis:
                    continue
                x = np.array([sig_L[ci] * ref_dpred[(L, ci)] for ci in cis])
                y = np.array([ffm[(sat, L, ci)] for ci in cis])
                rb, ra = rms(y), rms(y - x)
                post_hoc_diag[sat][f"d{L}_{lbl}"] = {
                    "n": len(cis),
                    "rmsBeforeKm": round(rb, 3),
                    "rmsAfterKm": round(ra, 3),
                    "ratio": round(ra / rb, 4),
                    "corr": round(float(np.corrcoef(x, y)[0, 1]), 4) if len(cis) > 1 and np.std(x) > 0 and np.std(y) > 0 else None,
                }

    out = {
        "issue": "DigitalArsenal/spacedatanetwork-stack#1445",
        "test": "fourth-preregistered-band-height-test",
        "namedFirstUtc": "2026-12-07T07:29:22Z",
        "period": {"from": cutoffs[0], "to": cutoffs[-1], "cutoffs": len(cutoffs)},
        "nature": "NOWCAST (uses debris GP sets published up to cutoff + d + 6 h; corrects drift since object's last observation, not forecast skill beyond latest observations)",
        "ffmCounts": ffm_counts,
        "verdict": verdict,
        "primaryCriterion": "350-450 km mean altitude, no learned scale, unlagged causal (OURWAY_CAUSAL=1), days 3 and 5: 95% 10-day block bootstrap upper bound < 1.0 for every target with >= 15 usable cutoffs",
        "primarySummary": {
            "d3": primary_d3,
            "d5": primary_d5,
            "allTargetsPass": bool(usable_checks and all(c["passes"] for c in usable_checks)),
            "checks": usable_checks,
        },
        "causal": causal_res,
        "lookaheadSensitivity": look_res,
        "postHocManeuverDiagnostic": post_hoc_diag,
    }
    with open(out_path, "w") as f:
        json.dump(out, f, indent=1)
        f.write("\n")
    print(json.dumps({
        "verdict": verdict,
        "ffmCounts": ffm_counts,
        "primaryD3": primary_d3,
        "primaryD5": primary_d5,
        "lagged350_450": causal_res["lagged_350_450"],
    }, indent=1))


if __name__ == "__main__":
    main()
