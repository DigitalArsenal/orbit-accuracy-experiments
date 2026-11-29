#!/usr/bin/env node
// Worker side of the screens for ca-live-messages-076 (stack #1296), adapted from
// experiments/ca-rollup-075/screen-3arm-075.mjs. One process runs one job file:
//   wide        evaluate the eccentric SDN-AP records of one arm once over every sample time of the look-ahead
//   screen-sgp4 screen windows of arm S (public sets on SGP4) with the conjunction-assessment module
//   screen-ocm  screen windows of an arm whose records are $OCM (X, A, O) through the SDN-AP module
//   pairs-sgp4  closest approach of given pairs near given times, arm S
//   pairs-ocm   the same for an $OCM arm
// All propagation, screening and probability are the modules'; this file moves records.
//
//   node screen-core.mjs --job <job.json>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
export const CORE_PATH = SELF;
const DAY_MS = 86400000;

// Degree-12 Chebyshev-Lobatto nodes and DCT-I matrix (as screen-3arm-075.mjs).
export const CHEB_N = 12;
export const CHEB_M = CHEB_N + 1;
export const CHEB_X = new Float64Array(CHEB_M);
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
const jdOfMs = (ms) => ms / DAY_MS + 2440587.5;
const msOfJd = (jd) => (jd - 2440587.5) * DAY_MS;
const jdSplit = (ms) => { const jd = jdOfMs(ms); const jw = Math.floor(jd + 0.5) - 0.5; return [jw, jd - jw]; };
const typeRef = (c) => ({ schemaName: `${c}.fbs`, fileIdentifier: `$${c}`, rootTypeName: c, wireFormat: 'flatbuffer' });

/** Every $OMM / $OCM record of a catalog file (u32 length prefix, either byte order). */
export function splitCatalogAuto(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12) return [];
  const le = view.getUint32(0, true);
  const isLE = le >= 8 && le + 4 <= bytes.length;
  const frames = [];
  for (let at = 0; at + 4 <= bytes.length;) {
    const n = view.getUint32(at, isLE);
    if (n <= 0 || at + 4 + n > bytes.length) break;
    frames.push(bytes.subarray(at + 4, at + 4 + n));
    at += 4 + n;
  }
  return frames;
}

/** The record's position relative to the other object in its radial, in-track, cross-track frame (km). */
export function relRtnKm(rP, vP, rS) {
  const rm = Math.hypot(rP[0], rP[1], rP[2]);
  const R = [rP[0] / rm, rP[1] / rm, rP[2] / rm];
  const h = [rP[1] * vP[2] - rP[2] * vP[1], rP[2] * vP[0] - rP[0] * vP[2], rP[0] * vP[1] - rP[1] * vP[0]];
  const hm = Math.hypot(h[0], h[1], h[2]);
  const N = [h[0] / hm, h[1] / hm, h[2] / hm];
  const T = [N[1] * R[2] - N[2] * R[1], N[2] * R[0] - N[0] * R[2], N[0] * R[1] - N[1] * R[0]];
  const d = [rS[0] - rP[0], rS[1] - rP[1], rS[2] - rP[2]];
  const dot = (u) => +(u[0] * d[0] + u[1] * d[1] + u[2] * d[2]).toFixed(4);
  return [dot(R), dot(T), dot(N)];
}

// Combined position covariance (two 6x6 row-major, km^2) projected on the encounter plane (m^2), as 075.
function projectToBPlane(rA, vA, cA, rB, vB, cB) {
  const rx = rA[0] - rB[0], ry = rA[1] - rB[1], rz = rA[2] - rB[2];
  const vx = vA[0] - vB[0], vy = vA[1] - vB[1], vz = vA[2] - vB[2];
  const vMag = Math.hypot(vx, vy, vz);
  if (!(vMag > 1e-9)) return null;
  const ux = vx / vMag, uy = vy / vMag, uz = vz / vMag;
  const rDotU = rx * ux + ry * uy + rz * uz;
  const px = rx - rDotU * ux, py = ry - rDotU * uy, pz = rz - rDotU * uz;
  let pMag = Math.hypot(px, py, pz);
  let e1x, e1y, e1z;
  if (pMag > 1e-12) { e1x = px / pMag; e1y = py / pMag; e1z = pz / pMag; } else {
    const ax = Math.abs(ux) < 0.9 ? 1 : 0, ay = Math.abs(ux) < 0.9 ? 0 : 1, az = 0;
    const cx = uy * az - uz * ay, cy = uz * ax - ux * az, cz = ux * ay - uy * ax;
    const cm = Math.hypot(cx, cy, cz);
    e1x = cx / cm; e1y = cy / cm; e1z = cz / cm; pMag = 0;
  }
  const e2x = uy * e1z - uz * e1y, e2y = uz * e1x - ux * e1z, e2z = ux * e1y - uy * e1x;
  const C = [0, 1, 2, 6, 7, 8, 12, 13, 14].map((i) => (cA[i] + cB[i]) * 1e6);
  const mv = (x, y, z) => [C[0] * x + C[1] * y + C[2] * z, C[3] * x + C[4] * y + C[5] * z, C[6] * x + C[7] * y + C[8] * z];
  const Ce1 = mv(e1x, e1y, e1z), Ce2 = mv(e2x, e2y, e2z);
  const c11 = e1x * Ce1[0] + e1y * Ce1[1] + e1z * Ce1[2];
  const c12 = e1x * Ce2[0] + e1y * Ce2[1] + e1z * Ce2[2];
  const c22 = e2x * Ce2[0] + e2y * Ce2[1] + e2z * Ce2[2];
  if (![c11, c12, c22].every(Number.isFinite) || c11 <= 0 || c22 <= 0) return null;
  return { cov2d: [c11, c12, c22], miss2d: [pMag * 1000, 0] };
}

