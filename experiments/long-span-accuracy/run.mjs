#!/usr/bin/env node
// Long-span accuracy study (#813 Piece 2):
//   Part A: 120-day chained daily/3-day records through load_epochs + propagate_epochs (3600s Hermite blend vs 0s)
//   Part B: Single record flown 7, 14, 30, 60, 90 days across SGP4, SGP4-XP, and SDN-AP from same start epoch
//
// Usage:
//   node run.mjs --check --wasm <module.wasm>
//   node run.mjs --wasm <module.wasm> [--workers 8]
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import {
  DAY_MS,
  HOUR_MS,
  TYPE,
  indexReferenceEntries,
  isoNoZ,
  loadGpHistoryForObjects,
  loadObjectReferenceSeries,
  loadSdnApDeps,
  loadTruthDropSet,
  makeWire,
  sha256,
  sizePrefix,
  stateAtHermite,
  utcMs,
} from "./lib/data.mjs";
import { CHI2_3_68, CHI2_3_95, CHI2_3_997, mahalanobis3d, measureHandoverContinuity, median } from "./lib/stats.mjs";
import { buildAggregates } from "./aggregate.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");
const CONFIG_PATH = path.join(HERE, "config.json");
const RESULTS_DIR = path.join(REPO_ROOT, "results/long-span-accuracy");

const arg = (flag, fallback = null) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
};

const DEFAULT_WASM =
  process.env.SDN_AP_FULL_WASM ||
  "/tmp/work-813-modules/propagator/sdn-ap/.build-full/dist/isomorphic/module.wasm";

const CHUNK_DAYS = 30;
const STEP_MS = 600_000;
const PSEUDO_STEP_MS = 300_000;
const HIST_DAYS = 5;
const B3_DAYS = 3;
const PRIOR_WINDOW_DAYS = 21;

