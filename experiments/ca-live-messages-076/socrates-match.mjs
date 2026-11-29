#!/usr/bin/env node
// ca-live-messages-076 (stack #1296), reference R2: one archived CelesTrak SOCRATES Plus run. At the run's epoch,
// with the element sets that run used (found from each listed object's days since epoch), every arm screens active
// payloads against the catalog 7 days ahead and lists every pass under 5 km. Arm S must reproduce the published list
// first (parity); only then are the other arms screened and compared (shared, only ours, only theirs).
// Output: aggregates only (results/ca-live-messages-076/socrates-<run>.json); run files stay in the run folder.
//
//   SDN_MODULES_ROOT=... node socrates-match.mjs --run 2026-11-24 [--catalog <catalog built at the run's epoch>]
//     [--workers 4] [--limit n] [--hours 168] [--out <run folder>] [--result <json>]
//   node socrates-match.mjs --csv /opt/data/sdn-archive/ca-socrates-gp-parity/raw/socrates-20261029T210829Z/sort-minRange.csv ...
//   node socrates-match.mjs --run 2026-12-07 --epoch-only        (print the run's epoch, to build X, A and O at it)
// Amendment 1, point 11: the run's epoch is the creation time of the newest set it used; X, A and O are compared for
// the runs of 2026-12-07, 12-14 and 12-21 only (--development lifts that for a development check, marked as such).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sha256File, utcMs, dayStr, loadSdsAndSdk, gpJsonToOmm } from './lib.mjs';
import { DAY_MS, pairKey, quantile, CADENCE_NOTE } from './match-lib.mjs';

const REGISTERED_ARM_RUNS = ['2026-12-07', '2026-12-14', '2026-12-21'];
import { CORE_PATH, splitCatalogAuto, ocmWindowCount, sgp4WindowCount, mergeArmWindows } from './screen-core.mjs';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const MODULES = process.env.SDN_MODULES_ROOT || path.resolve(OAE, '../../main-packages/space-data-network-modules');
const ARCHIVE = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const DSE_TOL_DAYS = 0.00050002; // SOCRATES prints days since epoch to 0.001 d (ca-socrates-gp-parity config)
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const r4 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : +x.toPrecision(4));
const jdOfMs = (ms) => ms / DAY_MS + 2440587.5;

// RFC 4180 rows (SOCRATES quotes names that hold commas), as ca-socrates-gp-parity/common.mjs.
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function readSocrates(file) {
  const raw = fs.readFileSync(file);
  const text = (file.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8');
  const [header, ...body] = parseCsv(text);
  const col = Object.fromEntries(header.map((h, i) => [h, i]));
  return body.map((r) => {
    const t = utcMs(r[col.TCA]);
    return { a: Number(r[col.NORAD_CAT_ID_1]), b: Number(r[col.NORAD_CAT_ID_2]), aDse: Number(r[col.DSE_1]), bDse: Number(r[col.DSE_2]),
      t, rangeM: Number(r[col.TCA_RANGE]) * 1000, speedMS: Number(r[col.TCA_RELATIVE_SPEED]) * 1000 };
  });
}

/** Candidate public sets created at or before cutMs, by object (daily snapshots plus by-creation history). */
function candidateSets(startMs, cutMs, want) {
  // startMs: the listed window's start; cutMs: when the run's file was last modified (no set after it can be used).
  const by = new Map();
  const add = (r) => {
    const id = Number(r.NORAD_CAT_ID);
    if (want && !want.has(id)) return;
    const c = utcMs(r.CREATION_DATE);
    if (!(c <= cutMs)) return;
    const key = `${r.EPOCH}|${r.CREATION_DATE}`;
    if (!by.has(id)) by.set(id, new Map());
    by.get(id).set(key, { c, epochJd: jdOfMs(utcMs(r.EPOCH)), r });
  };
  const gpDir = path.join(ARCHIVE, 'spacetrack/gp/2026');
  for (const f of fs.readdirSync(gpDir).filter((x) => /^\d{4}-\d\d-\d\d\.json\.gz$/.test(x)).filter((x) => x.slice(0, 10) >= dayStr(startMs - 3 * DAY_MS) && x.slice(0, 10) <= dayStr(cutMs)).sort()) {
    for (const r of JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(gpDir, f))))) add(r);
  }
  const histDir = path.join(ARCHIVE, 'spacetrack/gp_history/by-creation/2026');
  for (const f of fs.readdirSync(histDir).filter((x) => x.endsWith('.json.gz')).sort()) {
    const m = /^(\d{4}-\d\d-\d\d)T(\d\d)(\d\d)(\d\d)Z/.exec(f);
    if (!m || m[1] < dayStr(startMs - 4 * DAY_MS)) continue;
    if (Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) > cutMs) continue;
    for (const r of JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(histDir, f))))) add(r);
  }
  return new Map([...by].map(([id, m]) => [id, [...m.values()].sort((x, y) => x.c - y.c)]));
}

