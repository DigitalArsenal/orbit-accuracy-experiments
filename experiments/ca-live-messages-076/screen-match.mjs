#!/usr/bin/env node
// ca-live-messages-076 (stack #1296), one screening epoch: every arm of PLAN.md that the built catalog holds screens
// the whole catalog 3 days ahead with the conjunction-assessment module and keeps every event with predicted miss of
// 5 km or less, with the arm's own collision probability where the arm carries position uncertainty. Then, for the
// miss-distance endpoint, each arm's closest approach of every provider (R1) pair in those 3 days is measured.
// Causality: nothing created after the epoch is read by any arm; violations are counted and stop the run.
// Writes per-arm event lists to the run folder (private, never committed).
//
//   SDN_MODULES_ROOT=... node screen-match.mjs --t0 2026-11-24T17:00:00Z --catalog <built catalog dir>
//     [--workers 4] [--limit n] [--out runs/ca-live-messages-076/screen-<t0>] [--days 3] [--arms S,X,A,O]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sha256File, utcMs, dayStr, loadSdsAndSdk, gpJsonToOmm } from './lib.mjs';
import { readProviderMessages, groupProviderEvents, DAY_MS, newestPublicSets, cycleBefore, auditOperatorCycle, CADENCE_NOTE } from './match-lib.mjs';
import { CORE_PATH, splitCatalogAuto, ocmWindowCount, sgp4WindowCount, mergeArmWindows } from './screen-core.mjs';

const SELF = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF);
const OAE = path.resolve(HERE, '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const MODULES = process.env.SDN_MODULES_ROOT || path.resolve(OAE, '../../main-packages/space-data-network-modules');
const ARCHIVE = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/** The newest file in dir (by name filter) whose file time is at or before cutMs: a source retrieved before the epoch. */
function newestRetrievedBefore(dir, re, cutMs) {
  if (!fs.existsSync(dir)) return null;
  const ok = fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => path.join(dir, f))
    .filter((f) => fs.statSync(f).mtimeMs <= cutMs).sort();
  return ok.at(-1) ?? null;
}

/** Count prep inputs created after T0 by scanning the shard text (the shards are too large to parse whole). */
function auditPrep(prepDir, t0Ms) {
  const res = { files: 0, creationDates: 0, createdAfterT0: 0 };
  if (!fs.existsSync(prepDir)) return { ...res, note: 'no prep folder' };
  for (const f of fs.readdirSync(prepDir).filter((x) => /^shard-\d+\.json$/.test(x))) {
    res.files++;
    const text = fs.readFileSync(path.join(prepDir, f), 'latin1');
    for (const m of text.matchAll(/"CREATION_DATE":"([^"]+)"/g)) {
      res.creationDates++;
      if (!(utcMs(m[1]) <= t0Ms)) res.createdAfterT0++;
    }
  }
  return res;
}

