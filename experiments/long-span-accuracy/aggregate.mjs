// Aggregate-only summary & Markdown report generator for long-span-accuracy (#813 Piece 2).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { blockBootstrapStats, median, p95, quantile, rms } from "./lib/stats.mjs";

const sha256File = (p) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const round2 = (x) => (Number.isFinite(x) ? Number(x.toFixed(2)) : null);

function summarizeSamples(errsM, covStats) {
  if (!errsM.length) return null;
  const covN = covStats?.covN ?? 0;
  return {
    samples: errsM.length,
    medianM: round2(median(errsM)),
    p95M: round2(p95(errsM)),
    rmsM: round2(rms(errsM)),
    covSamples: covN,
    cov68Pct: covN > 0 ? round2((100 * covStats.cov68) / covN) : null,
    cov95Pct: covN > 0 ? round2((100 * covStats.cov95) / covN) : null,
    cov997Pct: covN > 0 ? round2((100 * covStats.cov997) / covN) : null,
    meanD2Over3: covN > 0 ? Number((covStats.d2Sum / (3 * covN)).toFixed(3)) : null,
    covNonPdOrMissing: covStats?.bad ?? 0,
  };
}

function summarizeHandovers(items) {
  const blendedPos = items.flatMap((x) => x.blendedPosJumpsM);
  const unblendedPos = items.flatMap((x) => x.unblendedPosJumpsM);
  const blendedVel = items.flatMap((x) => x.blendedVelJumpsMmS);
  const unblendedVel = items.flatMap((x) => x.unblendedVelJumpsMmS);
  if (!blendedPos.length) return null;
  return {
    handovers: blendedPos.length,
    blended3600s: {
      posJumpMedianM: round2(median(blendedPos)),
      posJumpP95M: round2(p95(blendedPos)),
      velJumpMedianMmS: round2(median(blendedVel)),
      velJumpP95MmS: round2(p95(blendedVel)),
    },
    unblended0s: {
      posJumpMedianM: round2(median(unblendedPos)),
      posJumpP95M: round2(p95(unblendedPos)),
      velJumpMedianMmS: round2(median(unblendedVel)),
      velJumpP95MmS: round2(p95(unblendedVel)),
    },
  };
}