/** One-to-one matching of our events to the published rows: same pair, closest approaches within 60 s, nearest first. */
function oneToOne(ref, ours, tolSec = 60) {
  const byPair = new Map();
  ours.forEach((e, n) => { const k = pairKey(e.a, e.b); if (!byPair.has(k)) byPair.set(k, []); byPair.get(k).push(n); });
  const cand = [];
  ref.forEach((r, i) => { for (const n of byPair.get(pairKey(r.a, r.b)) ?? []) { const dt = Math.abs(ours[n].t - r.t) / 1000; if (dt <= tolSec) cand.push([dt, i, n]); } });
  cand.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  const refTo = new Int32Array(ref.length).fill(-1), ourTo = new Int32Array(ours.length).fill(-1);
  for (const [, i, n] of cand) if (refTo[i] < 0 && ourTo[n] < 0) { refTo[i] = n; ourTo[n] = i; }
  return { refTo, ourTo };
}

function runJob(job, jobPath, heapMb = 6144) {
  fs.writeFileSync(jobPath, JSON.stringify(job));
  return new Promise((resolve, reject) => {
    const child = spawn('nice', ['-n', '10', process.execPath, `--max-old-space-size=${heapMb}`, CORE_PATH, '--job', jobPath], { stdio: 'inherit' });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${job.type} ${job.arm ?? ''} job exited ${code}`))));
  });
}

async function screenArm({ arm, kind, file, outDir, workers, base, days }) {
  const t = Date.now();
  let wideDir = null;
  if (kind === 'ap') {
    wideDir = path.join(outDir, `wide-${arm}`);
    await Promise.all(Array.from({ length: workers }, (_, w) => runJob({ ...base, type: 'wide', arm, catalogPath: file, outDir: wideDir, shard: w, of: workers }, path.join(outDir, 'jobs', `wide-${arm}-${w}.json`), 4096)));
  }
  const nWin = kind === 'sgp4' ? sgp4WindowCount(days) : ocmWindowCount(days);
  const wc = Math.min(workers, nWin);
  const dir = path.join(outDir, `screen-${arm}`);
  await Promise.all(Array.from({ length: wc }, (_, w) => runJob({ ...base, type: kind === 'sgp4' ? 'screen-sgp4' : 'screen-ocm', arm, catalogPath: file, outDir: dir, wideDir,
    windows: Array.from({ length: nWin }, (_, i) => i).filter((i) => i % wc === w) }, path.join(outDir, 'jobs', `screen-${arm}-${w}.json`))));
  const merged = mergeArmWindows(dir, nWin);
  return { ...merged, wallMs: Date.now() - t };
}

async function main() {
  const runDay = arg('--run');
  const csv = arg('--csv') ?? (runDay ? path.join(ARCHIVE, 'hac/celestrak-socrates/2026', runDay, 'sort-minRange.csv.gz') : null);
  if (!csv || !fs.existsSync(csv)) throw new Error('--run <day> or --csv <file> is required');
  const label = runDay ?? path.basename(path.dirname(csv));
  const workers = Math.max(1, Number(arg('--workers', '4')));
  const limit = arg('--limit') ? Number(arg('--limit')) : null;
  const hours = Number(arg('--hours', '168'));
  const outDir = path.resolve(arg('--out') ?? path.join(OAE, 'runs/ca-live-messages-076', `socrates-${label}${limit ? `-limit${limit}` : ''}`));
  const resultPath = path.resolve(arg('--result') ?? path.join(OAE, 'results/ca-live-messages-076', `socrates-${label}${limit ? '-smoke' : ''}.json`));
  fs.mkdirSync(path.join(outDir, 'jobs'), { recursive: true });
  const tStart = Date.now();
  const sds = await loadSdsAndSdk(MODULES);

  const allRows = readSocrates(csv);
  const startMs = Math.floor(allRows.reduce((m, r) => Math.min(m, r.t), Infinity) / 3600000) * 3600000;
  const endMs = startMs + hours * 3600000;
  const lastTca = allRows.reduce((m, r) => Math.max(m, r.t), -Infinity);
  log(`SOCRATES ${label}: ${allRows.length} rows, window ${new Date(startMs).toISOString()} + 7 d (last TCA ${((lastTca - startMs) / DAY_MS).toFixed(3)} d)`);

  // Universe and primaries: the run's active payloads are its object-1 numbers.
  const primariesAll = [...new Set(allRows.map((r) => r.a))].sort((x, y) => x - y);
  let primaries = primariesAll, universeWant = null;
  if (limit) {
    primaries = primariesAll.slice(0, limit);
    const ps = new Set(primaries);
    universeWant = new Set(primaries);
    for (const r of allRows) if (ps.has(r.a) || ps.has(r.b)) { universeWant.add(r.a); universeWant.add(r.b); }
  }
  const pSet = new Set(primaries);

  // Editions the run used: the set whose epoch agrees with every listed days since epoch, among sets created
  // before the run's file was last modified.
  const provPath = `${csv}.provenance.json`;
  const lastModMs = fs.existsSync(provPath) ? Date.parse(JSON.parse(fs.readFileSync(provPath, 'utf8')).last_modified) : fs.statSync(csv).mtimeMs;
  const cands = candidateSets(startMs, lastModMs, universeWant);
  const est = new Map();
  for (const r of allRows) for (const [n, dse] of [[r.a, r.aDse], [r.b, r.bDse]]) { if (!est.has(n)) est.set(n, []); est.get(n).push(jdOfMs(r.t) - dse); }
  const edition = new Map(), editionClass = { matched: 0, mismatched: 0, absent: 0 };
  let cut = -Infinity, earliestNotUsed = Infinity;
  for (const [n, list] of est) {
    if (universeWant && !universeWant.has(n)) continue;
    const c = cands.get(n);
    if (!c) { editionClass.absent++; continue; }
    const ok = c.filter((s) => list.every((e) => Math.abs(s.epochJd - e) <= DSE_TOL_DAYS));
    if (!ok.length) { editionClass.mismatched++; continue; }
    const pick = ok.at(-1);
    edition.set(n, pick);
    editionClass.matched++;
    cut = Math.max(cut, pick.c);
  }
  for (const [n, pick] of edition) for (const s of cands.get(n)) if (s.c > pick.c && s.epochJd > pick.epochJd) earliestNotUsed = Math.min(earliestNotUsed, s.c);

  // Arm S catalog: listed objects on their matched edition; every other object on its newest set created by the cut.
  const universe = universeWant ? [...universeWant] : [...cands.keys()];
  const sRecords = [], objects = {};
  let fromCut = 0, missing = 0;
  for (const n of universe.sort((x, y) => x - y)) {
    const s = edition.get(n) ?? (cands.get(n) ?? []).filter((x) => x.c <= cut).at(-1);
    if (!s) { missing++; continue; }
    if (!edition.has(n)) fromCut++;
    sRecords.push(gpJsonToOmm(s.r, sds, true));
    objects[n] = { hp: 0, e: 0, radiusM: null };
  }
  const sPath = path.join(outDir, 's-catalog.omm.bin');
  fs.writeFileSync(sPath, Buffer.concat(sRecords));
  fs.writeFileSync(path.join(outDir, 'objects.json'), JSON.stringify(objects));
  fs.writeFileSync(path.join(outDir, 'primaries.json'), JSON.stringify(primaries));
  // The run's epoch is its edition cut: no arm may read anything created after it.
  if (process.argv.includes('--epoch-only')) {
    const doc = { run: label, epochUtc: new Date(cut).toISOString(), windowStartUtc: new Date(startMs).toISOString(), editions: editionClass };
    fs.writeFileSync(path.join(outDir, 'epoch.json'), JSON.stringify(doc, null, 2) + '\n');
    console.log(JSON.stringify(doc));
    return;
  }
  const createdAfterEpoch = sRecords.filter((b) => !(utcMs(sds.OMM_MOD.OMM.getSizePrefixedRootAsOMM(new sds.fb.ByteBuffer(b)).CREATION_DATE()) <= cut)).length;
  if (createdAfterEpoch) throw new Error(`causality: ${createdAfterEpoch} sets created after the run's epoch`);

  const days = hours / 24;
  const base = { modulesRoot: MODULES, t0Ms: startMs, days, thresholdKm: 5, objectsPath: path.join(outDir, 'objects.json'), primariesPath: path.join(outDir, 'primaries.json') };
  const ref = allRows.filter((r) => r.t >= startMs && r.t < endMs && (!universeWant || (universeWant.has(r.a) && universeWant.has(r.b))) && (pSet.has(r.a) || pSet.has(r.b)));
  const edge = (t) => (t - startMs) / 1000 < 60 || (endMs - t) / 1000 < 60;
  const matchedEd = (r) => edition.has(r.a) && edition.has(r.b);
  const armOut = {};

  const sRun = await screenArm({ arm: 'S', kind: 'sgp4', file: sPath, outDir, workers, base, days });
  const sEv = sRun.events.filter((e) => e.m < 5000);
  fs.writeFileSync(path.join(outDir, 'events-S.json'), JSON.stringify(sEv));
  const { refTo, ourTo } = oneToOne(ref, sEv);
  const cls = { editionMatched: { reference: 0, found: 0 }, editionNotMatched: { reference: 0, found: 0 }, boundary: { reference: 0, found: 0 } };
  const dMiss = [], dSpeed = [], dTcaFast = [];
  ref.forEach((r, i) => {
    const c = edge(r.t) ? cls.boundary : matchedEd(r) ? cls.editionMatched : cls.editionNotMatched;
    c.reference++;
    if (refTo[i] >= 0) {
      c.found++;
      if (c === cls.editionMatched) {
        const e = sEv[refTo[i]];
        dMiss.push(Math.abs(e.m - r.rangeM)); dSpeed.push(Math.abs(e.v - r.speedMS));
        if (r.speedMS >= 50) dTcaFast.push(Math.abs(e.t - r.t));
      }
    }
  });
  const dist = (a) => ({ n: a.length, median: r4(quantile(a, 0.5)), p99: r4(quantile(a, 0.99)), max: a.length ? r4(Math.max(...a)) : null });
  const parity = {
    ...cls, ourEventsWithPrimary: sEv.length, ourEventsNotListed: [...ourTo].filter((x) => x < 0).length,
    absMissDiffM: dist(dMiss), absSpeedDiffMS: dist(dSpeed), absTcaDiffMsAt50msOrMore: dist(dTcaFast),
    beyondTolerance: { miss5m: dMiss.filter((x) => x > 5).length, speed5ms: dSpeed.filter((x) => x > 5).length, tca10ms: dTcaFast.filter((x) => x > 10).length },
  };
  parity.verdict = parity.editionMatched.found === parity.editionMatched.reference && parity.beyondTolerance.miss5m === 0 && parity.beyondTolerance.speed5ms === 0 && parity.beyondTolerance.tca10ms === 0 ? 'PASS' : 'FAIL';
  armOut.S = { wallMs: sRun.wallMs, events: sEv.length, excludedByReason: sRun.excludedByReason };
  log(`arm S parity ${parity.verdict}: found ${parity.editionMatched.found}/${parity.editionMatched.reference} (edition matched), not listed ${parity.ourEventsNotListed}`);

  // Other arms only after parity, and only from a catalog built at this run's epoch.
  const catDir = arg('--catalog') ? path.resolve(arg('--catalog')) : null;
  const catT0 = catDir && fs.existsSync(path.join(catDir, 'build-summary.json')) ? Date.parse(JSON.parse(fs.readFileSync(path.join(catDir, 'build-summary.json'), 'utf8')).t0) : null;
  const summary = catDir ? JSON.parse(fs.readFileSync(path.join(catDir, 'build-summary.json'), 'utf8')) : {};
  const usedEph = (summary.apFromEph ?? 0) > 0;
  const armFiles = summary.arms
    ? { X: [summary.arms.X, 'ocm'], O: [summary.arms.O, 'ap'], A: [summary.arms.A, 'ap'] }
    : { X: ['xp-public-catalog.ocm.bin', 'ocm'], O: ['ap-catalog.ocm.bin', 'ap'], A: [usedEph ? 'ap-public-catalog.ocm.bin' : 'ap-catalog.ocm.bin', 'ap'] };
  const development = process.argv.includes('--development');
  const registered = REGISTERED_ARM_RUNS.includes(label);
  const compare = (ev) => {
    const own = ev.filter((e) => e.m < 5000);
    const m = oneToOne(ref, own);
    const band = (x) => (x < 1000 ? 'under1km' : 'from1to5km');
    const out = { shared: 0, onlyOurs: 0, onlyTheirs: 0, byMissBand: { under1km: { shared: 0, onlyOurs: 0, onlyTheirs: 0 }, from1to5km: { shared: 0, onlyOurs: 0, onlyTheirs: 0 } } };
    ref.forEach((r, i) => { if (m.refTo[i] >= 0) { out.shared++; out.byMissBand[band(r.rangeM)].shared++; } else { out.onlyTheirs++; out.byMissBand[band(r.rangeM)].onlyTheirs++; } });
    own.forEach((e, n) => { if (m.ourTo[n] < 0) { out.onlyOurs++; out.byMissBand[band(e.m)].onlyOurs++; } });
    return out;
  };
  armOut.S.comparison = compare(sEv);
  for (const [k, [file, kind]] of Object.entries(armFiles)) {
    if (parity.verdict !== 'PASS') { armOut[k] = { status: 'not read: arm S parity did not pass' }; continue; }
    if (!registered && !development) { armOut[k] = { status: 'not compared: X, A and O are compared for the runs of 2026-12-07, 12-14 and 12-21 only' }; continue; }
    if (!catDir) { armOut[k] = { status: 'not buildable: no catalog built at this run\'s epoch was given' }; continue; }
    if (catT0 !== cut) { armOut[k] = { status: `not buildable: the catalog was built for ${new Date(catT0).toISOString()}, not the run's epoch ${new Date(cut).toISOString()}` }; continue; }
    let p = path.join(catDir, file);
    if (!fs.existsSync(p)) { armOut[k] = { status: `not buildable from this catalog: ${file} missing` }; continue; }
    if (universeWant) {
      const buf = fs.readFileSync(p), keep = [];
      for (let i = 0; i < buf.length;) { const sz = buf.readUInt32LE(i); if (universeWant.has(sds.OCM_MOD.OCM.getRootAsOCM(new sds.fb.ByteBuffer(buf.subarray(i + 4, i + 4 + sz))).METADATA()?.NORAD_CAT_ID())) keep.push(buf.subarray(i, i + 4 + sz)); i += 4 + sz; }
      p = path.join(outDir, `limited-${file}`);
      fs.writeFileSync(p, Buffer.concat(keep));
    }
    const run = await screenArm({ arm: k, kind, file: p, outDir, workers, base, days });
    fs.writeFileSync(path.join(outDir, `events-${k}.json`), JSON.stringify(run.events));
    armOut[k] = { wallMs: run.wallMs, events: run.events.length, excludedByReason: run.excludedByReason, comparison: compare(run.events),
      ...(registered ? {} : { note: 'development check, not a registered comparison' }) };
  }

  const doc = {
    schema: 'ca-live-messages-076-socrates-2', generatedUtc: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), run: label,
    cadence: CADENCE_NOTE, runEpochUtc: Number.isFinite(cut) ? new Date(cut).toISOString() : null, registeredArmComparison: registered,
    csvSha256: sha256File(csv), windowStartUtc: new Date(startMs).toISOString(), hours, rows: allRows.length, rowsInScope: ref.length,
    primaries: primaries.length, objects: sRecords.length, limitedSmoke: Boolean(limit),
    fileLastModifiedUtc: new Date(lastModMs).toISOString(),
    editions: { ...editionClass, cutUtc: Number.isFinite(cut) ? new Date(cut).toISOString() : null,
      earliestNotUsedUtc: Number.isFinite(earliestNotUsed) ? new Date(earliestNotUsed).toISOString() : null, objectsOnNewestSetByCut: fromCut, objectsWithoutSet: missing },
    parity, arms: armOut,
    hashes: { conjunctionAssessmentWasm: sha256File(path.join(MODULES, 'analysis/conjunction-assessment/dist/isomorphic/module.wasm')) },
    wallMs: Date.now() - tStart,
  };
  fs.mkdirSync(path.dirname(resultPath), { recursive: true });
  fs.writeFileSync(resultPath, JSON.stringify(doc, null, 2) + '\n');
  log(`done: ${resultPath}`);
}

await main();
process.exit(0);
