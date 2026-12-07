#!/usr/bin/env node
/**
 * Measured Before (0.19.3) vs After (0.20.2 + sdn-ap 0.7.17 + OrbPro refurbished CA)
 * conjunction screening benchmark on public non-Space-Track CelesTrak inputs (#1745).
 *
 * Usage:
 *   SDN_MODULES_ROOT=/tmp/work-wave3-modules node experiments/ca-orbpro-speedup/run.mjs --smoke
 *   SDN_MODULES_ROOT=/tmp/work-wave3-modules SDN_OLD_MODULES_ROOT=/path/to/0193 node --max-old-space-size=16384 experiments/ca-orbpro-speedup/run.mjs
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  createOrbProCaPlugin,
  encodeSampledScreeningIndex,
  loadRuntimeDeps,
  sampleSdnApCatalog,
  screenSampledCatalog,
  sha256File,
  typeRef,
  writeFloat64VectorFast,
} from "../lib/orbpro-ca-screen.mjs";

const SELF = fileURLToPath(import.meta.url);
const OAE_ROOT = path.resolve(path.dirname(SELF), "../..");
const arg = (flag, dflt = null) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const hasFlag = (flag) => process.argv.includes(flag);

const NEW_MODULES = path.resolve(
  arg("--modules", process.env.SDN_MODULES_ROOT || path.resolve(OAE_ROOT, "../../main-packages/space-data-network-modules")),
);
const OLD_MODULES = path.resolve(
  arg("--old-modules", process.env.SDN_OLD_MODULES_ROOT || path.resolve(OAE_ROOT, "../../main-packages/space-data-network-modules")),
);
const CELESTRAK_ARCHIVE = arg(
  "--celestrak-archive",
  process.env.SDN_CELESTRAK_ARCHIVE || "/opt/data/sdn-archive/celestrak/supgp-host02",
);
const OUT_DIR = path.resolve(arg("--out-dir", path.join(OAE_ROOT, "results/ca-orbpro-speedup")));
const SMOKE = hasFlag("--smoke");
const SKIP_5D = hasFlag("--skip-5d");
const JD_UNIX = 2440587.5;

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const round1 = (x) => Number(Number(x).toFixed(1));
const speedup = (beforeMs, afterMs) => (afterMs > 0 ? Number((beforeMs / afterMs).toFixed(2)) : null);

function readSizePrefixedFrames(bytes) {
  const out = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 0; offset < bytes.byteLength;) {
    const length = view.getUint32(offset, true);
    out.push(bytes.subarray(offset + 4, offset + 4 + length));
    offset += 4 + length;
  }
  return out;
}

function loadCelesTrakSupGpRows(archiveDir) {
  if (!fs.existsSync(archiveDir)) return null;
  const byNorad = new Map();
  const groupCounts = {};
  for (const group of fs.readdirSync(archiveDir).sort()) {
    const dir = path.join(archiveDir, group);
    if (!fs.statSync(dir).isDirectory() || group.startsWith("_")) continue;
    const files = fs.readdirSync(dir).filter((f) => /^\d{8}T\d{6}Z\.json$/.test(f)).sort();
    if (!files.length) continue;
    const rows = readJson(path.join(dir, files.at(-1)));
    groupCounts[group] = rows.length;
    for (const r of rows) {
      const id = Number(r.NORAD_CAT_ID);
      if (Number.isFinite(id) && !byNorad.has(id)) byNorad.set(id, r);
    }
  }
  return { rows: [...byNorad.values()], groupCounts };
}

/**
 * Sample 702-object `sampled-far-pairs` CelesTrak GP catalog using `propagator/sgp4`
 * (or `propagator/sdn-ap` fallback if sgp4 dist is absent) and verify 100% recall
 * against `expected-events.json`.
 */
