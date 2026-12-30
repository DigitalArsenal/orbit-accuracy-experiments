// Reference-aware scoring end to end (harness/reference-aware-scoring.mjs; stack #2851, #4143).
//
//   SDN_MODULES_ROOT=<modules checkout with analysis/gp-error-model 0.24.0 or later, installed> node --test test/reference-aware-scoring.e2e.mjs
//
// Four kinds of evidence, none of it this harness's own output:
//   1. an oracle written here (cofactor inverses, Simpson's rule) that shares no formula with the harness or the module;
//   2. the shipped modules: foundation/frames for Q, analysis/gp-error-model evaluate_mixture for S_i, its region and its likelihood;
//   3. the figures Wave 2.5B and 2.5F published, from their printed counts and from their own samples;
//   4. the real CelesTrak GP captures on both sides of the truncated-epoch fix.
// 2, 3 (samples) and 4 need local data and are skipped, with the reason, where it is absent: a skip is not a pass.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as flatbuffers from 'flatbuffers';
import { OMM } from 'spacedatastandards.org/lib/js/OMM/main.js';
import { rtnAxes } from '../harness/frames.mjs';
import { loadModule, modulesRoot, sha256 } from '../harness/modules.mjs';
import { repoRoot } from '../harness/provenance.mjs';
import { rng, studentTQuantile } from '../harness/stats.mjs';
import { COVERAGE_LEVELS, filterPrecisionGpEpochs, hasFractionalEpoch, referenceCovarianceInertial, scoreReferenceAware, summarizeScores } from '../harness/reference-aware-scoring.mjs';

// ── the oracle ──
const full = (l) => [[l[0], l[1], l[3]], [l[1], l[2], l[4]], [l[3], l[4], l[5]]];
const lower = (m) => [m[0][0], m[1][0], m[1][1], m[2][0], m[2][1], m[2][2]];
const cofactors = (m) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => m[(i + 1) % 3][(j + 1) % 3] * m[(i + 2) % 3][(j + 2) % 3] - m[(i + 1) % 3][(j + 2) % 3] * m[(i + 2) % 3][(j + 1) % 3]));
const det = (m) => { const c = cofactors(m); return m[0][0] * c[0][0] + m[0][1] * c[0][1] + m[0][2] * c[0][2]; };
const quadratic = (m, e) => { const c = cofactors(m), d = det(m); let s = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += e[i] * c[i][j] * e[j]; return s / d; };
const simpson = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return (s * h) / 3; };
const chi3 = (x) => simpson((t) => Math.sqrt(2 / Math.PI) * t * t * Math.exp(-t * t / 2), 0, Math.min(x, 12), 400);
/** The probability of the density sum_i w_i N(0, S_i) nearer than e along e's direction, by quadrature of the density itself. */
function contentAlong(terms, e) {
  const t = terms.map(([w, S]) => [w / Math.sqrt(det(S)), quadratic(S, e)]);
  const density = (x) => x * x * t.reduce((s, [a, q]) => s + a * Math.exp(-q * x * x / 2), 0);
  const end = 12 / Math.sqrt(Math.min(...t.map(([, q]) => q)));
  return simpson(density, 0, 1, 4000) / (simpson(density, 0, 1, 4000) + (end > 1 ? simpson(density, 1, end, 4000) : 0));
}
const near = (a, b, relative, what) => assert.ok(Math.abs(a - b) <= relative * Math.max(1e-300, Math.abs(b)), `${what}: ${a} against ${b} (${relative} relative)`);
const pct = (x) => Number((100 * x).toFixed(2));

// ── inputs ──
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const PROVENANCE = Object.freeze({ referenceProduct: 'AP refit of the nearest public sets within a day', timePrecision: 'fractional-second', fittingMethod: 'SGP4 states every 30 min, AP fit', supportCount: 40,
  referenceSigmaRacMeters: [34.98, null, 48.87], inputAvailabilityUtc: '2026-12-26T06:00:00Z', forecastOrNowcast: 'forecast' });