async function loadModules(modulesRoot) {
  const CA_DIR = path.join(modulesRoot, 'analysis/conjunction-assessment');
  const req = createRequire(path.join(CA_DIR, 'package.json'));
  const imp = (spec) => import(pathToFileURL(req.resolve(spec)).href);
  const m = {
    CA_DIR,
    CA_WASM: path.join(CA_DIR, 'dist/isomorphic/module.wasm'),
    CA_MAN: JSON.parse(fs.readFileSync(path.join(CA_DIR, 'plugin-manifest.json'), 'utf8')),
    AP_WASM: path.join(modulesRoot, 'propagator/sdn-ap/dist/isomorphic/module.wasm'),
    fb: await imp('flatbuffers'),
    createBrowserModuleHarness: (await imp('space-data-module-sdk/host/browser-module')).createBrowserModuleHarness,
    CQR_MOD: await imp('spacedatastandards.org/lib/js/CQR/main.js'),
    PRW_MOD: await imp('spacedatastandards.org/lib/js/PRW/main.js'),
    PPE_MOD: await imp('spacedatastandards.org/lib/js/PPE/main.js'),
    OCM_MOD: await imp('spacedatastandards.org/lib/js/OCM/main.js'),
    OMM_MOD: await imp('spacedatastandards.org/lib/js/OMM/main.js'),
    PCF_MOD: await imp('spacedatastandards.org/lib/js/PCF/main.js'),
    OEM_MOD: await imp('spacedatastandards.org/lib/js/OEM/main.js'),
    CAT_SCR: await import(pathToFileURL(path.join(CA_DIR, 'gpu/catalogScreen.mjs')).href),
    ALL_VS: await import(pathToFileURL(path.join(CA_DIR, 'gpu/allVsAll.mjs')).href),
  };
  return m;
}

async function openCaHarness(M) {
  const { fb, CQR_MOD } = M;
  const h = await M.createBrowserModuleHarness({ wasmSource: fs.readFileSync(M.CA_WASM), manifest: M.CA_MAN, surface: 'direct', enableBrowserWasiThreads: false });
  const invoke = (methodId, inputs) => h.invoke({ methodId, inputs });
  async function computePc(cov2d, hbrM, miss2d) {
    const [c11, c12, c22] = cov2d;
    const det = c11 * c22 - c12 * c12;
    if (!(det > 0) || !Number.isFinite(det)) return null;
    const tr = c11 + c22;
    const lmin = (tr - Math.sqrt(Math.max(0, tr * tr - 4 * det))) / 2;
    if (!(lmin > 0)) return null;
    const d = Math.sqrt(Math.max(0, (c22 * miss2d[0] ** 2 - 2 * c12 * miss2d[0] * miss2d[1] + c11 * miss2d[1] ** 2) / det));
    const hRad = hbrM / Math.sqrt(lmin);
    const bound = (hbrM * hbrM) / (2 * Math.sqrt(det)) * Math.exp(-(Math.max(0, d - hRad) ** 2) / 2);
    if (bound < 1e-12) return 0;
    const b = new fb.Builder(512);
    const rec = new CQR_MOD.CQRT();
    rec.PROBABILITY_REQUEST = new CQR_MOD.CQRProbabilityRequestT(
      new CQR_MOD.CQRPlaneGeometryT(miss2d[0], miss2d[1], c11, c12, c22, hbrM), CQR_MOD.cqrProbabilityAlgorithm.FOSTER);
    CQR_MOD.CQR.finishCQRBuffer(b, rec.pack(b));
    const r = await invoke('compute_pc', [{ portId: 'request', typeRef: typeRef('CQR'), payload: b.asUint8Array() }]);
    if (r.statusCode !== 0) return null;
    const p = CQR_MOD.CQR.getRootAsCQR(new fb.ByteBuffer(new Uint8Array(r.outputs[0].payload))).unpack().PROBABILITY_RESULT;
    return p?.CONVERGED && Number.isFinite(p.PROBABILITY) ? p.PROBABILITY : null;
  }
  return { invoke, computePc, destroy: () => h.destroy() };
}

function sgp4SourcesNormalized(M, catalog) {
  const { fb, CQR_MOD, OMM_MOD } = M;
  const teme = new CQR_MOD.RFMT(CQR_MOD.RFMUnion.CelestialFrameWrapper, new CQR_MOD.CelestialFrameWrapperT(CQR_MOD.CelestialFrame.TEMEOFDATE), 0, 'TEMEOFDATE');
  return catalog.map((bytes, i) => {
    const omm = OMM_MOD.OMM.getRootAsOMM(new fb.ByteBuffer(bytes)).unpack();
    omm.CENTER_NAME = 'EARTH';
    omm.REFERENCE_FRAME = teme;
    return new CQR_MOD.CQRObjectSourceT(String(omm.NORAD_CAT_ID), `N${omm.NORAD_CAT_ID}`, omm.NORAD_CAT_ID, null, i + 1, 'sgp4', omm);
  });
}

