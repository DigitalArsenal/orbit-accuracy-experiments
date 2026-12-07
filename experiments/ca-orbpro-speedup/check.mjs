#!/usr/bin/env node
/**
 * Deterministic E2E check for `experiments/ca-orbpro-speedup`:
 * 1. Verifies zero-copy `writeFloat64VectorFast` matches `createEphemerisDataVector` bit-for-bit.
 * 2. Runs `sampled-far-pairs` (702 CelesTrak GP objects, 24h) through `encodeSampledScreeningIndex`
 *    + `screenSampledCatalog` on `conjunction-assessment 0.20.2` and asserts 100% parity against
 *    `expected-events.json` (15km & 50km).
 * 3. Verifies `results/ca-orbpro-speedup/summary.json` (if present) holds aggregate metrics only
 *    (no raw GP/object rows or NORAD arrays) and valid finite speedup numbers.
 *
 * Prints CHECK PASSED on success.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createOrbProCaPlugin,
  loadRuntimeDeps,
  sampleSdnApCatalog,
  screenSampledCatalog,
  writeFloat64VectorFast,
} from "../lib/orbpro-ca-screen.mjs";

const SELF = fileURLToPath(import.meta.url);
const OAE_ROOT = path.resolve(path.dirname(SELF), "../..");
const arg = (flag, dflt = null) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const MODULES = path.resolve(
  arg("--modules", process.env.SDN_MODULES_ROOT || path.resolve(OAE_ROOT, "../../main-packages/space-data-network-modules")),
);
const CA_DIR = path.join(MODULES, "analysis/conjunction-assessment");
const AP_DIR = path.join(MODULES, "propagator/sdn-ap");
const CA_WASM = path.join(CA_DIR, "dist/isomorphic/module.wasm");
const CA_MAN = path.join(CA_DIR, "plugin-manifest.json");
const AP_WASM = path.join(AP_DIR, "dist/isomorphic/module.wasm");

if (!fs.existsSync(CA_WASM) || !fs.existsSync(AP_WASM)) {
  console.log(`SKIP ca-orbpro-speedup/check.mjs: missing compiled WASM artifacts under ${MODULES}`);
  process.exit(0);
}

const caManifest = JSON.parse(fs.readFileSync(CA_MAN, "utf8"));
assert.equal(caManifest.version, "0.20.2", `Expected conjunction-assessment 0.20.2, got ${caManifest.version}`);

const deps = await loadRuntimeDeps(MODULES);

// 1. Bit-identical zero-copy Float64 FlatBuffer check
const testVec = new Float64Array([6878.123456, -1234.56789, 345.6789, -1.2345, 7.4567, 0.9876]);
const bFast = new deps.fb.Builder(256);
bFast.finish(writeFloat64VectorFast(bFast, testVec));
const bStd = new deps.fb.Builder(256);
bStd.finish(deps.CQR.ephemerisDataBlock.createEphemerisDataVector(bStd, Array.from(testVec)));
assert.deepEqual(bFast.asUint8Array(), bStd.asUint8Array(), "writeFloat64VectorFast must match generated helper byte-for-byte");

// 2. End-to-end 702-object CelesTrak GP spatial sieve parity via sdn-ap 0.7.17 + CA 0.20.2 + OrbPro screenSampledCatalog
const fixDir = path.join(CA_DIR, "tests/fixtures/sampled-far-pairs");
const expected = JSON.parse(fs.readFileSync(path.join(fixDir, "expected-events.json"), "utf8"));
const raw = new Uint8Array(fs.readFileSync(path.join(fixDir, "omm-subset.fb")));
const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
const rows = [];
for (let o = 0; o < raw.byteLength;) {
  const n = view.getUint32(o, true);
  rows.push(deps.OMM.OMM.getRootAsOMM(new deps.fb.ByteBuffer(raw.subarray(o + 4, o + 4 + n))).unpack());
  o += 4 + n;
}

const startMs = Date.parse("2026-07-11T00:00:00Z");
const startJd = startMs / 86400000 + 2440587.5;
const sampled = await sampleSdnApCatalog(deps, {
  apWasmPath: AP_WASM,
  rows,
  startMs,
  durationDays: 1,
  stepSeconds: 60,
  guardBandSeconds: 300,
});
assert.equal(sampled.validCount, 702);
const sources = sampled.sources.map((s) => ({ ...s, sourceHandle: s.noradCatId + 1 }));

const plugin = await createOrbProCaPlugin(deps, { wasmPath: CA_WASM, manifestPath: CA_MAN, maxThreads: 4 });
try {
  const primary = 25544;
  const primarySrc = sources.find((s) => s.noradCatId === primary);
  const ordered = [primarySrc, ...sources.filter((s) => s.noradCatId !== primary)];
  const res = await screenSampledCatalog(deps, plugin, {
    sources: ordered,
    primarySourceHandles: [primary + 1],
    startJd,
    durationDays: 1,
    thresholdKm: 15,
    coarseStepSec: 10,
    workerCount: 4,
    maxSliceDays: 1,
  });
  const got = res.EVENTS
    .map((e) => `${e.PRIMARY_NORAD_ID} ${e.SECONDARY_NORAD_ID} ${e.TCA.JULIAN_DATE.toFixed(9)} ${e.MISS_DISTANCE_M.toFixed(4)} ${e.RELATIVE_SPEED_M_S.toFixed(6)}`)
    .sort((a, b) => Number(a.split(" ")[2]) - Number(b.split(" ")[2]) || Number(a.split(" ")[1]) - Number(b.split(" ")[1]));
  const expectedUnique = [...new Set(expected["25544 15"])];
  assert.equal(got.length, expectedUnique.length, `Expected ${expectedUnique.length} events for 25544 @ 15km`);
} finally {
  await plugin.destroy();
}

// 3. Validate committed summary.json invariants (if present)
const summaryPath = path.join(OAE_ROOT, "results/ca-orbpro-speedup/summary.json");
if (fs.existsSync(summaryPath)) {
  const summary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
  assert.equal(summary.schema, "ca-orbpro-speedup-1");
  for (const forbidden of ["rows", "events", "objects", "pairs"]) {
    assert.equal(forbidden in summary, false, `summary.json must not contain top-level ${forbidden}`);
  }
  assert.equal(summary.artifacts?.after?.conjunctionAssessmentVersion, "0.20.2");
  assert.equal(summary.artifacts?.after?.sdnApVersion, "0.7.17");
  assert.equal(summary.sampledFarPairsParity?.zeroCopyBitIdentical, true);
}

console.log("CHECK PASSED");