const UNMEASURED = Object.freeze({ ...PROVENANCE, supportCount: 0, referenceSigmaRacMeters: [null, null, null] });
const wire = (m) => m.map(([w, k]) => ({ WEIGHT: w, SCALE: k * k }));
// Wave 2.5F section 3.4: [weight, sigma multiplier k]; on the wire SCALE = k^2.
const MIXTURE = {
  starlink: [[0.8816371277, 0.8314847288], [0.1183628723, 2.0829000536]],
  low: [[0.9499984942, 2.4642983603], [0.0500015058, 517.3285987712]],
  mid: [[0.9, 0.9235598738], [0.1, 1.5421923327]],
  high: [[0.9625527015, 0.6647964964], [0.0374472985, 1.8287488047]],
  geo: [[0.9403222401, 0.5820031564], [0.0596777599, 4.6203718855]],
};
// A correlated inertial covariance, m^2, and a rotation about (1, 2, 3) by 1 rad: nothing is aligned with anything.
const P = [90000, -12000, 250000, 3000, 800, 1600];
const Q = (() => { const n = [1, 2, 3].map((v) => v / Math.sqrt(14)), c = Math.cos(1), s = Math.sin(1), v = 1 - c;
  return [c + n[0] * n[0] * v, n[0] * n[1] * v - n[2] * s, n[0] * n[2] * v + n[1] * s, n[1] * n[0] * v + n[2] * s, c + n[1] * n[1] * v, n[1] * n[2] * v - n[0] * s, n[2] * n[0] * v - n[1] * s, n[2] * n[1] * v + n[0] * s, c + n[2] * n[2] * v]; })();
const SIGMA = [34.98, 12.5, 48.87];
/** Q^T diag(sigma^2) Q written out, and its transpose-the-wrong-way twin Q diag Q^T. */
const turned = (q, sigma, right = true) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => [0, 1, 2].reduce((s, k) => s + sigma[k] ** 2 * (right ? q[3 * k + i] * q[3 * k + j] : q[3 * i + k] * q[3 * j + k]), 0)));
const plus = (scale, p, r) => full(p).map((row, i) => row.map((v, j) => scale * v + r[i][j]));
const errors = (() => { const next = rng(2851); return Array.from({ length: 60 }, () => [900 * (next() - 0.5), 1500 * (next() - 0.5), 200 * (next() - 0.5)]); })();
const score = (o) => scoreReferenceAware({ covarianceM2: P, inertialToRac: IDENTITY, catalogDay: '2026-12-26', provenance: UNMEASURED, ...o });

test('S = P + Q^T R_ref Q and S_i = SCALE_i P + Q^T R_ref Q, by an independent oracle; R_ref is never scaled and P never changed', () => {
  const provenance = { ...PROVENANCE, referenceSigmaRacMeters: SIGMA }, R = turned(Q, SIGMA), wrongTurn = turned(Q, SIGMA, false);
  const before = structuredClone(P);
  referenceCovarianceInertial(SIGMA, Q).forEach((row, i) => row.forEach((v, j) => near(v, R[i][j], 1e-12, 'Q^T R Q')));
  for (const [name, components, terms] of [['one Gaussian', undefined, [[1, 1]]], ['two components', wire(MIXTURE.starlink), MIXTURE.starlink]]) {
    for (const errorM of errors) {
      const s = score({ errorM, inertialToRac: Q, provenance, ...(components ? { components } : {}) });
      assert.equal(s.components.length, terms.length);
      const S = terms.map(([w, k]) => [w, plus(k * k, P, R)]);
      S.forEach(([, Si], i) => {
        const k2 = terms[i][1] ** 2, got = s.components[i];
        near(got.d2, quadratic(Si, errorM), 1e-10, `${name}: d2 of S_${i}`);
        near(got.logDet, Math.log(det(Si)), 1e-12, `${name}: log det S_${i}`);
        assert.ok(Math.abs(got.logDet - Math.log(det(plus(k2, P, wrongTurn)))) > 1e-4, 'and not Q R Q^T');
        if (k2 !== 1) assert.ok(Math.abs(got.logDet - Math.log(det(plus(k2, P, R.map((row) => row.map((v) => k2 * v)))))) > 1e-2, 'and not SCALE (P + R): the reference is not scaled');
        if (k2 !== 1) assert.ok(Math.abs(got.logDet - Math.log(det(plus(k2 * k2, P, R)))) > 1e-2, 'and SCALE is not squared again');
      });
      near(s.containment, contentAlong(S, errorM), 1e-7, `${name}: containment`);
      const likelihood = S.reduce((t, [w, Si]) => t + w * Math.exp(-quadratic(Si, errorM) / 2) / Math.sqrt((2 * Math.PI) ** 3 * det(Si)), 0);
      near(s.logScore, -Math.log(likelihood), 1e-10, `${name}: negative log likelihood`);
    }
  }
  assert.deepEqual(P, before, 'the published covariance is as it was');
  // 300 sigma: every term of the plain sum is 0 in double precision, and the score is still the right one.
  const far = score({ errorM: [0, 0, 300 * Math.sqrt(P[5])], components: wire(MIXTURE.starlink) });
  assert.equal(Math.exp(-far.components[1].d2 / 2), 0);
  near(far.logScore, 1.5 * Math.log(2 * Math.PI) - Math.log(MIXTURE.starlink[1][0]) + 0.5 * (far.components[1].d2 + far.components[1].logDet), 1e-12, 'log-sum-exp');
  assert.equal(score({ errorM: [0, 0, 0] }).containment, 0);
});