function createSession(deps, wasmPath) {
  let h = null;
  const wire = makeWire(deps);

  async function init() {
    if (h) await h.destroy();
    h = await deps.createStandaloneHarness("browser", wasmPath, { surface: "command", enableThreads: true });
    h.instance.exports.sdnap_fit_epoch_diagnostic?.(2);
  }

  async function ensure() {
    if (!h) await init();
  }

  async function destroy() {
    if (h) {
      await h.destroy();
      h = null;
    }
  }

  async function flySgp4(gp, startMs, stopMs, stepSeconds = 300, frame = "TEME") {
    await ensure();
    const rIng = await h.invoke({
      methodId: "ingest_omm",
      inputs: [{ portId: "omm", typeRef: TYPE("OMM"), payload: wire.ommBytes(gp) }],
    });
    if (rIng.statusCode !== 0) return null;
    const ocm = new Uint8Array(rIng.outputs.find((o) => o.portId === "ocm").payload);
    const out = [];
    for (let cStart = startMs; cStart <= stopMs; cStart += CHUNK_DAYS * DAY_MS + stepSeconds * 1000) {
      const cStop = Math.min(stopMs, cStart + CHUNK_DAYS * DAY_MS);
      const rProp = await h.invoke({
        methodId: "propagate",
        inputs: [
          { portId: "ocm", typeRef: TYPE("OCM"), payload: ocm },
          {
            portId: "configuration",
            typeRef: TYPE("PCF"),
            payload: wire.propPcfBytes({ startMs: cStart, stopMs: cStop, stepSeconds, frame, covariance: false, maxStates: 12000 }),
          },
        ],
      });
      if (rProp.statusCode !== 0) return null;
      const blk = wire.decodeOemBlocks(rProp.outputs.find((o) => o.portId === "ephemeris").payload)[0]?.EPHEMERIS_DATA_BLOCK?.[0];
      if (!blk) return null;
      for (const l of blk.EPHEMERIS_DATA_LINES ?? []) {
        out.push({ ms: utcMs(l.EPOCH), r: [l.X, l.Y, l.Z], v: [l.X_DOT, l.Y_DOT, l.Z_DOT] });
      }
    }
    return out;
  }

  // Causal piecewise SGP4 pseudo-ephemeris over [t0 - 5d, t0] (with [t0 - 3d, t0] fallback).
  async function buildCausalPseudoEphemeris(norad, gpList, cutoffMs) {
    const sets = gpList.filter((g) => g.creationMs <= cutoffMs && g.epochMs <= cutoffMs);
    if (!sets.length) return null;
    const cur = sets.at(-1);
    const t0 = cur.epochMs;
    const recent = sets.filter((g) => g.epochMs >= t0 - PRIOR_WINDOW_DAYS * DAY_MS && g.epochMs <= t0);

    let states = null;
    if (recent.length >= 3) {
      const bySet = new Map();
      for (let ms = t0 - HIST_DAYS * DAY_MS; ms <= t0; ms += PSEUDO_STEP_MS) {
        let pick = null;
        for (const s of recent) {
          if (s.epochMs <= ms) pick = s;
          else break;
        }
        if (pick) {
          if (!bySet.has(pick)) bySet.set(pick, []);
          bySet.get(pick).push(ms);
        }
      }
      const assembled = [];
      let ok = true;
      for (const [s, msList] of bySet) {
        const sStart = msList[0];
        const sStop = msList.at(-1);
        const tr = await flySgp4(s, sStart, sStop, 300, "TEME");
        if (!tr) {
          ok = false;
          break;
        }
        const keep = new Set(msList);
        for (const p of tr) if (keep.has(p.ms)) assembled.push(p);
      }
      assembled.sort((a, b) => a.ms - b.ms);
      if (ok && assembled.length >= 0.8 * ((HIST_DAYS * DAY_MS) / PSEUDO_STEP_MS)) {
        states = assembled;
      }
    }
    if (!states) {
      states = await flySgp4(cur, t0 - B3_DAYS * DAY_MS, t0, 300, "TEME");
      if (!states || states.length < 12) return null;
    }
    return { cur, oemBytes: wire.oemBytes(norad, states, "TEME"), eccentricity: cur.e };
  }

  async function fitOcm({ oemBytes, eccentricity, ap, spwBytes, weatherHorizonDays }) {
    await ensure();
    h.instance.exports.sdnap_fit_epoch_diagnostic?.(2);
    const rFit = await h.invoke({
      methodId: "fit",
      inputs: [
        { portId: "ephemeris", typeRef: TYPE("OEM"), payload: oemBytes },
        { portId: "configuration", typeRef: TYPE("PCF"), payload: wire.fitPcfBytes({ ap, eccentricity, weatherHorizonDays }) },
        ...(ap ? [{ portId: "space_weather", typeRef: TYPE("SPW"), payload: spwBytes }] : []),
      ],
    });
    if (rFit.statusCode !== 0) {
      await init();
      return null;
    }
    return new Uint8Array(rFit.outputs.find((o) => o.portId === "elements").payload);
  }

  async function propagateSingle(ocmBytes, startMs, stopMs, covariance = true) {
    await ensure();
    const lines = [];
    const covs = [];
    for (let cStart = startMs; cStart <= stopMs; cStart += CHUNK_DAYS * DAY_MS + STEP_MS) {
      const cStop = Math.min(stopMs, cStart + CHUNK_DAYS * DAY_MS);
      const rProp = await h.invoke({
        methodId: "propagate",
        inputs: [
          { portId: "ocm", typeRef: TYPE("OCM"), payload: ocmBytes },
          {
            portId: "configuration",
            typeRef: TYPE("PCF"),
            payload: wire.propPcfBytes({ startMs: cStart, stopMs: cStop, stepSeconds: 600, frame: "GCRF", covariance, maxStates: 12000 }),
          },
        ],
      });
      if (rProp.statusCode !== 0) return null;
      const blk = wire.decodeOemBlocks(rProp.outputs.find((o) => o.portId === "ephemeris").payload)[0]?.EPHEMERIS_DATA_BLOCK?.[0];
      if (!blk) return null;
      lines.push(...(blk.EPHEMERIS_DATA_LINES ?? []));
      if (covariance) covs.push(...(blk.COVARIANCE_MATRIX_LINES ?? []));
    }
    return { lines, covs };
  }

  async function propagateChain(ocmList, startMs, stopMs, blendWindowSeconds = 3600) {
    await ensure();
    const stream = sizePrefix(ocmList);
    const frameLimit = 3.5 * 1024 * 1024;
    const frames = [];
    const dv = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
    let s0 = 0, at = 0;
    while (at + 4 <= stream.length) {
      const end = at + 4 + dv.getUint32(at, true);
      if (end - s0 > frameLimit) {
        frames.push({ portId: "ocm", typeRef: TYPE("OCM"), payload: stream.subarray(s0, at) });
        s0 = at;
      }
      at = end;
    }
    if (at > s0) frames.push({ portId: "ocm", typeRef: TYPE("OCM"), payload: stream.subarray(s0, at) });

    const loadCfg = wire.epochsPcfBytes({ blendWindowSeconds, blendShape: "HERMITE", selection: "LATEST_BEFORE" });
    const rLoad = await h.invoke({
      methodId: "load_epochs",
      inputs: [{ portId: "configuration", typeRef: TYPE("PCF"), payload: loadCfg }, ...frames],
    });
    if (rLoad.statusCode !== 0) {
      console.error(`load_epochs error: ${rLoad.errorCode}: ${rLoad.errorMessage}`);
      await init();
      return null;
    }

    const lines = [];
    const covs = [];
    for (let cStart = startMs; cStart <= stopMs; cStart += CHUNK_DAYS * DAY_MS + STEP_MS) {
      const cStop = Math.min(stopMs, cStart + CHUNK_DAYS * DAY_MS);
      const propCfg = wire.epochsPcfBytes({
        blendWindowSeconds,
        blendShape: "HERMITE",
        selection: "LATEST_BEFORE",
        startMs: cStart,
        stopMs: cStop,
        stepSeconds: 600,
        frame: "GCRF",
        covariance: true,
        maxStates: 12000,
      });
      const rProp = await h.invoke({
        methodId: "propagate_epochs",
        inputs: [{ portId: "configuration", typeRef: TYPE("PCF"), payload: propCfg }, ...frames],
      });
      if (rProp.statusCode !== 0) {
        console.error(`propagate_epochs error: ${rProp.errorCode}: ${rProp.errorMessage}`);
        return null;
      }
      const blk = wire.decodeOemBlocks(rProp.outputs.find((o) => o.portId === "ephemeris").payload)[0]?.EPHEMERIS_DATA_BLOCK?.[0];
      if (!blk) return null;
      lines.push(...(blk.EPHEMERIS_DATA_LINES ?? []));
      covs.push(...(blk.COVARIANCE_MATRIX_LINES ?? []));
    }
    return { lines, covs };
  }

  return { wire, destroy, flySgp4, buildCausalPseudoEphemeris, fitOcm, propagateSingle, propagateChain };
}