// $PRW DESCRIBE_RESULT frames carrying degree-12 Chebyshev $PPE trajectories for one window (as 075).
function buildPrwFrames(M, { label, winStartMs, nSegs, segSec, statesByTime, validMask, seriesInfo, batchSize = 256 }) {
  const { fb, CQR_MOD, PRW_MOD, PPE_MOD } = M;
  const nObj = seriesInfo.length;
  const halfSec = segSec / 2;
  const segMidsIso = Array.from({ length: nSegs }, (_, s) => new Date(winStartMs + (s + 0.5) * segSec * 1000).toISOString());
  const startIso = new Date(winStartMs).toISOString();
  const stopIso = new Date(winStartMs + nSegs * segSec * 1000).toISOString();
  const prwInst = new PRW_MOD.PRWInstanceT('sdn-ap', `live-${label}`, 1n);
  const temeRfm = new PPE_MOD.RFMT(PPE_MOD.RFMUnion.CelestialFrameWrapper, new PPE_MOD.CelestialFrameWrapperT(PPE_MOD.CelestialFrame.TEMEOFDATE), 0, 'TEMEOFDATE');
  const sources = [], prwFrames = [], dropped = [];
  let curBatch = [];
  const flush = (isFinal) => {
    if (!curBatch.length) return;
    const prw = new PRW_MOD.PRWT();
    prw.DESCRIBE_RESULT = new PRW_MOD.PRWDescribeResultT(prwInst, 1, curBatch, 0n, isFinal);
    const b = new fb.Builder(Math.max(1 << 16, curBatch.length * 4096));
    PRW_MOD.PRW.finishSizePrefixedPRWBuffer(b, prw.pack(b));
    prwFrames.push(b.asUint8Array().slice());
    curBatch = [];
  };
  const cArr = Array.from({ length: 6 }, () => new Array(CHEB_M));
  for (let idx = 0; idx < nObj; idx++) {
    const norad = seriesInfo[idx].norad;
    if (!validMask[idx]) { dropped.push({ norad, jd: jdOfMs(winStartMs) }); continue; }
    const recs = new Array(nSegs);
    for (let s = 0; s < nSegs; s++) {
      const tBase = s * CHEB_N;
      for (let ch = 0; ch < 6; ch++) {
        const dst = cArr[ch];
        for (let k = 0; k < CHEB_M; k++) {
          let sum = 0;
          const rowOff = k * CHEB_M;
          for (let j = 0; j < CHEB_M; j++) sum += CHEB_MAT[rowOff + j] * statesByTime[tBase + j][ch * nObj + idx];
          dst[k] = sum;
        }
      }
      recs[s] = new PPE_MOD.PPEPositionRecordT(segMidsIso[s], halfSec, CHEB_M, PPE_MOD.polynomialBasisType.CHEBYSHEV,
        cArr[0].slice(), cArr[1].slice(), cArr[2].slice(), true, cArr[3].slice(), cArr[4].slice(), cArr[5].slice(), 0, 0);
    }
    const ppe = new PPE_MOD.PPET([], null, 'EARTH', temeRfm, PPE_MOD.timingStandard.UTC, startIso, stopIso,
      PPE_MOD.polynomialBasisType.CHEBYSHEV, recs, [], `ca076-${label}`, segSec, CHEB_M, null);
    const handle = idx + 1;
    sources.push(new CQR_MOD.CQRObjectSourceT(String(norad), `N${norad}`, norad, null, handle));
    curBatch.push(new PRW_MOD.PRWTrajectorySourceT(handle, String(norad), ppe, []));
    if (curBatch.length >= batchSize) flush(false);
  }
  flush(true);
  return { sources, prwFrames, dropped };
}

/** Eccentric or slow SDN-AP records: evaluated in one batch call instead of per sample time (as 075). */
export function isWideOcm(M, ocmBuf) {
  const o = M.OCM_MOD.OCM.getRootAsOCM(new M.fb.ByteBuffer(ocmBuf));
  const me = o.MEAN_ELEMENTS();
  if (!me) return false;
  return me.ECCENTRICITY() >= 0.05 || me.MEAN_MOTION() < 0.5;
}

/** Every sample time of nWin windows of nSegs segments of segSec from t0Ms. */
function allSampleMs(t0Ms, nWin, nSegs, segSec) {
  const totalSegs = nWin * nSegs;
  const msArr = new Float64Array(totalSegs * CHEB_N + 1);
  const halfMs = (segSec / 2) * 1000;
  for (let s = 0; s < totalSegs; s++) {
    const midMs = t0Ms + (s + 0.5) * segSec * 1000;
    for (let j = s === 0 ? 0 : 1; j < CHEB_M; j++) msArr[s * CHEB_N + j] = midMs + CHEB_X[j] * halfMs;
  }
  return msArr;
}

const OCM_WIN_HOURS = 4, OCM_SEG_SEC = 1200;
export const ocmWindowCount = (days) => Math.ceil((days * 24) / OCM_WIN_HOURS - 1e-9);
export const sgp4WindowCount = (days) => Math.ceil((days * 24) / 6 - 1e-9);