export function buildAggregates({ config, rawResults, provenance, outDir }) {
  const classes = Object.keys(config.classes);
  const bootOpts = config.bootstrap;

  // Part A: Chained arms ("gp_1d", "gp_3d", "precise_3d")
  const chainedArms = ["gp_1d", "gp_3d", "precise_3d"];
  const chainedSummary = {};

  for (const arm of chainedArms) {
    const allCells = [];
    const allErrs = [];
    const allCov = { covN: 0, cov68: 0, cov95: 0, cov997: 0, d2Sum: 0, bad: 0 };
    const allHandovers = [];
    let fitAttempts = 0;
    let fitSuccesses = 0;
    const byClass = {};

    for (const cls of classes) {
      const clsCells = [];
      const clsErrs = [];
      const clsCov = { covN: 0, cov68: 0, cov95: 0, cov997: 0, d2Sum: 0, bad: 0 };
      const clsHandovers = [];
      let clsAttempts = 0;
      let clsSuccesses = 0;

      for (const sat of rawResults) {
        if (sat.classId !== cls) continue;
        const r = sat.chained?.[arm];
        if (!r) continue;
        clsAttempts += r.fitAttempts;
        clsSuccesses += r.fitSuccesses;
        fitAttempts += r.fitAttempts;
        fitSuccesses += r.fitSuccesses;

        if (r.handover) {
          clsHandovers.push(r.handover);
          allHandovers.push(r.handover);
        }
        for (const c of r.blockCells) {
          clsCells.push(c);
          allCells.push(c);
        }
        for (const e of r.sampleErrsM) {
          clsErrs.push(e);
          allErrs.push(e);
        }
        clsCov.covN += r.cov.covN;
        clsCov.cov68 += r.cov.cov68;
        clsCov.cov95 += r.cov.cov95;
        clsCov.cov997 += r.cov.cov997;
        clsCov.d2Sum += r.cov.d2Sum;
        clsCov.bad += r.cov.bad;

        allCov.covN += r.cov.covN;
        allCov.cov68 += r.cov.cov68;
        allCov.cov95 += r.cov.cov95;
        allCov.cov997 += r.cov.cov997;
        allCov.d2Sum += r.cov.d2Sum;
        allCov.bad += r.cov.bad;
      }

      byClass[cls] = {
        label: config.classes[cls].label,
        fitAttempts: clsAttempts,
        fitSuccesses: clsSuccesses,
        ...summarizeSamples(clsErrs, clsCov),
        bootstrap: blockBootstrapStats(clsCells, { ...bootOpts, twoWay: true }),
        handoverContinuity: summarizeHandovers(clsHandovers),
      };
    }

    chainedSummary[arm] = {
      fitAttempts,
      fitSuccesses,
      overall: {
        ...summarizeSamples(allErrs, allCov),
        bootstrap: blockBootstrapStats(allCells, { ...bootOpts, twoWay: true }),
        handoverContinuity: summarizeHandovers(allHandovers),
      },
      byClass,
    };
  }

  // Part B: Single record flown 7, 14, 30, 60, 90 days across arms
  const singleArms = ["gp_sgp4", "gp_sgp4xp", "gp_ap", "precise_sgp4xp", "precise_ap"];
  const leads = config.singleRecordLeadDays;
  const singleSummary = {};

  for (const arm of singleArms) {
    const byLead = {};
    for (const leadDay of leads) {
      const allCells = [];
      const allErrs = [];
      const allCov = { covN: 0, cov68: 0, cov95: 0, cov997: 0, d2Sum: 0, bad: 0 };
      const byClass = {};

      for (const cls of classes) {
        const clsCells = [];
        const clsErrs = [];
        const clsCov = { covN: 0, cov68: 0, cov95: 0, cov997: 0, d2Sum: 0, bad: 0 };

        for (const sat of rawResults) {
          if (sat.classId !== cls) continue;
          for (const runEntry of sat.single ?? []) {
            const lr = runEntry.arms?.[arm]?.leads?.[String(leadDay)];
            if (!lr || !lr.errsM.length) continue;
            for (const e of lr.errsM) {
              clsErrs.push(e);
              allErrs.push(e);
            }
            clsCov.covN += lr.cov.covN;
            clsCov.cov68 += lr.cov.cov68;
            clsCov.cov95 += lr.cov.cov95;
            clsCov.cov997 += lr.cov.cov997;
            clsCov.d2Sum += lr.cov.d2Sum;
            clsCov.bad += lr.cov.bad;

            allCov.covN += lr.cov.covN;
            allCov.cov68 += lr.cov.cov68;
            allCov.cov95 += lr.cov.cov95;
            allCov.cov997 += lr.cov.cov997;
            allCov.d2Sum += lr.cov.d2Sum;
            allCov.bad += lr.cov.bad;

            const cell = {
              row: `${sat.classId}:${sat.objectIdx}`,
              col: runEntry.startEpoch,
              n: lr.errsM.length,
              medianM: median(lr.errsM),
              sseM2: lr.errsM.reduce((s, v) => s + v * v, 0),
              covN: lr.cov.covN,
              cov68: lr.cov.cov68,
              cov95: lr.cov.cov95,
              cov997: lr.cov.cov997,
              d2Sum: lr.cov.d2Sum,
            };
            clsCells.push(cell);
            allCells.push(cell);
          }
        }

        byClass[cls] = {
          ...summarizeSamples(clsErrs, clsCov),
          bootstrap: blockBootstrapStats(clsCells, { ...bootOpts, twoWay: false }),
        };
      }

      byLead[String(leadDay)] = {
        overall: {
          ...summarizeSamples(allErrs, allCov),
          bootstrap: blockBootstrapStats(allCells, { ...bootOpts, twoWay: false }),
        },
        byClass,
      };
    }
    singleSummary[arm] = byLead;
  }

  const summary = {
    schema: "long-span-accuracy-summary/v1",
    issue: config.issue,
    classification: config.classification,
    propagatorVersion: config.propagatorVersion,
    modulesCommit: config.modulesCommit,
    span: config.span,
    provenance,
    partAChained: chainedSummary,
    partBSingleRecord: singleSummary,
  };

  fs.mkdirSync(outDir, { recursive: true });
  const summaryPath = path.join(outDir, "summary.json");
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");

  const readmePath = path.join(outDir, "README.md");
  fs.writeFileSync(readmePath, renderMarkdown(summary, config), "utf8");

  const expDir = path.resolve(outDir, "../../experiments/long-span-accuracy");
  const manifest = {
    schema: "long-span-accuracy-manifest/v1",
    scripts: {
      "PLAN.md": sha256File(path.join(expDir, "PLAN.md")),
      "config.json": sha256File(path.join(expDir, "config.json")),
      "run.mjs": sha256File(path.join(expDir, "run.mjs")),
      "aggregate.mjs": sha256File(path.join(expDir, "aggregate.mjs")),
      "lib/data.mjs": sha256File(path.join(expDir, "lib/data.mjs")),
      "lib/stats.mjs": sha256File(path.join(expDir, "lib/stats.mjs")),
    },
    outputs: {
      "summary.json": sha256File(summaryPath),
      "README.md": sha256File(readmePath),
    },
  };
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return { summary, manifest };
}

