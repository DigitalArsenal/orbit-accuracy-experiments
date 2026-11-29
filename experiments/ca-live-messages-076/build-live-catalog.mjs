#!/usr/bin/env node
// ca-live-messages-076 (stack #1296): build the arm records of one screening epoch T0 for every object
// (PLAN.md arms and Amendment 1, points 1 and 2):
//   S  sgp4-catalog.omm.bin       each object's newest public set created at or before T0
//   X  xp-public-catalog.ocm.bin  SGP4-XP records from public set history only
//   A  ap-public-catalog.ocm.bin  SDN-AP 0.7.6 records from public set history only
//   O  ap-catalog.ocm.bin         A, with the operator's ephemeris where one was captured before T0
// Causal: public sets created at or before T0 (21 days of history), the newest operator ephemeris cycle captured
// before T0, space weather retrieved before T0. Inputs created after T0 are counted in build-summary.json.
//
//   SDN_MODULES_ROOT=... node build-live-catalog.mjs --t0 2026-12-02T00:00:00Z [--out <dir>] [--workers 8]
//     [--objects <list.json>] [--smoke] [--operator-cycle <name>] [--weather-cutoff YYYY-MM-DD]
//     [--patch-from <an earlier build of the same T0>]   (rebuild only what that build lacks; reuse the rest)
//     [--patch-from-cycle <name> --patch-from-weather-cutoff YYYY-MM-DD]   (an earlier build that does not record them)
// A record of the earlier build is reused only when its inputs pass the same audit a fresh build passes.
// Safe to re-run: finished worker shards are kept and only missing ones run.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DAY_MS, nowUtc, utcMs, dayStr, sha256File, loadSdsAndSdk, gpJsonToOmm, buildCausalSpwRecords } from './lib.mjs';
import { newestPublicSets, cycleBefore, auditOperatorCycle, CADENCE_NOTE } from './match-lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const MODULES = process.env.SDN_MODULES_ROOT || path.resolve(OAE, '../../main-packages/space-data-network-modules');
const ARCHIVE = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);

const T0_MS = Date.parse(arg('--t0') ?? '');
if (!Number.isFinite(T0_MS)) throw new Error('--t0 <ISO> is required');
const T0_ISO = new Date(T0_MS).toISOString();
const T0_TAG = T0_ISO.replace(/[-:]/g, '').slice(0, 13) + 'Z';
const LIVE_DIR = path.resolve(arg('--out') ?? process.env.SDN_LIVE_CATALOG_DIR ?? path.join(OAE, 'runs/ca-live-messages-076', `live-${T0_TAG}`));
const CYCLES_DIR = path.join(ARCHIVE, 'operator-capture/cycles');
const WEATHER_FILES = (d) => [`hac/gfz-kp/2026/${d}/Kp_ap_Ap_SN_F107_nowcast.txt`,
  ...['daily-solar-indices.txt', 'daily-geomagnetic-indices.txt', 'sgarf.txt'].map((f) => `hac/noaa-swpc/2026/${d}/${f}`)];

/** The newest day whose space-weather files were all retrieved at or before T0. */
function weatherCutoffFor(t0Ms) {
  for (let k = 0; k < 5; k++) {
    const d = dayStr(t0Ms - k * DAY_MS);
    const files = WEATHER_FILES(d).map((f) => path.join(ARCHIVE, f)).filter((f) => fs.existsSync(f));
    if (files.length && files.every((f) => fs.statSync(f).mtimeMs <= t0Ms)) return d;
  }
  throw new Error(`no space-weather files retrieved before ${T0_ISO}`);
}

