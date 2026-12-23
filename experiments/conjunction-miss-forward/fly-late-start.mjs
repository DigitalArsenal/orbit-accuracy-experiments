// Arm W with a forward fit: the newest public set at the message, flown on the shipped evaluator's SGP4 from 2.5 days before its epoch to 5 days after,
// every 1500 s, is fitted with the AP theory by the daily job's build, and the record is flown by the shipped evaluator.
// Its arc starts no earlier than 5.5 days before the message (LATE-START.md); the 24-hour fit serves where that leaves under 2.5 days, or for a bad fit.
//   node fly-late-start.mjs --config <file> --environments <dir> --recipe job|november [--shard i/n] [--smoke k]
// job: the daily job's own fit call and force settings (engine.mjs), so only the arc differs from the job.
// november: the recipe of ../conjunction-miss-from-public-sets (zonal 20, tesseral 31 or 0 above eccentricity 0.048, no stated tides, the record's
//   epoch at the first state), with a 25-day weather horizon in place of 30, because the job's weather input ends 27 days ahead.
// --smoke k: statuses and fit residuals only, never a miss distance, and no row file.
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
const RECIPE = arg('--recipe');
if (!['job', 'november'].includes(RECIPE)) throw new Error('--recipe job|november');
const P = config.production, SMOKE = Number(arg('--smoke', 0));
const [si, sn] = arg('--shard', '0/1').split('/').map(Number);
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
for (const k of ['fitWasm', 'flyWasm']) {
  if (sha256(fs.readFileSync(path.join(P.root, P[k]))) !== P[`${k}Sha256`]) throw new Error(`${k} is not the registered build`);
}
const tools = path.join(P.root, 'producers/propagator/sdn-ap/tools/sources');
const load = (f) => import(pathToFileURL(path.join(tools, f)).href);
const { arc, writers, reader, plain } = await load('engine.mjs');
const { elements } = await load('elements.mjs');
const { project } = await load('history.mjs');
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
const sds = async (f) => import(pathToFileURL(need.resolve(`spacedatastandards.org/lib/js/${f}.js`)).href);
const { Builder } = await import(pathToFileURL(need.resolve('flatbuffers')).href);
const { PCF } = await sds('PCF/PCF'), { PCFForceModel: Force } = await sds('PCF/PCFForceModel'), { PCFFitPolicyT } = await sds('PCF/PCFFitPolicy');
const { pcfTheory } = await sds('PCF/pcfTheory'), { pcfWeatherSource } = await sds('PCF/pcfWeatherSource'), { pcfAtmosphereFamily } = await sds('PCF/pcfAtmosphereFamily');
const { SPW } = await sds('SPW/SPW');
const { weatherRow } = await import(pathToFileURL(path.join(P.root, 'producers/propagator/sdn-ap/research/greenfield/physical.mjs')).href);
const port = (portId, code, bytes) => ({ portId, typeRef: { schemaName: `${code}.fbs`, fileIdentifier: `$${code}`, rootTypeName: code, wireFormat: 'flatbuffer' }, payload: Uint8Array.from(bytes) });
function novemberPolicy(e) {
  const b = new Builder(512), origin = b.createString(''), tesseral = e > 0.048 ? 0 : 31;
  Force.startPCFForceModel(b); Force.addEphemerisSource(b, origin);
  b.forceDefaults(true); Force.addAtmosphereModel(b, pcfAtmosphereFamily.NRLMSISE00); b.forceDefaults(false);
  Force.addWeatherSource(b, pcfWeatherSource.RECORDS);
  Force.addHasMaximumDegree(b, true); Force.addMaximumDegree(b, 20);
  Force.addHasMaximumTesseralDegree(b, tesseral > 0); Force.addMaximumTesseralDegree(b, tesseral);
  const forces = Force.endPCFForceModel(b), fit = Object.assign(new PCFFitPolicyT(), { WEATHER_HORIZON_DAYS: 25 }).pack(b);
  PCF.startPCF(b); PCF.addTheory(b, pcfTheory.AP); PCF.addForces(b, forces); PCF.addFit(b, fit); b.finish(PCF.endPCF(b), '$PCF');
  return b.asUint8Array();
}
async function novemberWriter(environment) {
  const weather = Buffer.concat(environment.weather.map((r) => { const b = new Builder(256); SPW.finishSizePrefixedSPWBuffer(b, weatherRow(r).pack(b)); return Buffer.from(b.asUint8Array()); }));
  const host = await createBrowserModuleHarness({ wasmSource: Uint8Array.from(fs.readFileSync(path.join(P.root, P.fitWasm))), surface: 'direct' });
  const place = host.instance?.exports?.sdnap_fit_epoch_diagnostic;
  if (typeof place !== 'function') throw new Error('this build has no sdnap_fit_epoch_diagnostic export');
  return { close: () => host.destroy(), fit: async (input, bytes) => {
    place(0);
    const res = await host.invoke({ methodId: 'fit', inputs: [port('ephemeris', 'OEM', bytes), port('configuration', 'PCF', novemberPolicy(input.e)), port('space_weather', 'SPW', weather)] });
    if (res.statusCode !== 0) throw new Error(`${res.errorCode} ${res.errorMessage}`);
    const data = plain(res.outputs.find((o) => o.portId === 'elements').payload, 'OCM');
    const s = lib.OCM.getRootAsOCM(new lib.flatbuffers.ByteBuffer(new Uint8Array(data))).unpack().ORBIT_DETERMINATION?.FIT_STATISTICS;
    return { data, converged: s?.CONVERGED ?? null, rmsKm: s?.FIT_RMS_KM ?? null };
  } };
}
let writer = null, writerDay = null, dailyWriter = null;
async function writerFor(c, daily) {
  const e = envs.filter((x) => x.t <= c).at(-1);
  if (!e) throw new Error('no weather input before a message');
  if (writerDay !== e.d) {
    if (writer) { await writer.close(); await dailyWriter.close(); }
    const env = JSON.parse(fs.readFileSync(path.join(envDir, e.d, 'environment.json'))).data;
    writer = RECIPE === 'job' ? await writers(env) : await novemberWriter(env); dailyWriter = await writers(env);
    writerDay = e.d;
  }
  return daily ? dailyWriter : writer;
}