function scoreTrajectory(lines, covs, refSeries, evalStartMs, evalStopMs, rowKey, blockDays = 10) {
  const covByEpoch = new Map();
  for (const c of covs ?? []) covByEpoch.set(c.EPOCH, c);
  const sampleErrsM = [];
  const cov = { covN: 0, cov68: 0, cov95: 0, cov997: 0, d2Sum: 0, bad: 0 };
  const cellsMap = new Map();

  for (const l of lines) {
    const ms = utcMs(l.EPOCH);
    if (ms < evalStartMs || ms > evalStopMs) continue;
    const truth = stateAtHermite(refSeries, ms, 900);
    if (!truth) continue;
    const errKm = [l.X - truth.r[0], l.Y - truth.r[1], l.Z - truth.r[2]];
    const errM = Math.hypot(...errKm) * 1000;
    if (!Number.isFinite(errM)) continue;
    sampleErrsM.push(errM);

    const blockIdx = Math.floor((ms - evalStartMs) / (blockDays * DAY_MS));
    if (!cellsMap.has(blockIdx)) {
      cellsMap.set(blockIdx, {
        row: rowKey,
        col: `b${blockIdx}`,
        errsM: [],
        sseM2: 0,
        covN: 0,
        cov68: 0,
        cov95: 0,
        cov997: 0,
        d2Sum: 0,
      });
    }
    const cell = cellsMap.get(blockIdx);
    cell.errsM.push(errM);
    cell.sseM2 += errM * errM;

    if (covs && covs.length) {
      const m = mahalanobis3d(covByEpoch.get(l.EPOCH), truth.p3, errKm);
      if (m.ok) {
        cov.covN++;
        cov.d2Sum += m.d2;
        if (m.d2 <= CHI2_3_68) cov.cov68++;
        if (m.d2 <= CHI2_3_95) cov.cov95++;
        if (m.d2 <= CHI2_3_997) cov.cov997++;
        cell.covN++;
        cell.d2Sum += m.d2;
        if (m.d2 <= CHI2_3_68) cell.cov68++;
        if (m.d2 <= CHI2_3_95) cell.cov95++;
        if (m.d2 <= CHI2_3_997) cell.cov997++;
      } else {
        cov.bad++;
      }
    }
  }

  const blockCells = [...cellsMap.values()].map((c) => ({
    row: c.row,
    col: c.col,
    n: c.errsM.length,
    medianM: median(c.errsM),
    sseM2: c.sseM2,
    covN: c.covN,
    cov68: c.cov68,
    cov95: c.cov95,
    cov997: c.cov997,
    d2Sum: c.d2Sum,
  }));
  return { sampleErrsM, cov, blockCells };
}