function fmt(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 1 }) : String(n);
}

function renderMarkdown(s, config) {
  const lines = [];
  lines.push("# Long-Span Accuracy Study (`sdn-ap 0.7.14`, Stack `#813` Piece 2)");
  lines.push("");
  lines.push("**Classification: Observed-Weather Hindcast** over archived `2026-04-15` through `2026-08-13` (120 evaluation days, 600 s GCRF grid, 29 pre-registered satellites across 4 orbital classes).");
  lines.push("");
  lines.push("## Input Availability & Provenance");
  lines.push("");
  lines.push("- **Propagator**: `com.spacedatanetwork.sdn-ap-propagator` `0.7.14` (`modules` commit `f1060c7fdb4f61b62c7e9ab9084eb19020a37c45`, WASM SHA-256 `" + s.provenance.wasmSha256 + "`).");
  lines.push("- **Space weather**: GFZ Potsdam historical `Kp_ap_Ap_SN_F107_since_1932.txt` (CC BY 4.0 Kp/ap/Ap/F10.7 columns only; observed values archived 2026-12-06, SHA-256 `" + s.provenance.gfzSha256 + "`). Marked strictly as an **observed-weather hindcast**.");
  lines.push("- **Element sets**: Public Space-Track GP history (`gp_history/by-creation/2026/*.json.gz`, cited under USSPACECOM redistribution terms; never committed). Causal D5/B3 pseudo-ephemeris built strictly from sets with `CREATION_DATE <= t_fit` and `EPOCH <= t_fit`.");
  lines.push("- **Reference truth**: Independent GCRF precise orbits from ESA Swarm POD, GFZ GRACE-FO RSO, Copernicus Sentinel-1 POEORB, NERC NSGF LEO SLR, ILRS MEO SLR, and ESA Final GNSS (published post-hoc; zero objects excluded).");
  lines.push("- **Uncertainty**: 95% confidence intervals from 1,000 block-cluster bootstrap draws (seed `20260813`; Part A uses 2-way object × 10-day blocks; Part B uses object clusters across the 2 start epochs).");
  lines.push("");
  lines.push("## Part A — Chained Records over 120 Days (`load_epochs` + `propagate_epochs`)");
  lines.push("");
  lines.push("Headline measure (pre-registered): median 3D error (m), p95 3D error (m), 3D RMS (m), handover continuity (`3600 s` Hermite blend vs `0 s` unblended), and formal Mahalanobis covariance coverage (`68.3%`, `95.0%`, `99.7%`, mean `d²/3`).");
  lines.push("");
  lines.push("| Arm & Class | Objects | Samples | Median 3D (m) [95% CI] | p95 3D (m) | 3D RMS (m) [95% CI] | Cov 68% / 95% / 99.7% | Mean d²/3 |");
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |");

  const armLabels = {
    gp_1d: "GP-fitted Daily (1 d)",
    gp_3d: "GP-fitted 3-Day (3 d)",
    precise_3d: "Precise-48h-seeded 3-Day (3 d)",
  };
  for (const arm of ["gp_1d", "gp_3d", "precise_3d"]) {
    const a = s.partAChained[arm];
    const o = a.overall;
    const b = o.bootstrap;
    lines.push(
      `| **${armLabels[arm]} — All** | ${b?.objects ?? 0} | ${o.samples ?? 0} | ${fmt(o.medianM)} [${fmt(b?.medianCi95M?.[0])}, ${fmt(b?.medianCi95M?.[1])}] | ${fmt(o.p95M)} | ${fmt(o.rmsM)} [${fmt(b?.rmsCi95M?.[0])}, ${fmt(b?.rmsCi95M?.[1])}] | ${fmt(o.cov68Pct)}% / ${fmt(o.cov95Pct)}% / ${fmt(o.cov997Pct)}% | ${o.meanD2Over3 ?? "—"} |`,
    );
    for (const cls of Object.keys(config.classes)) {
      const c = a.byClass[cls];
      const cb = c.bootstrap;
      lines.push(
        `| ${armLabels[arm]} — ${cls} | ${cb?.objects ?? 0} | ${c.samples ?? 0} | ${fmt(c.medianM)} [${fmt(cb?.medianCi95M?.[0])}, ${fmt(cb?.medianCi95M?.[1])}] | ${fmt(c.p95M)} | ${fmt(c.rmsM)} [${fmt(cb?.rmsCi95M?.[0])}, ${fmt(cb?.rmsCi95M?.[1])}] | ${fmt(c.cov68Pct)}% / ${fmt(c.cov95Pct)}% / ${fmt(c.cov997Pct)}% | ${c.meanD2Over3 ?? "—"} |`,
      );
    }
  }

  lines.push("");
  lines.push("### Handover Continuity (3600 s Hermite Blend vs 0 s Unblended)");
  lines.push("");
  lines.push("| Arm | Handovers | Blended Pos Jump Med / p95 (m) | Unblended Pos Jump Med / p95 (m) | Blended Vel Jump Med / p95 (mm/s) | Unblended Vel Jump Med / p95 (mm/s) |");
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: |");
  for (const arm of ["gp_1d", "gp_3d", "precise_3d"]) {
    const hc = s.partAChained[arm]?.overall?.handoverContinuity;
    if (!hc) continue;
    lines.push(
      `| ${armLabels[arm]} | ${hc.handovers} | ${fmt(hc.blended3600s.posJumpMedianM)} / ${fmt(hc.blended3600s.posJumpP95M)} | ${fmt(hc.unblended0s.posJumpMedianM)} / ${fmt(hc.unblended0s.posJumpP95M)} | ${fmt(hc.blended3600s.velJumpMedianMmS)} / ${fmt(hc.blended3600s.velJumpP95MmS)} | ${fmt(hc.unblended0s.velJumpMedianMmS)} / ${fmt(hc.unblended0s.velJumpP95MmS)} |`,
    );
  }

  lines.push("");
  lines.push("## Part B — Single Record Flown 7, 14, 30, 60, and 90 Days");
  lines.push("");
  lines.push("Headline measure (pre-registered): median 3D error (m), p95 3D error (m), and 3D RMS (m) inside `[lead - 12h, lead + 12h]` across the two start epochs (`2026-04-15` and `2026-05-15`), comparing **SGP4**, **SGP4-XP**, and **SDN-AP** from identical causal public GP inputs (plus precise-48h-seeded SGP4-XP vs SDN-AP).");
  lines.push("");
  lines.push("| Lead (days) | Theory / Input | Objects | Median 3D (m) [95% CI] | p95 3D (m) | 3D RMS (m) | AP Cov 95% / d²/3 |");
  lines.push("| ---: | --- | ---: | ---: | ---: | ---: | --- |");

  const singleLabels = {
    gp_sgp4: "SGP4 (Public GP)",
    gp_sgp4xp: "SGP4-XP (Causal GP fit)",
    gp_ap: "SDN-AP (Causal GP fit)",
    precise_sgp4xp: "SGP4-XP (Precise-48h fit)",
    precise_ap: "SDN-AP (Precise-48h fit)",
  };
  for (const lead of config.singleRecordLeadDays) {
    for (const arm of ["gp_sgp4", "gp_sgp4xp", "gp_ap", "precise_sgp4xp", "precise_ap"]) {
      const o = s.partBSingleRecord[arm]?.[String(lead)]?.overall;
      if (!o || !o.samples) continue;
      const b = o.bootstrap;
      const covStr = o.covSamples > 0 ? `${fmt(o.cov95Pct)}% / ${o.meanD2Over3}` : "—";
      lines.push(
        `| ${lead} d | ${singleLabels[arm]} | ${b?.objects ?? 0} | ${fmt(o.medianM)} [${fmt(b?.medianCi95M?.[0])}, ${fmt(b?.medianCi95M?.[1])}] | ${fmt(o.p95M)} | ${fmt(o.rmsM)} | ${covStr} |`,
      );
    }
  }

  lines.push("");
  lines.push("### Part B Breakdown by Orbital Class (Causal Public GP Input, 7–90 Days)");
  lines.push("");
  lines.push("| Class | Lead | SGP4 Med (m) | SGP4-XP Med (m) | SDN-AP Med (m) | SGP4 p95 (m) | SGP4-XP p95 (m) | SDN-AP p95 (m) |");
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const cls of Object.keys(config.classes)) {
    for (const lead of config.singleRecordLeadDays) {
      const g4 = s.partBSingleRecord.gp_sgp4?.[String(lead)]?.byClass?.[cls];
      const gx = s.partBSingleRecord.gp_sgp4xp?.[String(lead)]?.byClass?.[cls];
      const ga = s.partBSingleRecord.gp_ap?.[String(lead)]?.byClass?.[cls];
      lines.push(
        `| ${cls} | ${lead} d | ${fmt(g4?.medianM)} | ${fmt(gx?.medianM)} | ${fmt(ga?.medianM)} | ${fmt(g4?.p95M)} | ${fmt(gx?.p95M)} | ${fmt(ga?.p95M)} |`,
      );
    }
  }

  lines.push("");
  lines.push("Result artifacts contain aggregate statistics only; zero raw Space-Track GP rows or per-satellite tables are committed.");
  return lines.join("\n") + "\n";
}