test('68, 95 and 99 % coverage is exact on samples of the Wave 2.5F held-Starlink and 600-2,000 km distributions', () => {
  const content = (m, r) => m.reduce((s, [w, k]) => s + w * chi3(r / k), 0);
  const errorAt = (r, i) => { const a = 2.399963 * i, z = 1 - (2 * (i % 97) + 1) / 97, h = Math.sqrt(1 - z * z); return [r * h * Math.cos(a), r * h * Math.sin(a), r * z]; };
  const unit = { covarianceM2: [1, 0, 1, 0, 0, 1] };
  // Published radii of the fitted mixtures (four decimals, which moves a probability by less than 5e-5).
  for (const [name, radii] of [['starlink', [1.6962, 3.5034, 5.3653]], ['mid', [1.8149, 2.8934, 3.8883]], ['high', [1.2775, 2.0505, 3.6342]], ['geo', [1.1433, 4.2560, 10.3917]]]) {
    radii.forEach((r, i) => assert.ok(Math.abs(score({ ...unit, errorM: errorAt(r, i), components: wire(MIXTURE[name]) }).containment - (name === 'mid' && i === 2 ? content(MIXTURE.mid, r) : COVERAGE_LEVELS[i])) < 5e-5, `${name} Q${100 * COVERAGE_LEVELS[i]}`));
  }
  // The nominal Gaussian radii of the same report.
  [1.8724, 2.7955, 3.3682].forEach((r, i) => assert.ok(Math.abs(score({ ...unit, errorM: errorAt(r, i) }).containment - COVERAGE_LEVELS[i]) < 5e-5));
  // One error at each probability (i + 1/2) / n: the count inside q is then floor(q n + 1/2) by construction.
  for (const [name, n, inside] of [['starlink', 1152, [783, 1094, 1140]], ['mid', 334, [227, 317, 331]]]) {
    const m = MIXTURE[name];
    const scores = Array.from({ length: n }, (_, i) => {
      let lo = 0, hi = 12 * m[1][1];
      for (let j = 0; j < 44; j++) { const at = (lo + hi) / 2; if (content(m, at) < (i + 0.5) / n) lo = at; else hi = at; }
      return score({ ...unit, errorM: errorAt(lo, i), components: wire(m), catalogDay: `2026-12-${20 + (i % 6)}` });
    });
    const s = summarizeScores(scores);
    assert.deepEqual(s.coverage.map((c) => c.level), [0.68, 0.95, 0.99]);
    assert.deepEqual(s.coverage.map((c) => c.inside), inside, name);
    assert.deepEqual(s.coverage.map((c) => c.pooled), inside.map((k) => k / n));
    assert.equal(s.coverage[0].byDay.days, 6);
  }
});

// Wave 2.5B section 4: counts inside 95 % for each catalog day, and what the report printed for them:
// [mean, standard error, interval], %. The days are the clusters.
const PUBLISHED_DAYS = {
  'next-file revisions': [[[1047, 1109], [1068, 1113], [1070, 1118], [1098, 1125], [1091, 1125], [1096, 1137]], [96.17, 0.45, 95.01, 97.33]],
  'AP forecast, day 1': [[[50, 65], [60, 64], [61, 63], [60, 64], [60, 64], [50, 64]], [88.85, 3.62, 79.55, 98.16]],
  'AP forecast, day 2': [[[57, 65], [61, 64], [60, 63], [61, 64], [58, 64]], [92.84, 1.57, 88.47, 97.20]],
  'AP forecast, day 3': [[[61, 65], [62, 64], [62, 63], [54, 64]], [93.38, 3.15, 83.36, 100]],
  'AP forecast, day 4': [[[55, 65], [59, 64], [53, 63]], [86.98, 2.61, 75.75, 98.20]],
};
const printed = (c) => [c.byDay.mean, c.byDay.standardError, c.byDay.lower, c.byDay.upper].map(pct);
const matches = (c, want, what) => printed(c).forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 0.0101, `${what}: ${printed(c)} against the published ${want}`));