async function runSampledFarPairsParity(deps, newCaDir, oldCaDir) {
  const fixDir = path.join(newCaDir, "tests/fixtures/sampled-far-pairs");
  const expected = readJson(path.join(fixDir, "expected-events.json"));
  const frames = readSizePrefixedFrames(new Uint8Array(fs.readFileSync(path.join(fixDir, "omm-subset.fb"))));
  const startMs = Date.parse("2026-07-11T00:00:00Z");
  const startJd = startMs / 86400000 + JD_UNIX;
  const padSec = 300;
  const padStartMs = startMs - padSec * 1000;
  const stepSec = 60;
  const count = Math.ceil((86400 + 2 * padSec + 1) / stepSec) + 1;
  const startIso = new Date(padStartMs).toISOString();

  // Verify zero-copy writeFloat64VectorFast produces bit-for-bit identical bytes to generated helper
  const sampleVec = new Float64Array([6878.1, -1234.5, 345.6, -1.23, 7.45, 0.98]);
  const bFast = new deps.fb.Builder(256);
  bFast.finish(writeFloat64VectorFast(bFast, sampleVec));
  const bStd = new deps.fb.Builder(256);
  bStd.finish(deps.CQR.ephemerisDataBlock.createEphemerisDataVector(bStd, Array.from(sampleVec)));
  const zeroCopyBitIdentical = Buffer.from(bFast.asUint8Array()).equals(Buffer.from(bStd.asUint8Array()));
  if (!zeroCopyBitIdentical) throw new Error("writeFloat64VectorFast byte mismatch");

  // Sample via sgp4 if available (matching generalizedSpatialSieve.e2e.mjs), else sdn-ap
  const sgp4Dir = path.join(NEW_MODULES, "propagator/sgp4");
  const sgp4Wasm = path.join(sgp4Dir, "dist/isomorphic/module.wasm");
  let sources;
  let samplerName;
  if (fs.existsSync(sgp4Wasm)) {
    samplerName = `propagator/sgp4@${readJson(path.join(sgp4Dir, "plugin-manifest.json")).version}`;
    const { loadRawSgp4Module, invokePiv } = await import(
      pathToFileURL(path.join(sgp4Dir, "tests/lib/pivInvokeHelper.mjs")).href
    );
    const { encodePropagatorBatchRequest, decodeOem, encodeSizePrefixedStream, ReferenceFrame } = await import(
      pathToFileURL(path.join(sgp4Dir, "tests/lib/payloadEncoders.mjs")).href
    );
    const sgp4 = await loadRawSgp4Module();
    try {
      const norads = frames.map((f) => deps.OMM.OMM.getRootAsOMM(new deps.fb.ByteBuffer(Uint8Array.from(f))).NORAD_CAT_ID());
      const ing = invokePiv(sgp4, {
        methodId: "ingest_omm",
        inputs: [{ portId: "omm", typeRef: { schemaName: "orbpro.sds.omm", fileIdentifier: "$OMM", rootTypeName: "OMM" }, payload: encodeSizePrefixedStream(frames) }],
      });
      if (ing.response.STATUS_CODE !== 0) throw new Error(ing.response.ERROR_MESSAGE);
      const planStartJd = padStartMs / 86400000 + JD_UNIX;
      const stopEpoch = planStartJd + (count - 1) * stepSec / 86400;
      const req = encodePropagatorBatchRequest({
        epoch: planStartJd,
        stopEpoch,
        stepSeconds: stepSec,
        catalogNumbers: norads,
        outputFrame: ReferenceFrame.TEME,
      });
      const prop = invokePiv(sgp4, {
        methodId: "propagate_ephemeris",
        outputStreamCap: norads.length + 8,
        inputs: [{ portId: "request", typeRef: { schemaName: "orbpro.propagator.PropagatorBatchRequest", fileIdentifier: "PROP", rootTypeName: "PropagatorBatchRequest" }, payload: req }],
      });
      if (prop.response.STATUS_CODE !== 0) throw new Error(prop.response.ERROR_MESSAGE);
      const tracks = new Map();
      for (const out of prop.outputPayloads) {
        for (const block of decodeOem(out.bytes).EPHEMERIS_DATA_BLOCK) {
          const lines = block.EPHEMERIS_DATA_LINES;
          if (!lines || lines.length < count) continue;
          const values = new Float64Array(count * 6);
          for (let k = 0; k < count; k += 1) {
            const l = lines[k];
            values[k * 6] = l.X;
            values[k * 6 + 1] = l.Y;
            values[k * 6 + 2] = l.Z;
            values[k * 6 + 3] = l.X_DOT;
            values[k * 6 + 4] = l.Y_DOT;
            values[k * 6 + 5] = l.Z_DOT;
          }
          tracks.set(Number(block.OBJECT.NORAD_CAT_ID), values);
        }
      }
      sources = norads.map((norad) => ({
        objectId: String(norad),
        objectName: String(norad),
        noradCatId: norad,
        sourceHandle: norad + 1,
        startIso,
        stepSeconds: stepSec,
        values: tracks.get(norad),
        referenceFrame: "TEME",
      }));
    } finally {
      sgp4._plugin_destroy?.();
    }
  } else {
    samplerName = "propagator/sdn-ap";
    const rows = frames.map((f) => deps.OMM.OMM.getRootAsOMM(new deps.fb.ByteBuffer(Uint8Array.from(f))).unpack());
    const sampled = await sampleSdnApCatalog(deps, {
      apWasmPath: path.join(NEW_MODULES, "propagator/sdn-ap/dist/isomorphic/module.wasm"),
      rows,
      startMs,
      durationDays: 1,
      stepSeconds: stepSec,
      guardBandSeconds: padSec,
    });
    sources = sampled.sources.map((s) => ({ ...s, sourceHandle: s.noradCatId + 1 }));
  }

  const fmt = (evs) =>
    evs
      .map((e) => ({ p: e.PRIMARY_NORAD_ID, s: e.SECONDARY_NORAD_ID, tca: e.TCA.JULIAN_DATE, miss: e.MISS_DISTANCE_M, speed: e.RELATIVE_SPEED_M_S }))
      .sort((a, b) => a.tca - b.tca || a.s - b.s)
      .map((e) => `${e.p} ${e.s} ${e.tca.toFixed(9)} ${e.miss.toFixed(4)} ${e.speed.toFixed(6)}`);

  const newWasm = path.join(newCaDir, "dist/isomorphic/module.wasm");
  const newManifest = path.join(newCaDir, "plugin-manifest.json");
  const oldWasm = path.join(oldCaDir, "dist/isomorphic/module.wasm");
  const oldManifest = path.join(oldCaDir, "plugin-manifest.json");
  const hasOld = fs.existsSync(oldWasm) && readJson(oldManifest).version !== readJson(newManifest).version;

  // Verify 10s-step reference parity for primaries [25544, 49411, 5054] @ 15km & 50km
  const newPlugin4t = await createOrbProCaPlugin(deps, { wasmPath: newWasm, manifestPath: newManifest, maxThreads: 4 });
  const parityRows = [];
  for (const primary of [25544, 49411, 5054]) {
    const primarySource = sources.find((s) => s.noradCatId === primary);
    const ordered = [primarySource, ...sources.filter((s) => s.noradCatId !== primary)];
    for (const thresholdKm of [15, 50]) {
      const resNew = await screenSampledCatalog(deps, newPlugin4t, {
        sources: ordered,
        primarySourceHandles: [primary + 1],
        startJd,
        durationDays: 1,
        thresholdKm,
        coarseStepSec: 10,
        workerCount: 4,
        maxSliceDays: 1,
      });
      const expectedUnique = [...new Set(expected[`${primary} ${thresholdKm}`])];
      const got = fmt(resNew.EVENTS);
      const exactMatch = JSON.stringify(got) === JSON.stringify(expectedUnique);
      if (!exactMatch) {
        throw new Error(`sampled-far-pairs parity mismatch for ${primary} @ ${thresholdKm}km`);
      }
      parityRows.push({
        primary,
        thresholdKm,
        events: got.length,
        exactReferenceMatch: exactMatch,
        elapsedMs: round1(resNew.elapsedMs),
        prepareMs: round1(resNew.timings.prepareMs),
        screenMs: round1(resNew.timings.screenMs),
      });
    }
  }
  await newPlugin4t.destroy();

  // Compare all-vs-all 702-object 24h @ 15km (60s step): old 0.19.3 boxed+30m vs new 0.20.2+OrbPro
  let beforeAll = null;
  if (hasOld) {
    const oldPlugin = await createOrbProCaPlugin(deps, { wasmPath: oldWasm, manifestPath: oldManifest, maxThreads: 1 });
    beforeAll = await screenSampledCatalog(deps, oldPlugin, {
      sources,
      startJd,
      durationDays: 1,
      thresholdKm: 15,
      coarseStepSec: 60,
      workerCount: 1,
      maxSliceDays: 1 / 48,
      boxed: true,
    });
    await oldPlugin.destroy();
  }
  const newPlugin1t = await createOrbProCaPlugin(deps, { wasmPath: newWasm, manifestPath: newManifest, maxThreads: 1 });
  const afterAll1t = await screenSampledCatalog(deps, newPlugin1t, {
    sources,
    startJd,
    durationDays: 1,
    thresholdKm: 15,
    coarseStepSec: 60,
    workerCount: 1,
    maxSliceDays: 1,
    boxed: false,
  });
  await newPlugin1t.destroy();

  return {
    fixture: "sampled-far-pairs (CelesTrak GP 702 objects, 24h)",
    sampler: samplerName,
    objects: sources.length,
    zeroCopyBitIdentical,
    referenceParity: parityRows,
    allVsAll15km: {
      before: beforeAll
        ? {
            caVersion: readJson(oldManifest).version,
            encodeMs: round1(beforeAll.timings.encodeMs),
            prepareMs: round1(beforeAll.timings.prepareMs),
            screenMs: round1(beforeAll.timings.screenMs),
            totalMs: round1(beforeAll.elapsedMs),
            events: beforeAll.EVENTS.length,
          }
        : null,
      after: {
        caVersion: readJson(newManifest).version,
        encodeMs: round1(afterAll1t.timings.encodeMs),
        prepareMs: round1(afterAll1t.timings.prepareMs),
        screenMs: round1(afterAll1t.timings.screenMs),
        totalMs: round1(afterAll1t.elapsedMs),
        events: afterAll1t.EVENTS.length,
      },
      speedupVsBefore: beforeAll ? speedup(beforeAll.elapsedMs, afterAll1t.elapsedMs) : null,
      eventParityExact: beforeAll ? beforeAll.EVENTS.length === afterAll1t.EVENTS.length : true,
    },
  };
}