// One batch of objects through the compiled catalog-builder flow; returns each object's final record.
async function buildBatch({ sds, kind, nowMs, seeds, historyByNorad, ephemeridesByNorad, weatherRecords, reusable }) {
  const { fb, sdkBrowser, sdkRuntime, OMM_MOD, OCM_MOD, CAT_MOD, QRP_MOD, pack, frame, splitPrefixed } = sds;
  const controlDir = path.join(MODULES, 'flows/catalog-builder/dist/flow/control');
  const manifest = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'plugin-manifest.json'), 'utf8'));
  const cfg = {
    'catalog.provider': `live075-${kind}`,
    'catalog.identity_provider': 'local',
    'catalog.identity_source': 'identities',
    'catalog.weather_provider': 'local',
    'catalog.weather_source': 'weather',
    'catalog.seed_sources': ['primary'],
    'catalog.seed_providers': ['local'],
    'catalog.object_product_kind': kind,
    'catalog.page_size': 64,
    'catalog.batch_size': 16,
    'catalog.max_removal_fraction': 1,
    ...(ephemeridesByNorad?.size ? {
      'catalog.ephemeris_sources': ['operator'],
      'catalog.ephemeris_providers': ['local'],
    } : {}),
  };
  const store = new Map();
  const batches = new Map();
  const getList = (s, p, n) => { const k = `${s}/${p}/${n}`; if (!store.has(k)) store.set(k, []); return store.get(k); };
  const seedList = getList('OMM.fbs', 'local', 'primary');
  const idList = getList('CAT.fbs', 'local', 'identities');
  for (const [norad, ommPref] of seeds) {
    seedList.push(ommPref);
    idList.push(pack(Object.assign(new CAT_MOD.CATT(), { NORAD_CAT_ID: norad, OBJECT_NAME: `OBJ-${norad}` }), 'CAT', true));
  }
  getList('SPW.fbs', 'local', 'weather').push(...weatherRecords);
  if (ephemeridesByNorad?.size) {
    const ephList = getList('OCM.fbs', 'local', 'operator');
    for (const buf of ephemeridesByNorad.values()) ephList.push(buf);
  }
  const control = await sdkBrowser.createBrowserModuleHarness({
    wasmSource: fs.readFileSync(path.join(controlDir, 'dist/isomorphic/module.wasm')),
    manifest: manifest(path.join(MODULES, 'flows/catalog-builder/control')),
    surface: 'direct',
    hostOptions: { config: cfg },
  });
  const { chain, gp, composer } = reusable;
  const results = new Map();
  try {
    const maxTicks = Math.max(1, Math.ceil(seeds.size / 16) + 2);
    for (let tickIdx = 0; tickIdx < maxTicks && results.size < seeds.size; tickIdx++) {
      const prevCount = results.size;
      let response = await control.invoke({
        methodId: 'advance',
        inputs: [frame('tick', 'TimerTick', sdkRuntime.encodeTimerTick({ triggerId: 'refresh', firedMs: nowMs + tickIdx * 1000 }))],
      });
      for (let step = 0; step < 50000; step++) {
        if (response.statusCode !== 0) throw new Error(`controller advance failed: ${response.errorCode} ${response.errorMessage}`);
        const out = Object.fromEntries(response.outputs.map((f) => [f.portId, f]));
        if (out.notice) break;
        let input = [];
        if (out.query) {
          const q = QRP_MOD.QRP.getRootAsQRP(new fb.ByteBuffer(out.query.payload)).unpack();
          if (q.FILTERS?.length) {
            const id = Number(q.FILTERS.find((f) => f.FIELD === 'NORAD_CAT_ID')?.VALUE);
            const from = Number(q.FROM_EPOCH_MS), to = Number(q.TO_EPOCH_MS);
            const hist = historyByNorad.get(id) ?? [];
            const rows = hist.filter((x) => x.ms >= from && x.ms <= to).map((x) => x.buf);
            const header = Object.assign(new QRP_MOD.QRPT(), {
              KIND: QRP_MOD.qrpKind.Page, STATUS: QRP_MOD.qrpStatus.Ok,
              SCHEMA_NAME: q.SCHEMA_NAME, PROVIDER_ID: q.PROVIDER_ID, SOURCE_NAME: q.SOURCE_NAME,
              RECORD_COUNT: rows.length, TOTAL_COUNT: BigInt(rows.length),
              FROM_EPOCH_MS: q.FROM_EPOCH_MS, TO_EPOCH_MS: q.TO_EPOCH_MS,
            });
            input = [frame('page', 'QRP', Buffer.concat([pack(header, 'QRP', true), ...rows])), frame('query_status', 'QRP', out.query.payload)];
          } else {
            const data = q.BATCH_ID ? (batches.get(q.BATCH_ID) ?? []) : getList(q.SCHEMA_NAME, q.PROVIDER_ID, q.SOURCE_NAME);
            const [off, head] = q.CURSOR ? q.CURSOR.split(':').map(Number) : [0, data.length];
            const page = data.slice(off, Math.min(head, off + q.LIMIT));
            const end = off + page.length;
            const header = Object.assign(new QRP_MOD.QRPT(), {
              KIND: QRP_MOD.qrpKind.Page, STATUS: QRP_MOD.qrpStatus.Ok,
              SCHEMA_NAME: q.SCHEMA_NAME, PROVIDER_ID: q.PROVIDER_ID, SOURCE_NAME: q.SOURCE_NAME,
              BATCH_ID: q.BATCH_ID, RECORD_COUNT: page.length, TOTAL_COUNT: BigInt(head),
              NEXT_CURSOR: end < head ? `${end}:${head}` : null,
            });
            input = [frame('page', 'QRP', Buffer.concat([pack(header, 'QRP', true), ...page])), frame('query_status', 'QRP', out.query.payload)];
          }
        } else if (out.seed || out.fallback_seed) {
          const isFit = Boolean(out.seed);
          const seedPayload = (out.seed ?? out.fallback_seed).payload;
          const id = OMM_MOD.OMM.getRootAsOMM(new fb.ByteBuffer(seedPayload)).NORAD_CAT_ID();
          const ports = ['flight_config', 'fit_config', 'weather', 'history', 'plan', 'ephemeris'].filter((p) => out[p]).map((p) => out[p]);
          const inputs = isFit ? [frame('omm', 'OMM', seedPayload), ...ports] : [frame('omm', 'OMM', seedPayload)];
          const r = await chain.invoke({ methodId: isFit ? 'run_chain' : 'ingest_seed', inputs });
          if (r.statusCode !== 0) throw new Error(`chain failed (${id}): ${r.errorCode} ${r.errorMessage}`);
          const el = r.outputs.find((f) => f.portId === 'elements');
          const fbOut = r.outputs.find((f) => f.portId === 'fallback');
          const dec = QRP_MOD.QRP.getRootAsQRP(new fb.ByteBuffer(r.outputs.find((f) => f.portId === 'decision').payload)).unpack();
          if (el) {
            results.set(id, { ocmBuf: Buffer.from(el.payload), isFallback: false, annotated: false, fromEph: Boolean(out.ephemeris), reason: dec.MESSAGE || '' });
          } else if (fbOut && !results.has(id)) {
            results.set(id, { ocmBuf: Buffer.from(fbOut.payload), isFallback: true, annotated: false, fromEph: false, reason: dec.MESSAGE || '' });
          }
          input = r.outputs.map((f) => ({ ...f, portId: { fallback: 'fallback', elements: 'candidate', decision: 'chain_status' }[f.portId] }));
        } else if (out.annotate_orbit) {
          const ar = await gp.invoke({ methodId: 'annotate_population_flow', inputs: [frame('ocm', 'OCM', out.annotate_orbit.payload), frame('elements', 'OMM', out.annotate_seed.payload)] });
          if (ar.statusCode !== 0) throw new Error(`annotate failed: ${ar.errorCode} ${ar.errorMessage}`);
          const ann = ar.outputs.find((f) => f.portId === 'ocm' || f.portId === 'annotated');
          if (ann && ann.payload?.length >= 12) {
            const raw = Buffer.from(ann.payload);
            const annBuf = raw.subarray(4, 8).toString('ascii') === '$OCM' ? raw : raw.subarray(4);
            const ocm = OCM_MOD.OCM.getRootAsOCM(new fb.ByteBuffer(annBuf));
            const id = ocm.METADATA()?.NORAD_CAT_ID();
            if (id && results.has(id)) {
              const prev = results.get(id);
              const hasCov = (ocm.covarianceBlocksLength?.() || 0) > 0 || (ocm.covarianceDataLength?.() || 0) > 0;
              results.set(id, { ...prev, ocmBuf: annBuf, annotated: hasCov });
            }
          }
          input = ar.outputs.map((f) => ({ ...f, portId: f.portId === 'decision' ? 'annotation_status' : 'annotated' }));
        } else if (out.meta) {
          const m = sdkRuntime.decodeIngestRequest(out.meta.payload);
          const rows = splitPrefixed(Buffer.from((out.product_records ?? out.index_records ?? out.state_records).payload));
          const exists = batches.has(m.tags.batchId);
          if (!exists) {
            batches.set(m.tags.batchId, rows);
            if (!out.state_records || m.reconcile !== 'current') getList(m.schema, m.tags.providerId, m.tags.sourceName).push(...rows);
            else store.set(`${m.schema}/${m.tags.providerId}/${m.tags.sourceName}`, rows.slice());
          }
          input = [frame('stored', 'IngestResult', sdkRuntime.encodeIngestResult({ schema: m.schema, ...m.tags, inserted: exists ? 0 : rows.length, reconciledDuplicates: 0 }))];
        } else if (out.recipe) {
          const cr = await composer.invoke({ methodId: 'replace_products', inputs: [out.recipe, out.catalog, { ...out.selection, portId: 'decision' }, ...(out.selected ? [{ ...out.selected, portId: 'ocm_products' }] : [])] });
          if (cr.statusCode !== 0) throw new Error(`compose failed: ${cr.errorCode} ${cr.errorMessage}`);
          input = cr.outputs.map((f) => ({ ...f, portId: f.portId === 'decision' ? 'compose_status' : 'replacement' }));
        } else {
          throw new Error(`unexpected controller ports: ${Object.keys(out).join(',')}`);
        }
        response = await control.invoke({ methodId: 'advance', inputs: input });
      }
      if (results.size === prevCount) break;
    }
  } finally {
    await control.destroy?.();
  }
  return results;
}

