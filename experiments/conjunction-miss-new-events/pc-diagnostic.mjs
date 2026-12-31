// Diagnostic, not part of rules A to E: the collision probability of the primary rows of the 0.7.37 job arm, by conjunction-assessment.
//   CONJ_STORE=<store of a 0737-job run> node pc-diagnostic.mjs --config <its config.json> --environments <dir> --assessment <modules checkout> [--shard i/n]
// Orbit: the same fit as arm 0737-job. Covariance: the size the 0.7.37 tools state for a public set (tools/sources/covariance.mjs, measured), which was measured
// on the daily job's records and not on this fit. Mixture: the build's candidate for the kind of orbit; none exists under 600 km.
// Radii: the provider's exclusion volume of each object, read as meters. Writes pc-*.jsonl to the store; never published by row.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readConfig, secOfIso } from '../conjunction-miss-from-public-sets/lib/module.mjs';

const argv = process.argv.slice(2), arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const config = readConfig(argv), P = config.production, STORE = config.storeDir, envDir = arg('--environments');
const [si, sn] = arg('--shard', '0/1').split('/').map(Number);
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
for (const k of ['fitWasm', 'flyWasm']) if (sha256(path.join(P.root, P[k])) !== P[`${k}Sha256`]) throw new Error(`${k} is not the stated build`);
const ASSESSMENT_SHA256 = 'd695dd81ad4530d8de7c2bf4d59fa882d51ff91bfc8bf7b8fc62bc14046b0ec3'; // conjunction-assessment 0.23.0
const assessment = path.join(arg('--assessment'), 'analysis/conjunction-assessment/dist/isomorphic/module.wasm');
if (sha256(assessment) !== ASSESSMENT_SHA256) throw new Error('conjunction-assessment is not the stated build');

const tools = path.join(P.root, 'producers/propagator/sdn-ap/tools/sources');
const load = (f) => import(pathToFileURL(path.join(tools, f)).href);
const need = createRequire(path.join(tools, 'engine.mjs')), use = (s) => import(pathToFileURL(need.resolve(s)).href);
const { arc, writers, reader } = await load('engine.mjs');
const { elements } = await load('elements.mjs');
const { measured, regime, elements: orbitOf, CVR_MIXTURE_CANDIDATES } = await load('covariance.mjs');
const fb = await use('flatbuffers');
const { createStandaloneHarness } = await use('space-data-module-sdk/testing/isomorphic');
const Q = await use('spacedatastandards.org/lib/js/CQR/main.js');
const client = await reader(path.join(P.root, 'consumer/check'));
const host = await createStandaloneHarness('browser', assessment, { surface: 'direct', maxThreads: 1 });
const MIXTURE = { mid: 'publicMidLeo', high: 'publicHighMeo', geo: 'publicGeo' };

