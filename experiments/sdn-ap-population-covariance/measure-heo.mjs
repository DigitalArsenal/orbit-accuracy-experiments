#!/usr/bin/env node
// Stack #2852 / #2884: HEO (eccentricity >= 0.25) population covariance measurement for SDN-AP 0.7.26.
//
// Truth: archived NASA SPDF SSCWeb GEI J2000 1-minute positions for THEMIS-A (30580), THEMIS-D (30797),
// and THEMIS-E (30798) under /opt/data/sdn-archive/hac/sscweb-themis/themis-ade-*.json (2026-09-06..2026-12-03).
// Public GP sets: archived /opt/data/sdn-archive/spacetrack/gp_history/by-creation/2026/ strictly causal
// (creationMs <= cutoffMs && epochMs < cutoffMs).
//
//   SDN_MODULES_ROOT=<modules checkout> node experiments/sdn-ap-population-covariance/measure-heo.mjs --workers 6 [--limit n] [--out <dir>]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DAY_MS, HOUR_MS, nowUtc, isoNoZ, utcMs, dayStr, loadSdsAndSdk, gpJsonToOmm, buildArchivedSpwRecords, buildCatalogBatch } from '../ca-rollup-075/amendment6-lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const MODULES = process.env.SDN_MODULES_ROOT || path.resolve(OAE, '../../main-packages/space-data-network-modules');
const ARCHIVE = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const RUN_OUT = path.join(OAE, 'runs/sdn-ap-population-covariance');
const OUT = arg('--out', path.join(RUN_OUT, 'errors-heo'));
const LEADS_H = [1, 3, 6, 12, 24, 48, 72, 96, 120, 144, 168, 192];
const HEO_SATS = [
  { id: 'themisa', norad: 30580, name: 'THEMIS A' },
  { id: 'themisd', norad: 30797, name: 'THEMIS D' },
  { id: 'themise', norad: 30798, name: 'THEMIS E' },
];
const NORAD_SET = new Set(HEO_SATS.map((s) => s.norad));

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

// Load 1-minute GEI J2000 truth for THEMIS A/D/E with 4th-order centered velocity (km/s).
function loadThemisTruth() {
  const dir = path.join(ARCHIVE, 'hac/sscweb-themis');
  const files = fs.readdirSync(dir).filter((f) => /^themis-ade-\d+\.json$/.test(f)).sort();
  const byNorad = new Map(HEO_SATS.map((s) => [s.norad, new Map()]));
  const idToNorad = new Map(HEO_SATS.map((s) => [s.id, s.norad]));
  for (const f of files) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const entry of d[1].Result[1].Data[1]) {
      const rec = entry[1];
      const norad = idToNorad.get(rec.Id);
      if (!norad) continue;
      const map = byNorad.get(norad);
      const ts = rec.Time[1];
      const c = rec.Coordinates[1][0][1];
      const X = c.X[1], Y = c.Y[1], Z = c.Z[1];
      for (let i = 0; i < ts.length; i++) {
        const ms = Date.parse(ts[i][1]);
        if (!Number.isFinite(ms)) continue;
        const k = Math.round(ms / 60000);
        if (!map.has(k)) map.set(k, { ms: k * 60000, r: [X[i], Y[i], Z[i]] });
      }
    }
  }
  const out = new Map();
  for (const [norad, map] of byNorad) {
    const pts = [...map.values()].sort((a, b) => a.ms - b.ms);
    const withVel = [];
    for (let i = 2; i + 2 < pts.length; i++) {
      const m2 = pts[i - 2], m1 = pts[i - 1], c = pts[i], p1 = pts[i + 1], p2 = pts[i + 2];
      if (c.ms - m1.ms !== 60000 || m1.ms - m2.ms !== 60000 || p1.ms - c.ms !== 60000 || p2.ms - p1.ms !== 60000) continue;
      const v = [0, 1, 2].map((a) => (-p2.r[a] + 8 * p1.r[a] - 8 * m1.r[a] + m2.r[a]) / (12 * 60));
      withVel.push({ ms: c.ms, r: c.r, v });
    }
    out.set(norad, withVel);
  }
  return out;
}

function nearest(all, ms) {
  let lo = 0, hi = all.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (all[m].ms < ms) lo = m + 1; else hi = m; }
  const c = [all[lo - 1], all[lo]].filter(Boolean).sort((a, b) => Math.abs(a.ms - ms) - Math.abs(b.ms - ms))[0];
  return c && Math.abs(c.ms - ms) <= 90000 ? c : null;
}