function objectTable(sCatalog, sds, t0Ms) {
  const { OMM_MOD, fb } = sds;
  const objects = {};
  for (const bytes of sCatalog) {
    const o = OMM_MOD.OMM.getRootAsOMM(new fb.ByteBuffer(bytes));
    const n = o.MEAN_MOTION(), e = o.ECCENTRICITY();
    const a = Math.cbrt(398600.4418 / (n * 2 * Math.PI / 86400) ** 2);
    objects[o.NORAD_CAT_ID()] = { hp: +(a * (1 - e) - 6378.137).toFixed(2), ha: +(a * (1 + e) - 6378.137).toFixed(2), e, n, inc: o.INCLINATION(),
      epochMs: utcMs(o.EPOCH()), starlink: /^STARLINK/i.test(o.OBJECT_NAME() || '') ? 1 : 0, radiusM: null, radiusHow: 'default', type: 'UNKNOWN' };
  }
  const sources = {};
  const discosDir = path.join(ARCHIVE, 'hac/esa-discos/2026');
  const months = fs.existsSync(discosDir) ? fs.readdirSync(discosDir).filter((m) => m <= dayStr(t0Ms).slice(0, 7)).sort() : [];
  const month = [...months].reverse().find((m) => fs.readdirSync(path.join(discosDir, m)).every((f) => fs.statSync(path.join(discosDir, m, f)).mtimeMs <= t0Ms));
  if (month) {
    sources.discos = `hac/esa-discos/2026/${month}`;
    for (const f of fs.readdirSync(path.join(discosDir, month)).filter((x) => /^objects-\d+\.json$/.test(x))) {
      let doc; try { doc = JSON.parse(fs.readFileSync(path.join(discosDir, month, f), 'utf8')); } catch { continue; }
      for (const it of doc.data ?? []) {
        const at = it.attributes ?? {}, o = objects[Number(at.satno)];
        if (!o) continue;
        const dims = [at.span, at.height, at.width, at.depth, at.diameter].map(Number).filter((x) => Number.isFinite(x) && x > 0);
        if (dims.length) { o.radiusM = Math.max(...dims) / 2; o.radiusHow = 'discos dimension'; } else if (Number(at.xSectMax) > 0) { o.radiusM = Math.sqrt(Number(at.xSectMax) / Math.PI); o.radiusHow = 'discos section'; }
      }
    }
  }
  const satcat = newestRetrievedBefore(path.join(ARCHIVE, 'spacetrack/satcat/2026'), /^\d{4}-\d\d-\d\d\.json\.gz$/, t0Ms);
  if (satcat) {
    sources.satcat = `spacetrack/satcat/2026/${path.basename(satcat)}`;
    const RCS = { SMALL: 0.1, MEDIUM: 0.5, LARGE: 1.5 };
    for (const r of JSON.parse(zlib.gunzipSync(fs.readFileSync(satcat)))) {
      const o = objects[Number(r.NORAD_CAT_ID)];
      if (!o) continue;
      o.type = r.OBJECT_TYPE || 'UNKNOWN';
      if (o.radiusM === null && RCS[r.RCS_SIZE]) { o.radiusM = RCS[r.RCS_SIZE]; o.radiusHow = 'rcs size'; }
    }
  }
  return { objects, sources };
}

