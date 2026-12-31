// The learned covariance calibrator (experiments/ml-covariance-calibrator): one model, four builds. Python, C, WebAssembly and JavaScript answer the same 1,000 inputs alike,
// the WebAssembly build is under 100 KB, a mixture it states is one that gp-error-model's rules accept, and the vectorized scorer agrees with harness/reference-aware-scoring.mjs.
//   PYTHON=<python with numpy and scipy> CLANG=<clang> node --test test/ml-covariance-calibrator.e2e.mjs       emcc on the PATH
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { calibrate, FEATURES } from '../experiments/ml-covariance-calibrator/export/calibrator.mjs';
import { scoreReferenceAware } from '../harness/reference-aware-scoring.mjs';

const E = path.join(import.meta.dirname, '../experiments/ml-covariance-calibrator'), X = path.join(E, 'export'), PY = process.env.PYTHON ?? 'python3', CLANG = process.env.CLANG ?? 'clang', EMCC = process.env.EMCC ?? 'emcc', OUT = 9;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'calibrator-')), run = (c, a, o = {}) => execFileSync(c, a, { maxBuffer: 1 << 28, ...o });
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const python = (code, ...a) => run(PY, ['-I', '-B', '-c', `import sys; sys.path.insert(0, ${JSON.stringify(path.join(E, 'lib'))})\n${code}`, ...a]);
let inputs; // drawn around the model's own thresholds, a tenth of the values unknown, so both sides of every split are visited
test('Python, C, WebAssembly and JavaScript give the same answer to 1,000 inputs', async (t) => {
  python(`import json, numpy as np, calibrator as C
M = C.load(sys.argv[1]); r = np.random.default_rng(4653); n = len(M['features']); at = [[] for _ in range(n)]
for f in [M['A'], *M['B']['starlink'], *M['B']['public']]:
    for q in f['trees']:
        for i, th in zip(q['f'], q['t']): at[i].append(th)
X = np.empty((1000, n))
for i in range(n):
    v = np.array(at[i] or [0., 1.]); X[:, i] = r.choice(v, 1000) + r.normal(size=1000) * (v.std() * .2 + 1e-3)
exact = r.random((1000, n)) < .05
for i in range(n):
    if at[i]: X[exact[:, i], i] = r.choice(at[i], exact[:, i].sum())
X[r.random((1000, n)) < .1] = -9999.; X[:, 0] = r.random(1000) * 6; X[:, 4] = np.arange(1000) % 4; X[:, 5] = np.arange(1000) % 3 % 2
X.astype('<f8').tofile(sys.argv[2]); O = np.array([[p, *D, *w, *s, one] for p, D, w, s, one in (C.calibrate(M, x) for x in X.tolist())]); O.astype('<f8').tofile(sys.argv[3])`, path.join(X, 'model.json'), path.join(dir, 'in'), path.join(dir, 'py'));
  const read = (b) => new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); inputs = read(fs.readFileSync(path.join(dir, 'in'))); const n = FEATURES.length, reference = read(fs.readFileSync(path.join(dir, 'py'))); assert.equal(inputs.length, 1000 * n); assert.equal(reference.length, 1000 * OUT);
  const flags = ['-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-pedantic', '-ffp-contract=off'];
  run(CLANG, [...flags, '-DNATIVE', path.join(X, 'calibrator.c'), '-o', path.join(dir, 'native'), '-lm']); const c = read(run(path.join(dir, 'native'), [], { input: fs.readFileSync(path.join(dir, 'in')) }));
  run(EMCC, ['-std=c99', '-Oz', '-ffp-contract=off', path.join(X, 'calibrator.c'), '--no-entry', '-sSTANDALONE_WASM', '-sEXPORTED_FUNCTIONS=_cal_in,_cal_out,_cal_run', '-sTOTAL_MEMORY=1048576', '-sTOTAL_STACK=65536', '-o', path.join(dir, 'calibrator.wasm')], { stdio: 'pipe' });
  const bytes = fs.readFileSync(path.join(dir, 'calibrator.wasm')), { instance } = await WebAssembly.instantiate(bytes, {}), w = instance.exports; w._initialize?.(); const memory = () => new Float64Array(w.memory.buffer);
  memory().set(inputs, w.cal_in() / 8); assert.equal(w.cal_run(1000), 0); const wasm = memory().slice(w.cal_out() / 8, w.cal_out() / 8 + 1000 * OUT);
  const js = Float64Array.from({ length: 1000 }).length && Float64Array.from([...Array(1000).keys()].flatMap((i) => { const o = calibrate(inputs.subarray(i * n, i * n + n)); return [o.p, ...o.stretch, ...o.components.map((q) => q.WEIGHT), ...o.components.map((q) => q.SCALE), o.single]; }));
  const worst = (a) => { assert.equal(a.length, reference.length); return a.reduce((m, v, i) => { assert.ok(Number.isFinite(v)); return Math.max(m, Math.abs(v - reference[i])); }, 0); }, off = { c: worst(c), wasm: worst(wasm), js: worst(js) };
  for (const [k, v] of Object.entries(off)) assert.ok(v < 1e-11, `${k} is off by ${v}`);
  const time = (f) => { const all = []; for (let k = 0; k < 60; k++) { const s = performance.now(); f(); all.push(performance.now() - s); } return all.sort((a, b) => a - b)[30]; }; // ms for 1,000 rows = microseconds a row, median of 60
  const us = { wasm: time(() => w.cal_run(1000)), js: time(() => { for (let i = 0; i < 1000; i++) calibrate(inputs.subarray(i * n, i * n + n)); }) }, size = { wasm: bytes.length, header: fs.statSync(path.join(X, 'calibrator_model.h')).size, js: fs.statSync(path.join(X, 'calibrator.mjs')).size };
  for (const [k, v] of Object.entries(size)) assert.ok(v < 100000, `${k} is ${v} bytes`); t.diagnostic(JSON.stringify({ largestDifference: off, microsecondsARow: us, bytes: size }));
});
test('an unknown kind of orbit is refused, and every mixture is one a record may state', () => {
  const n = FEATURES.length, x = new Float64Array(n).fill(-9999); x[4] = 7; assert.throws(() => calibrate(x), /unknown kind/);
  for (let i = 0; i < 1000; i++) { const o = calibrate(inputs.subarray(i * n, i * n + n)), w = o.components.reduce((s, c) => s + c.WEIGHT, 0); assert.ok(Math.abs(w - 1) <= 1e-9 && o.components.every((c) => c.WEIGHT > 0 && c.SCALE > 0) && o.stretch.every((s) => s > 0) && o.p >= 0 && o.p <= 1); }
});
test('the scorer for many rows agrees with the repository\'s reference-aware scorer', () => {
  const rows = JSON.parse(python(`import json, numpy as np, score as S
r = np.random.default_rng(7); n = 200; A = r.normal(size=(n, 3, 3)) * np.array([900., 60., 90.])[:, None]; P = A @ A.transpose(0, 2, 1) + np.eye(3) * 100; e = r.normal(size=(n, 3)) * [1500, 80, 120]; w2 = r.random((n, 1)) * .4 + .01; s = np.hstack([r.random((n, 1)) + .3, r.random((n, 1)) * 30 + 2]); R = np.tile(np.square([350., 81., 81.]), (n, 1))
i, l, d = S.score(P, e, np.hstack([1 - w2, w2]), s, R); print(json.dumps([dict(P=P[k].tolist(), e=e[k].tolist(), w=float(w2[k, 0]), s=s[k].tolist(), i=float(i[k]), l=float(l[k])) for k in range(n)]))`).toString());
  // here the error's axes are (along, normal, outward); the scorer wants radial, along, cross and a rotation: R = x3, A = x1, C = x2
  for (const q of rows) {
    const [a, , ] = q.P, o = scoreReferenceAware({ errorM: q.e, covarianceM2: [a[0], q.P[1][0], q.P[1][1], q.P[2][0], q.P[2][1], q.P[2][2]], inertialToRac: [0, 0, 1, 1, 0, 0, 0, 1, 0], catalogDay: '2026-12-25', components: [{ WEIGHT: 1 - q.w, SCALE: q.s[0] }, { WEIGHT: q.w, SCALE: q.s[1] }],
      provenance: { referenceProduct: 'synthetic', fittingMethod: 'none', timePrecision: 'exact', supportCount: 10, referenceSigmaRacMeters: [81, 350, 81], inputAvailabilityUtc: '2026-12-25T00:00:00Z', forecastOrNowcast: 'forecast' } });
    assert.ok(Math.abs(o.containment - q.i) < 1e-9 && Math.abs(o.logScore - q.l) < 1e-9);
  }
});