function sizePrefix(buf) {
  const out = Buffer.allocUnsafe(4 + buf.length);
  out.writeUInt32LE(buf.length, 0);
  buf.copy(out, 4);
  return out;
}

/**
 * Per-object audit of an earlier build's inputs from its prep shards (scanned as text: they are too large to parse
 * whole): sets created after T0, and whether the build gave the object an operator ephemeris. null without shards.
 */
function auditEarlierPrep(prepDir, t0Ms) {
  if (!fs.existsSync(prepDir)) return null;
  const shards = fs.readdirSync(prepDir).filter((x) => /^shard-\d+\.json$/.test(x));
  if (!shards.length) return null;
  const out = new Map();
  for (const f of shards) {
    const text = fs.readFileSync(path.join(prepDir, f), 'latin1');
    const starts = [...text.matchAll(/\{"norad":(\d+),"seed":/g)];
    starts.forEach((m, i) => {
      const seg = text.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : text.length);
      let after = 0;
      for (const c of seg.matchAll(/"CREATION_DATE":"([^"]+)"/g)) if (!(utcMs(c[1]) <= t0Ms)) after++;
      out.set(Number(m[1]), { createdAfterT0: after, hasOpEph: /"hasOpEph":true/.test(seg) });
    });
  }
  return out;
}

