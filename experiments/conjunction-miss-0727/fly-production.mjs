// Arm W: for each chosen row, each object's public sets created at or before the message are turned into an AP record by the daily catalog job's own code
// (tools/sources: history.mjs project, engine.mjs arc and fit, public GP branch), at the message's creation time, and the record is flown by the shipped
// evaluator. The closest-approach search is the registered test's (conjunction-miss-from-public-sets/lib).
//   node fly-production.mjs --config <file> --environments <dir> [--shard i/n] [--smoke k]
// --smoke k: k rows, prints statuses and fit residuals only, never a miss distance, and writes no row file.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readConfig, header, closestApproach, flyRecord, secOfIso } from '../conjunction-miss-from-public-sets/lib/module.mjs';
import { loadBindings } from '../conjunction-miss-from-public-sets/lib/records.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const config = readConfig(argv);
const P = config.production, SMOKE = Number(arg('--smoke', 0));
const [si, sn] = arg('--shard', '0/1').split('/').map(Number);
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
for (const k of ['fitWasm', 'flyWasm']) {
  if (sha256(fs.readFileSync(path.join(P.root, P[k]))) !== P[`${k}Sha256`]) throw new Error(`${k} is not the registered build`);
}
const tools = path.join(P.root, 'producers/propagator/sdn-ap/tools/sources');
const load = (f) => import(pathToFileURL(path.join(tools, f)).href);
const { arc, writers, reader } = await load('engine.mjs');
const { project } = await load('history.mjs');
const { elements } = await load('elements.mjs');
const need = createRequire(path.join(tools, 'engine.mjs'));
const { createBrowserModuleHarness } = await import(pathToFileURL(need.resolve('space-data-module-sdk/host/browser-module')).href);
const { toLoadableWasmBytes } = await import(pathToFileURL(need.resolve('space-data-module-sdk/bundle')).href);

const lib = await loadBindings();
const manifest = JSON.parse(fs.readFileSync(path.join(P.root, 'producers/propagator/sdn-ap/dist/plugin-manifest.json')));
const evaluator = await createBrowserModuleHarness({ manifest, wasmSource: toLoadableWasmBytes(fs.readFileSync(path.join(P.root, P.flyWasm))), surface: 'direct' });
const client = await reader(path.join(P.root, 'consumer/check'));

// the newest 12:00 UTC weather input at or before the message that the job's environment step could build
const envDir = arg('--environments');
const envs = fs.readdirSync(envDir).filter((d) => fs.existsSync(path.join(envDir, d, 'environment.json')))
  .map((d) => ({ d, t: Date.parse(`${d}T${P.environmentCutUtc}Z`) / 1000 })).sort((a, b) => a.t - b.t);
let writer = null, writerDay = null;
async function writerFor(c) {
  const e = envs.filter((x) => x.t <= c).at(-1);
  if (!e) throw new Error('no weather input before a message');
  if (writerDay !== e.d) {
    if (writer) await writer.close();
    writer = await writers(JSON.parse(fs.readFileSync(path.join(envDir, e.d, 'environment.json'))).data);
    writerDay = e.d;
  }
  return writer;
}

const events = new Map(JSON.parse(fs.readFileSync(path.join(config.storeDir, 'events.json'))).map((e) => [e.idx, e]));
const index = JSON.parse(fs.readFileSync(path.join(config.storeDir, 'sets_index.json')));
const chosen = [];
for (const f of fs.readdirSync(config.storeDir).filter((x) => /^rows-sgp4(-\d+of\d+)?\.jsonl$/.test(x))) {
  for (const line of fs.readFileSync(path.join(config.storeDir, f), 'utf8').split('\n')) if (line) { const r = JSON.parse(line); if (r.gpA) chosen.push(r); }
}
chosen.sort((a, b) => a.c - b.c || a.ev - b.ev || (a.id < b.id ? -1 : 1)); // by creation time, so a shard changes weather input rarely
const suffix = sn > 1 ? `-${si}of${sn}` : '';
const open = (what) => { const s = fs.createWriteStream(path.join(config.storeDir, `${what}-W${suffix}.jsonl`)); s.write(JSON.stringify(header(config, `${what}-W`, { production: P, limit: null })) + '\n'); return s; };
const rowsOut = SMOKE ? null : open('rows'), fitsOut = SMOKE ? null : open('fits');

