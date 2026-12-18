#!/usr/bin/env node
// Stack #2852: each object's own SDN-AP track record against its later public element sets, as the catalog builder could keep it
// generation by generation. For each test (start t0) and each lag L of 2, 4 and 6 days, the catalog builder makes the record it
// would have made at t0 - L from the sets created by then (exactly as measure.mjs makes the t0 record); SDN-AP flies it to the
// epochs of the sets created by t0 with epochs after t0 - L, and the difference from each such set's own state (flown by SDN-AP's
// SGP4) is kept in that set's RTN axes, with the lead in days from t0 - L. Nothing after t0 is read; no precise orbit is read.
//   SDN_MODULES_ROOT=<modules checkout> node experiments/public-gp-covariance-realism/trackrecord.mjs --workers 20 [--limit n]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DAY_MS, nowUtc, isoNoZ, dayStr, loadSdsAndSdk, gpJsonToOmm, buildArchivedSpwRecords, buildCatalogBatch } from '../ca-rollup-075/amendment6-lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const MODULES = process.env.SDN_MODULES_ROOT || path.resolve(OAE, '../../main-packages/space-data-network-modules');
const ARCHIVE = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const RUN = path.join(OAE, 'runs/public-gp-covariance-realism');
const OUT = arg('--out', path.join(RUN, 'trackrecord'));
const LAGS_D = [2, 4, 6];