test('catalog days are the clusters: mean, standard error and Student-t interval of the published Wave 2.5B tables', () => {
  // Standard two-sided 95 % points of Student's t.
  [[1, 12.7062], [2, 4.3027], [3, 3.1824], [4, 2.7764], [5, 2.5706], [19, 2.0930], [120, 1.9799]].forEach(([df, t]) => assert.ok(Math.abs(studentTQuantile(0.975, df) - t) < 6e-5, `t(${df})`));
  for (const [name, [counts, want]] of Object.entries(PUBLISHED_DAYS)) {
    const scores = counts.flatMap(([inside, n], d) => Array.from({ length: n }, (_, i) => score({ errorM: [0, 0, (i < inside ? 1 : 10) * Math.sqrt(P[5])], catalogDay: `2026-12-${24 + d}` })));
    const c = summarizeScores(scores).coverage[1], [k, n] = counts.reduce((a, b) => [a[0] + b[0], a[1] + b[1]]);
    assert.deepEqual([c.inside, c.pooled, c.byDay.days], [k, k / n, counts.length], name);
    matches(c, want, name);
    assert.ok(c.byDay.standardError > Math.sqrt(c.pooled * (1 - c.pooled) / n), `${name}: wider than independent object-days would give`);
  }
  // Closed form: three days whose mean log scores are b, b + 1/2, b + 2, of unequal size. Each day weighs the same.
  const sizes = [5, 1, 9], shift = [0, 1, 4], z = Math.sqrt(P[5]);
  const at = (d2) => { const s = score({ errorM: [0, 0, z] }).components[0].d2; return [0, 0, z * Math.sqrt(d2 / s)]; };
  const { logScore } = summarizeScores(sizes.flatMap((n, d) => Array.from({ length: n }, () => score({ errorM: at(1 + shift[d]), catalogDay: `2027-02-0${d + 1}` }))));
  const b = 0.5 * (1 + Math.log(det(full(P))) + 3 * Math.log(2 * Math.PI)), se = Math.sqrt(((5 / 6) ** 2 + (1 / 3) ** 2 + (7 / 6) ** 2) / 2 / 3);
  near(logScore.byDay.mean, b + 5 / 6, 1e-12, 'day mean');
  near(logScore.byDay.standardError, se, 1e-12, 'standard error');
  near(logScore.byDay.upper - logScore.byDay.mean, 4.302652729911275 * se, 1e-10, 't interval, two degrees of freedom');
  near(logScore.pooled, b + (0.5 + 18) / 15, 1e-12, 'pooled mean');
  // One day gives no spread between days: no error and no interval, never a zero one.
  const one = summarizeScores([score({ errorM: at(1) }), score({ errorM: at(99) })]).coverage[1];
  assert.deepEqual(one.byDay, { days: 1, mean: 0.5, standardError: null, lower: null, upper: null });
});

