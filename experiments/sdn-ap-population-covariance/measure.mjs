#!/usr/bin/env node
// Stack #2852: is the uncertainty an SDN-AP record states realistic when the record is made from public element sets only?
//
// For every test of the public-sets-only benchmark (experiments/ca-rollup-075/amendment6-public-vectors.mjs: its tests.json and
// prep.json, copied into runs/public-gp-covariance-realism/), the catalog builder makes the SDN-AP record from the public sets
// created before the start, exactly as that benchmark does; SDN-AP flies it with its covariance to each lead; the precise orbit
// at that time (never used by any program) gives the error. Per lead the row keeps the position error and the stated position
// covariance, both in GCRF and in the truth's RTN axes, and d^2 = e' P^-1 e.
//
//   SDN_MODULES_ROOT=<modules checkout> node experiments/public-gp-covariance-realism/measure.mjs --workers 20 [--limit n] [--out <dir>]
// Modules compute; this file moves records and does the 3x3 algebra of the score.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DAY_MS, HOUR_MS, nowUtc, isoNoZ, utcMs, dayStr, loadSdsAndSdk, gpJsonToOmm, buildArchivedSpwRecords, buildCatalogBatch } from '../ca-rollup-075/amendment6-lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const MODULES = process.env.SDN_MODULES_ROOT || path.resolve(OAE, '../../main-packages/space-data-network-modules');
const ARCHIVE = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const RUN = path.join(OAE, 'runs/public-gp-covariance-realism');
const RUN_OUT = path.join(OAE, 'runs/sdn-ap-population-covariance');
const OUT = arg('--out', path.join(RUN_OUT, 'errors'));
export const LEADS_H = [1, 3, 6, 12, 24, 48, 72, 96, 120, 144, 168, 192];
const STEP_MS = 300000;

// RTN axes of the truth state: R along r, N along r x v, T = N x R.
function rtnAxes(r, v) {
  const n = (a) => { const m = Math.hypot(...a); return a.map((x) => x / m); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const R = n(r), N = n(cross(r, v)), T = cross(N, R);
  return [R, T, N];
}
const mul = (A, B) => A.map((row) => B[0].map((_, j) => row.reduce((s, x, k) => s + x * B[k][j], 0)));
const tr = (A) => A[0].map((_, j) => A.map((row) => row[j]));
function inv3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!(det > 0)) return null;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}