function ocmNorad(M, rec) { return M.OCM_MOD.OCM.getRootAsOCM(new M.fb.ByteBuffer(rec)).METADATA()?.NORAD_CAT_ID(); }

async function runWide(M, job) {
  const t = Date.now();
  fs.mkdirSync(job.outDir, { recursive: true });
  const outJson = path.join(job.outDir, `wide-${job.shard}.json`);
  if (fs.existsSync(outJson)) return;
  const nSegs = (OCM_WIN_HOURS * 3600) / OCM_SEG_SEC;
  const buf = fs.readFileSync(job.catalogPath);
  const wide = [];
  for (let i = 0; i < buf.length;) {
    const sz = buf.readUInt32LE(i);
    const slice = buf.subarray(i + 4, i + 4 + sz);
    if (isWideOcm(M, slice)) wide.push({ norad: ocmNorad(M, slice), slice });
    i += 4 + sz;
  }
  const mine = wide.filter((_, idx) => idx % job.of === job.shard);
  const msArr = allSampleMs(job.t0Ms, ocmWindowCount(job.days), nSegs, OCM_SEG_SEC);
  const epochs = Array.from(msArr, (ms) => new Date(ms).toISOString());
  const cfg = new M.PCF_MOD.PCFT();
  cfg.OUTPUT = new M.PCF_MOD.PCFOutputT(M.PCF_MOD.pcfOutputFrame.TEME, 60, 500000, epochs);
  const cfgB = new M.fb.Builder(Math.max(4096, epochs.length * 40));
  cfgB.finish(cfg.pack(cfgB), '$PCF');
  const cfgBytes = cfgB.asUint8Array().slice();
  const apH = await M.createBrowserModuleHarness({ wasmSource: fs.readFileSync(M.AP_WASM), surface: 'direct', initialMemoryBytes: 64 * 1024 * 1024 });
  const nTimes = msArr.length;
  const data = new Float64Array(mine.length * nTimes * 6).fill(NaN);
  const norads = [];
  let ok = 0;
  for (let m = 0; m < mine.length; m++) {
    norads.push(mine[m].norad);
    const r = await apH.invoke({ methodId: 'propagate', inputs: [
      { portId: 'ocm', typeRef: typeRef('OCM'), payload: mine[m].slice },
      { portId: 'configuration', typeRef: typeRef('PCF'), payload: cfgBytes }] });
    if (r.statusCode !== 0) continue;
    const blk = M.OEM_MOD.OEM.getRootAsOEM(new M.fb.ByteBuffer(r.outputs.find((o) => o.portId === 'ephemeris').payload)).EPHEMERIS_DATA_BLOCK(0);
    if (!blk || blk.ephemerisDataLinesLength() !== nTimes) continue;
    const base = m * nTimes * 6;
    for (let k = 0; k < nTimes; k++) {
      const L = blk.EPHEMERIS_DATA_LINES(k), off = base + k * 6;
      data[off] = L.X(); data[off + 1] = L.Y(); data[off + 2] = L.Z();
      data[off + 3] = L.X_DOT(); data[off + 4] = L.Y_DOT(); data[off + 5] = L.Z_DOT();
    }
    ok++;
  }
  await apH.destroy();
  fs.writeFileSync(path.join(job.outDir, `wide-${job.shard}.f64`), Buffer.from(data.buffer));
  fs.writeFileSync(outJson, JSON.stringify({ shard: job.shard, norads, nTimes, okCount: ok, ms: Date.now() - t }));
}

const loadObjects = (p) => new Map(Object.entries(JSON.parse(fs.readFileSync(p, 'utf8'))).map(([k, v]) => [Number(k), v]));
const hbrOf = (objects, a, b) => (objects.get(a)?.radiusM ?? 0.5) + (objects.get(b)?.radiusM ?? 0.5);

// Arm S position uncertainty: the gp-error-model's public-set error model (as 075), RTN strata to TEME.
function makeErmCov(ermJson, objects) {
  const regimes = ermJson.regimes ?? [], ages = ermJson.ageBinsDays ?? [];
  const strata = new Map((ermJson.strata ?? []).map((s) => [`${s.regimeIndex}:${s.ageIndex}`, s.clipped?.covariance ?? s.covariance]));
  return (norad, tcaMs, rKm, vKmS) => {
    const o = objects.get(norad);
    if (!o || !Number.isFinite(o.epochMs)) return null;
    const ageD = Math.max(0, tcaMs - o.epochMs) / DAY_MS;
    const rIdx = regimes.findIndex((rg) => o.hp >= rg.altitudeKm[0] && o.hp < rg.altitudeKm[1] && o.e >= rg.eccentricity[0] && o.e < rg.eccentricity[1]);
    const aIdx = ages.findIndex((ag) => ageD >= ag[0] && ageD < ag[1]);
    const c = strata.get(`${rIdx}:${aIdx}`);
    if (!c || c.length < 6) return null;
    const [rr, tr, tt, nr, nt, nn] = c;
    const rMag = Math.hypot(...rKm);
    const R = rKm.map((x) => x / rMag);
    const h = [rKm[1] * vKmS[2] - rKm[2] * vKmS[1], rKm[2] * vKmS[0] - rKm[0] * vKmS[2], rKm[0] * vKmS[1] - rKm[1] * vKmS[0]];
    const hMag = Math.hypot(...h);
    const N = h.map((x) => x / hMag);
    const T = [N[1] * R[2] - N[2] * R[1], N[2] * R[0] - N[0] * R[2], N[0] * R[1] - N[1] * R[0]];
    const B = [R, T, N], S = [[rr, tr, nr], [tr, tt, nt], [nr, nt, nn]];
    const out = new Float64Array(36);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      let sum = 0;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) sum += B[a][i] * S[a][b] * B[b][j];
      out[i * 6 + j] = sum;
    }
    return out;
  };
}