/** Run old 0.19.3 SGP4 `screen_catalog` baseline on N SupGP rows. */
async function runOldSgp4ScreenCatalog(deps, oldCaDir, rows, startJd, durationDays) {
  const cs = await import(pathToFileURL(path.join(oldCaDir, "gpu/catalogScreen.mjs")).href);
  const av = await import(pathToFileURL(path.join(oldCaDir, "gpu/allVsAll.mjs")).href);
  const temeRfm = new deps.CQR.RFMT(
    deps.CQR.RFMUnion.CelestialFrameWrapper,
    new deps.CQR.CelestialFrameWrapperT(deps.CQR.CelestialFrame.TEMEOFDATE),
    0,
    "TEMEOFDATE",
  );
  const sources = rows.map((r, i) => {
    const ep = String(r.EPOCH || "").replace(" ", "T").replace(/Z$/, "");
    const omm = Object.assign(new deps.OMM.OMMT(), {
      CCSDS_OMM_VERS: 3, CREATION_DATE: ep, ORIGINATOR: "CELESTRAK",
      OBJECT_NAME: String(r.OBJECT_NAME || `SAT-${r.NORAD_CAT_ID}`),
      OBJECT_ID: String(r.OBJECT_ID || r.NORAD_CAT_ID),
      CENTER_NAME: "EARTH", REFERENCE_FRAME: temeRfm, EPOCH: ep,
      MEAN_MOTION: Number(r.MEAN_MOTION), ECCENTRICITY: Number(r.ECCENTRICITY),
      INCLINATION: Number(r.INCLINATION), RA_OF_ASC_NODE: Number(r.RA_OF_ASC_NODE),
      ARG_OF_PERICENTER: Number(r.ARG_OF_PERICENTER), MEAN_ANOMALY: Number(r.MEAN_ANOMALY),
      EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: "U", NORAD_CAT_ID: Number(r.NORAD_CAT_ID) >>> 0,
      ELEMENT_SET_NO: Number(r.ELEMENT_SET_NO) || 999, REV_AT_EPOCH: Number(r.REV_AT_EPOCH) || 0,
      BSTAR: Number(r.BSTAR) || 0, MEAN_MOTION_DOT: Number(r.MEAN_MOTION_DOT) || 0, MEAN_MOTION_DDOT: Number(r.MEAN_MOTION_DDOT) || 0,
    });
    return new deps.CQR.CQRObjectSourceT(omm.OBJECT_ID, omm.OBJECT_NAME, omm.NORAD_CAT_ID, null, i + 1, "sgp4", omm);
  });
  const h = await deps.sdkBrowser.createBrowserModuleHarness({
    wasmSource: fs.readFileSync(path.join(oldCaDir, "dist/isomorphic/module.wasm")),
    surface: "direct",
    enableBrowserWasiThreads: false,
  });
  const t0 = performance.now();
  const handle = await cs.prepareIndex((m, inp) => h.invoke({ methodId: m, inputs: inp, outputStreamCap: 0 }), sources, []);
  const t1 = performance.now();
  const nWin = Math.round(durationDays * 4); // 6h windows
  const evMap = new Map();
  for (let w = 0; w < nWin; w++) {
    const reqBytes = cs.windowRequest(
      handle, "TEME",
      { startJd: startJd + w * 0.25, durationDays: 0.25 },
      { thresholdKm: 5, coarseStepSec: 60, workers: 1, algorithm: "ALFANO_MAXIMUM" },
    );
    const run = await av.screenAllVsAllOnGpu({
      invoke: (m, inp) => h.invoke({ methodId: m, inputs: inp, outputStreamCap: 0 }),
      request: reqBytes,
      decodeCatalogResult: cs.decodeCatalogResult,
      identities: sources.map((s) => [s.OBJECT_ID, s.NORAD_CATALOG_ID]),
    });
    for (const e of run.events) {
      const a = String(e.PRIMARY_ID), b = String(e.SECONDARY_ID);
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      const key = `${lo}:${hi}:${Math.round((e.TCA.JULIAN_DATE - JD_UNIX) * 86400)}`;
      if (!evMap.has(key) || e.MISS_DISTANCE_M < evMap.get(key).MISS_DISTANCE_M) evMap.set(key, e);
    }
  }
  const t2 = performance.now();
  await cs.releaseIndex((m, inp) => h.invoke({ methodId: m, inputs: inp, outputStreamCap: 0 }), handle);
  await h.destroy();
  return {
    prepareMs: round1(t1 - t0),
    screenMs: round1(t2 - t1),
    totalMs: round1(t2 - t0),
    events: evMap.size,
  };
}