async function record(norad, c) {
  const cutoff = Math.floor(c), byEpoch = new Map();
  for (const s of index[String(norad)]) {
    if (secOfIso(s.cr) > c) break; // the index is in order of creation time
    const epoch = secOfIso(s.ep);
    byEpoch.set(epoch, { norad, theory: 'SGP4', epoch, epochIso: s.ep, created: s.cr, messageId: null, received: secOfIso(s.cr), set: s }); // a later revision of an epoch replaces it, as in the job
  }
  const sets = [...byEpoch.values()].sort((a, b) => a.epoch - b.epoch).map(({ set, ...r }) => ({ ...r,
    data: elements({ theory: 'SGP4', norad, epoch: r.epoch, issued: r.received, n: set.n, e: set.e, inc: set.inc, raan: set.raan, argp: set.argp, ma: set.ma, bstar: set.bstar, ndot: set.ndot, nddot: set.nddot }, '18 SPCS', null) }));
  const failures = [];
  const input = (await project(client, new Map([[norad, sets]]), [norad], cutoff, failures)).get(norad);
  if (!input) return { ok: false, status: { name: 'no-24-hour-arc', msg: failures[0]?.error } };
  const w = await writerFor(c);
  let member;
  try { member = await w.fit(input, arc(input), 'AP'); } catch (e) {
    if (e instanceof WebAssembly.RuntimeError || e instanceof TypeError || e instanceof ReferenceError || e?.syscall || e?.code === 'ERR_ASSERTION') throw e;
    return { ok: false, status: { name: String(e.message).split(' ')[0].slice(0, 60), msg: String(e.message).slice(0, 200) } };
  }
  if (member.converged !== true) return { ok: false, status: { name: 'not-converged' }, rmsM: member.rmsKm * 1000 }; // the job leaves such a record out of the catalog
  return { ok: true, data: new Uint8Array(member.data), rmsM: member.rmsKm * 1000, weather: writerDay };
}

const mine = chosen.slice(Math.floor(chosen.length * si / sn), Math.floor(chosen.length * (si + 1) / sn));
let k = 0;
for (const r of SMOKE ? mine.filter((x) => x.c >= envs[0].t).slice(-SMOKE) : mine) {
  const e = events.get(r.ev), started = Date.now();
  const a = await record(e.primary, r.c), b = await record(e.secondary, r.c);
  const row = { ev: r.ev, bin: r.bin, id: r.id };
  if (!a.ok || !b.ok) row.nofit = [!a.ok, !b.ok];
  else {
    const source = (x) => ({ at: (secs) => flyRecord(evaluator, lib, x.data, secs) });
    Object.assign(row, await closestApproach(source(a), source(b), r.tcaMsg));
  }
  if (SMOKE) console.log(JSON.stringify({ a: [a.ok, a.rmsM, a.status], b: [b.ok, b.rmsM, b.status], flown: 'miss' in row, error: row.error, conv: row.conv, ms: Date.now() - started }));
  else {
    for (const [n, x] of [[e.primary, a], [e.secondary, b]]) { const { data, ...rest } = x; fitsOut.write(JSON.stringify({ key: `W-${r.id}-${n}`, arm: 'W', ...rest }) + '\n'); }
    rowsOut.write(JSON.stringify(row) + '\n');
  }
  k += 1;
}
for (const s of [rowsOut, fitsOut]) if (s) await new Promise((done) => s.end(done));
console.log(`arm W: ${k} rows`);
process.exit(0);