test('every score carries its provenance, and what cannot be scored honestly is refused', () => {
  const s = score({ errorM: errors[0], provenance: PROVENANCE });
  assert.deepEqual(s.provenance, PROVENANCE);
  assert.deepEqual(s.provenance.referenceSigmaRacMeters, [34.98, null, 48.87], 'an axis that was not measured is not recorded as error-free');
  const later = { ...PROVENANCE, inputAvailabilityUtc: '2026-12-27T06:00:00Z' };
  const both = summarizeScores([s, s, score({ errorM: errors[1], catalogDay: '2026-12-27', provenance: later })]);
  assert.deepEqual(both.provenance, [{ scores: 2, ...PROVENANCE }, { scores: 1, ...later }]);
  assert.deepEqual(JSON.parse(JSON.stringify(both)), both, 'a summary is plain JSON');
  assert.throws(() => summarizeScores([s, score({ errorM: errors[1], provenance: { ...PROVENANCE, forecastOrNowcast: 'nowcast' } })]), /not summarized together/);
  assert.throws(() => summarizeScores([]), /no scores/);
  for (const key of Object.keys(PROVENANCE)) { const { [key]: _, ...rest } = PROVENANCE; assert.throws(() => score({ errorM: errors[0], provenance: rest }), new RegExp(key), `without ${key}`); }
  for (const [bad, reason] of [[{ timePrecision: 'whole-second' }, /timePrecision/], [{ supportCount: 0 }, /supportCount/], [{ referenceSigmaRacMeters: [1, -1, 1] }, /referenceSigmaRacMeters/], [{ inputAvailabilityUtc: '2026-12-26 06:00' }, /inputAvailabilityUtc/]]) {
    assert.throws(() => score({ errorM: errors[0], provenance: { ...PROVENANCE, ...bad } }), reason);
  }
  for (const bad of [[[0.9, 1], [0.2, 4]], [[1, 0]], [[1, NaN]], [[1.1, 1], [-0.1, 2]], []]) assert.throws(() => score({ errorM: errors[0], components: bad.map(([WEIGHT, SCALE]) => ({ WEIGHT, SCALE })) }), /WEIGHT|weights|at least one/);
  assert.throws(() => score({ errorM: errors[0], covarianceM2: [100, 0, 100, 0, 0, -1], provenance: PROVENANCE }), /not positive definite/, 'R_ref does not rescue an invalid P');
  assert.throws(() => score({ errorM: errors[0], inertialToRac: [1, 0, 0, 0, 1, 0, 0, 0, -1] }), /reflection/);
  assert.throws(() => score({ errorM: errors[0], inertialToRac: [1, 0, 0, 0, 1, 0, 0, 0, 1.001] }), /orthonormal/);
  assert.throws(() => score({ errorM: errors[0], catalogDay: '2026-02-30' }), /catalogDay/);
});

test('whole-second element-set epochs are rejected and counted; fractional ones are kept', () => {
  for (const e of ['2026-12-10T20:06:03', '2026-12-10T20:06:03.000000', '2026-12-10T20:06:03.000Z']) assert.equal(hasFractionalEpoch(e), false, e);
  for (const e of ['2026-12-10T20:06:03.652', '2026-12-10T20:06:03.000001', '2026-12-10T20:06:00.500000Z']) assert.equal(hasFractionalEpoch(e), true, e);
  for (const e of ['2026-12-10', 'not a date', undefined]) assert.throws(() => hasFractionalEpoch(e), /not an ISO 8601 epoch/);
  // The GRACE-FO set the archive holds twice (Wave 2.5D), and an object with a truncated copy only.
  const sets = [{ norad: 43476, epoch: '2026-12-18T20:06:03.000000' }, { norad: 43476, epoch: '2026-12-18T20:06:03.652000' }, { norad: 39452, epoch: '2026-12-17T01:02:03.000000' }];
  assert.deepEqual(filterPrecisionGpEpochs(sets), { kept: [sets[1]], dropped: [sets[0], sets[2]], droppedCount: 2, objectsWithoutSets: [39452] });
  assert.deepEqual(filterPrecisionGpEpochs([]), { kept: [], dropped: [], droppedCount: 0, objectsWithoutSets: [] });
});