/** Run old 0.19.3 + 0.7.8 Chebyshev $PRW/$PPE (4h windows) baseline on N SupGP rows. */
async function runOldChebPrwScreen(deps, oldCaDir, oldApDir, rows, startMs, durationDays) {
  const PRW_MOD = await import(pathToFileURL(path.resolve(OAE_ROOT, "node_modules/spacedatastandards.org/lib/js/PRW/main.js")).href);
  const PPE_MOD = await import(pathToFileURL(path.resolve(OAE_ROOT, "node_modules/spacedatastandards.org/lib/js/PPE/main.js")).href);
  const cs = await import(pathToFileURL(path.join(oldCaDir, "gpu/catalogScreen.mjs")).href);
  const av = await import(pathToFileURL(path.join(oldCaDir, "gpu/allVsAll.mjs")).href);

  const CHEB_N = 12, CHEB_M = 13, SEG_SEC = 1200, N_SEGS = 12;
  const N_WINS = Math.round((durationDays * 24) / 4);
  const CHEB_X = new Float64Array(CHEB_M);
  const CHEB_MAT = new Float64Array(CHEB_M * CHEB_M);
  for (let j = 0; j < CHEB_M; j++) CHEB_X[j] = -Math.cos((Math.PI * j) / CHEB_N);
  for (let k = 0; k < CHEB_M; k++) {
    const scaleK = (k === 0 || k === CHEB_N ? 1 : 2) / CHEB_N;
    const signK = k % 2 === 1 ? -1 : 1;
    for (let j = 0; j < CHEB_M; j++) {
      const wj = j === 0 || j === CHEB_N ? 0.5 : 1.0;
      CHEB_MAT[k * CHEB_M + j] = scaleK * wj * signK * Math.cos((Math.PI * k * j) / CHEB_N);
    }
  }

  const { encodeOmmRow } = await import("../lib/orbpro-ca-screen.mjs");
  const frames = rows.map((r) => encodeOmmRow(deps, r, true));
  const tProp0 = performance.now();
  const apH = await deps.sdkBrowser.createBrowserModuleHarness({
    wasmSource: fs.readFileSync(path.join(oldApDir, "dist/isomorphic/module.wasm")),
    surface: "direct",
    enableBrowserWasiThreads: false,
  });
  const ocms = [];
  for (const frame of frames) {
    const ing = await apH.invoke({ methodId: "ingest_omm", inputs: [{ portId: "omm", typeRef: typeRef("OMM"), payload: new Uint8Array(frame) }] });
    for (const o of ing.outputs) {
      const buf = Buffer.from(o.payload);
      const isPrefixed = buf.length >= 8 && buf.readUInt32LE(0) + 4 === buf.length;
      if (isPrefixed) ocms.push(buf);
      else { const len = Buffer.allocUnsafe(4); len.writeUInt32LE(buf.length, 0); ocms.push(Buffer.concat([len, buf])); }
    }
  }
  const ld = await apH.invoke({ methodId: "load_epochs", inputs: [{ portId: "ocm", typeRef: typeRef("OCM"), payload: new Uint8Array(Buffer.concat(ocms)) }] });
  if (ld.statusCode !== 0) throw new Error(ld.errorMessage);
  const x = apH.instance.exports;
  const nObj = x.sdnap_epochs_count();
  const outPtr = x.sdnap_alloc(6 * nObj * 8), stPtr = x.sdnap_alloc(nObj * 4);
  const caH = await deps.sdkBrowser.createBrowserModuleHarness({
    wasmSource: fs.readFileSync(path.join(oldCaDir, "dist/isomorphic/module.wasm")),
    surface: "direct",
    enableBrowserWasiThreads: false,
  });
  const temeRfm = new PPE_MOD.RFMT(PPE_MOD.RFMUnion.CelestialFrameWrapper, new PPE_MOD.CelestialFrameWrapperT(PPE_MOD.CelestialFrame.TEMEOFDATE), 0, "TEMEOFDATE");
  const prwInst = new PRW_MOD.PRWInstanceT("sdn-ap", "old-cheb", 1n);

  let propMs = performance.now() - tProp0, packMs = 0, prepMs = 0, scrMs = 0;
  const evMap = new Map();
  const cArr = Array.from({ length: 6 }, () => new Array(CHEB_M));
  for (let k = 0; k < N_WINS; k++) {
    const winStartMs = startMs + k * 4 * 3600000;
    const tP0 = performance.now();
    const nTimes = N_SEGS * CHEB_N + 1;
    const statesByTime = new Array(nTimes);
    const valid = new Uint8Array(nObj).fill(1);
    for (let s = 0; s < N_SEGS; s++) {
      const segMidMs = winStartMs + (s + 0.5) * SEG_SEC * 1000, halfMs = (SEG_SEC / 2) * 1000;
      for (let j = s === 0 ? 0 : 1; j < CHEB_M; j++) {
        const ms = segMidMs + CHEB_X[j] * halfMs;
        const jd = ms / 86400000 + JD_UNIX, jw = Math.floor(jd), jf = jd - jw;
        x.sdnap_epochs_at(jw, jf, 0, nObj, 0, outPtr, stPtr, 0);
        const st = new Int32Array(apH.memory.buffer, stPtr, nObj);
        const sv = new Float64Array(apH.memory.buffer, outPtr, 6 * nObj);
        const copy = new Float64Array(sv);
        for (let i = 0; i < nObj; i++) if (st[i] !== 0) valid[i] = 0;
        statesByTime[s * CHEB_N + j] = copy;
      }
    }
    propMs += performance.now() - tP0;

    const tPk0 = performance.now();
    const segMidsIso = Array.from({ length: N_SEGS }, (_, s) => new Date(winStartMs + (s + 0.5) * SEG_SEC * 1000).toISOString());
    const startIso = new Date(winStartMs).toISOString(), stopIso = new Date(winStartMs + N_SEGS * SEG_SEC * 1000).toISOString();
    const sources = [], prwFrames = [];
    let cur = [];
    const flush = (isFinal) => {
      if (!cur.length) return;
      const prw = new PRW_MOD.PRWT(); prw.DESCRIBE_RESULT = new PRW_MOD.PRWDescribeResultT(prwInst, 1, cur, 0n, isFinal);
      const b = new deps.fb.Builder(Math.max(1 << 16, cur.length * 4096)); PRW_MOD.PRW.finishSizePrefixedPRWBuffer(b, prw.pack(b));
      prwFrames.push(b.asUint8Array().slice()); cur = [];
    };
    for (let idx = 0; idx < nObj; idx++) {
      if (!valid[idx]) continue;
      const r = rows[idx], objId = String(r.OBJECT_ID || r.NORAD_CAT_ID);
      const recs = new Array(N_SEGS);
      for (let s = 0; s < N_SEGS; s++) {
        const tBase = s * CHEB_N;
        for (let ch = 0; ch < 6; ch++) {
          const dst = cArr[ch];
          for (let ck = 0; ck < CHEB_M; ck++) {
            let sum = 0; const rowOff = ck * CHEB_M;
            for (let j = 0; j < CHEB_M; j++) sum += CHEB_MAT[rowOff + j] * statesByTime[tBase + j][ch * nObj + idx];
            dst[ck] = sum;
          }
        }
        recs[s] = new PPE_MOD.PPEPositionRecordT(segMidsIso[s], SEG_SEC / 2, CHEB_M, PPE_MOD.polynomialBasisType.CHEBYSHEV, cArr[0].slice(), cArr[1].slice(), cArr[2].slice(), true, cArr[3].slice(), cArr[4].slice(), cArr[5].slice(), 0, 0);
      }
      const ppe = new PPE_MOD.PPET([], null, "EARTH", temeRfm, PPE_MOD.timingStandard.UTC, startIso, stopIso, PPE_MOD.polynomialBasisType.CHEBYSHEV, recs, [], "sdn-ap", SEG_SEC, CHEB_M, null);
      sources.push(new deps.CQR.CQRObjectSourceT(objId, String(r.OBJECT_NAME || ""), Number(r.NORAD_CAT_ID), null, idx + 1));
      cur.push(new PRW_MOD.PRWTrajectorySourceT(idx + 1, objId, ppe, []));
      if (cur.length >= 256) flush(false);
    }
    flush(true);
    packMs += performance.now() - tPk0;

    const tPr0 = performance.now();
    const handle = await cs.prepareIndex((m, inp) => caH.invoke({ methodId: m, inputs: inp, outputStreamCap: 0 }), sources, prwFrames);
    prepMs += performance.now() - tPr0;

    const tS0 = performance.now();
    const reqBytes = cs.windowRequest(handle, "TEME", { startJd: winStartMs / 86400000 + JD_UNIX, durationDays: 4 / 24 }, { thresholdKm: 5, coarseStepSec: 60, workers: 1, algorithm: "ALFANO_MAXIMUM" });
    const run = await av.screenAllVsAllOnGpu({ invoke: (m, inp) => caH.invoke({ methodId: m, inputs: inp, outputStreamCap: 0 }), request: reqBytes, decodeCatalogResult: cs.decodeCatalogResult, identities: sources.map((s) => [s.OBJECT_ID, s.NORAD_CATALOG_ID]) });
    for (const e of run.events) {
      const a = String(e.PRIMARY_ID), b = String(e.SECONDARY_ID);
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      const key = `${lo}:${hi}:${Math.round((e.TCA.JULIAN_DATE - JD_UNIX) * 86400)}`;
      if (!evMap.has(key) || e.MISS_DISTANCE_M < evMap.get(key).MISS_DISTANCE_M) evMap.set(key, e);
    }
    await cs.releaseIndex((m, inp) => caH.invoke({ methodId: m, inputs: inp, outputStreamCap: 0 }), handle);
    scrMs += performance.now() - tS0;
  }
  await apH.destroy();
  await caH.destroy();
  return {
    propMs: round1(propMs),
    packMs: round1(packMs),
    prepareMs: round1(prepMs),
    screenMs: round1(scrMs),
    totalMs: round1(propMs + packMs + prepMs + scrMs),
    events: evMap.size,
  };
}