// Extract and cache public GP sets for THEMIS A/D/E from archived 2026 gp_history (Aug 20 .. Dec 04).
function loadOrBuildHeoTests(truthByNorad) {
  const cachePath = path.join(OUT, 'heo-tests.json');
  if (fs.existsSync(cachePath)) return JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  const gpDir = path.join(ARCHIVE, 'spacetrack/gp_history/by-creation/2026');
  const files = fs.readdirSync(gpDir)
    .filter((f) => f.endsWith('.json.gz') && f >= '2026-08-20' && f <= '2026-12-05')
    .sort();
  console.log(`${nowUtc()} scanning ${files.length} archived GP files for THEMIS A/D/E...`);
  const rawByNorad = new Map(HEO_SATS.map((s) => [s.norad, new Map()]));
  for (const f of files) {
    let arr;
    try { arr = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(gpDir, f)))); } catch { continue; }
    for (const row of arr) {
      const id = Number(row.NORAD_CAT_ID);
      if (!NORAD_SET.has(id)) continue;
      if (!(Number(row.ECCENTRICITY) >= 0.25)) continue;
      const epochMs = utcMs(row.EPOCH), creationMs = utcMs(row.CREATION_DATE);
      if (!Number.isFinite(epochMs) || !Number.isFinite(creationMs)) continue;
      const dedupKey = `${row.EPOCH}|${row.CREATION_DATE}`;
      const m = rawByNorad.get(id);
      if (!m.has(dedupKey)) m.set(dedupKey, { epochMs, creationMs, row });
    }
  }
  const setsByNorad = new Map();
  for (const [id, m] of rawByNorad) {
    const list = [...m.values()].sort((a, b) => a.epochMs - b.epochMs || a.creationMs - b.creationMs);
    setsByNorad.set(id, list);
    console.log(`  NORAD ${id}: ${list.length} GP sets (${new Date(list[0]?.epochMs || 0).toISOString().slice(0, 10)}..${new Date(list.at(-1)?.epochMs || 0).toISOString().slice(0, 10)})`);
  }

  // Daily cutoffs covering all truth windows where >= 3 leads have truth.
  const startDay = Date.parse('2026-09-06T00:00:00Z');
  const stopDay = Date.parse('2026-12-01T00:00:00Z');
  const tests = [];
  for (let cutoffMs = startDay; cutoffMs <= stopDay; cutoffMs += DAY_MS) {
    for (const sat of HEO_SATS) {
      const truth = truthByNorad.get(sat.norad);
      const hits = LEADS_H.filter((h) => nearest(truth, cutoffMs + h * HOUR_MS));
      if (hits.length < 3) continue;
      const allSets = setsByNorad.get(sat.norad) || [];
      const causal = allSets.filter((s) => s.creationMs <= cutoffMs && s.epochMs < cutoffMs && s.epochMs >= cutoffMs - 30 * DAY_MS);
      if (!causal.length) continue;
      // Keep latest creation per distinct epoch so history mirrors catalog-builder's causal view
      const byEp = new Map();
      for (const s of causal) byEp.set(s.epochMs, s);
      const sets = [...byEp.values()].sort((a, b) => a.epochMs - b.epochMs);
      if ((cutoffMs - sets.at(-1).epochMs) > 7 * DAY_MS) continue;
      tests.push({
        key: `HE:${sat.norad}:${dayStr(cutoffMs)}`,
        group: 'HE',
        norad: sat.norad,
        cutoffMs,
        sets,
      });
    }
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify(tests));
  console.log(`${nowUtc()} built ${tests.length} HEO tests -> ${cachePath}`);
  return tests;
}

async function runWorker(shard, workers, limit) {
  const outFile = path.join(OUT, `rows-heo-${shard}.jsonl`);
  if (fs.existsSync(outFile)) { console.log(`w${shard}: ${outFile} exists, skipping`); return; }
  const truthByNorad = loadThemisTruth();
  let tests = JSON.parse(fs.readFileSync(path.join(OUT, 'heo-tests.json'), 'utf8'));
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

  const spw = new Map();
  const rows = [];
  const t0 = Date.now();
  for (let idx = 0; idx < mine.length; idx++) {
    const t = mine[idx];
    const startMs = t.cutoffMs;
    const sets = (t.sets || []).filter((s) => s.creationMs <= startMs && s.epochMs < startMs).sort((a, b) => a.epochMs - b.epochMs);
    if (!sets.length) continue;
    const all = truthByNorad.get(t.norad);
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
    let fitRmsKm = null, covRealism = null, fitStart = null, fitStop = null, odEpoch = null, theory = null;
    try {
      const o = OCM_MOD.OCM.getRootAsOCM(new fb.ByteBuffer(new Uint8Array(rec.ocmBuf))).unpack();
      theory = o.MEAN_ELEMENTS?.MEAN_ELEMENT_THEORY ?? null;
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
    if (r.statusCode !== 0) { rows.push(JSON.stringify({ key: t.key, group: t.group, norad: t.norad, startUtc: new Date(startMs).toISOString(), theory, reason: rec.reason, refused: r.statusCode })); continue; }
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
    rows.push(JSON.stringify({ key: t.key, group: t.group, norad: t.norad, startUtc: new Date(startMs).toISOString(), seedEpochMs: sets.at(-1).epochMs, theory, fitStart, fitStop, odEpoch, reason: rec.reason, fitRmsKm, covRealism, covLines: covs.length, at }));
    if ((idx + 1) % 5 === 0 || idx + 1 === mine.length) console.log(`${nowUtc()} w${shard}/${workers} ${idx + 1}/${mine.length} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  fs.writeFileSync(outFile, rows.join('\n') + '\n');
}

const shard = arg('--shard');
const workers = Number(arg('--workers', '6'));
const limit = Number(arg('--limit', '0')) || 0;
fs.mkdirSync(OUT, { recursive: true });
if (shard !== null) {
  await runWorker(Number(shard), workers, limit);
} else {
  const truthByNorad = loadThemisTruth();
  loadOrBuildHeoTests(truthByNorad);
  const kids = [];
  for (let i = 0; i < workers; i++) {
    const args = [SELF, '--shard', String(i), '--workers', String(workers), '--out', OUT, ...(limit ? ['--limit', String(limit)] : [])];
    kids.push(new Promise((resolve) => { const p = spawn(process.execPath, ['--max-old-space-size=4096', ...args], { stdio: 'inherit' }); p.on('exit', (code) => resolve(code)); }));
  }
  const codes = await Promise.all(kids);
  console.log(`${nowUtc()} done: worker exits ${codes.join(',')}`);
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}