function scoreLeads(lines, covs, refSeries, startMs, leadDays, halfWinHours = 12) {
  const covByEpoch = new Map();
  for (const c of covs ?? []) covByEpoch.set(c.EPOCH, c);
  const out = {};
  for (const d of leadDays) {
    out[String(d)] = { errsM: [], cov: { covN: 0, cov68: 0, cov95: 0, cov997: 0, d2Sum: 0, bad: 0 } };
  }
  const hwMs = halfWinHours * HOUR_MS;
  for (const l of lines) {
    const ms = utcMs(l.EPOCH);
    for (const d of leadDays) {
      const target = startMs + d * DAY_MS;
      if (Math.abs(ms - target) > hwMs) continue;
      const truth = stateAtHermite(refSeries, ms, 900);
      if (!truth) continue;
      const errKm = [l.X - truth.r[0], l.Y - truth.r[1], l.Z - truth.r[2]];
      const errM = Math.hypot(...errKm) * 1000;
      if (!Number.isFinite(errM)) continue;
      const bucket = out[String(d)];
      bucket.errsM.push(errM);
      if (covs && covs.length) {
        const m = mahalanobis3d(covByEpoch.get(l.EPOCH), truth.p3, errKm);
        if (m.ok) {
          bucket.cov.covN++;
          bucket.cov.d2Sum += m.d2;
          if (m.d2 <= CHI2_3_68) bucket.cov.cov68++;
          if (m.d2 <= CHI2_3_95) bucket.cov.cov95++;
          if (m.d2 <= CHI2_3_997) bucket.cov.cov997++;
        } else {
          bucket.cov.bad++;
        }
      }
    }
  }
  return out;
}

const DROP_SET = loadTruthDropSet(REPO_ROOT);