const keepPair = (job, a, b) => !job.primaries || job.primaries.has(a) || job.primaries.has(b);
const stateKm = (st) => st && st.POSITION && st.VELOCITY
  ? { r: [st.POSITION.X / 1000, st.POSITION.Y / 1000, st.POSITION.Z / 1000], v: [st.VELOCITY.X / 1000, st.VELOCITY.Y / 1000, st.VELOCITY.Z / 1000] } : null;

function eventRow(a, b, tcaJd, missM, speedMS, pc, hasCov, sa, sb) {
  const [x, y] = a < b ? [a, b] : [b, a];
  const [s1, s2] = a < b ? [sa, sb] : [sb, sa];
  const row = { a: x, b: y, t: Math.round(msOfJd(tcaJd)), m: +missM.toFixed(2), v: +speedMS.toFixed(2), pc, cv: hasCov ? 1 : 0 };
  if (s1 && s2) {
    row.alt = +(Math.hypot(...s1.r) - 6378.137).toFixed(1);
    row.rA = relRtnKm(s1.r, s1.v, s2.r);
    row.rB = relRtnKm(s2.r, s2.v, s1.r);
  }
  return row;
}

async function runScreenSgp4(M, job) {
  fs.mkdirSync(job.outDir, { recursive: true });
  const objects = loadObjects(job.objectsPath);
  const ca = await openCaHarness(M);
  const windows = M.CAT_SCR.screenWindows(jdOfMs(job.t0Ms), job.days, 6);
  const catalog = splitCatalogAuto(fs.readFileSync(job.catalogPath));
  const sources = sgp4SourcesNormalized(M, catalog);
  const handle = await M.CAT_SCR.prepareIndex(ca.invoke, sources);
  const norads = sources.map((s) => s.NORAD_CATALOG_ID);
  const controls = { thresholdKm: job.thresholdKm, coarseStepSec: 60, workers: 1, algorithm: 'ALFANO_MAXIMUM' };
  const ermCov = job.ermJsonPath ? makeErmCov(JSON.parse(fs.readFileSync(job.ermJsonPath, 'utf8')), objects) : null;
  for (const k of job.windows) {
    const doneFile = path.join(job.outDir, `win-${String(k).padStart(2, '0')}.json`);
    if (fs.existsSync(doneFile)) continue;
    const w = windows[k], tw = Date.now();
    const run = await M.ALL_VS.screenAllVsAllOnGpu({ invoke: ca.invoke, decodeCatalogResult: M.CAT_SCR.decodeCatalogResult,
      request: M.CAT_SCR.windowRequest(handle, 'TEME', w, controls), thresholdKm: job.thresholdKm, coarseStepSec: 60 });
    const rows = [];
    let withCov = 0;
    for (const e of run.events) {
      const a = e.PRIMARY_NORAD_ID, b = e.SECONDARY_NORAD_ID, tcaJd = e.TCA?.JULIAN_DATE;
      if (!keepPair(job, a, b) || !Number.isFinite(tcaJd)) continue;
      const sa = stateKm(e.PRIMARY_STATE?.STATE), sb = stateKm(e.SECONDARY_STATE?.STATE);
      let pc = null, hasCov = false;
      if (ermCov && sa && sb) {
        const tcaMs = msOfJd(tcaJd);
        const cA = ermCov(a, tcaMs, sa.r, sa.v), cB = ermCov(b, tcaMs, sb.r, sb.v);
        const bp = cA && cB ? projectToBPlane(sa.r, sa.v, cA, sb.r, sb.v, cB) : null;
        if (bp) { hasCov = true; withCov++; pc = await ca.computePc(bp.cov2d, hbrOf(objects, a, b), bp.miss2d); }
      }
      rows.push(eventRow(a, b, tcaJd, e.MISS_DISTANCE_M, e.RELATIVE_SPEED_M_S, pc, hasCov, sa, sb));
    }
    fs.writeFileSync(doneFile, JSON.stringify({ arm: job.arm, windowIndex: k, startJd: w.startJd, durationDays: w.durationDays,
      objects: sources.length, candidates: run.candidates, withCov,
      excluded: run.excluded.map(([i, jd]) => [norads[i], jd, 'propagation refused']),
      events: rows, ms: Date.now() - tw }));
    console.log(`[${job.arm} w${k}] events=${rows.length} cov=${withCov} (${((Date.now() - tw) / 1000).toFixed(1)}s)`);
  }
  await M.CAT_SCR.releaseIndex(ca.invoke, handle);
  await ca.destroy();
}