/** Records of a catalog file by catalog number. */
function recordsByNorad(sds, file, isOmm) {
  const map = new Map();
  if (!fs.existsSync(file)) return map;
  const buf = fs.readFileSync(file);
  for (let i = 0; i < buf.length;) {
    const sz = buf.readUInt32LE(i);
    const body = buf.subarray(i + 4, i + 4 + sz);
    const id = isOmm ? sds.OMM_MOD.OMM.getRootAsOMM(new sds.fb.ByteBuffer(body)).NORAD_CAT_ID() : sds.OCM_MOD.OCM.getRootAsOCM(new sds.fb.ByteBuffer(body)).METADATA()?.NORAD_CAT_ID();
    map.set(id, buf.subarray(i, i + 4 + sz));
    i += 4 + sz;
  }
  return map;
}

async function prepareInputs(workers, smoke) {
  const prepDir = path.join(LIVE_DIR, 'prep');
  const metaPath = path.join(prepDir, 'meta.json');
  const key = { prepVersion: 3, workers, smoke, t0: T0_ISO, objectsFile: arg('--objects'), patchFrom: arg('--patch-from') ? path.resolve(arg('--patch-from')) : null };
  const earlierMeta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : null;
  const earlierPlan = fs.existsSync(path.join(prepDir, 'plan.json')) ? fs.readFileSync(path.join(prepDir, 'plan.json'), 'utf8') : null;
  if (fs.existsSync(metaPath)) {
    const m = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (Object.entries(key).every(([k, v]) => m[k] === v)) return m;
  }
  fs.mkdirSync(prepDir, { recursive: true });
  console.log(`${nowUtc()} Preparing inputs for T0 ${T0_ISO} (workers=${workers})...`);
  const sds = await loadSdsAndSdk(MODULES);

  // Starting sets: every object's newest public set created at or before T0 (Amendment 1, point 2).
  const newest = newestPublicSets(ARCHIVE, T0_MS);
  if (!newest.historyReachesT0) throw new Error(`the public set history in the archive does not reach ${T0_ISO} yet`);
  let norads = [...newest.sets.keys()].sort((a, b) => a - b);
  if (smoke) norads = norads.slice(0, 140);
  if (key.objectsFile) {
    const keep = new Set(JSON.parse(fs.readFileSync(key.objectsFile, 'utf8')).map(Number));
    norads = norads.filter((id) => keep.has(id));
  }
  const want = new Set(norads);
  const seedOf = (id) => newest.sets.get(id).r;

  // Operator ephemerides: the newest cycle captured before T0.
  const cycle = arg('--operator-cycle') ? { name: arg('--operator-cycle') } : cycleBefore(fs.readdirSync(CYCLES_DIR), T0_MS);
  if (!cycle) throw new Error(`no operator ephemeris cycle before ${T0_ISO}`);
  const slDir = path.join(CYCLES_DIR, cycle.name);
  const slFiles = fs.readdirSync(slDir).filter((f) => f.endsWith('.ocm'));
  const slSet = new Set(slFiles.map((f) => Number(f.slice(0, -4))));
  // Each ephemeris must have been created by the operator at or before T0; one that fails is not used (O is then A).
  const opAudit = auditOperatorCycle(CYCLES_DIR, cycle.name, norads.filter((id) => slSet.has(id)), T0_MS);
  for (const id of opAudit.failing) slSet.delete(id);
  fs.writeFileSync(path.join(prepDir, 'operator-not-used.json'), JSON.stringify([...opAudit.failing]));
  const weatherCutoff = arg('--weather-cutoff') ?? weatherCutoffFor(T0_MS);
  const weatherFilesAfterT0 = WEATHER_FILES(weatherCutoff).map((f) => path.join(ARCHIVE, f)).filter((f) => fs.existsSync(f) && fs.statSync(f).mtimeMs > T0_MS).length;

  // 21 days of public set history created at or before T0.
  const fromMs = T0_MS - 21 * DAY_MS;
  const fromDay = dayStr(fromMs - DAY_MS), toDay = dayStr(T0_MS);
  const histDir = path.join(ARCHIVE, 'spacetrack/gp_history/by-creation/2026');
  const files = fs.readdirSync(histDir).filter((f) => f.endsWith('.json.gz')).filter((f) => {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(f);
    return m && m[1] >= fromDay && m[1] <= toDay;
  }).sort();
  const histByNorad = new Map(norads.map((id) => [id, new Map([[seedOf(id).EPOCH, seedOf(id)]])]));
  for (const f of files) {
    const mStart = /^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})Z/.exec(f);
    if (mStart && Date.parse(`${mStart[1]}T${mStart[2]}:${mStart[3]}:${mStart[4]}Z`) > T0_MS) continue;
    for (const r of JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(histDir, f))))) {
      const id = Number(r.NORAD_CAT_ID);
      if (!want.has(id)) continue;
      const cMs = utcMs(r.CREATION_DATE), eMs = utcMs(r.EPOCH);
      if (!(cMs <= T0_MS && eMs < T0_MS && eMs >= fromMs)) continue;
      histByNorad.get(id).set(r.EPOCH, r);
    }
  }

  // What to build: everything, or (patch) only what the earlier build of this T0 lacks.
  const tasksOf = new Map();
  const patch = { reuse: { X: 0, A: 0, O: 0 }, rebuiltForStartingSet: 0, rebuiltForInputs: 0, rebuiltPublicOnly: 0, rebuiltForOperatorEphemeris: 0 };
  let oldSeeds = null, oldInputs = null, oldAggregateOk = false, weatherSame = false, cycleSame = false;
  if (key.patchFrom) {
    const oldSummary = JSON.parse(fs.readFileSync(path.join(key.patchFrom, 'build-summary.json'), 'utf8'));
    if (Date.parse(oldSummary.t0) !== T0_MS) throw new Error(`--patch-from was built for ${oldSummary.t0}, not ${T0_ISO}`);
    // The earlier build's operator cycle and space-weather day: recorded, or declared for a build that predates them.
    const oldCycle = oldSummary.operatorCycle ?? arg('--patch-from-cycle');
    const oldWeather = oldSummary.weatherCutoff ?? arg('--patch-from-weather-cutoff');
    if ((oldSummary.operatorOcmsAvailable ?? 0) > 0 && !oldCycle) throw new Error('the earlier build does not record its operator cycle: declare it with --patch-from-cycle <name>');
    if (!oldWeather) throw new Error('the earlier build does not record its space-weather day: declare it with --patch-from-weather-cutoff YYYY-MM-DD');
    weatherSame = oldWeather === weatherCutoff;
    cycleSame = !oldCycle || oldCycle === cycle.name;
    Object.assign(patch, { earlierOperatorCycle: oldCycle ?? null, earlierWeatherCutoff: oldWeather, declared: { cycle: !oldSummary.operatorCycle && Boolean(oldCycle), weatherCutoff: !oldSummary.weatherCutoff }, weatherSame, cycleSame });
    // Per-object audit of the earlier build's inputs (its prep shards), or its own whole-build audit when they are gone.
    oldInputs = auditEarlierPrep(path.join(key.patchFrom, 'prep'), T0_MS);
    oldAggregateOk = !oldInputs && oldSummary.inputsAudit?.inputsCreatedAfterT0 === 0;
    patch.earlierInputsAudit = oldInputs ? { objects: oldInputs.size, objectsWithInputsAfterT0: [...oldInputs.values()].filter((x) => x.createdAfterT0 > 0).length } : { fromSummary: oldAggregateOk };
    oldSeeds = new Map();
    for (const [id, rec] of recordsByNorad(sds, path.join(key.patchFrom, 'sgp4-catalog.omm.bin'), true)) {
      const o = sds.OMM_MOD.OMM.getRootAsOMM(new sds.fb.ByteBuffer(rec.subarray(4)));
      oldSeeds.set(id, `${o.EPOCH()}|${o.CREATION_DATE()}`);
    }
  }
  const norm = (s) => String(s).replace(' ', 'T').replace(/Z$/, '');
  for (const id of norads) {
    const s = seedOf(id), eph = slSet.has(id);
    if (!oldSeeds) { tasksOf.set(id, eph ? ['A', 'O', 'X'] : ['A', 'X']); continue; }
    const fresh = eph ? ['A', 'O', 'X'] : ['A', 'X'];
    const same = oldSeeds.get(id) === `${norm(s.EPOCH)}|${norm(s.CREATION_DATE)}`;
    const old = oldInputs?.get(id);
    const inputsOk = weatherSame && (oldInputs ? Boolean(old) && old.createdAfterT0 === 0 : oldAggregateOk);
    if (!same) { tasksOf.set(id, fresh); patch.rebuiltForStartingSet++; continue; }
    if (!inputsOk) { tasksOf.set(id, fresh); patch.rebuiltForInputs++; continue; }
    const oldEph = old ? old.hasOpEph : undefined; // unknown only when the earlier prep is gone
    if (eph) {
      // The earlier O is reused only if it was built from this same audited cycle with this object's ephemeris.
      if (cycleSame && oldEph !== false) { tasksOf.set(id, ['A', 'X']); patch.rebuiltPublicOnly++; patch.reuse.O++; } else { tasksOf.set(id, fresh); patch.rebuiltForOperatorEphemeris++; }
    } else if (oldEph === true || (oldEph === undefined && !cycleSame)) {
      tasksOf.set(id, ['A', 'X']); patch.rebuiltForOperatorEphemeris++; // the earlier build gave it an ephemeris this one does not use
    } else { patch.reuse.X++; patch.reuse.A++; patch.reuse.O++; }
  }

  let inputRows = 0, inputsCreatedAfterT0 = 0;
  const todo = norads.filter((id) => tasksOf.has(id));
  for (let w = 0; w < workers; w++) {
    const rows = [];
    for (let i = w; i < todo.length; i += workers) {
      const id = todo[i];
      const hist = [...histByNorad.get(id).values()].sort((a, b) => utcMs(a.EPOCH) - utcMs(b.EPOCH));
      for (const r of hist) { inputRows++; if (!(utcMs(r.CREATION_DATE) <= T0_MS)) inputsCreatedAfterT0++; }
      rows.push({ norad: id, seed: seedOf(id), hist, hasOpEph: slSet.has(id), tasks: tasksOf.get(id) });
    }
    fs.writeFileSync(path.join(prepDir, `shard-${w}.json`), JSON.stringify(rows));
  }
  // Arm S records (and the build's object list) in catalog-number order.
  fs.writeFileSync(path.join(LIVE_DIR, 'sgp4-catalog.omm.bin'), Buffer.concat(norads.map((id) => gpJsonToOmm(seedOf(id), sds, true))));
  fs.writeFileSync(path.join(prepDir, 'objects.json'), JSON.stringify(norads));
  const planText = JSON.stringify(Object.fromEntries(todo.map((id) => [id, { tasks: tasksOf.get(id), eph: slSet.has(id) }])));
  fs.writeFileSync(path.join(prepDir, 'plan.json'), planText);
  // Worker outputs of an earlier preparation stay only when they were made for this exact plan.
  if (!(earlierPlan === planText && earlierMeta?.workers === workers)) {
    for (const f of fs.readdirSync(LIVE_DIR).filter((x) => /^shard-\d+-.*\.(bin|json)$/.test(x))) fs.rmSync(path.join(LIVE_DIR, f));
  }
  const meta = {
    ...key, objects: norads.length, toBuild: todo.length, operatorCycle: cycle.name,
    operatorOcmsAvailable: norads.filter((id) => slSet.has(id)).length, weatherCutoff,
    seedRule: 'newest public set created at or before T0 (latest creation; a tie goes to the later epoch)',
    audit: { setsRead: newest.counts.read, setsCreatedAfterT0Skipped: newest.counts.createdAfterT0, inputRows, inputsCreatedAfterT0, weatherFilesAfterT0,
      operatorEphemeridesAudited: opAudit.ephemerides, operatorEphemeridesCreatedAfterT0: opAudit.createdAfterT0, operatorEphemeridesWithoutCreationTime: opAudit.withoutCreationTime,
      operatorEphemeridesNotUsed: opAudit.failing.size, operatorCopiesRetrievedAfterT0: opAudit.copiesRetrievedAfterT0, operatorCycleStartedBeforeT0: opAudit.startedBeforeT0 },
    patch: key.patchFrom ? patch : null,
  };
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  console.log(`${nowUtc()} Prepared ${norads.length} objects (${meta.operatorOcmsAvailable} with operator ephemerides in ${cycle.name}); ${todo.length} to build`);
  return meta;
}