async function runWorker(shard, workers, limit) {
  const outFile = path.join(OUT, `rows-${shard}.jsonl`);
  if (fs.existsSync(outFile)) { console.log(`w${shard}: ${outFile} exists, skipping`); return; }
  const meta = JSON.parse(fs.readFileSync(path.join(RUN, 'prep.json'), 'utf8'));
  let tests = JSON.parse(fs.readFileSync(path.join(RUN, 'tests.json'), 'utf8'));
  if (limit) tests = tests.slice(0, limit);
  const mine = tests.filter((_, i) => i % workers === shard).sort((a, b) => a.norad - b.norad || a.cutoffMs - b.cutoffMs);
  const sds = await loadSdsAndSdk(MODULES);
  const { fb, sdkBrowser, sdkIso, OCM_MOD, OEM_MOD, PCF_MOD, frame, pack } = sds;
  const manifest = (dir) => JSON.parse(fs.readFileSync(path.join(MODULES, dir, 'plugin-manifest.json'), 'utf8'));
  const reusable = {
    chain: await sdkIso.createStandaloneHarness('browser', path.join(MODULES, 'flows/catalog-builder/dist/isomorphic/module.wasm'), { surface: 'direct', enableBrowserWasiThreads: false }),
    gp: await sdkBrowser.createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(MODULES, 'analysis/gp-error-model/dist/isomorphic/module.wasm')), manifest: manifest('analysis/gp-error-model'), surface: 'direct' }),
    composer: await sdkBrowser.createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(MODULES, 'analysis/catalog-composer/dist/isomorphic/module.wasm')), manifest: manifest('analysis/catalog-composer'), surface: 'direct' }),
  };
  const ap = await sdkBrowser.createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(MODULES, 'propagator/sdn-ap/dist/isomorphic/module.wasm')), surface: 'direct', initialMemoryBytes: 64 * 1024 * 1024 });

  let truthNorad = null, truthAll = null;
  const truthFor = (norad) => {
    if (truthNorad === norad) return truthAll;
    const byBucket = new Map();
    for (const f of meta.truthFilesByNorad[String(norad)] || []) {
      let blk;
      try { blk = OEM_MOD.OEM.getSizePrefixedRootAsOEM(new fb.ByteBuffer(new Uint8Array(fs.readFileSync(f)))).unpack().EPHEMERIS_DATA_BLOCK?.[0]; } catch { continue; }
      for (const L of blk?.EPHEMERIS_DATA_LINES || []) {
        const ms = utcMs(L.EPOCH);
        if (!Number.isFinite(ms)) continue;
        const k = Math.round(ms / STEP_MS);
        if (!byBucket.has(k)) byBucket.set(k, { ms, r: [L.X, L.Y, L.Z], v: [L.X_DOT, L.Y_DOT, L.Z_DOT] });
      }
    }
    truthNorad = norad; truthAll = [...byBucket.values()].sort((a, b) => a.ms - b.ms);
    return truthAll;
  };
  const nearest = (all, ms) => {
    let lo = 0, hi = all.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (all[m].ms < ms) lo = m + 1; else hi = m; }
    const c = [all[lo - 1], all[lo]].filter(Boolean).sort((a, b) => Math.abs(a.ms - ms) - Math.abs(b.ms - ms))[0];
    return c && Math.abs(c.ms - ms) <= STEP_MS / 2 ? c : null;
  };
  const spw = new Map();
  const rows = [];
  const t0 = Date.now();
  for (let idx = 0; idx < mine.length; idx++) {
    const t = mine[idx];
    const startMs = t.cutoffMs;
    const sets = (t.sets || []).filter((s) => s.creationMs <= startMs && s.epochMs < startMs).sort((a, b) => a.epochMs - b.epochMs);
    if (!sets.length) continue;
    const all = truthFor(t.norad);
    const truth = LEADS_H.map((h) => nearest(all, startMs + h * HOUR_MS));
    if (truth.filter(Boolean).length < 3) continue;
    const day = dayStr(startMs);
    if (!spw.has(day)) spw.set(day, buildArchivedSpwRecords({ archiveRoot: ARCHIVE, firstDate: dayStr(startMs - 45 * DAY_MS), lastDate: dayStr(startMs + 50 * DAY_MS), cutoffDate: day, evidencePath: `${outFile}.${day}.weather.json`, sds }));
    const built = await buildCatalogBatch({
      modulesRoot: MODULES, sds, kind: 'sdn-ap', nowMs: startMs,
      seeds: new Map([[t.norad, gpJsonToOmm(sets.at(-1).row, sds, true)]]),
      historyByNorad: new Map([[t.norad, sets.map((s) => ({ ms: s.epochMs, buf: gpJsonToOmm(s.row, sds, true) }))]]),
      weatherRecords: spw.get(day), reusable,
    });
    const rec = built.get(t.norad);
    if (!rec) continue;
    let fitRmsKm = null, covRealism = null, fitStart = null, fitStop = null, odEpoch = null;
    try {
      const o = OCM_MOD.OCM.getRootAsOCM(new fb.ByteBuffer(new Uint8Array(rec.ocmBuf))).unpack();
      fitRmsKm = o.ORBIT_DETERMINATION?.FIT_STATISTICS?.FIT_RMS_KM ?? null;
      fitStart = o.ORBIT_DETERMINATION?.FIT_STATISTICS?.FIT_START ?? null;
      fitStop = o.ORBIT_DETERMINATION?.FIT_STATISTICS?.FIT_STOP ?? null;
      odEpoch = o.ORBIT_DETERMINATION?.OD_EPOCH ?? null;
      covRealism = o.COV_REALISM ? JSON.parse(JSON.stringify(o.COV_REALISM)) : null;
    } catch {}
    const leads = LEADS_H.filter((_, i) => truth[i]);
    const epochs = leads.map((h) => isoNoZ(truth[LEADS_H.indexOf(h)].ms));
    const cfg = Object.assign(new PCF_MOD.PCFT(), { OUTPUT: Object.assign(new PCF_MOD.PCFOutputT(), { FRAME: PCF_MOD.pcfOutputFrame.GCRF, STEP_SECONDS: 60, MAXIMUM_STATES: 1000, EPOCHS: epochs }) });
    const r = await ap.invoke({ methodId: 'propagate', inputs: [frame('ocm', 'OCM', rec.ocmBuf), frame('configuration', 'PCF', pack(cfg, 'PCF', false))] });
    if (r.statusCode !== 0) { rows.push(JSON.stringify({ key: t.key, group: t.group, norad: t.norad, startUtc: new Date(startMs).toISOString(), refused: r.statusCode })); continue; }
    const blk = OEM_MOD.OEM.getRootAsOEM(new fb.ByteBuffer(r.outputs.find((x) => x.portId === 'ephemeris').payload)).unpack().EPHEMERIS_DATA_BLOCK?.[0];
    const lines = blk?.EPHEMERIS_DATA_LINES || [], covs = blk?.COVARIANCE_MATRIX_LINES || [];
    const at = {};
    leads.forEach((h, i) => {
      const T = truth[LEADS_H.indexOf(h)], L = lines[i], C = covs[i];
      if (!L) return;
      const e = [L.X - T.r[0], L.Y - T.r[1], L.Z - T.r[2]];
      const rtn = rtnAxes(T.r, T.v);
      const eRtn = rtn.map((ax) => ax[0] * e[0] + ax[1] * e[1] + ax[2] * e[2]);
      const dv = [L.X_DOT - T.v[0], L.Y_DOT - T.v[1], L.Z_DOT - T.v[2]];
      const out = { e: eRtn.map((x) => +x.toPrecision(6)), ev: rtn.map((ax) => +(ax[0] * dv[0] + ax[1] * dv[1] + ax[2] * dv[2]).toPrecision(6)) };
      if (C) {
        const P = [[C.CX_X, C.CY_X, C.CZ_X], [C.CY_X, C.CY_Y, C.CZ_Y], [C.CZ_X, C.CZ_Y, C.CZ_Z]];
        const Pi = inv3(P);
        out.d2 = Pi ? +e.reduce((s, x, a) => s + x * Pi[a].reduce((q, y, b) => q + y * e[b], 0), 0).toPrecision(6) : null;
        const Prtn = mul(mul(rtn, P), tr(rtn));
        out.P = [Prtn[0][0], Prtn[1][0], Prtn[1][1], Prtn[2][0], Prtn[2][1], Prtn[2][2]].map((x) => +x.toPrecision(6));
      }
      at[String(h)] = out;
    });
    rows.push(JSON.stringify({ key: t.key, group: t.group, norad: t.norad, startUtc: new Date(startMs).toISOString(), seedEpochMs: sets.at(-1).epochMs, fitStart, fitStop, odEpoch, reason: rec.reason, fitRmsKm, covRealism, covLines: covs.length, at }));
    if ((idx + 1) % 25 === 0 || idx + 1 === mine.length) console.log(`${nowUtc()} w${shard}/${workers} ${idx + 1}/${mine.length} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  fs.writeFileSync(outFile, rows.join('\n') + '\n');
}

const shard = arg('--shard');
const workers = Number(arg('--workers', '16'));
const limit = Number(arg('--limit', '0')) || 0;
fs.mkdirSync(OUT, { recursive: true });
if (shard !== null) {
  await runWorker(Number(shard), workers, limit);
} else {
  const kids = [];
  for (let i = 0; i < workers; i++) {
    const args = [SELF, '--shard', String(i), '--workers', String(workers), '--out', OUT, ...(limit ? ['--limit', String(limit)] : [])];
    kids.push(new Promise((resolve) => { const p = spawn(process.execPath, ['--max-old-space-size=4096', ...args], { stdio: 'inherit' }); p.on('exit', (code) => resolve(code)); }));
  }
  const codes = await Promise.all(kids);
  console.log(`${nowUtc()} done: worker exits ${codes.join(',')}`);
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}
