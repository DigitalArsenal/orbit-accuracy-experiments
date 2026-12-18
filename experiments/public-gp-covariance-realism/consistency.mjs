#!/usr/bin/env node
// Stack #2852: how far each object's own public element sets disagree with one another, by time apart.
// For each test, only the sets created at or before the start with their epoch before it (the sets the catalog builder was given):
// every set is flown by SDN-AP's own SGP4 (ingest_omm, propagate) to the epochs of the newer sets up to 7 days after its own, and
// compared there with the newer set's own state. The row keeps, per pair, the days apart and the difference in the newer set's RTN
// axes (km). No precise orbit is read.
//   SDN_MODULES_ROOT=<modules checkout> node experiments/public-gp-covariance-realism/consistency.mjs --workers 20 [--limit n]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DAY_MS, nowUtc, isoNoZ, loadSdsAndSdk, gpJsonToOmm } from '../ca-rollup-075/amendment6-lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const MODULES = process.env.SDN_MODULES_ROOT || path.resolve(OAE, '../../main-packages/space-data-network-modules');
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const RUN = path.join(OAE, 'runs/public-gp-covariance-realism');
const OUT = arg('--out', path.join(RUN, 'consistency'));
const MAX_APART_MS = 7 * DAY_MS;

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
  const { fb, sdkBrowser, OEM_MOD, PCF_MOD, frame, pack } = sds;
  const ap = await sdkBrowser.createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(MODULES, 'propagator/sdn-ap/dist/isomorphic/module.wasm')), surface: 'direct', initialMemoryBytes: 64 * 1024 * 1024 });
  const ingest = async (row) => {
    const r = await ap.invoke({ methodId: 'ingest_omm', inputs: [frame('omm', 'OMM', gpJsonToOmm(row, sds, false))] });
    return r.statusCode === 0 ? Buffer.from(r.outputs.find((o) => o.portId === 'ocm').payload) : null;
  };
  const fly = async (ocm, epochsMs) => {
    const cfg = Object.assign(new PCF_MOD.PCFT(), { OUTPUT: Object.assign(new PCF_MOD.PCFOutputT(), { FRAME: PCF_MOD.pcfOutputFrame.GCRF, STEP_SECONDS: 60, MAXIMUM_STATES: 5000, EPOCHS: epochsMs.map(isoNoZ) }) });
    const r = await ap.invoke({ methodId: 'propagate', inputs: [frame('ocm', 'OCM', ocm), frame('configuration', 'PCF', pack(cfg, 'PCF', false))] });
    if (r.statusCode !== 0) return null;
    const blk = OEM_MOD.OEM.getRootAsOEM(new fb.ByteBuffer(r.outputs.find((o) => o.portId === 'ephemeris').payload)).EPHEMERIS_DATA_BLOCK(0);
    if (!blk || blk.ephemerisDataLinesLength() !== epochsMs.length) return null;
    return epochsMs.map((_, i) => { const L = blk.EPHEMERIS_DATA_LINES(i); return { r: [L.X(), L.Y(), L.Z()], v: [L.X_DOT(), L.Y_DOT(), L.Z_DOT()] }; });
  };
  const rows = [];
  const t0 = Date.now();
  for (let idx = 0; idx < mine.length; idx++) {
    const t = mine[idx];
    // One set per epoch: the latest created (a correction replaces the set it corrects).
    const byEpoch = new Map();
    for (const s of t.sets || []) if (s.creationMs <= t.cutoffMs && s.epochMs < t.cutoffMs && (!byEpoch.has(s.epochMs) || byEpoch.get(s.epochMs).creationMs < s.creationMs)) byEpoch.set(s.epochMs, s);
    const sets = [...byEpoch.values()].sort((a, b) => a.epochMs - b.epochMs);
    const ocms = [];
    for (const s of sets) ocms.push(await ingest(s.row));
    const own = [];
    for (let j = 0; j < sets.length; j++) own.push(ocms[j] ? (await fly(ocms[j], [sets[j].epochMs]))?.[0] ?? null : null);
    const pairs = [];
    for (let i = 0; i < sets.length; i++) {
      if (!ocms[i]) continue;
      const later = [];
      for (let j = i + 1; j < sets.length && sets[j].epochMs - sets[i].epochMs <= MAX_APART_MS; j++) if (own[j]) later.push(j);
      if (!later.length) continue;
      const got = await fly(ocms[i], later.map((j) => sets[j].epochMs));
      if (!got) continue;
      later.forEach((j, k) => {
        const d = [0, 1, 2].map((a) => got[k].r[a] - own[j].r[a]);
        pairs.push([+((sets[j].epochMs - sets[i].epochMs) / DAY_MS).toFixed(4), ...rtn(own[j].r, own[j].v, d).map((x) => +x.toPrecision(5))]);
      });
    }
    const seed = sets.at(-1);
    rows.push(JSON.stringify({ key: t.key, group: t.group, norad: t.norad, startUtc: new Date(t.cutoffMs).toISOString(), sets: sets.length, seedAgeDays: seed ? +((t.cutoffMs - seed.epochMs) / DAY_MS).toFixed(4) : null, pairs }));
    if ((idx + 1) % 25 === 0 || idx + 1 === mine.length) console.log(`${nowUtc()} c${shard}/${workers} ${idx + 1}/${mine.length} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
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
