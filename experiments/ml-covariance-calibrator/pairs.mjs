// The collision probability of stored pairs (store-pairs.mjs) by conjunction-assessment 0.23.0, for each covariance, and what exchanging one input at a time does to it.
//   node pairs.mjs <modules checkout> <pairs .jsonl, comma separated> <out.jsonl> [controls per pair] [i/n] [factor for the last arm]
// Radii: the provider's exclusion volume of each object read as meters, as #3715 did (an assumption). Per-row output stays on the scratch disk.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { axesOf, dot, cross, unit } from './lib/engine.mjs';
import { calibrate } from './export/calibrator.mjs';

const [root, files, out, controls = '0', shard = '0/1', factor = '1'] = process.argv.slice(2), [si, sn] = shard.split('/').map(Number), DAY = 86400;
const wasm = path.join(root, 'analysis/conjunction-assessment/dist/isomorphic/module.wasm');
if (crypto.createHash('sha256').update(fs.readFileSync(wasm)).digest('hex') !== 'd695dd81ad4530d8de7c2bf4d59fa882d51ff91bfc8bf7b8fc62bc14046b0ec3') throw new Error('not conjunction-assessment 0.23.0');
const tools = path.join(root, 'propagator/sdn-ap/tools/sources'), need = createRequire(path.join(tools, 'engine.mjs')), use = (s) => import(pathToFileURL(need.resolve(s)).href);
const fb = await use('flatbuffers'), { createStandaloneHarness } = await use('space-data-module-sdk/testing/isomorphic'), Q = await use('spacedatastandards.org/lib/js/CQR/main.js');
const { CVR_MIXTURE_CANDIDATES } = await import(pathToFileURL(path.join(tools, 'covariance.mjs')).href), host = await createStandaloneHarness('browser', wasm, { surface: 'direct', maxThreads: 1 });
const STEP = 30, HALF = 120, iso = (t) => new Date(t * 1000).toISOString(), JD = (t) => t / DAY + 2440587.5;
const teme = () => Object.assign(new Q.RFMT(), { REFERENCE_FRAME_type: Q.RFMUnion.CelestialFrameWrapper, REFERENCE_FRAME: new Q.CelestialFrameWrapperT(Q.CelestialFrame.TEMEOFDATE), NAME: 'TEME' });
function source(name, norad, f, t0, mixture) { // as conjunction-miss-new-events/pc-diagnostic.mjs
  const v = 1e-12, cov = f.cov.flatMap((C) => [C[0][0], C[1][0], C[1][1], C[2][0], C[2][1], C[2][2], 0, 0, 0, v, 0, 0, 0, 0, v, 0, 0, 0, 0, 0, v]), s = new Q.CQRObjectSourceT(name, name, norad);
  s.COMPREHENSIVE_ORBIT = Object.assign(new Q.OCMT(), { METADATA: Object.assign(new Q.MetadataT(), { TIME_SYSTEM: 'UTC', START_TIME: iso(t0 - HALF) }), CENTER_NAME: 'EARTH', TRAJ_REF_FRAME: teme(), COV_REF_FRAME: teme(), STATE_STEP_SIZE: STEP, STATE_VECTOR_SIZE: 6, STATE_DATA: f.states.flat(), COVARIANCE_DATA: cov,
    COV_REALISM: mixture ? [Object.assign(new Q.CVRT(), { MIXTURE_COMPONENTS: mixture.map((m) => new Q.CVRMixtureComponentT(m.WEIGHT, m.SCALE)) })] : [] });
  return s;
}
async function pc(t0, sides, radii, mix = [null, null]) {
  const c = new Q.CQRScreeningControlsT(new Q.TIMInstantT(Q.timingStandard.UTC, Q.timEpochRepresentation.JULIAN_DATE, JD(t0 - 60)), 120, 80000, 1, 15, 0.001, radii[0] + radii[1]); Object.assign(c, { ALGORITHM: Q.cqrProbabilityAlgorithm.FOSTER, OMIT_EVENT_DETAILS: true });
  const pair = Object.assign(new Q.CQRPairRequestT(), { PRIMARY: source('A', 1, sides[0], t0, mix[0]), SECONDARY: source('B', 2, sides[1], t0, mix[1]), CONTROLS: c, PRIMARY_RADIUS_M: radii[0], SECONDARY_RADIUS_M: radii[1], EVALUATION_FRAME: new Q.RFMCoordinateSystemT('TEME', Q.rfmAxisType.TRUE_EQUATOR_MEAN_EQUINOX_OF_DATE, new Q.RFMOriginT(Q.rfmOriginKind.CELESTIAL_BODY, 399)) });
  const b = new fb.Builder(16384); Q.CQR.finishCQRBuffer(b, Object.assign(new Q.CQRT(), { PAIR_REQUEST: pair }).pack(b));
  const r = await host.invoke({ methodId: 'assess_conjunction', inputs: [{ portId: 'request', typeRef: { schemaName: 'CQR.fbs', fileIdentifier: '$CQR', rootTypeName: 'CQR', wireFormat: 'flatbuffer' }, payload: b.asUint8Array().slice() }] });
  if (r.statusCode !== 0) throw Error(`${r.errorCode} ${String(r.errorMessage).slice(0, 120)}`);
  const p = Q.CQR.getRootAsCQR(new fb.ByteBuffer(new Uint8Array(r.outputs[0].payload))).unpack().EVENT_RESULT?.PROBABILITY; return p ? p.PROBABILITY : null; // null: the module reports no event, a miss beyond the screening distance
}
const mul = (A, C) => A.map((x) => A.map((y) => dot(x, C.map((row) => dot(row, y))))), T = (A) => A[0].map((_, j) => A.map((r) => r[j]));
const scaled = (f, k) => ({ states: f.states, cov: f.cov.map((C) => C.map((r) => r.map((x) => x * k))) }), moved = (f, d) => ({ states: f.states.map((s) => [s[0] + d[0], s[1] + d[1], s[2] + d[2], s[3], s[4], s[5]]), cov: f.cov });
const stretched = (f, D) => ({ states: f.states, cov: f.states.map((s, i) => { const A = axesOf(s), P = mul(A, f.cov[i]); return mul(T(A), P.map((r, a) => r.map((x, b) => x * D[a] * D[b]))); }) });
const val = (x) => (x === null || x === undefined || !Number.isFinite(x) ? -9999 : x), ln = (x, floor = 1e-9) => (x === null || x === undefined ? -9999 : Math.log(Math.max(Math.abs(x), floor)));
function inputs(s, f, at, lead) { // the order of lib/table.py FEATURES, public sets, one fit
  const A = axesOf(f.states[at]), P = mul(A, f.cov[at]), sig = [0, 1, 2].map((k) => 1000 * Math.sqrt(P[k][k])), c = s.covariance.facts, w = s.weather, g = { low: 2, mid: 3 }[s.kind]; if (g === undefined) return null;
  return [lead, ...sig.map((x) => ln(x)), g, 0, s.el.a - 6378.137, s.el.a * (1 - s.el.e) - 6378.137, s.el.e, s.el.inc, -9999, s.setAge, ln(s.rmsKm, 1e-4), -9999, -9999, -9999, -9999, -9999, val(s.covariance.history), ln(c.decay, 1), val(c.spread), val(c.drift), val(c.normal), val(c.radial), val(w.recentAp), val(w.forecastApMax), val(w.apJump), val(w.f107)];
}
// The encounter plane: miss (m) and combined covariance (m^2) across the relative velocity, first axis along the miss.
function plane(sides, i, dt) {
  const s = sides.map((f) => f.states[i]), r = [0, 1, 2].map((j) => 1000 * (s[1][j] - s[0][j] + dt * (s[1][j + 3] - s[0][j + 3]))), v = unit([3, 4, 5].map((j) => s[1][j] - s[0][j])), k = dot(r, v), m = r.map((x, j) => x - k * v[j]), miss = Math.hypot(...m), x = unit(m), y = cross(v, x);
  const own = sides.map((f) => { const Q = mul([x, y], f.cov[i]); return [1e6 * Q[0][0], 1e6 * Q[0][1], 1e6 * Q[1][1]]; }), P = [[own[0][0] + own[1][0], own[0][1] + own[1][1]], [0, own[0][2] + own[1][2]]]; return { miss, xx: P[0][0], xy: P[0][1], yy: P[1][1], own, rel: m, vrel: 1000 * Math.hypot(...[3, 4, 5].map((j) => s[1][j] - s[0][j])) };
}
const rows = files.split(',').flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.endsWith('}')).map((l) => JSON.parse(l))), fd = fs.openSync(out, 'w');
for (const [k, r] of rows.entries()) {
  if (k % sn !== si) continue; const o = { ev: r.ev, bin: r.bin, id: r.id, lead: (r.tca - r.c) / DAY, pcMessage: r.pcMessage, pcLast: r.pcLast, missMessage: r.missMessage, missLast: r.missLast, miss: r.miss, radii: r.radii, kinds: r.sides?.map((s) => s.kind), setAge: r.sides?.map((s) => s.setAge), error: r.error ?? r.sides?.flatMap((s) => s.refused).find(Boolean) };
  try {
    if (r.v27 && r.v37 && r.radii.every((x) => x > 0)) {
      const i = r.times.indexOf(r.t0), dt = r.tca - r.t0, X = r.sides.map((s, q) => inputs(s, r.v27[q], i, o.lead)), cal = X.map((x) => (x ? calibrate(x) : null)), cand = r.sides.map((s) => (s.kind === 'mid' ? CVR_MIXTURE_CANDIDATES.publicMidLeo.components : null)), two = cal.map((c) => c?.components ?? null);
      const ml = r.v27.map((f, q) => (cal[q] ? stretched(f, cal[q].stretch) : f)), single = ml.map((f, q) => (cal[q] ? scaled(f, cal[q].single) : f)); o.calibrated = cal.map((c) => c && { stretch: c.stretch, components: c.components, single: c.single });
      const arms = { 'v37 single': [r.v37, [null, null]], 'v37 candidate': [r.v37, cand], 'v27 single': [r.v27, [null, null]], 'ML single': [single, [null, null]], 'ML mixture': [ml, two], 'ML mixture, development factor': [ml.map((f) => scaled(f, +factor)), two] }; o.pc = {}; o.plane = {};
      for (const [n, [f, m]] of Object.entries(arms)) { o.pc[n] = await pc(r.t0, f, r.radii, m); o.plane[n] = plane(f, i, dt); }
      const base = r.v37, p0 = o.plane['v37 single'], theirs = moved(base[1], p0.rel.map((x) => x / 1000 * (r.missMessage / p0.miss - 1))); o.x = { theirMiss: await pc(r.t0, [base[0], theirs], r.radii), radius3: await pc(r.t0, base, r.radii.map((x) => 3 * x)), radius5: await pc(r.t0, base, r.radii.map((x) => 5 * x)), scale: {}, theirMissScale: {} };
      for (const f of [0.03, 0.1, 0.2, 0.33, 0.5, 2, 3, 5, 10, 30]) { o.x.scale[f] = await pc(r.t0, base.map((s) => scaled(s, f)), r.radii); o.x.theirMissScale[f] = await pc(r.t0, [scaled(base[0], f), scaled(theirs, f)], r.radii); }
      let z = 4653 + k; const random = () => { z |= 0; z = z + 0x6D2B79F5 | 0; let t = Math.imul(z ^ z >>> 15, 1 | z); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; o.controls = [];
      for (let q = 0; q < +controls; q++) { const along = 100 * random() - 50, u = unit(r.v27[1].states[i].slice(3)), d = u.map((x) => x * along), row = {}; let miss = null; for (const [n, [f, m]] of Object.entries(arms)) { const g = [f[0], moved(f[1], d)]; miss ??= plane(g, i, dt).miss; row[n] = await pc(r.t0, g, r.radii, m); } o.controls.push({ miss, pc: row }); }
    }
  } catch (x) { if (x instanceof TypeError || x instanceof ReferenceError || x instanceof WebAssembly.RuntimeError) throw x; o.error = String(x.message).slice(0, 160); }
  fs.writeSync(fd, JSON.stringify(o) + '\n');
}
process.exit(0);