const events = new Map(JSON.parse(fs.readFileSync(path.join(config.storeDir, 'events.json'))).map((e) => [e.idx, e]));
const index = JSON.parse(fs.readFileSync(path.join(config.storeDir, 'sets_index.json')));
const chosen = [];
for (const f of fs.readdirSync(config.storeDir).filter((x) => /^rows-sgp4(-\d+of\d+)?\.jsonl$/.test(x))) {
  for (const line of fs.readFileSync(path.join(config.storeDir, f), 'utf8').split('\n')) if (line) { const r = JSON.parse(line); if (r.gpA) chosen.push(r); }
}
chosen.sort((a, b) => a.c - b.c || a.ev - b.ev || (a.id < b.id ? -1 : 1)); // by creation time, so a shard changes weather input rarely
const suffix = sn > 1 ? `-${si}of${sn}` : '';
const open = (what) => { const s = fs.createWriteStream(path.join(config.storeDir, `${what}-W${suffix}.jsonl`)); s.write(JSON.stringify(header(config, `${what}-W`, { production: P, recipe: RECIPE, limit: null })) + '\n'); return s; };
const rowsOut = SMOKE ? null : open('rows'), fitsOut = SMOKE ? null : open('fits');

const cache = new Map();
// The arc of the forward fit: from 2.5 days before the set's epoch, or from 5.5 days before the cutoff where that is later, to 5 days after the epoch.
const STEP = 1500, LATEST_START = 5.5 * 86400, SHORTEST_ARC = 2.5 * 86400;
function span(norad, gp, c) {
  const full = Math.round(secOfIso(index[String(norad)].find((s) => s.gp === gp).ep) - 2.5 * 86400), first = Math.max(full, Math.ceil(c - LATEST_START));
  return { first, late: first > full, length: full + 7.5 * 86400 - first, count: Math.floor((full + 7.5 * 86400 - first) / STEP) + 1 };
}
async function record(norad, gp, c) {
  const day = envs.filter((x) => x.t <= c).at(-1)?.d, key = `${gp}|${day}|${span(norad, gp, c).first}`;
  if (!cache.has(key)) cache.set(key, await make(norad, gp, c));
  return cache.get(key);
}
async function make(norad, gp, c) {
  const set = index[String(norad)].find((s) => s.gp === gp), epoch = secOfIso(set.ep), { first, count } = span(norad, gp, c);
  if (secOfIso(set.cr) > c) throw new Error('a set created after the message');
  const member0 = { norad, theory: 'SGP4', data: elements({ theory: 'SGP4', norad, epoch, issued: secOfIso(set.cr), n: set.n, e: set.e, inc: set.inc, raan: set.raan, argp: set.argp, ma: set.ma, bstar: set.bstar, ndot: set.ndot, nddot: set.nddot }, '18 SPCS', null) };
  let pv;
  try { ({ pv } = await client.single(member0, first, STEP, count)); } catch (e) { return { ok: false, status: { name: 'sgp4-arc', msg: String(e.message).slice(0, 160) } }; }
  const rows = Array.from({ length: count }, (_, i) => [first + i * STEP, ...pv.subarray(6 * i, 6 * i + 6)]);
  const input = { norad, name: String(norad), source: 'public set via SGP4', cutoff: Math.floor(c), frame: 'GCRF', rows, e: set.e };
  const w = await writerFor(c);
  let member;
  try { member = await w.fit(input, arc(input), 'AP'); } catch (e) {
    if (e instanceof WebAssembly.RuntimeError || e instanceof TypeError || e instanceof ReferenceError || e?.syscall || e?.code === 'ERR_ASSERTION') throw e;
    return { ok: false, status: { name: String(e.message).split(' ')[0].slice(0, 60), msg: String(e.message).slice(0, 200) } };
  }
  if (member.converged !== true) return { ok: false, status: { name: 'not-converged' }, rmsM: member.rmsKm * 1000 }; // the job leaves such a record out of the catalog
  return { ok: true, data: new Uint8Array(member.data), rmsM: member.rmsKm * 1000, weather: writerDay };
}

