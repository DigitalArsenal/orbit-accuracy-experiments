// The pinned producer tree's own code (fit, stated covariance, evaluator), and flights in any frame. Nothing here computes an orbit.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export const DAY = 86400;
export const lines = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const n = Math.hypot(...a); return a.map((x) => x / n); };
// Rows: along the velocity, normal to the orbit, outward. The producer's own axes (covariance.mjs `parts`).
export const axesOf = (s) => { const t = unit(s.slice(3, 6)), n = unit(cross(s.slice(0, 3), s.slice(3, 6))); return [t, n, cross(t, n)]; };

export async function producer(root) {
  const T = path.join(root, 'propagator/sdn-ap/tools/sources'), load = (f) => import(pathToFileURL(path.join(T, f)).href);
  const need = createRequire(path.join(T, 'engine.mjs')), use = (s) => import(pathToFileURL(need.resolve(s)).href);
  const engine = await load('engine.mjs'), history = await load('history.mjs'), publicFit = await load('public-fit.mjs');
  const operator = await load('operator-fit.mjs'), covariance = await load('covariance.mjs'), { elements } = await load('elements.mjs');
  const fb = await use('flatbuffers'), S = (f) => use(`spacedatastandards.org/lib/js/${f}.js`);
  const { OEM } = await S('OEM/OEM'), { OMM } = await S('OMM/OMM'), { PCFT } = await S('PCF/PCF'), { PCFOutputT } = await S('PCF/PCFOutput'), { pcfOutputFrame } = await S('PCF/pcfOutputFrame');
  const { createBrowserModuleHarness } = await use('space-data-module-sdk/host/browser-module'), { toLoadableWasmBytes } = await use('space-data-module-sdk/bundle');
  const dist = path.join(root, 'propagator/sdn-ap/dist');
  const host = await createBrowserModuleHarness({ manifest: JSON.parse(fs.readFileSync(path.join(dist, 'plugin-manifest.json'))), wasmSource: toLoadableWasmBytes(fs.readFileSync(path.join(dist, 'isomorphic/module.wasm'))), surface: 'direct' });
  const port = (portId, code, b) => ({ portId, typeRef: { schemaName: `${code}.fbs`, fileIdentifier: `$${code}`, rootTypeName: code, wireFormat: 'flatbuffer' }, payload: Uint8Array.from(b) });
  const call = async (methodId, inputs) => { const r = await host.invoke({ methodId, inputs }); if (r.statusCode !== 0) throw new Error(`${r.errorCode} ${r.errorMessage}`); return r.outputs.map((o) => o.payload); };
  const N = ['X', 'Y', 'Z', 'X_DOT', 'Y_DOT', 'Z_DOT'];
  const utc = (t) => { const w = Math.round(t * 1e6); return `${new Date(Math.floor(w / 1e6) * 1000).toISOString().slice(0, 19)}.${String(w % 1e6).padStart(6, '0')}Z`; };
  // One answer each: { states (km, km/s), covariances (km^2) } or { error }.
  async function fly(records, times, frame = 'GCRF') {
    const sets = records.filter((r) => r.omm), read = sets.length ? await call('ingest_omm', sets.map((r) => port('omm', 'OMM', r.omm))) : [];
    const b = new fb.Builder(1024);
    b.finish(Object.assign(new PCFT(), { OUTPUT: Object.assign(new PCFOutputT(), { FRAME: pcfOutputFrame[frame], EPOCHS: times.map(utc), MAXIMUM_STATES: records.length * times.length }) }).pack(b), '$PCF');
    const flown = await call('propagate', [...records.map((r) => port('ocm', 'OCM', r.ocm ?? read.shift())), port('configuration', 'PCF', b.asUint8Array())]);
    return flown.map((bytes) => {
      const B = OEM.getRootAsOEM(new fb.ByteBuffer(engine.plain(bytes, 'OEM'))).unpack().EPHEMERIS_DATA_BLOCK[0], L = B.EPHEMERIS_DATA_LINES, C = B.COVARIANCE_MATRIX_LINES ?? [];
      if (L.length !== times.length) return { error: String(B.COMMENT ?? '').slice(0, 200) };
      return { states: L.map((l) => N.map((k) => l[k])), covariances: C.length === times.length ? C.map((c) => [[c.CX_X, c.CY_X, c.CZ_X], [c.CY_X, c.CY_Y, c.CZ_Y], [c.CZ_X, c.CZ_Y, c.CZ_Z]]) : null };
    });
  }
  // The reader the fits ask for the flight of a set or of a record, on this tree's own evaluator: a released reader refuses the records of a later build.
  const ownReader = { async single(m, first, step, count) {
    const [f] = await fly([m.theory === 'SGP4' ? { omm: m.data } : { ocm: m.data }], Array.from({ length: count }, (_, i) => first + i * step)); if (f.error) throw Error(f.error);
    return { pv: Float64Array.from(f.states.flat()) };
  } };
  // A public set as lib/gp-window.py writes it: [norad, epoch, created, n, e, inc, raan, argp, ma, bstar, ndot, nddot].
  const omm = ([norad, epoch, received, n, e, inc, raan, argp, ma, bstar, ndot, nddot]) => ({ norad, theory: 'SGP4', epoch, received,
    data: elements({ theory: 'SGP4', norad, epoch, issued: received, n, e, inc, raan, argp, ma, bstar, ndot, nddot }, '18 SPCS', null) });
  // The record of one fit to the newest set's own flight, 2.5 days back and 5 ahead every 1,500 s, with the size this tree states for it: the recipe the
  // close-approach run gives each object (../../conjunction-miss-forward/fly-forward.mjs, job). `sizes` states them by another tree's rules.
  async function oneFit(W, client, sets, cutoff, item, sizes = [covariance]) {
    const set = history.newest(sets), first = Math.round(set.epoch - 2.5 * DAY), STEP = 1500, count = 7.5 * DAY / STEP + 1, { pv } = await client.single(set, first, STEP, count);
    const input = { norad: set.norad, name: String(set.norad), source: 'public set via SGP4', cutoff: Math.floor(cutoff), frame: 'GCRF', rows: Array.from({ length: count }, (_, i) => [first + i * STEP, ...pv.subarray(6 * i, 6 * i + 6)]) };
    const member = await W.fit(input, engine.arc(input), 'AP'); if (member.converged !== true) throw Error('not converged');
    const all = []; for (const c of sizes) { const m = await c.measured(W, sets, set, cutoff, member, 'one', undefined, false); all.push(m); }
    const { data, ...facts } = all[0]; item.covariance = facts; item.all = all; return { ...member, data: data ?? member.data };
  }
  return { ...engine, history, oneFit, publicFit: publicFit.publicFit, usable: publicFit.usable, trajectoryFit: operator.trajectoryFit, covariance, omm, fly, ownReader, OMM, fb };
}