async function runWorker(w, total) {
  const t0 = Date.now();
  const meta = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, 'prep/meta.json'), 'utf8'));
  const sds = await loadSdsAndSdk(MODULES);
  const { sdkBrowser, sdkIso } = sds;
  const manifest = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'plugin-manifest.json'), 'utf8'));
  const items = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, 'prep', `shard-${w}.json`), 'utf8'));
  const weatherRecords = buildCausalSpwRecords({ archiveRoot: ARCHIVE, sds, firstDate: dayStr(T0_MS - 35 * DAY_MS), lastDate: dayStr(T0_MS + 14 * DAY_MS), cutoffDate: meta.weatherCutoff });
  const slDir = path.join(CYCLES_DIR, meta.operatorCycle);
  const reusable = {
    chain: await sdkIso.createStandaloneHarness('browser', path.join(MODULES, 'flows/catalog-builder/dist/isomorphic/module.wasm'), { surface: 'direct', enableBrowserWasiThreads: false }),
    gp: await sdkBrowser.createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(MODULES, 'analysis/gp-error-model/dist/isomorphic/module.wasm')), manifest: manifest(path.join(MODULES, 'analysis/gp-error-model')), surface: 'direct' }),
    composer: await sdkBrowser.createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(MODULES, 'analysis/catalog-composer/dist/isomorphic/module.wasm')), manifest: manifest(path.join(MODULES, 'analysis/catalog-composer')), surface: 'direct' }),
  };
  const out = { A: [], O: [], X: [] };
  const stats = { objects: items.length };
  for (const k of ['A', 'O', 'X']) Object.assign(stats, { [`${k}ok`]: 0, [`${k}fallback`]: 0, [`${k}annotated`]: 0, [`${k}fromEph`]: 0, [`${k}missing`]: 0, [`${k}cpuMs`]: 0 });
  const BATCH = 32;
  const run = async (k, kind, list, withEph) => {
    if (!list.length) return new Map();
    const seeds = new Map(), histMap = new Map(), ephMap = new Map();
    for (const it of list) {
      seeds.set(it.norad, gpJsonToOmm(it.seed, sds, true));
      histMap.set(it.norad, it.hist.map((r) => ({ ms: utcMs(r.EPOCH), buf: gpJsonToOmm(r, sds, true) })));
      if (withEph) ephMap.set(it.norad, fs.readFileSync(path.join(slDir, `${it.norad}.ocm`)));
    }
    const t = Date.now();
    const res = await buildBatch({ sds, kind, nowMs: T0_MS, seeds, historyByNorad: histMap, ephemeridesByNorad: ephMap, weatherRecords, reusable });
    stats[`${k}cpuMs`] += Date.now() - t;
    return res;
  };
  const keep = (k, res, it) => {
    const r = res.get(it.norad);
    if (!r?.ocmBuf) { stats[`${k}missing`]++; return; }
    out[k].push(sizePrefix(r.ocmBuf));
    stats[r.isFallback ? `${k}fallback` : `${k}ok`]++;
    if (r.annotated) stats[`${k}annotated`]++;
    if (r.fromEph) stats[`${k}fromEph`]++;
  };
  for (let off = 0; off < items.length; off += BATCH) {
    const slice = items.slice(off, off + BATCH);
    // A: public set history only. O: A with the operator ephemeris (built apart only where one exists). X: public only.
    const aRes = await run('A', 'sdn-ap', slice.filter((it) => it.tasks.includes('A')), false);
    const oRes = await run('O', 'sdn-ap', slice.filter((it) => it.tasks.includes('O') && it.hasOpEph), true);
    const xRes = await run('X', 'sgp4-xp', slice.filter((it) => it.tasks.includes('X')), false);
    for (const it of slice) {
      if (it.tasks.includes('A')) keep('A', aRes, it);
      if (it.tasks.includes('O') && it.hasOpEph) keep('O', oRes, it);
      else if (it.tasks.includes('A') && !it.hasOpEph) keep('O', aRes, it); // no operator ephemeris: O is A
      if (it.tasks.includes('X')) keep('X', xRes, it);
    }
    if ((off + slice.length) % 64 === 0 || off + slice.length === items.length) {
      console.log(`${nowUtc()} [build w${w}/${total}] ${off + slice.length}/${items.length} A=${stats.Aok} O=${stats.Ook} X=${stats.Xok} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    }
  }
  await reusable.chain.destroy?.();
  await reusable.gp.destroy?.();
  await reusable.composer.destroy?.();
  fs.writeFileSync(path.join(LIVE_DIR, `shard-${w}-ap-public.ocm.bin`), Buffer.concat(out.A));
  fs.writeFileSync(path.join(LIVE_DIR, `shard-${w}-ap.ocm.bin`), Buffer.concat(out.O));
  fs.writeFileSync(path.join(LIVE_DIR, `shard-${w}-xp-public.ocm.bin`), Buffer.concat(out.X));
  fs.writeFileSync(path.join(LIVE_DIR, `shard-${w}-stats.json`), JSON.stringify(stats));
}

async function runParent(workers, smoke) {
  const tStart = Date.now();
  fs.mkdirSync(LIVE_DIR, { recursive: true });
  const meta = await prepareInputs(workers, smoke);
  const todo = [];
  for (let w = 0; w < workers; w++) if (!fs.existsSync(path.join(LIVE_DIR, `shard-${w}-stats.json`))) todo.push(w);
  await Promise.all(todo.map((w) => new Promise((resolve, reject) => {
    const child = spawn('nice', ['-n', '10', process.execPath, '--max-old-space-size=4096', SELF,
      '--worker', String(w), '--of', String(workers), '--t0', T0_ISO, '--out', LIVE_DIR], { stdio: 'inherit', env: { ...process.env, SDN_MODULES_ROOT: MODULES } });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`worker ${w} exited ${code}`))));
  })));

  const sds = await loadSdsAndSdk(MODULES);
  const built = { A: new Map(), O: new Map(), X: new Map() };
  const stats = {};
  for (let w = 0; w < workers; w++) {
    for (const [k, f] of [['A', 'ap-public'], ['O', 'ap'], ['X', 'xp-public']]) for (const [id, rec] of recordsByNorad(sds, path.join(LIVE_DIR, `shard-${w}-${f}.ocm.bin`), false)) built[k].set(id, rec);
    const st = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, `shard-${w}-stats.json`), 'utf8'));
    for (const [k, v] of Object.entries(st)) stats[k] = (stats[k] ?? 0) + v;
  }
  // Patch: the earlier build's records where nothing changed (its X and A only for objects without an operator ephemeris).
  const old = meta.patchFrom ? { ap: recordsByNorad(sds, path.join(meta.patchFrom, 'ap-catalog.ocm.bin'), false), xp: recordsByNorad(sds, path.join(meta.patchFrom, 'xp-catalog.ocm.bin'), false) } : null;
  const norads = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, 'prep/objects.json'), 'utf8'));
  const outRecs = { A: [], O: [], X: [] };
  const withoutRecord = { A: 0, O: 0, X: 0 }, reused = { A: 0, O: 0, X: 0 };
  const plan = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, 'prep/plan.json'), 'utf8'));
  for (const id of norads) {
    const p = plan[id];
    const builds = new Set(p ? p.tasks : []);
    if (p && builds.has('A') && !p.eph) builds.add('O');
    for (const k of ['A', 'O', 'X']) {
      let rec = built[k].get(id);
      if (!rec && !builds.has(k) && old) { rec = k === 'X' ? old.xp.get(id) : old.ap.get(id); if (rec) reused[k]++; }
      if (rec) outRecs[k].push(rec); else withoutRecord[k]++;
    }
  }
  fs.writeFileSync(path.join(LIVE_DIR, 'ap-public-catalog.ocm.bin'), Buffer.concat(outRecs.A));
  fs.writeFileSync(path.join(LIVE_DIR, 'ap-catalog.ocm.bin'), Buffer.concat(outRecs.O));
  fs.writeFileSync(path.join(LIVE_DIR, 'xp-public-catalog.ocm.bin'), Buffer.concat(outRecs.X));
  const summary = {
    schema: 'ca-live-messages-076-build-2', t0: T0_ISO, objects: meta.objects, built: meta.toBuild,
    arms: { S: 'sgp4-catalog.omm.bin', X: 'xp-public-catalog.ocm.bin', A: 'ap-public-catalog.ocm.bin', O: 'ap-catalog.ocm.bin' },
    seedRule: meta.seedRule, operatorCycle: meta.operatorCycle, operatorOcmsAvailable: meta.operatorOcmsAvailable, weatherCutoff: meta.weatherCutoff,
    inputsAudit: meta.audit, patchedFrom: meta.patchFrom ? { path: meta.patchFrom, ...meta.patch, reusedRecords: reused } : null,
    withoutRecord, stats,
    // Keys screen-match reads.
    apFromEph: (stats.OfromEph ?? 0) + (meta.patch?.rebuiltPublicOnly ?? 0), xpFromEph: stats.XfromEph ?? 0, xpAnnotated: stats.Xannotated ?? 0, apAnnotated: stats.Aannotated ?? 0,
    wallMs: Date.now() - tStart, cadence: CADENCE_NOTE,
    catalogBuilderVersion: '0.2.8', gpErrorModelVersion: '0.19.3', sdnApVersion: '0.7.6',
    chainWasmSha256: sha256File(path.join(MODULES, 'flows/catalog-builder/dist/isomorphic/module.wasm')),
    gpErrorModelWasmSha256: sha256File(path.join(MODULES, 'analysis/gp-error-model/dist/isomorphic/module.wasm')),
  };
  fs.writeFileSync(path.join(LIVE_DIR, 'build-summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(`${nowUtc()} BUILD COMPLETE ${T0_ISO}: objects ${summary.objects}, built ${summary.built}, without record ${JSON.stringify(withoutRecord)}, reused ${JSON.stringify(reused)} (${(summary.wallMs / 60000).toFixed(1)} min)`);
}

if (arg('--worker') !== null) {
  await runWorker(Number(arg('--worker')), Number(arg('--of', '8')));
} else {
  await runParent(Number(arg('--workers', '8')), has('--smoke'));
}
process.exit(0);