// An SDN-AP epoch store of a whole $OCM catalog: states, and covariance where the record carries one.
async function openEpochStore(M, bin) {
  const h = await M.createBrowserModuleHarness({ wasmSource: fs.readFileSync(M.AP_WASM), surface: 'direct', initialMemoryBytes: 128 * 1024 * 1024 });
  const lr = await h.invoke({ methodId: 'load_epochs', inputs: [{ portId: 'ocm', typeRef: typeRef('OCM'), payload: bin }] });
  if (lr.statusCode !== 0) throw new Error(`load_epochs failed: ${lr.errorCode} ${lr.errorMessage}`);
  const x = h.instance.exports;
  const n = x.sdnap_epochs_count();
  const infoPtr = x.sdnap_alloc(24);
  const series = [];
  for (let i = 0; i < n; i++) {
    x.sdnap_epochs_series(i, infoPtr, 0, 0);
    series.push(Math.round(new Float64Array(h.memory.buffer, infoPtr, 3)[0]));
  }
  const oneOut = x.sdnap_alloc(48), oneSt = x.sdnap_alloc(4), oneCov = x.sdnap_alloc(288);
  const index = new Map(series.map((norad, i) => [norad, i]));
  const at = (idx, ms, withCov) => {
    const [jw, jf] = jdSplit(ms);
    if (x.sdnap_epochs_at(jw, jf, idx, 1, 0, oneOut, oneSt, withCov ? oneCov : 0) !== 0) return null;
    if (new Int32Array(h.memory.buffer, oneSt, 1)[0] !== 0) return null;
    const sv = Array.from(new Float64Array(h.memory.buffer, oneOut, 6));
    if (!sv.every(Number.isFinite)) return null;
    let cov = null;
    if (withCov) { const c = Array.from(new Float64Array(h.memory.buffer, oneCov, 36)); cov = c.every(Number.isFinite) && c[0] > 0 ? c : null; }
    return { r: sv.slice(0, 3), v: sv.slice(3, 6), cov };
  };
  return { h, x, n, series, index, at, destroy: () => h.destroy() };
}