async function processSatellite(session, job, spwBytes, config) {
  const { norad, classId, objectIdx, gpList, refEntries } = job;
  const evalStartMs = utcMs(config.span.evalStart);
  const evalStopMs = utcMs(config.span.evalStop);
  const rowKey = `${classId}:${objectIdx}`;
  const refSeries = loadObjectReferenceSeries(refEntries, session.wire, evalStartMs - 5 * DAY_MS, evalStopMs + 10 * DAY_MS, { norad, dropSet: DROP_SET });
  if (!refSeries.length) throw new Error(`no reference states for object ${objectIdx}`);

  // Build daily causal-GP fits across [evalStart .. evalStop - 1d]
  const gpDailyOcms = [];
  const gpDailyEpochs = new Set();
  let gp1dAttempts = 0;

  for (let dMs = evalStartMs; dMs < evalStopMs; dMs += DAY_MS) {
    gp1dAttempts++;
    const pseudo = await session.buildCausalPseudoEphemeris(norad, gpList, dMs);
    if (!pseudo) continue;
    const ocm = await session.fitOcm({
      oemBytes: pseudo.oemBytes,
      eccentricity: pseudo.eccentricity,
      ap: true,
      spwBytes,
      weatherHorizonDays: 45,
    });
    if (!ocm) continue;
    const meta = session.wire.readOcmMeta(ocm);
    if (gpDailyEpochs.has(meta.epochMs)) continue;
    gpDailyEpochs.add(meta.epochMs);
    gpDailyOcms.push({ ocm, epochMs: meta.epochMs, gpCur: pseudo.cur });
  }
  gpDailyOcms.sort((a, b) => a.epochMs - b.epochMs);

  // 3-day cadence subset of causal-GP fits (every 3rd day from evalStart)
  const gp3dOcms = [];
  const gp3dEpochs = new Set();
  let gp3dAttempts = 0;
  for (let dMs = evalStartMs; dMs < evalStopMs; dMs += 3 * DAY_MS) {
    gp3dAttempts++;
    const pseudo = await session.buildCausalPseudoEphemeris(norad, gpList, dMs);
    if (!pseudo) continue;
    const ocm = await session.fitOcm({
      oemBytes: pseudo.oemBytes,
      eccentricity: pseudo.eccentricity,
      ap: true,
      spwBytes,
      weatherHorizonDays: 45,
    });
    if (!ocm) continue;
    const meta = session.wire.readOcmMeta(ocm);
    if (gp3dEpochs.has(meta.epochMs)) continue;
    gp3dEpochs.add(meta.epochMs);
    gp3dOcms.push({ ocm, epochMs: meta.epochMs });
  }
  gp3dOcms.sort((a, b) => a.epochMs - b.epochMs);

  // 3-day precise-48h-seeded fits
  const prec3dOcms = [];
  const prec3dEpochs = new Set();
  let prec3dAttempts = 0;
  const approxEcc = gpList[0]?.e ?? 0.001;
  for (let dMs = evalStartMs; dMs < evalStopMs; dMs += 3 * DAY_MS) {
    prec3dAttempts++;
    const arcStates = [];
    for (let t = dMs - 48 * HOUR_MS; t <= dMs; t += PSEUDO_STEP_MS) {
      const s = stateAtHermite(refSeries, t, 900);
      if (s) arcStates.push(s);
    }
    if (arcStates.length < 48) continue;
    const oemBytes = session.wire.oemBytes(norad, arcStates, "GCRF");
    const ocm = await session.fitOcm({
      oemBytes,
      eccentricity: approxEcc,
      ap: true,
      spwBytes,
      weatherHorizonDays: 45,
    });
    if (!ocm) continue;
    const meta = session.wire.readOcmMeta(ocm);
    if (prec3dEpochs.has(meta.epochMs)) continue;
    prec3dEpochs.add(meta.epochMs);
    prec3dOcms.push({ ocm, epochMs: meta.epochMs });
  }
  prec3dOcms.sort((a, b) => a.epochMs - b.epochMs);

  const runChain = async (entries, fitAttempts) => {
    if (!entries.length) {
      return { fitAttempts, fitSuccesses: 0, sampleErrsM: [], cov: { covN: 0, cov68: 0, cov95: 0, cov997: 0, d2Sum: 0, bad: 0 }, blockCells: [], handover: null };
    }
    const ocms = entries.map((e) => e.ocm);
    const epochs = entries.map((e) => e.epochMs);
    const blended = await session.propagateChain(ocms, evalStartMs, evalStopMs, 3600);
    const unblended = await session.propagateChain(ocms, evalStartMs, evalStopMs, 0);
    if (!blended) {
      return { fitAttempts, fitSuccesses: ocms.length, sampleErrsM: [], cov: { covN: 0, cov68: 0, cov95: 0, cov997: 0, d2Sum: 0, bad: 0 }, blockCells: [], handover: null };
    }
    const scored = scoreTrajectory(blended.lines, blended.covs, refSeries, evalStartMs, evalStopMs, rowKey, config.bootstrap.chainedBlockDays);
    let handover = null;
    if (unblended && epochs.length > 1) {
      const bH = measureHandoverContinuity(blended.lines, epochs, STEP_MS, utcMs);
      const uH = measureHandoverContinuity(unblended.lines, epochs, STEP_MS, utcMs);
      handover = {
        blendedPosJumpsM: bH.posJumpsM,
        blendedVelJumpsMmS: bH.velJumpsMmS,
        unblendedPosJumpsM: uH.posJumpsM,
        unblendedVelJumpsMmS: uH.velJumpsMmS,
      };
    }
    return { fitAttempts, fitSuccesses: ocms.length, ...scored, handover };
  };

  const chained = {
    gp_1d: await runChain(gpDailyOcms, gp1dAttempts),
    gp_3d: await runChain(gp3dOcms, gp3dAttempts),
    precise_3d: await runChain(prec3dOcms, prec3dAttempts),
  };

  // Part B: Single record flown 7, 14, 30, 60, 90 days
  const single = [];
  const leadDays = config.singleRecordLeadDays;
  const maxLeadMs = Math.max(...leadDays) * DAY_MS + 12 * HOUR_MS;
  for (const startIso of config.singleRecordStartEpochs) {
    const startCutoffMs = utcMs(startIso);
    const arms = {};

    const pseudo = await session.buildCausalPseudoEphemeris(norad, gpList, startCutoffMs);
    if (pseudo) {
      const t0 = pseudo.cur.epochMs;
      const sgp4Lines = await session.flySgp4(pseudo.cur, t0, t0 + maxLeadMs, 600, "GCRF");
      if (sgp4Lines) {
        arms.gp_sgp4 = {
          leads: scoreLeads(
            sgp4Lines.map((p) => ({ EPOCH: isoNoZ(p.ms), X: p.r[0], Y: p.r[1], Z: p.r[2] })),
            null,
            refSeries,
            t0,
            leadDays,
            config.singleRecordLeadWindowHours,
          ),
        };
      }
      const xpOcm = await session.fitOcm({ oemBytes: pseudo.oemBytes, eccentricity: pseudo.eccentricity, ap: false, spwBytes, weatherHorizonDays: 95 });
      if (xpOcm) {
        const xpProp = await session.propagateSingle(xpOcm, t0, t0 + maxLeadMs, false);
        if (xpProp) {
          arms.gp_sgp4xp = { leads: scoreLeads(xpProp.lines, null, refSeries, t0, leadDays, config.singleRecordLeadWindowHours) };
        }
      }
      const apOcm = await session.fitOcm({ oemBytes: pseudo.oemBytes, eccentricity: pseudo.eccentricity, ap: true, spwBytes, weatherHorizonDays: 95 });
      if (apOcm) {
        const apProp = await session.propagateSingle(apOcm, t0, t0 + maxLeadMs, true);
        if (apProp) {
          arms.gp_ap = { leads: scoreLeads(apProp.lines, apProp.covs, refSeries, t0, leadDays, config.singleRecordLeadWindowHours) };
        }
      }
    }

    // Precise-48h single-record fit at startCutoffMs
    const arcStates = [];
    for (let t = startCutoffMs - 48 * HOUR_MS; t <= startCutoffMs; t += PSEUDO_STEP_MS) {
      const s = stateAtHermite(refSeries, t, 900);
      if (s) arcStates.push(s);
    }
    if (arcStates.length >= 48) {
      const oemBytes = session.wire.oemBytes(norad, arcStates, "GCRF");
      const pXpOcm = await session.fitOcm({ oemBytes, eccentricity: approxEcc, ap: false, spwBytes, weatherHorizonDays: 95 });
      if (pXpOcm) {
        const pXpProp = await session.propagateSingle(pXpOcm, startCutoffMs, startCutoffMs + maxLeadMs, false);
        if (pXpProp) {
          arms.precise_sgp4xp = { leads: scoreLeads(pXpProp.lines, null, refSeries, startCutoffMs, leadDays, config.singleRecordLeadWindowHours) };
        }
      }
      const pApOcm = await session.fitOcm({ oemBytes, eccentricity: approxEcc, ap: true, spwBytes, weatherHorizonDays: 95 });
      if (pApOcm) {
        const pApProp = await session.propagateSingle(pApOcm, startCutoffMs, startCutoffMs + maxLeadMs, true);
        if (pApProp) {
          arms.precise_ap = { leads: scoreLeads(pApProp.lines, pApProp.covs, refSeries, startCutoffMs, leadDays, config.singleRecordLeadWindowHours) };
        }
      }
    }

    single.push({ startEpoch: startIso, arms });
  }

  return { classId, objectIdx, chained, single };
}