function rtn(r, v, d) {
  const n = (a) => { const m = Math.hypot(...a); return a.map((x) => x / m); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const R = n(r), N = n(cross(r, v)), T = cross(N, R);
  return [R, T, N].map((ax) => ax[0] * d[0] + ax[1] * d[1] + ax[2] * d[2]);
}

async function runWorker(shard, workers, limit) {
  const outFile = path.join(OUT, `rows-${shard}.jsonl`);
  if (fs.existsSync(outFile)) { console.log(`w${shard}: exists, skipping`); return; }
  let tests = JSON.parse(fs.readFileSync(path.join(RUN, 'tests.json'), 'utf8'));
  if (limit) tests = tests.slice(0, limit);
  const mine = tests.filter((_, i) => i % workers === shard);
  const sds = await loadSdsAndSdk(MODULES);
  const { fb, sdkBrowser, sdkIso, OEM_MOD, PCF_MOD, frame, pack } = sds;
  const manifest = (dir) => JSON.parse(fs.readFileSync(path.join(MODULES, dir, 'plugin-manifest.json'), 'utf8'));
  const reusable = {
    chain: await sdkIso.createStandaloneHarness('browser', path.join(MODULES, 'flows/catalog-builder/dist/isomorphic/module.wasm'), { surface: 'direct', enableBrowserWasiThreads: false }),
    gp: await sdkBrowser.createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(MODULES, 'analysis/gp-error-model/dist/isomorphic/module.wasm')), manifest: manifest('analysis/gp-error-model'), surface: 'direct' }),
    composer: await sdkBrowser.createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(MODULES, 'analysis/catalog-composer/dist/isomorphic/module.wasm')), manifest: manifest('analysis/catalog-composer'), surface: 'direct' }),
  };
  const ap = await sdkBrowser.createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(MODULES, 'propagator/sdn-ap/dist/isomorphic/module.wasm')), surface: 'direct', initialMemoryBytes: 64 * 1024 * 1024 });
  const fly = async (ocm, epochsMs) => {
    const cfg = Object.assign(new PCF_MOD.PCFT(), { OUTPUT: Object.assign(new PCF_MOD.PCFOutputT(), { FRAME: PCF_MOD.pcfOutputFrame.GCRF, STEP_SECONDS: 60, MAXIMUM_STATES: 5000, EPOCHS: epochsMs.map(isoNoZ) }) });
    const r = await ap.invoke({ methodId: 'propagate', inputs: [frame('ocm', 'OCM', ocm), frame('configuration', 'PCF', pack(cfg, 'PCF', false))] });
    if (r.statusCode !== 0) return null;
    const blk = OEM_MOD.OEM.getRootAsOEM(new fb.ByteBuffer(r.outputs.find((o) => o.portId === 'ephemeris').payload)).EPHEMERIS_DATA_BLOCK(0);
    if (!blk || blk.ephemerisDataLinesLength() !== epochsMs.length) return null;
    return epochsMs.map((_, i) => { const L = blk.EPHEMERIS_DATA_LINES(i); return { r: [L.X(), L.Y(), L.Z()], v: [L.X_DOT(), L.Y_DOT(), L.Z_DOT()] }; });
  };
  const ingest = async (row) => {
    const r = await ap.invoke({ methodId: 'ingest_omm', inputs: [frame('omm', 'OMM', gpJsonToOmm(row, sds, false))] });
    return r.statusCode === 0 ? Buffer.from(r.outputs.find((o) => o.portId === 'ocm').payload) : null;
  };
  const spw = new Map();
  const rows = [];
  const t0w = Date.now();
  for (let idx = 0; idx < mine.length; idx++) {
    const t = mine[idx];
    const byEpoch = new Map();
    for (const s of t.sets || []) if (s.creationMs <= t.cutoffMs && s.epochMs < t.cutoffMs && (!byEpoch.has(s.epochMs) || byEpoch.get(s.epochMs).creationMs < s.creationMs)) byEpoch.set(s.epochMs, s);
    const known = [...byEpoch.values()].sort((a, b) => a.epochMs - b.epochMs);
    const pairs = [];
    for (const lag of LAGS_D) {
      const at = t.cutoffMs - lag * DAY_MS;
      const before = (t.sets || []).filter((s) => s.creationMs <= at && s.epochMs < at).sort((a, b) => a.epochMs - b.epochMs);
      const after = known.filter((s) => s.epochMs > at);
      if (!before.length || !after.length) continue;
      const day = dayStr(at);
      if (!spw.has(day)) spw.set(day, buildArchivedSpwRecords({ archiveRoot: ARCHIVE, firstDate: dayStr(at - 45 * DAY_MS), lastDate: dayStr(at + 50 * DAY_MS), cutoffDate: day, evidencePath: `${outFile}.${day}.weather.json`, sds }));
      const built = await buildCatalogBatch({
        modulesRoot: MODULES, sds, kind: 'sdn-ap', nowMs: at,
        seeds: new Map([[t.norad, gpJsonToOmm(before.at(-1).row, sds, true)]]),
        historyByNorad: new Map([[t.norad, before.map((s) => ({ ms: s.epochMs, buf: gpJsonToOmm(s.row, sds, true) }))]]),
        weatherRecords: spw.get(day), reusable,
      });
      const rec = built.get(t.norad);
      if (!rec) continue;
      const pred = await fly(rec.ocmBuf, after.map((s) => s.epochMs));
      if (!pred) continue;
      for (let j = 0; j < after.length; j++) {
        const o = await ingest(after[j].row);
        const own = o ? (await fly(o, [after[j].epochMs]))?.[0] : null;
        if (!own) continue;
        const d = [0, 1, 2].map((a) => pred[j].r[a] - own.r[a]);
        pairs.push([lag, +((after[j].epochMs - at) / DAY_MS).toFixed(4), ...rtn(own.r, own.v, d).map((x) => +x.toPrecision(5))]);
      }
    }
    rows.push(JSON.stringify({ key: t.key, group: t.group, norad: t.norad, startUtc: new Date(t.cutoffMs).toISOString(), pairs }));
    if ((idx + 1) % 10 === 0 || idx + 1 === mine.length) console.log(`${nowUtc()} t${shard}/${workers} ${idx + 1}/${mine.length} (${((Date.now() - t0w) / 1000).toFixed(0)} s)`);
  }
  fs.writeFileSync(outFile, rows.join('\n') + '\n');
}

const shard = arg('--shard');
const workers = Number(arg('--workers', '16'));
const limit = Number(arg('--limit', '0')) || 0;
fs.mkdirSync(OUT, { recursive: true });
if (shard !== null) await runWorker(Number(shard), workers, limit);
else {
  const codes = await Promise.all(Array.from({ length: workers }, (_, i) => new Promise((resolve) => {
    const p = spawn(process.execPath, ['--max-old-space-size=4096', SELF, '--shard', String(i), '--workers', String(workers), '--out', OUT, ...(limit ? ['--limit', String(limit)] : [])], { stdio: 'inherit' });
    p.on('exit', resolve);
  })));
  console.log(`${nowUtc()} done: ${codes.join(',')}`);
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}