async function runScreenOcm(M, job) {
  fs.mkdirSync(job.outDir, { recursive: true });
  const objects = loadObjects(job.objectsPath);
  const ca = await openCaHarness(M);
  const windows = M.CAT_SCR.screenWindows(jdOfMs(job.t0Ms), job.days, OCM_WIN_HOURS);
  const nSegs = (OCM_WIN_HOURS * 3600) / OCM_SEG_SEC, nTimes = nSegs * CHEB_N + 1;
  const fullBin = fs.readFileSync(job.catalogPath);
  const wideMap = new Map();
  let fastBin = fullBin;
  if (job.wideDir && fs.existsSync(job.wideDir)) {
    for (const f of fs.readdirSync(job.wideDir).filter((x) => /^wide-\d+\.json$/.test(x)).sort()) {
      const meta = JSON.parse(fs.readFileSync(path.join(job.wideDir, f), 'utf8'));
      const raw = fs.readFileSync(path.join(job.wideDir, f.replace('.json', '.f64')));
      const f64 = new Float64Array(raw.buffer, raw.byteOffset, raw.byteLength / 8);
      meta.norads.forEach((norad, m) => wideMap.set(norad, { f64, base: m * meta.nTimes * 6 }));
    }
    const fast = [];
    for (let i = 0; i < fullBin.length;) {
      const sz = fullBin.readUInt32LE(i);
      if (!wideMap.has(ocmNorad(M, fullBin.subarray(i + 4, i + 4 + sz)))) fast.push(fullBin.subarray(i, i + 4 + sz));
      i += 4 + sz;
    }
    fastBin = Buffer.concat(fast);
  }
  const fastStore = await openEpochStore(M, fastBin);
  const covStore = wideMap.size ? await openEpochStore(M, fullBin) : fastStore;
  const xF = fastStore.x, nFast = fastStore.n;
  const wideNorads = [...wideMap.keys()];
  const seriesInfo = [...fastStore.series.map((norad) => ({ norad })), ...wideNorads.map((norad) => ({ norad }))];
  const nObj = seriesInfo.length;
  const outPtr = xF.sdnap_alloc(6 * nFast * 8), stPtr = xF.sdnap_alloc(nFast * 4);
  const controls = { thresholdKm: job.thresholdKm, coarseStepSec: 60, workers: 1, algorithm: 'ALFANO_MAXIMUM' };

  for (const k of job.windows) {
    const doneFile = path.join(job.outDir, `win-${String(k).padStart(2, '0')}.json`);
    if (fs.existsSync(doneFile)) continue;
    const w = windows[k], tw = Date.now();
    const winStartMs = Math.round(msOfJd(w.startJd));
    const globalOff = k * nSegs * CHEB_N;
    const statesByTime = new Array(nTimes);
    const validMask = new Uint8Array(nObj).fill(1);
    const invalidReason = new Map();
    for (let s = 0; s < nSegs; s++) {
      const midMs = winStartMs + (s + 0.5) * OCM_SEG_SEC * 1000, halfMs = (OCM_SEG_SEC / 2) * 1000;
      for (let j = s === 0 ? 0 : 1; j < CHEB_M; j++) {
        const tIdx = s * CHEB_N + j;
        const [jw, jf] = jdSplit(midMs + CHEB_X[j] * halfMs);
        if (xF.sdnap_epochs_at(jw, jf, 0, nFast, 0, outPtr, stPtr, 0) !== 0) throw new Error('sdnap_epochs_at failed');
        const stArr = new Int32Array(fastStore.h.memory.buffer, stPtr, nFast);
        const fastSv = new Float64Array(fastStore.h.memory.buffer, outPtr, 6 * nFast);
        const sv = new Float64Array(6 * nObj);
        for (let ch = 0; ch < 6; ch++) sv.set(fastSv.subarray(ch * nFast, (ch + 1) * nFast), ch * nObj);
        const check = (i) => {
          const r2 = sv[i] ** 2 + sv[nObj + i] ** 2 + sv[2 * nObj + i] ** 2;
          if (!(r2 >= 6357.0 ** 2 && r2 <= 9.99e5 ** 2) || !Number.isFinite(sv[3 * nObj + i])) { validMask[i] = 0; invalidReason.set(i, 'state outside bounds'); }
        };
        for (let i = 0; i < nFast; i++) {
          if (!validMask[i]) continue;
          if (stArr[i] !== 0) { validMask[i] = 0; invalidReason.set(i, 'propagation refused'); continue; }
          check(i);
        }
        const gT = globalOff + tIdx;
        for (let m = 0; m < wideNorads.length; m++) {
          const i = nFast + m, wm = wideMap.get(wideNorads[m]), off = wm.base + gT * 6;
          for (let ch = 0; ch < 6; ch++) sv[ch * nObj + i] = wm.f64[off + ch];
          if (validMask[i]) check(i);
        }
        statesByTime[tIdx] = sv;
      }
    }
    const { sources, prwFrames, dropped } = buildPrwFrames(M, { label: job.arm, winStartMs, nSegs, segSec: OCM_SEG_SEC, statesByTime, validMask, seriesInfo });
    const handle = await M.CAT_SCR.prepareIndex(ca.invoke, sources, prwFrames);
    const ids = sources.map((s) => s.NORAD_CATALOG_ID);
    const run = await M.ALL_VS.screenAllVsAllOnGpu({ invoke: ca.invoke, decodeCatalogResult: M.CAT_SCR.decodeCatalogResult,
      request: M.CAT_SCR.windowRequest(handle, 'TEME', w, controls), thresholdKm: job.thresholdKm, coarseStepSec: 60 });
    await M.CAT_SCR.releaseIndex(ca.invoke, handle);
    const rows = [];
    let withCov = 0;
    for (const e of run.events) {
      const a = e.PRIMARY_NORAD_ID, b = e.SECONDARY_NORAD_ID, tcaJd = e.TCA?.JULIAN_DATE;
      if (!keepPair(job, a, b) || !Number.isFinite(tcaJd)) continue;
      const iA = covStore.index.get(a), iB = covStore.index.get(b);
      const tcaMs = msOfJd(tcaJd);
      const sA = iA !== undefined ? covStore.at(iA, tcaMs, true) : null, sB = iB !== undefined ? covStore.at(iB, tcaMs, true) : null;
      let pc = null, hasCov = false;
      if (sA?.cov && sB?.cov) {
        const bp = projectToBPlane(sA.r, sA.v, sA.cov, sB.r, sB.v, sB.cov);
        if (bp) { hasCov = true; withCov++; pc = await ca.computePc(bp.cov2d, hbrOf(objects, a, b), bp.miss2d); }
      }
      rows.push(eventRow(a, b, tcaJd, e.MISS_DISTANCE_M, e.RELATIVE_SPEED_M_S, pc, hasCov, sA, sB));
    }
    const dropReasons = new Map([...invalidReason].map(([i, r]) => [seriesInfo[i].norad, r]));
    fs.writeFileSync(doneFile, JSON.stringify({ arm: job.arm, windowIndex: k, startJd: w.startJd, durationDays: w.durationDays,
      objects: nObj, objectsWide: wideNorads.length, objectsScreened: sources.length, candidates: run.candidates, withCov,
      excluded: [...run.excluded.map(([i, jd]) => [ids[i], jd, 'propagation refused']), ...dropped.map((d) => [d.norad, d.jd, dropReasons.get(d.norad) ?? 'state outside bounds'])],
      events: rows, ms: Date.now() - tw }));
    console.log(`[${job.arm} w${k}] screened=${sources.length}/${nObj} events=${rows.length} cov=${withCov} (${((Date.now() - tw) / 1000).toFixed(1)}s)`);
  }
  if (covStore !== fastStore) await covStore.destroy();
  await fastStore.destroy();
  await ca.destroy();
}