async function runSyntheticSelfCheck(wasmPath) {
  const deps = await loadSdnApDeps(wasmPath);
  const session = createSession(deps, wasmPath);
  const wire = session.wire;
  try {
    // Build synthetic 3-day Keplerian-like OEM + SPW and verify fit -> propagateChain + 90d propagate work.
    const t0 = Date.UTC(2026, 3, 15, 0, 0, 0);
    const spwParts = [];
    const { flatbuffers, SPW } = deps;
    for (let d = -20; d <= 105; d++) {
      const date = new Date(t0 + d * DAY_MS).toISOString().slice(0, 10);
      const b = new flatbuffers.Builder(256);
      SPW.SPW.finishSizePrefixedSPWBuffer(
        b,
        Object.assign(new SPW.SPWT(), {
          DATE: date,
          F107_OBS: 130,
          F107_OBS_CENTER81: 130,
          AP_AVG: 8,
          F107_DATA_TYPE: SPW.F107DataType.OBS,
        }).pack(b),
      );
      spwParts.push(b.asUint8Array().slice());
    }
    const spwBytes = Buffer.concat(spwParts);
    const gp = {
      norad: 99001,
      epoch: "2026-04-15T00:00:00.000",
      epochMs: t0,
      creationMs: t0,
      n: 15.1,
      e: 0.001,
      inc: 53.0,
      raan: 40.0,
      argp: 90.0,
      ma: 15.0,
      bstar: 0.0001,
      ndot: 0,
      nddot: 0,
    };
    const sgp4States = await session.flySgp4(gp, t0 - 2 * DAY_MS, t0, 300, "TEME");
    assert.ok(sgp4States && sgp4States.length > 100);
    const apOcm = await session.fitOcm({
      oemBytes: wire.oemBytes(99001, sgp4States, "TEME"),
      eccentricity: 0.001,
      ap: true,
      spwBytes,
      weatherHorizonDays: 95,
    });
    assert.ok(apOcm && apOcm.length > 500, "synthetic AP fit must succeed");
    const single90 = await session.propagateSingle(apOcm, t0, t0 + 90 * DAY_MS, true);
    assert.ok(single90 && single90.lines.length > 10000 && single90.covs.length === single90.lines.length);
    const chain = await session.propagateChain([apOcm], t0, t0 + 3 * DAY_MS, 3600);
    assert.ok(chain && chain.lines.length === 433 && chain.covs.length === 433);
    console.log(`PASS long-span-accuracy --check (90d single=${single90.lines.length} states, chain=${chain.lines.length} states)`);
  } finally {
    await session.destroy();
  }
}