// ── the real archive: a capture of 2026-12-18 before 20:00 UTC and one of 2026-12-20, both public CelesTrak GP ──
const captures = path.join(process.env.SDN_CELESTRAK_GP ?? '/opt/data/sdn-archive/hac/celestrak-gp', '2026');
const CAPTURES = { before: '2026-12-18/3e7dbaed44a12a9544ce1bb9db1187811449eebe61677b8f35ab0e7a843cfbfe.omm.gz', after: '2026-12-20/09425dab655ea85ce4f161867fcc99c0ff18bf032d539c27b123a5894c399b2f.omm.gz' };
const noCaptures = Object.values(CAPTURES).every((f) => fs.existsSync(path.join(captures, f))) ? false : `the CelesTrak GP captures are absent under ${captures}`;
function readCapture(file) {
  const bytes = new Uint8Array(gunzipSync(fs.readFileSync(path.join(captures, file)))), view = new DataView(bytes.buffer, bytes.byteOffset), out = [];
  for (let p = 0; p + 4 <= bytes.length;) {
    const n = view.getUint32(p, true);
    if (n === 0) { p += 4; continue; }
    const o = OMM.getSizePrefixedRootAsOMM(new flatbuffers.ByteBuffer(bytes.subarray(p, p + 4 + n)));
    out.push({ norad: o.NORAD_CAT_ID(), epoch: o.EPOCH(), elements: `${o.MEAN_ANOMALY()}/${o.MEAN_MOTION()}` });
    p += 4 + n;
  }
  return out;
}
test('the real CelesTrak archive: every epoch before the fix lost its fraction, and the filter leaves the full ones', { skip: noCaptures }, (t) => {
  const before = readCapture(CAPTURES.before), after = readCapture(CAPTURES.after);
  assert.deepEqual([before.length, after.length], [33064, 33071], 'the record counts of the captures\' provenance files');
  assert.equal(filterPrecisionGpEpochs(before).droppedCount, before.length);
  const clean = filterPrecisionGpEpochs(after);
  assert.ok(clean.droppedCount <= 1, `${clean.droppedCount} whole-second epochs after the fix`);
  // The sets both captures hold, matched by their elements. An early epoch is never late (cut, not rounded), and is the
  // full one's own second in all but one: 13666 reads 16:24:53 for 16:24:54.000576, the same orbit 1.000576 s early.
  const late = new Map(clean.kept.map((s) => [s.norad, s]));
  const same = before.filter((s) => late.get(s.norad)?.elements === s.elements);
  assert.equal(same.length, 1739, 'sets in both captures');
  const second = (epoch) => Date.parse(`${epoch.slice(0, 19)}Z`) / 1000, fraction = (epoch) => Number(`0.${epoch.split('.')[1].replace('Z', '')}`);
  const lost = same.map((s) => second(late.get(s.norad).epoch) - second(s.epoch) + fraction(late.get(s.norad).epoch));
  assert.ok(lost.every((v) => v > 0), 'no epoch was rounded up');
  assert.deepEqual(same.filter((s, i) => lost[i] >= 1).map((s) => [s.norad, s.epoch, late.get(s.norad).epoch]), [[13666, '2026-12-17T16:24:53Z', '2026-12-17T16:24:54.000576Z']]);
  const mixed = filterPrecisionGpEpochs([...before, ...after]);
  assert.equal(mixed.kept.length, clean.kept.length);
  t.diagnostic(`before ${before.length} of ${before.length} dropped, after ${clean.droppedCount} of ${after.length}; ${same.length} sets in both, none rounded up: mean ${(lost.reduce((a, b) => a + b) / lost.length).toFixed(3)} s and at most ${Math.max(...lost).toFixed(6)} s lost; ${mixed.objectsWithoutSets.length} objects left without a set`);
});