function runJob(job, jobPath, heapMb = 6144) {
  fs.writeFileSync(jobPath, JSON.stringify(job));
  return new Promise((resolve, reject) => {
    const child = spawn('nice', ['-n', '10', process.execPath, `--max-old-space-size=${heapMb}`, CORE_PATH, '--job', jobPath], { stdio: 'inherit' });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${job.type} ${job.arm ?? ''} job exited ${code}`))));
  });
}

async function main() {
  const t0Ms = Date.parse(arg('--t0'));
  if (!Number.isFinite(t0Ms)) throw new Error('--t0 <ISO> is required');
  const t0Iso = new Date(t0Ms).toISOString();
  const catDir = path.resolve(arg('--catalog') ?? '');
  const days = Number(arg('--days', '3')), thresholdKm = Number(arg('--threshold-km', '5'));
  const workers = Math.max(1, Number(arg('--workers', '4')));
  const limit = arg('--limit') ? Number(arg('--limit')) : null;
  const outDir = path.resolve(arg('--out') ?? path.join(OAE, 'runs/ca-live-messages-076', `screen-${t0Iso.replace(/[-:]/g, '').slice(0, 13)}Z${limit ? `-limit${limit}` : ''}`));
  const fullCatalogDir = path.join(OAE, 'runs/ca-live-messages-076/live-20261124-full');
  if (outDir.startsWith(fullCatalogDir)) throw new Error('refusing to write into the catalog build folder');
  fs.mkdirSync(path.join(outDir, 'jobs'), { recursive: true });
  const tStart = Date.now();

  const summary = JSON.parse(fs.readFileSync(path.join(catDir, 'build-summary.json'), 'utf8'));
  const prepMeta = JSON.parse(fs.readFileSync(path.join(catDir, 'prep/meta.json'), 'utf8'));
  if (Date.parse(summary.t0) !== t0Ms || Date.parse(prepMeta.t0) !== t0Ms) throw new Error(`catalog was built for ${summary.t0}, not ${t0Iso}`);

  const causality = { t0: t0Iso, setsRead: 0, setsCreatedAfterT0Skipped: 0, violations: {} };
  const sds = await loadSdsAndSdk(MODULES);

  // Universe: the objects the catalog build holds (its public sets on SGP4), optionally the first n by number.
  const buildSgp4 = splitCatalogAuto(fs.readFileSync(path.join(catDir, 'sgp4-catalog.omm.bin')));
  let universe = buildSgp4.map((b) => sds.OMM_MOD.OMM.getRootAsOMM(new sds.fb.ByteBuffer(b)).NORAD_CAT_ID()).sort((a, b) => a - b);
  if (limit) universe = universe.slice(0, limit);
  const uSet = new Set(universe);

  // Arm S: newest public set created at or before T0 for every object.
  const ns = newestPublicSets(ARCHIVE, t0Ms, { universe: uSet });
  causality.setsRead = ns.counts.read;
  causality.setsCreatedAfterT0Skipped = ns.counts.createdAfterT0;
  const newest = ns.sets;
  const sRecords = [];
  let sDiffersFromBuildSeed = 0, sMissing = 0;
  const seedEpoch = new Map(buildSgp4.map((b) => { const o = sds.OMM_MOD.OMM.getRootAsOMM(new sds.fb.ByteBuffer(b)); return [o.NORAD_CAT_ID(), o.EPOCH()]; }));
  for (const id of universe) {
    const n = newest.get(id);
    if (!n) { sMissing++; continue; }
    if (String(n.r.EPOCH).replace(/Z$/, '') !== String(seedEpoch.get(id)).replace(/Z$/, '')) sDiffersFromBuildSeed++;
    sRecords.push(gpJsonToOmm(n.r, sds, true));
  }
  const sCreatedAfter = sRecords.filter((b) => !(utcMs(sds.OMM_MOD.OMM.getSizePrefixedRootAsOMM(new sds.fb.ByteBuffer(b)).CREATION_DATE()) <= t0Ms)).length;
  causality.violations.armSSetsCreatedAfterT0 = sCreatedAfter;
  const sPath = path.join(outDir, 's-catalog.omm.bin');
  fs.writeFileSync(sPath, Buffer.concat(sRecords));
  const sCatalog = splitCatalogAuto(fs.readFileSync(sPath));

  // Inputs of the X, A and O records created after T0: the prep shards when kept, else the build's own audit;
  // for a patched build also the earlier build's prep. The operator cycle must be captured before T0.
  const ba = summary.inputsAudit ?? null;
  const audits = [auditPrep(path.join(catDir, 'prep'), t0Ms)];
  if (summary.patchedFrom?.path) audits.push(auditPrep(path.join(summary.patchedFrom.path, 'prep'), t0Ms));
  const scanned = audits.filter((x) => x.files);
  causality.violations.buildInputsCreatedAfterT0 = scanned.length ? scanned.reduce((n, x) => n + x.createdAfterT0, 0) : (ba?.inputsCreatedAfterT0 ?? 0);
  // Operator ephemerides behind arm O, audited here from the archive whatever the build recorded: each must have been
  // created by the operator at or before T0 (an archive copy retrieved after T0 is counted, not judged). Ephemerides
  // the build itself left out (prep/operator-not-used.json) are not inputs and are not judged.
  if (summary.operatorCycle) {
    const leftOutPath = path.join(catDir, 'prep/operator-not-used.json');
    const leftOut = new Set(fs.existsSync(leftOutPath) ? JSON.parse(fs.readFileSync(leftOutPath, 'utf8')) : []);
    const oa = auditOperatorCycle(path.join(ARCHIVE, 'operator-capture/cycles'), summary.operatorCycle, universe.filter((id) => !leftOut.has(id)), t0Ms);
    causality.violations.operatorEphemeridesCreatedAfterT0 = oa.createdAfterT0;
    causality.violations.operatorEphemeridesWithoutCreationTime = oa.withoutCreationTime;
    causality.operatorEphemerides = { audited: oa.ephemerides, copiesRetrievedAfterT0: oa.copiesRetrievedAfterT0, leftOutByBuild: leftOut.size,
      rule: 'judged by the operator\'s creation time; the archive copy\'s retrieval time is reported only' };
  } else if ((summary.apFromEph ?? 0) > 0 || (summary.operatorOcmsAvailable ?? 0) > 0) {
    causality.violations.operatorCycleNotRecorded = 1;
  }
  causality.violations.weatherFilesAfterT0 = ba?.weatherFilesAfterT0 ?? 0;
  causality.violations.operatorCycleNotBeforeT0 = summary.operatorCycle && !cycleBefore([summary.operatorCycle], t0Ms) ? 1 : 0;
  causality.buildInputsAudited = { prepShards: scanned, buildAudit: ba };
  if (!scanned.length && !ba) causality.unaudited = 'build inputs not audited: no prep shards and no build audit';
  causality.operatorEphemerisCycle = summary.operatorCycle ?? 'not recorded by the build';
  causality.weatherCutoff = summary.weatherCutoff ?? 'not recorded by the build';

  const { objects, sources: objSources } = objectTable(sCatalog, sds, t0Ms);
  causality.objectSources = objSources;
  const objectsPath = path.join(outDir, 'objects.json');
  fs.writeFileSync(objectsPath, JSON.stringify(objects));

  // Arms, as PLAN.md names them, from what the built catalog holds.
  const ocmFile = (name) => {
    const p = path.join(catDir, name);
    if (!fs.existsSync(p)) return null;
    if (!limit) return p;
    const keep = [];
    const buf = fs.readFileSync(p);
    for (let i = 0; i < buf.length;) {
      const sz = buf.readUInt32LE(i);
      const id = sds.OCM_MOD.OCM.getRootAsOCM(new sds.fb.ByteBuffer(buf.subarray(i + 4, i + 4 + sz))).METADATA()?.NORAD_CAT_ID();
      if (uSet.has(id)) keep.push(buf.subarray(i, i + 4 + sz));
      i += 4 + sz;
    }
    const q = path.join(outDir, `limited-${name}`);
    fs.writeFileSync(q, Buffer.concat(keep));
    return q;
  };
  const usedEph = (summary.apFromEph ?? 0) > 0;
  const xEph = (summary.xpFromEph ?? 0) > 0;
  const xUnc = (summary.xpAnnotated ?? 0) > 0 ? 'record covariance (annotated)' : 'covariance carried in the record from its fit (no gp-error-model annotation)';
  // PLAN.md: X is built from public set history. An X file built with operator ephemerides is not arm X, unless
  // --x-as-built asks to screen it anyway (reported with a note, for information).
  const xPublic = path.join(catDir, 'xp-public-catalog.ocm.bin');
  const sArm = { kind: 'sgp4', file: sPath, uncertainty: 'public-set error model of ca-rollup-075 (gp-error-model e14-s3-kc)', status: 'screened' };
  const arms = summary.arms ? {
    S: sArm,
    X: { kind: 'ocm', file: ocmFile(summary.arms.X), uncertainty: 'covariance its record carries', status: 'screened', note: 'public set history only' },
    O: { kind: 'ocm', ap: true, file: ocmFile(summary.arms.O), uncertainty: 'covariance its record carries', status: 'screened',
      note: `${summary.apFromEph} records with the operator ephemeris of cycle ${summary.operatorCycle}` },
    A: { kind: 'ocm', ap: true, file: ocmFile(summary.arms.A), uncertainty: 'covariance its record carries', status: 'screened', note: 'public set history only' },
  } : {
    S: sArm,
    X: fs.existsSync(xPublic) ? { kind: 'ocm', file: ocmFile('xp-public-catalog.ocm.bin'), uncertainty: xUnc, status: 'screened' }
      : !xEph || process.argv.includes('--x-as-built')
        ? { kind: 'ocm', file: ocmFile('xp-catalog.ocm.bin'), uncertainty: xUnc, status: 'screened', note: xEph ? `as built: ${summary.xpFromEph} records from operator ephemerides (not arm X of PLAN.md)` : null }
        : { status: 'not buildable from this catalog', reason: `xp-catalog.ocm.bin has ${summary.xpFromEph} records built from operator ephemerides; X needs those objects built again without ephemerides (xp-public-catalog.ocm.bin), or pass --x-as-built` },
    O: { kind: 'ocm', ap: true, file: ocmFile('ap-catalog.ocm.bin'), uncertainty: 'record covariance', status: 'screened',
      note: usedEph ? `${summary.apFromEph} records built with operator ephemerides published before T0` : 'no operator ephemeris was used; O equals A for these objects' },
    A: fs.existsSync(path.join(catDir, 'ap-public-catalog.ocm.bin'))
      ? { kind: 'ocm', ap: true, file: ocmFile('ap-public-catalog.ocm.bin'), uncertainty: 'record covariance', status: 'screened' }
      : usedEph
        ? { status: 'not buildable from this catalog', reason: `ap-catalog.ocm.bin holds arm O (${summary.apFromEph} records from operator ephemerides); A needs those objects built again without ephemerides (ap-public-catalog.ocm.bin)` }
        : { kind: 'ocm', ap: true, file: ocmFile('ap-catalog.ocm.bin'), uncertainty: 'record covariance', status: 'screened', note: 'same records as O: no operator ephemeris was used' },
  };
  const want = (arg('--arms') ?? 'S,X,A,O').split(',');
  for (const k of Object.keys(arms)) if (!want.includes(k)) arms[k] = { status: 'not requested' };
  for (const [k, a] of Object.entries(arms)) if (a.status === 'screened' && !a.file) Object.assign(arms[k], { status: 'not buildable from this catalog', reason: 'record file missing' });
  // Objects of the build without a record in an arm (counted, and absent from that arm's screen).
  for (const a of Object.values(arms)) {
    if (a.status !== 'screened' || a.kind !== 'ocm') continue;
    const buf = fs.readFileSync(a.file), ids = new Set();
    for (let i = 0; i < buf.length;) { const sz = buf.readUInt32LE(i); ids.add(sds.OCM_MOD.OCM.getRootAsOCM(new sds.fb.ByteBuffer(buf.subarray(i + 4, i + 4 + sz))).METADATA()?.NORAD_CAT_ID()); i += 4 + sz; }
    a.objectsWithoutRecord = universe.filter((id) => !ids.has(id)).length;
  }
  // A and O on identical records are screened once.
  if (arms.A.status === 'screened' && arms.O.status === 'screened' && arms.A.file === arms.O.file) arms.A.sameAs = 'O';

  const vio = Object.values(causality.violations).reduce((s, v) => s + v, 0);
  if (vio > 0) {
    fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify({ t0: t0Iso, causality, aborted: 'causality violations' }, null, 2));
    throw new Error(`causality violations: ${JSON.stringify(causality.violations)}`);
  }
  log(`T0 ${t0Iso}: ${universe.length} objects; S newest sets ${sRecords.length} (${sDiffersFromBuildSeed} newer than the build seed, ${sMissing} missing)`);

  const ermJsonPath = path.join(MODULES, 'analysis/gp-error-model/data/e14-s3-kc.json');
  const base = { modulesRoot: MODULES, t0Ms, days, thresholdKm, objectsPath };
  for (const [k, a] of Object.entries(arms)) {
    if (a.status !== 'screened' || a.sameAs) continue;
    const tArm = Date.now();
    const dir = path.join(outDir, `screen-${k}`);
    if (a.ap) {
      const wideDir = path.join(outDir, `wide-${k}`);
      await Promise.all(Array.from({ length: workers }, (_, w) => runJob({ ...base, type: 'wide', arm: k, catalogPath: a.file, outDir: wideDir, shard: w, of: workers }, path.join(outDir, 'jobs', `wide-${k}-${w}.json`), 4096)));
      a.wideDir = wideDir;
    }
    const nWin = a.kind === 'sgp4' ? sgp4WindowCount(days) : ocmWindowCount(days);
    const wc = Math.min(workers, nWin);
    await Promise.all(Array.from({ length: wc }, (_, w) => runJob({ ...base, type: a.kind === 'sgp4' ? 'screen-sgp4' : 'screen-ocm', arm: k,
      catalogPath: a.file, outDir: dir, wideDir: a.wideDir ?? null, ermJsonPath: a.kind === 'sgp4' ? ermJsonPath : null,
      windows: Array.from({ length: nWin }, (_, i) => i).filter((i) => i % wc === w) }, path.join(outDir, 'jobs', `screen-${k}-${w}.json`))));
    const merged = mergeArmWindows(dir, nWin);
    a.wallMs = Date.now() - tArm;
    a.events = merged.events.length;
    a.eventsWithUncertainty = merged.events.filter((e) => e.cv).length;
    a.excludedByReason = merged.excludedByReason;
    a.candidates = merged.candidates;
    fs.writeFileSync(path.join(outDir, `events-${k}.json`), JSON.stringify({ arm: k, t0: t0Iso, days, thresholdKm, events: merged.events }));
    log(`arm ${k}: ${a.events} events (${a.eventsWithUncertainty} with probability) in ${(a.wallMs / 1000).toFixed(0)} s`);
  }
  for (const [k, a] of Object.entries(arms)) if (a.sameAs) Object.assign(a, { events: arms[a.sameAs].events, eventsWithUncertainty: arms[a.sameAs].eventsWithUncertainty, excludedByReason: arms[a.sameAs].excludedByReason, wallMs: 0 });

  // Reference side (measurement only, never an arm input): provider pairs with a closest approach in the 3 days.
  const { messages } = readProviderMessages(ARCHIVE);
  const { events: provEvents } = groupProviderEvents(messages);
  const pairs = provEvents.filter((e) => e.tcas.some((t) => t > t0Ms && t <= t0Ms + days * DAY_MS) && uSet.has(e.a) && uSet.has(e.b)).map((e) => ({ a: e.a, b: e.b, t: e.t }));
  const pairsPath = path.join(outDir, 'pairs-request.json');
  fs.writeFileSync(pairsPath, JSON.stringify(pairs));
  const tPairs = Date.now();
  await Promise.all(Object.entries(arms).filter(([, a]) => a.status === 'screened' && !a.sameAs).map(([k, a]) => runJob({ ...base,
    type: a.kind === 'sgp4' ? 'pairs-sgp4' : 'pairs-ocm', arm: k, catalogPath: a.file, pairsPath, outPath: path.join(outDir, `pairs-${k}.json`) },
  path.join(outDir, 'jobs', `pairs-${k}.json`), 4096)));
  for (const [k, a] of Object.entries(arms)) if (a.sameAs) fs.copyFileSync(path.join(outDir, `pairs-${a.sameAs}.json`), path.join(outDir, `pairs-${k}.json`));

  const meta = {
    schema: 'ca-live-messages-076-screen-2', t0: t0Iso, cadence: CADENCE_NOTE, epochAt0000Z: t0Ms % DAY_MS === 0, days, thresholdKm, objects: universe.length, limit,
    arms: Object.fromEntries(Object.entries(arms).map(([k, a]) => [k, { ...a, file: a.file ? path.basename(a.file) : null, wideDir: undefined }])),
    armS: { newestSets: sRecords.length, newerThanBuildSeed: sDiffersFromBuildSeed, missing: sMissing },
    referencePairsMeasured: pairs.length, pairsWallMs: Date.now() - tPairs,
    causality: { ...causality, referenceReadForMeasurementOnly: 'R1 provider messages chose the pairs measured for the miss-distance endpoint; no arm read them' },
    build: { ...summary, apBranches: undefined },
    hashes: {
      conjunctionAssessmentWasm: sha256File(path.join(MODULES, 'analysis/conjunction-assessment/dist/isomorphic/module.wasm')),
      sdnApWasm: sha256File(path.join(MODULES, 'propagator/sdn-ap/dist/isomorphic/module.wasm')),
      gpErrorModelErmJson: sha256File(ermJsonPath),
    },
    wallMs: Date.now() - tStart,
  };
  fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  log(`done: ${outDir} (${(meta.wallMs / 60000).toFixed(1)} min)`);
}

await main();
process.exit(0);