if (isMainThread) {
  const wasmPath = path.resolve(arg("--wasm", DEFAULT_WASM));
  if (process.argv.includes("--check")) {
    await runSyntheticSelfCheck(wasmPath);
    process.exit(0);
  }

  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const workers = Number(arg("--workers", "8"));
  if (!fs.existsSync(wasmPath)) throw new Error(`Missing sdn-ap 0.7.14 WASM at ${wasmPath}`);

  const deps = await loadSdnApDeps(wasmPath);
  const wire = makeWire(deps);
  const { spwBytes, sha256: gfzSha256 } = wire.buildGfzSpwStream(config.inputs.gfzWeather);

  const jobs = [];
  const allNorads = new Set();
  for (const [classId, info] of Object.entries(config.classes)) {
    info.norads.forEach((norad, idx) => {
      allNorads.add(norad);
      jobs.push({ norad, classId, objectIdx: idx + 1 });
    });
  }

  console.log(`Loading GP history and reference index for ${allNorads.size} satellites...`);
  const { byObject: gpByObj, fileCount: gpFiles } = loadGpHistoryForObjects(config.inputs.gpHistory, allNorads);
  const refByObj = indexReferenceEntries(config.inputs.referenceRoots, allNorads);

  for (const j of jobs) {
    j.gpList = gpByObj.get(j.norad) ?? [];
    j.refEntries = refByObj.get(j.norad) ?? [];
    console.log(`  ${j.classId} #${j.objectIdx} (${j.norad}): gp=${j.gpList.length}, refFiles=${j.refEntries.length}`);
  }

  const queue = [...jobs];
  const results = [];
  const tStart = Date.now();

  await Promise.all(
    Array.from({ length: Math.min(workers, jobs.length) }, async (_, workerIdx) => {
      const worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: { wasmPath, spwBytes, config },
      });
      while (queue.length) {
        const job = queue.shift();
        const res = await new Promise((resolve, reject) => {
          const onMsg = (m) => {
            cleanup();
            if (m.ok) resolve(m.result);
            else reject(new Error(m.error));
          };
          const onErr = (e) => { cleanup(); reject(e); };
          const cleanup = () => {
            worker.off("message", onMsg);
            worker.off("error", onErr);
          };
          worker.on("message", onMsg);
          worker.on("error", onErr);
          worker.postMessage(job);
        });
        results.push(res);
        console.log(
          `[w${workerIdx}] done ${res.classId} #${res.objectIdx} (${results.length}/${jobs.length}, ${((Date.now() - tStart) / 1000).toFixed(1)}s): gp_1d med=${res.chained.gp_1d.sampleErrsM.length ? Math.round(median(res.chained.gp_1d.sampleErrsM)) : "NA"}m`,
        );
      }
      await worker.terminate();
    }),
  );

  const provenance = {
    wasmSha256: sha256(fs.readFileSync(wasmPath)),
    gfzSha256,
    gpFilesRead: gpFiles,
    elapsedSeconds: Number(((Date.now() - tStart) / 1000).toFixed(1)),
  };

  const { summary } = buildAggregates({ config, rawResults: results, provenance, outDir: RESULTS_DIR });
  console.log(`DONE long-span-accuracy in ${provenance.elapsedSeconds}s -> ${RESULTS_DIR}/summary.json`);
  console.log("Headline Part A GP-1d overall:", JSON.stringify(summary.partAChained.gp_1d.overall));
  console.log("Headline Part A GP-3d overall:", JSON.stringify(summary.partAChained.gp_3d.overall));
  console.log("Headline Part A Precise-3d overall:", JSON.stringify(summary.partAChained.precise_3d.overall));
} else {
  const { wasmPath, spwBytes, config } = workerData;
  const deps = await loadSdnApDeps(wasmPath);
  const session = createSession(deps, wasmPath);
  parentPort.on("message", async (job) => {
    try {
      const result = await processSatellite(session, job, Buffer.from(spwBytes), config);
      parentPort.postMessage({ ok: true, result });
    } catch (error) {
      parentPort.postMessage({ ok: false, error: error.stack || error.message });
    }
  });
}