// ── Wave 2.5F's own samples (per-sample rows of real objects: read where they are, never copied here) ──
const samplesFile = process.env.SDN_WAVE25F_SAMPLES ?? '/Volumes/tdas/scratch/sdn-ap-wave25/w25f-calibration.log';
const ROWS = { starlink: '54bff77ba489c5d30f529cdc7d501aff691147dbcb7e5fd4a0b669c3cef95c05', public: 'b461085e1d970c8430d3ce0bd551d6926accfe534ef3dc15c2d1de1a0b3f54dc' };
test('Wave 2.5B/2.5F reproduced count for count from their own samples', { skip: fs.existsSync(samplesFile) ? false : `the Wave 2.5F samples are absent: ${samplesFile}` }, (t) => {
  const lines = new Map(fs.readFileSync(samplesFile, 'utf8').split('\n').filter((l) => l.startsWith('DATA[')).map((l) => [sha256(Buffer.from(l)), l]));
  const read = (sha) => { assert.ok(lines.has(sha), `no rows of SHA-256 ${sha.slice(0, 12)}`); return JSON.parse(lines.get(sha).slice(4)); };
  const starlink = read(ROWS.starlink), rows = read(ROWS.public);
  // The samples' axes are along, cross, radial: Q takes them to radial, along, cross.
  const inertialToRac = [0, 0, 1, 1, 0, 0, 0, 1, 0];
  const run = (list, sigma, mixture, error = (r) => r.e) => summarizeScores(list.map((r) => scoreReferenceAware({ errorM: error(r), covarianceM2: lower(r.S), inertialToRac, catalogDay: `2026-12-${r.d ?? 26}`,
    ...(mixture ? { components: wire(mixture) } : {}), provenance: sigma ? { ...PROVENANCE, referenceSigmaRacMeters: sigma } : UNMEASURED })));
  const inside = (s) => s.coverage.map((c) => c.inside), cohort = (name) => rows.filter((r) => r.cohort === name);
  const SIGMAS = { low: [80.98, null, 81.17], mid: [34.98, null, 48.87] };
  // 2.5F section 3.1: 95 % under P alone and under P + Q^T R Q.
  for (const [name, n, raw, adjusted] of [['low', 369, 143, 161], ['mid', 334, 278, 312], ['high', 286, 281, 281], ['geo', 372, 348, 348]]) {
    assert.deepEqual([cohort(name).length, inside(run(cohort(name)))[1], inside(run(cohort(name), SIGMAS[name]))[1]], [n, raw, adjusted], name);
  }
  // Section 3.4 (no reference term) and 3.6 (S_i = k_i^2 P + R): 68, 95 and 99 %.
  for (const [name, want] of [['high', [194, 271, 283]], ['geo', [253, 353, 368]], ['low', [249, 359, 364]], ['mid', [229, 316, 332]]]) assert.deepEqual(inside(run(cohort(name), SIGMAS[name], MIXTURE[name])), want, `${name} mixture`);
  const held = (list, mixture) => run(list, null, mixture, (r) => r.er);
  assert.equal(starlink.length, 1152);
  assert.deepEqual(inside(held(starlink, MIXTURE.starlink)), [783, 1094, 1140], 'held-Starlink mixture');
  assert.equal(inside(held(starlink))[1], 1044, 'held-Starlink, 95 % of one Gaussian');
  for (const lead of [1, 2, 3, 4]) matches(held(starlink.filter((r) => r.j === lead)).coverage[1], PUBLISHED_DAYS[`AP forecast, day ${lead}`][1], `day ${lead}`);
  const one = run(cohort('mid'), SIGMAS.mid), two = run(cohort('mid'), SIGMAS.mid, MIXTURE.mid), sOne = held(starlink), sTwo = held(starlink, MIXTURE.starlink);
  t.diagnostic(`600-2,000 km: 95 % 278/334 -> ${inside(one)[1]}/334 with R_ref; mean log score ${one.logScore.pooled.toFixed(4)} one Gaussian, ${two.logScore.pooled.toFixed(4)} mixture`);
  t.diagnostic(`held-Starlink: 68/95/99 % ${inside(sOne)} one Gaussian, ${inside(sTwo)} mixture of 1152; mean log score ${sOne.logScore.byDay.mean.toFixed(4)} +/- ${sOne.logScore.byDay.standardError.toFixed(4)} -> ${sTwo.logScore.byDay.mean.toFixed(4)} +/- ${sTwo.logScore.byDay.standardError.toFixed(4)} over ${sTwo.logScore.byDay.days} catalog days`);
});