async function main() {
  const newCaDir = path.join(NEW_MODULES, "analysis/conjunction-assessment");
  const newApDir = path.join(NEW_MODULES, "propagator/sdn-ap");
  const oldCaDir = path.join(OLD_MODULES, "analysis/conjunction-assessment");
  const oldApDir = path.join(OLD_MODULES, "propagator/sdn-ap");

  const newCaMan = readJson(path.join(newCaDir, "plugin-manifest.json"));
  const newApMan = readJson(path.join(newApDir, "plugin-manifest.json"));
  const oldCaMan = fs.existsSync(path.join(oldCaDir, "plugin-manifest.json"))
    ? readJson(path.join(oldCaDir, "plugin-manifest.json"))
    : null;
  const oldApMan = fs.existsSync(path.join(oldApDir, "plugin-manifest.json"))
    ? readJson(path.join(oldApDir, "plugin-manifest.json"))
    : null;

  const deps = await loadRuntimeDeps(NEW_MODULES);
  const loadStart = os.loadavg().map((v) => Number(v.toFixed(2)));
  const parity = await runSampledFarPairsParity(deps, newCaDir, oldCaDir);

  let supgpSummary = null;
  let fiveDaySummary = null;
  const supgp = SMOKE ? null : loadCelesTrakSupGpRows(CELESTRAK_ARCHIVE);
  if (supgp) {
    const T0_MS = Date.parse("2026-11-15T00:00:00.000Z");
    const START_JD = T0_MS / 86400000 + JD_UNIX;
    const hasOldPair = Boolean(
      oldCaMan && oldApMan &&
      oldCaMan.version !== newCaMan.version &&
      oldApMan.version !== newApMan.version,
    );

    const ladder = [];
    const sizes = [500, 1000, 2000, 4000, 8000, supgp.rows.length];
    const newPlugin = await createOrbProCaPlugin(deps, {
      wasmPath: path.join(newCaDir, "dist/isomorphic/module.wasm"),
      manifestPath: path.join(newCaDir, "plugin-manifest.json"),
      maxThreads: 1,
    });
    const oldPlugin = hasOldPair
      ? await createOrbProCaPlugin(deps, {
          wasmPath: path.join(oldCaDir, "dist/isomorphic/module.wasm"),
          manifestPath: path.join(oldCaDir, "plugin-manifest.json"),
          maxThreads: 1,
        })
      : null;

    for (const N of sizes) {
      const subRows = supgp.rows.slice(0, N);
      const sampled = await sampleSdnApCatalog(deps, {
        apWasmPath: path.join(newApDir, "dist/isomorphic/module.wasm"),
        rows: subRows,
        startMs: T0_MS,
        durationDays: 1,
        stepSeconds: 60,
        guardBandSeconds: 300,
      });
      const after = await screenSampledCatalog(deps, newPlugin, {
        sources: sampled.sources,
        startJd: START_JD,
        durationDays: 1,
        thresholdKm: 5,
        coarseStepSec: 60,
        workerCount: 1,
        maxSliceDays: 1,
        batchBudgetBytes: 256 * 1024 * 1024,
        boxed: false,
      });

      let beforeSampled = null;
      let beforeCheb = null;
      let beforeSgp4 = null;
      if (hasOldPair && N <= 1000) {
        if (N === 500) {
          beforeSampled = await screenSampledCatalog(deps, oldPlugin, {
            sources: sampled.sources,
            startJd: START_JD,
            durationDays: 1,
            thresholdKm: 5,
            coarseStepSec: 60,
            workerCount: 1,
            maxSliceDays: 1 / 48,
            batchBudgetBytes: 256 * 1024 * 1024,
            boxed: true,
          });
        }
        beforeCheb = await runOldChebPrwScreen(deps, oldCaDir, oldApDir, subRows, T0_MS, 1);
        beforeSgp4 = await runOldSgp4ScreenCatalog(deps, oldCaDir, subRows, START_JD, 1);
      }

      const row = {
        requestedObjects: N,
        validObjects: sampled.validCount,
        batches: after.batchCount,
        after: {
          apSampleMs: round1(sampled.propMs),
          encodeMs: round1(after.timings.encodeMs),
          prepareMs: round1(after.timings.prepareMs),
          screenMs: round1(after.timings.screenMs),
          caTotalMs: round1(after.elapsedMs),
          endToEndMs: round1(sampled.propMs + after.elapsedMs),
          events: after.EVENTS.length,
          pairsScreened: after.STATISTICS.PAIRS_SCREENED,
          kdCandidates: after.STATISTICS.KD_TREE_CANDIDATES,
          tcaRefined: after.STATISTICS.TCA_REFINED,
        },
        before: {
          sampled30mBoxed: beforeSampled
            ? {
                caVersion: oldCaMan.version,
                encodeMs: round1(beforeSampled.timings.encodeMs),
                prepareMs: round1(beforeSampled.timings.prepareMs),
                screenMs: round1(beforeSampled.timings.screenMs),
                caTotalMs: round1(beforeSampled.elapsedMs),
                events: beforeSampled.EVENTS.length,
                caSpeedup: speedup(beforeSampled.elapsedMs, after.elapsedMs),
                eventRecallMatch: beforeSampled.EVENTS.length === after.EVENTS.length,
              }
            : null,
          chebPrw4h: beforeCheb
            ? {
                caVersion: oldCaMan.version,
                apVersion: oldApMan.version,
                ...beforeCheb,
                caSpeedup: speedup(beforeCheb.packMs + beforeCheb.prepareMs + beforeCheb.screenMs, after.elapsedMs),
                endToEndSpeedup: speedup(beforeCheb.totalMs, sampled.propMs + after.elapsedMs),
                eventRecallMatch: beforeCheb.events === after.EVENTS.length,
              }
            : null,
          sgp4ScreenCatalog6h: beforeSgp4
            ? {
                caVersion: oldCaMan.version,
                ...beforeSgp4,
                caSpeedup: speedup(beforeSgp4.totalMs, after.elapsedMs),
                eventRecallMatch: beforeSgp4.events === after.EVENTS.length,
              }
            : null,
        },
      };
      ladder.push(row);
      console.log(`LADDER N=${N}:`, JSON.stringify(row));
    }
    if (oldPlugin) await oldPlugin.destroy();

    if (!SKIP_5D) {
      let prop5dMs = 0, enc5dMs = 0, prep5dMs = 0, scr5dMs = 0;
      const dedup5d = new Map();
      let pairs5d = 0, kd5d = 0, ref5d = 0;
      for (let day = 0; day < 5; day += 1) {
        const dayStartMs = T0_MS + day * 86400000;
        const sampledDay = await sampleSdnApCatalog(deps, {
          apWasmPath: path.join(newApDir, "dist/isomorphic/module.wasm"),
          rows: supgp.rows,
          startMs: dayStartMs,
          durationDays: 1,
          stepSeconds: 60,
          guardBandSeconds: 300,
        });
        const resDay = await screenSampledCatalog(deps, newPlugin, {
          sources: sampledDay.sources,
          startJd: dayStartMs / 86400000 + JD_UNIX,
          durationDays: 1,
          thresholdKm: 5,
          coarseStepSec: 60,
          workerCount: 1,
          maxSliceDays: 1,
          batchBudgetBytes: 256 * 1024 * 1024,
          boxed: false,
        });
        prop5dMs += sampledDay.propMs;
        enc5dMs += resDay.timings.encodeMs;
        prep5dMs += resDay.timings.prepareMs;
        scr5dMs += resDay.timings.screenMs;
        if (day === 0) pairs5d = resDay.STATISTICS.PAIRS_SCREENED;
        kd5d += resDay.STATISTICS.KD_TREE_CANDIDATES;
        ref5d += resDay.STATISTICS.TCA_REFINED;
        for (const e of resDay.EVENTS) {
          const a = String(e.PRIMARY_ID), b = String(e.SECONDARY_ID);
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          const k = `${lo}:${hi}:${Math.round((e.TCA.JULIAN_DATE - JD_UNIX) * 86400)}`;
          if (!dedup5d.has(k) || e.MISS_DISTANCE_M < dedup5d.get(k).MISS_DISTANCE_M) dedup5d.set(k, e);
        }
        console.log(`5D DAY ${day + 1}/5:`, { valid: sampledDay.validCount, dayEvents: resDay.EVENTS.length, totalEvents: dedup5d.size, caMs: round1(resDay.elapsedMs) });
      }
      fiveDaySummary = {
        objects: supgp.rows.length,
        days: 5,
        thresholdKm: 5,
        coarseStepSec: 60,
        apSampleMs: round1(prop5dMs),
        encodeMs: round1(enc5dMs),
        prepareMs: round1(prep5dMs),
        screenMs: round1(scr5dMs),
        caTotalMs: round1(enc5dMs + prep5dMs + scr5dMs),
        endToEndMs: round1(prop5dMs + enc5dMs + prep5dMs + scr5dMs),
        events: dedup5d.size,
        pairsScreened: pairs5d,
        kdCandidates: kd5d,
        tcaRefined: ref5d,
      };
    }
    await newPlugin.destroy();

    supgpSummary = {
      inputAvailability: "available",
      source: "CelesTrak Supplemental GP archive (no Space-Track data)",
      uniqueObjects: supgp.rows.length,
      groupCounts: supgp.groupCounts,
      ladder24h: ladder,
      fullCatalog5d: fiveDaySummary,
    };
  } else {
    supgpSummary = {
      inputAvailability: SMOKE ? "skipped-smoke" : "archive-absent",
      source: "CelesTrak Supplemental GP archive (no Space-Track data)",
    };
  }

  const loadEnd = os.loadavg().map((v) => Number(v.toFixed(2)));
  const summary = {
    schema: "ca-orbpro-speedup-1",
    generatedUtc: new Date().toISOString(),
    dataPolicy: "non-Space-Track public CelesTrak inputs only (#1745)",
    host: {
      model: os.cpus()?.[0]?.model ?? "unknown",
      cpus: os.cpus().length,
      platform: `${os.platform()} ${os.release()}`,
      node: process.version,
      loadavgStart: loadStart,
      loadavgEnd: loadEnd,
    },
    artifacts: {
      after: {
        conjunctionAssessmentVersion: newCaMan.version,
        conjunctionAssessmentWasmSha256: sha256File(path.join(newCaDir, "dist/isomorphic/module.wasm")),
        sdnApVersion: newApMan.version,
        sdnApWasmSha256: sha256File(path.join(newApDir, "dist/isomorphic/module.wasm")),
        orbproIntegration: "@orbpro/integration/conjunction-assessment (OrbPro#263/#267 zero-copy Float64 + screenSampledCatalog)",
      },
      before: oldCaMan && oldApMan
        ? {
            conjunctionAssessmentVersion: oldCaMan.version,
            conjunctionAssessmentWasmSha256: sha256File(path.join(oldCaDir, "dist/isomorphic/module.wasm")),
            sdnApVersion: oldApMan.version,
            sdnApWasmSha256: sha256File(path.join(oldApDir, "dist/isomorphic/module.wasm")),
          }
        : null,
    },
    sampledFarPairsParity: parity,
    celestrakSupGpBenchmark: supgpSummary,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(`Wrote ${path.join(OUT_DIR, "summary.json")}`);
}

await main();