// Closest approach of each given pair within +-halfSec of the given time (the miss-distance endpoint).
async function runPairs(M, job) {
  const pairs = JSON.parse(fs.readFileSync(job.pairsPath, 'utf8'));
  const ca = await openCaHarness(M);
  const halfSec = 600, out = [];
  let sgp4Map = null, store = null;
  if (job.type === 'pairs-sgp4') {
    sgp4Map = new Map();
    for (const b of splitCatalogAuto(fs.readFileSync(job.catalogPath))) sgp4Map.set(M.OMM_MOD.OMM.getRootAsOMM(new M.fb.ByteBuffer(b)).NORAD_CAT_ID(), b);
  } else store = await openEpochStore(M, fs.readFileSync(job.catalogPath));
  const ctl = { thresholdKm: 500, coarseStepSec: 5, workers: 1, algorithm: 'ALFANO_MAXIMUM' };
  for (const p of pairs) {
    const startMs = p.t - halfSec * 1000;
    const w = { startJd: jdOfMs(startMs), durationDays: (2 * halfSec) / 86400 };
    let handle = null, reason = null;
    if (sgp4Map) {
      const bA = sgp4Map.get(p.a), bB = sgp4Map.get(p.b);
      if (!bA || !bB) reason = 'object not in arm catalog';
      else handle = await M.CAT_SCR.prepareIndex(ca.invoke, sgp4SourcesNormalized(M, [bA, bB]));
    } else {
      const iA = store.index.get(p.a), iB = store.index.get(p.b);
      if (iA === undefined || iB === undefined) reason = 'object not in arm catalog';
      else {
        const statesByTime = [];
        for (let j = 0; j < CHEB_M && !reason; j++) {
          const ms = p.t + CHEB_X[j] * halfSec * 1000;
          const sA = store.at(iA, ms, false), sB = store.at(iB, ms, false);
          if (!sA || !sB) { reason = 'propagation refused'; break; }
          const arr = new Float64Array(12);
          for (let ch = 0; ch < 6; ch++) { arr[ch * 2] = ch < 3 ? sA.r[ch] : sA.v[ch - 3]; arr[ch * 2 + 1] = ch < 3 ? sB.r[ch] : sB.v[ch - 3]; }
          statesByTime.push(arr);
        }
        if (!reason) {
          const { sources, prwFrames } = buildPrwFrames(M, { label: `${job.arm}-pair`, winStartMs: startMs, nSegs: 1, segSec: 2 * halfSec,
            statesByTime, validMask: new Uint8Array([1, 1]), seriesInfo: [{ norad: p.a }, { norad: p.b }] });
          handle = await M.CAT_SCR.prepareIndex(ca.invoke, sources, prwFrames);
        }
      }
    }
    if (handle === null) { out.push({ ...p, ok: false, reason }); continue; }
    const run = await M.ALL_VS.screenAllVsAllOnGpu({ invoke: ca.invoke, decodeCatalogResult: M.CAT_SCR.decodeCatalogResult,
      request: M.CAT_SCR.windowRequest(handle, 'TEME', w, ctl), thresholdKm: 500, coarseStepSec: 5 });
    await M.CAT_SCR.releaseIndex(ca.invoke, handle);
    const evs = run.events.filter((e) => Number.isFinite(e.TCA?.JULIAN_DATE));
    if (!evs.length) { out.push({ ...p, ok: false, reason: 'no closest approach within 10 minutes' }); continue; }
    evs.sort((x, y) => Math.abs(msOfJd(x.TCA.JULIAN_DATE) - p.t) - Math.abs(msOfJd(y.TCA.JULIAN_DATE) - p.t));
    const e = evs[0];
    out.push({ ...p, ok: true, missM: +e.MISS_DISTANCE_M.toFixed(2), tcaMs: Math.round(msOfJd(e.TCA.JULIAN_DATE)) });
  }
  if (store) await store.destroy();
  await ca.destroy();
  fs.writeFileSync(job.outPath, JSON.stringify(out));
}

/** Merge an arm's windows: drop events at or after an object's first refusal, and window-edge duplicates (as 075). */
export function mergeArmWindows(dir, nWin) {
  const all = [], cutoffs = new Map(), reasons = new Map();
  let sumMs = 0, candidates = 0;
  for (let k = 0; k < nWin; k++) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, `win-${String(k).padStart(2, '0')}.json`), 'utf8'));
    sumMs += d.ms; candidates += d.candidates || 0;
    for (const [norad, jd, why] of d.excluded ?? []) {
      if (!(cutoffs.get(norad) <= jd)) { cutoffs.set(norad, jd); reasons.set(norad, why); }
    }
    all.push(...d.events);
  }
  const cutMs = new Map([...cutoffs].map(([n, jd]) => [n, msOfJd(jd)]));
  all.sort((x, y) => x.t - y.t);
  const kept = [];
  for (const e of all) {
    if ((cutMs.has(e.a) && e.t >= cutMs.get(e.a)) || (cutMs.has(e.b) && e.t >= cutMs.get(e.b))) continue;
    let dup = false;
    for (let i = kept.length - 1; i >= 0 && e.t - kept[i].t <= 2; i--) if (kept[i].a === e.a && kept[i].b === e.b) { dup = true; break; }
    if (!dup) kept.push(e);
  }
  const byReason = {};
  for (const r of reasons.values()) byReason[r] = (byReason[r] ?? 0) + 1;
  return { events: kept, excludedObjects: cutoffs.size, excludedByReason: byReason, sumWindowMs: sumMs, candidates };
}

if (process.argv[1] === SELF) {
  const i = process.argv.indexOf('--job');
  const job = JSON.parse(fs.readFileSync(process.argv[i + 1], 'utf8'));
  if (job.primariesPath) job.primaries = new Set(JSON.parse(fs.readFileSync(job.primariesPath, 'utf8')));
  const M = await loadModules(job.modulesRoot);
  if (job.type === 'wide') await runWide(M, job);
  else if (job.type === 'screen-sgp4') await runScreenSgp4(M, job);
  else if (job.type === 'screen-ocm') await runScreenOcm(M, job);
  else if (job.type === 'pairs-sgp4' || job.type === 'pairs-ocm') await runPairs(M, job);
  else throw new Error(`unknown job type ${job.type}`);
  process.exit(0);
}