async function dailyRecord(norad, c) {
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
  const w = await writerFor(c, true);
  let member;
  try { member = await w.fit(input, arc(input), 'AP'); } catch (e) {
    if (e instanceof WebAssembly.RuntimeError || e instanceof TypeError || e instanceof ReferenceError || e?.syscall || e?.code === 'ERR_ASSERTION') throw e;
    return { ok: false, status: { name: String(e.message).split(' ')[0].slice(0, 60), msg: String(e.message).slice(0, 200) } };
  }
  if (member.converged !== true) return { ok: false, status: { name: 'not-converged' }, rmsM: member.rmsKm * 1000 }; // the job leaves such a record out of the catalog
  return { ok: true, data: new Uint8Array(member.data), rmsM: member.rmsKm * 1000, weather: writerDay };
}

// The forward fit; the 24-hour fit where the arc would be under 2.5 days (a set over 8 days old) or the forward fit is refused, unconverged or over 20 km off.
async function live(norad, gp, c) {
  const { late, length } = span(norad, gp, c);
  if (length >= SHORTEST_ARC) { const x = await record(norad, gp, c); if (x.ok && x.rmsM <= 20000) return { ...x, fit: late ? 'forward, late start' : 'forward' }; }
  return { ...await dailyRecord(norad, c), fit: '24-hour' };
}
const mine = chosen.slice(Math.floor(chosen.length * si / sn), Math.floor(chosen.length * (si + 1) / sn));
let k = 0;
for (const r of SMOKE ? mine.filter((x) => x.c >= envs[0].t).slice(-SMOKE) : mine) {
  const e = events.get(r.ev), started = Date.now();
  const a = await live(e.primary, r.gpA, r.c), b = await live(e.secondary, r.gpB, r.c);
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