// ── the shipped modules ──
let root = null, noModules = false;
try {
  root = modulesRoot({ configured: '../../main-packages/space-data-network-modules', repoRoot });
  const gem = path.join(root, 'analysis/gp-error-model');
  if (!JSON.parse(fs.readFileSync(path.join(gem, 'plugin-manifest.json'), 'utf8')).methods.some((m) => m.methodId === 'evaluate_mixture')) noModules = `${gem} has no evaluate_mixture (0.24.0 or later is needed)`;
  else if (!fs.existsSync(path.join(gem, 'node_modules/spacedatastandards.org'))) noModules = `${gem} is not installed (npm ci there)`;
  else if (!fs.existsSync(path.join(root, 'foundation/frames/dist/isomorphic/module.wasm'))) noModules = `${root} has no foundation/frames`;
} catch (error) { noModules = error.message; }
test('the shipped modules agree: foundation/frames gives Q, analysis/gp-error-model gives the same S_i, region and likelihood', { skip: noModules }, async (t) => {
  const gem = path.join(root, 'analysis/gp-error-model'), need = createRequire(path.join(gem, 'package.json'));
  const erm = await import(pathToFileURL(path.join(gem, 'scripts/erm-codec.mjs')).href), CVR = await import(pathToFileURL(path.join(erm.standardsRoot, 'lib/js/CVR/main.js')).href), fb = need('flatbuffers');
  const { createBrowserModuleHarness } = await import(pathToFileURL(need.resolve('space-data-module-sdk/host/browser-module')).href);
  const invoke = async (methodId, inputs) => {
    const h = await createBrowserModuleHarness({ wasmSource: fs.readFileSync(path.join(gem, 'dist/isomorphic/module.wasm')), manifest: JSON.parse(fs.readFileSync(path.join(gem, 'plugin-manifest.json'), 'utf8')), surface: 'direct' });
    try { const r = await h.invoke({ methodId, inputs }); assert.equal(r.statusCode, 0, r.errorMessage); return r.outputs.map((o) => ({ ...o, payload: Buffer.from(o.payload) })); } finally { await h.destroy(); }
  };
  // An inclined low orbit's state, m and m/s; Q is foundation/frames' own rotation for it.
  const position = [-3126018.8, 5227146.1, 3180378.8], velocity = [-5963.2, -4163.1, 1007.9];
  const frames = await loadModule(root, 'foundation/frames');
  t.after(() => frames.destroy());
  const q = await rtnAxes(frames, '2026-12-01T00:00:00', [...position, ...velocity]);
  const R = lower(referenceCovarianceInertial(SIGMA, q)), components = wire(MIXTURE.starlink);
  const pairs = errors.map((e, i) => ({ id: `${10000 + (i % 7)}/${i}`, predicted: { position: position.map((v, k) => v + e[k]), velocity, covariance: P, covarianceAxes: 'INERTIAL' }, truth: { position, velocity, covariance: R, covarianceAxes: 'INERTIAL' } }));
  const [statistics] = await invoke('pair_statistics', [erm.frame('pairs', 'pairs', { axesFrom: 'truth', pairs })]);
  const record = Object.assign(new CVR.CVRT(), { MODEL_ID: 'reference-aware-scoring e2e' });
  record.MIXTURE_COMPONENTS = components.map((c) => Object.assign(new CVR.CVRMixtureComponentT(), c));
  const b = new fb.Builder(512);
  CVR.CVR.finishSizePrefixedCVRBuffer(b, record.pack(b));
  const out = await invoke('evaluate_mixture', [{ portId: 'pairs', payload: statistics.payload, typeRef: { ...erm.ERM_TYPE } }, { portId: 'realism', payload: Buffer.from(b.asUint8Array()), typeRef: { schemaName: 'CVR.fbs', fileIdentifier: '$CVR', rootTypeName: 'CVR', wireFormat: 'flatbuffer' } }]);
  const rows = erm.decode(out.find((o) => o.portId === 'components').payload).pairs;
  assert.equal(rows.length, 2 * errors.length);
  const mine = errors.map((errorM) => score({ errorM, inertialToRac: q, components, provenance: { ...PROVENANCE, referenceSigmaRacMeters: SIGMA } }));
  // 7e6 m positions leave 1e-9 m of rounding in the module's errors, hence 1e-8 relative.
  mine.forEach((s, i) => s.components.forEach((c, k) => {
    const row = rows[2 * i + k];
    [SIGMA[0] ** 2, 0, SIGMA[1] ** 2, 0, 0, SIGMA[2] ** 2].forEach((v, a) => assert.ok(Math.abs(row.truthRtn[a] - v) < 1e-8 * SIGMA[2] ** 2, 'the module\'s own axes turn Q^T R Q back into R_ref, unscaled beside every component'));
    near(c.d2, row.d2Combined, 1e-8, 'd2 of S_i');
    near(c.logDet, row.logDetCombined, 1e-10, 'log det S_i');
  }));
  const cvr = CVR.CVR.getSizePrefixedRootAsCVR(new fb.ByteBuffer(new Uint8Array(out.find((o) => o.portId === 'realism').payload))).unpack();
  const summary = summarizeScores(mine), shares = /holds ([\d.]+)\/([\d.]+)\/([\d.]+) of the errors/.exec(cvr.EVIDENCE), likelihood = /likelihood ([\d.]+)/.exec(cvr.EVIDENCE);
  assert.ok(shares && likelihood, cvr.EVIDENCE);
  summary.coverage.forEach((c, i) => assert.ok(Math.abs(c.pooled - Number(shares[i + 1])) <= 5.1e-5, `share inside ${c.level}: ${c.pooled} against the module's ${shares[i + 1]}`));
  near(summary.logScore.pooled, Number(likelihood[1]), 1e-5, 'mean negative log likelihood');
  t.diagnostic(`gp-error-model ${JSON.parse(fs.readFileSync(path.join(gem, 'package.json'), 'utf8')).version}: ${rows.length} component rows equal; shares ${shares.slice(1)}, mean log score ${summary.logScore.pooled.toFixed(6)} against ${likelihood[1]}`);
});