const lines = (re) => fs.readdirSync(STORE).filter((f) => re.test(f)).flatMap((f) => fs.readFileSync(path.join(STORE, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const events = new Map(JSON.parse(fs.readFileSync(path.join(STORE, 'events.json'))).map((e) => [e.idx, e]));
const index = JSON.parse(fs.readFileSync(path.join(STORE, 'sets_index.json')));
const flown = new Map(lines(/^rows-W.*\.jsonl$/).filter((r) => 'miss' in r).map((r) => [`${r.ev}|${r.id}`, r]));
const rows = lines(/^rows-sgp4.*\.jsonl$/).filter((r) => r.gpA && events.get(r.ev).strong && flown.has(`${r.ev}|${r.id}`)).sort((a, b) => a.c - b.c || a.ev - b.ev);
const volumes = new Map(); // CDM_ID to the two exclusion volumes, in the order of the message
for (const f of JSON.parse(fs.readFileSync(path.join(STORE, 'inputs-messages.json'))).files) {
  const day = JSON.parse((await import('node:zlib')).gunzipSync(fs.readFileSync(path.join(config.archiveRoot, 'spacetrack/cdm_public', String(config.messages.year), f.file))));
  for (const r of day) volumes.set(String(r.CDM_ID), { [Number(r.SAT_1_ID)]: Number(r.SAT_1_EXCL_VOL), [Number(r.SAT_2_ID)]: Number(r.SAT_2_EXCL_VOL) });
}

const envs = fs.readdirSync(envDir).filter((d) => fs.existsSync(path.join(envDir, d, 'environment.json'))).map((d) => ({ d, t: Date.parse(`${d}T${P.environmentCutUtc}Z`) / 1000 })).sort((a, b) => a.t - b.t);
let writer = null, writerDay = null;
async function writerFor(c) {
  const { d } = envs.filter((x) => x.t <= c).at(-1);
  if (writerDay !== d) { if (writer) await writer.close(); writer = await writers(JSON.parse(fs.readFileSync(path.join(envDir, d, 'environment.json'))).data); writerDay = d; }
  return writer;
}
const asSet = (norad, s) => ({ norad, theory: 'SGP4', epoch: secOfIso(s.ep), received: secOfIso(s.cr),
  data: elements({ theory: 'SGP4', norad, epoch: secOfIso(s.ep), issued: secOfIso(s.cr), n: s.n, e: s.e, inc: s.inc, raan: s.raan, argp: s.argp, ma: s.ma, bstar: s.bstar, ndot: s.ndot, nddot: s.nddot }, '18 SPCS', null) });
async function record(norad, gp, c) {
  const w = await writerFor(c), raw = index[String(norad)], s = raw.find((x) => x.gp === gp), set = asSet(norad, s);
  const first = Math.round(set.epoch - 2.5 * 86400), STEP = 1500, count = 7.5 * 86400 / STEP + 1;
  const { pv } = await client.single(set, first, STEP, count);
  const input = { norad, name: String(norad), source: 'public set via SGP4', cutoff: Math.floor(c), frame: 'GCRF', rows: Array.from({ length: count }, (_, i) => [first + i * STEP, ...pv.subarray(6 * i, 6 * i + 6)]) };
  const member = await w.fit(input, arc(input), 'AP');
  const sets = raw.filter((x) => secOfIso(x.cr) <= c).map((x) => asSet(norad, x));
  const kind = regime(orbitOf(set)), m = await measured(w, sets, set, c, member, 'one', undefined, false);
  return m.data ? { kind, data: m.data } : { kind, refused: m.refused };
}

const STEP = 30, HALF = 120, iso = (t) => new Date(t * 1000).toISOString();
const teme = () => Object.assign(new Q.RFMT(), { REFERENCE_FRAME_type: Q.RFMUnion.CelestialFrameWrapper, REFERENCE_FRAME: new Q.CelestialFrameWrapperT(Q.CelestialFrame.TEMEOFDATE), NAME: 'TEME' });
function source(name, norad, f, t0, mixture) {
  const v = 1e-12, cov = f.covariances.flatMap((C) => [C[0][0], C[1][0], C[1][1], C[2][0], C[2][1], C[2][2], 0, 0, 0, v, 0, 0, 0, 0, v, 0, 0, 0, 0, 0, v]);
  const s = new Q.CQRObjectSourceT(name, name, norad);
  s.COMPREHENSIVE_ORBIT = Object.assign(new Q.OCMT(), { METADATA: Object.assign(new Q.MetadataT(), { TIME_SYSTEM: 'UTC', START_TIME: iso(t0 - HALF) }), CENTER_NAME: 'EARTH',
    TRAJ_REF_FRAME: teme(), COV_REF_FRAME: teme(), STATE_STEP_SIZE: STEP, STATE_VECTOR_SIZE: 6, STATE_DATA: f.states.flat(), COVARIANCE_DATA: cov,
    COV_REALISM: mixture ? [Object.assign(new Q.CVRT(), { MIXTURE_COMPONENTS: mixture.components.map((m) => new Q.CVRMixtureComponentT(m.WEIGHT, m.SCALE)) })] : [] });
  return s;
}
async function pc(e, t0, fa, fb2, radii, mixtures) {
  const c = new Q.CQRScreeningControlsT(new Q.TIMInstantT(Q.timingStandard.UTC, Q.timEpochRepresentation.JULIAN_DATE, (t0 - 60) / 86400 + 2440587.5), 120, 5000, 1, 15, 0.001, radii[0] + radii[1]);
  Object.assign(c, { ALGORITHM: Q.cqrProbabilityAlgorithm.FOSTER, OMIT_EVENT_DETAILS: true });
  const pair = Object.assign(new Q.CQRPairRequestT(), { PRIMARY: source('A', e.primary, fa, t0, mixtures[0]), SECONDARY: source('B', e.secondary, fb2, t0, mixtures[1]), CONTROLS: c,
    PRIMARY_RADIUS_M: radii[0], SECONDARY_RADIUS_M: radii[1], EVALUATION_FRAME: new Q.RFMCoordinateSystemT('TEME', Q.rfmAxisType.TRUE_EQUATOR_MEAN_EQUINOX_OF_DATE, new Q.RFMOriginT(Q.rfmOriginKind.CELESTIAL_BODY, 399)) });
  const b = new fb.Builder(16384);
  Q.CQR.finishCQRBuffer(b, Object.assign(new Q.CQRT(), { PAIR_REQUEST: pair }).pack(b));
  const r = await host.invoke({ methodId: 'assess_conjunction', inputs: [{ portId: 'request', typeRef: { schemaName: 'CQR.fbs', fileIdentifier: '$CQR', rootTypeName: 'CQR', wireFormat: 'flatbuffer' }, payload: b.asUint8Array().slice() }] });
  if (r.statusCode !== 0) return { error: `${r.errorCode} ${String(r.errorMessage).slice(0, 120)}` };
  const p = Q.CQR.getRootAsCQR(new fb.ByteBuffer(new Uint8Array(r.outputs[0].payload))).unpack().EVENT_RESULT?.PROBABILITY;
  return p ? { pc: p.PROBABILITY, algorithm: Q.cqrProbabilityAlgorithm[p.ALGORITHM] } : { error: 'no probability in the event' };
}

const out = [];
for (const r of rows.slice(Math.floor(rows.length * si / sn), Math.floor(rows.length * (si + 1) / sn))) {
  const e = events.get(r.ev), own = flown.get(`${r.ev}|${r.id}`), row = { ev: r.ev, bin: r.bin, id: r.id, pcFinal: e.msgs.at(-1).pc, pcMessage: e.msgs.find((m) => m.id === r.id).pc };
  try {
    const a = await record(e.primary, r.gpA, r.c), b = await record(e.secondary, r.gpB, r.c);
    row.kinds = [a.kind, b.kind];
    if (a.refused || b.refused) row.error = a.refused ?? b.refused;
    else {
      const t0 = Math.round(own.tca), times = Array.from({ length: 2 * HALF / STEP + 1 }, (_, i) => t0 - HALF + i * STEP), w = await writerFor(r.c);
      const [fa, fb2] = await w.fly([{ ocm: a.data }, { ocm: b.data }], times, 'TEME');
      if (!fa.covariances || !fb2.covariances) row.error = 'no covariance at the closest approach';
      else {
        const k = times.indexOf(t0), dt = own.tca - t0, at = (f, i) => f.states[k][i] + dt * f.states[k][i + 3];
        row.missDifferenceM = Math.abs(1000 * Math.hypot(...[0, 1, 2].map((i) => at(fa, i) - at(fb2, i))) - own.miss); // the restated record is the arm's own orbit
        const radii = [e.primary, e.secondary].map((n) => volumes.get(r.id)[n]), mix = [a.kind, b.kind].map((x) => (MIXTURE[x] ? CVR_MIXTURE_CANDIDATES[MIXTURE[x]] : null));
        row.single = await pc(e, t0, fa, fb2, radii, [null, null]);
        row.mixed = mix.filter(Boolean).length;
        row.mixture = row.mixed ? await pc(e, t0, fa, fb2, radii, mix) : row.single;
      }
    }
  } catch (x) {
    if (x instanceof WebAssembly.RuntimeError || x instanceof TypeError || x instanceof ReferenceError || x?.syscall || x?.code === 'ERR_ASSERTION') throw x;
    row.error = String(x.message).slice(0, 160);
  }
  out.push(row);
}
fs.writeFileSync(path.join(STORE, sn > 1 ? `pc-${si}of${sn}.jsonl` : 'pc.jsonl'), out.map((r) => JSON.stringify(r) + '\n').join(''));
console.log(`${out.length} rows, ${out.filter((r) => r.mixture?.pc !== undefined).length} with a probability`);
process.exit(0);
