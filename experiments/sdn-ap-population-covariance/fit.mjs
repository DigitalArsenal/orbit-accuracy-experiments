#!/usr/bin/env node
// Stack #2852 / #2884: the SDN-AP public-set population covariance (sdn-ap-0726-public-v2), the covariance an object
// SDN-AP flies carries so that every approach gets a Pc (owner 2026-12-18). Per orbit regime and exact seed-epoch model
// age, the unclipped diagonal 6 x 6 RTN second moment about zero of SDN-AP 0.7.26's errors against precise orbits, times
// the unclipped 95th-percentile coverage factor k^2 = q_0.95(d^2_all) / chi^2_3(0.95), fitted strictly on the development
// half and scored once on the held-out confirmation half (PLAN.md Amendment 2).
//
//   node fit.mjs [--errors <dir>] [--tests <tests.json>] [--heo-errors <dir>] [--out <model.json>] [--report <report.json>]
//
// Model age (#2884): exact time past the seed element set's epoch (OCM.SEED_SETS[i].EPOCH), clamped at 0.
// Regime: the gp-error-model rule, from the seed set's un-Kozai'd mean motion (WGS-72) and eccentricity.
// Estimator (frozen on 5-fold time-blocked CV inside the development half): zero pre-fit clipping; diagonal 6x6 RTN
// second moment about zero; unclipped k^2 = q_0.95(d^2) / CHI3_95. A cell needs 30 samples from 3 satellites.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const ERRORS = arg('--errors', path.join(OAE, 'runs/sdn-ap-population-covariance/errors'));
const TESTS = arg('--tests', path.join(OAE, 'runs/public-gp-covariance-realism/tests.json'));
const HEO_ERRORS = arg('--heo-errors', path.join(OAE, 'runs/sdn-ap-population-covariance/errors-heo'));
const OUT = arg('--out', path.join(OAE, 'runs/sdn-ap-population-covariance/sdn-ap-0726-public.json'));
const REPORT = arg('--report', path.join(OAE, 'runs/sdn-ap-population-covariance/fit-report.json'));
const HEO_FALLBACK = arg('--heo', null);

const DAY_MS = 86400000, HOUR_MS = 3600000;
const CHI3_95 = 7.814727903251178;
const MIN_SAMPLES = 30, MIN_OBJECTS = 3;
const BINS = [[0, 0.25], [0.25, 0.75], [0.75, 1.5], [1.5, 2.5], [2.5, 4], [4, 6], [6, 8]];
const HORIZONS = [0, 0.5, 1, 2, 3, 5, 7];
const REGIMES = [
  { id: 'LEO-L', altitudeKm: [0, 500], eccentricity: [0, 0.25] },
  { id: 'LEO-M', altitudeKm: [500, 800], eccentricity: [0, 0.25] },
  { id: 'LEO-H', altitudeKm: [800, 2000], eccentricity: [0, 0.25] },
  { id: 'MEO', altitudeKm: [2000, 30000], eccentricity: [0, 0.25] },
  { id: 'GEO', altitudeKm: [30000, 40000], eccentricity: [0, 0.25] },
  { id: 'HEO', altitudeKm: [0, 1e9], eccentricity: [0.25, 1] },
];
const utcMs = (s) => Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(String(s)) ? String(s) : `${s}Z`);

// SGP4's initialization (WGS-72): un-Kozai'd mean motion and semi-major axis, the module's regime rule.
function regimeOf(row) {
  const XKE = 0.0743669161331734132, J2 = 0.001082616, RE = 6378.135, k2 = 0.5 * J2;
  const no = (Number(row.MEAN_MOTION) * 2 * Math.PI) / 1440, e = Number(row.ECCENTRICITY), i = (Number(row.INCLINATION) * Math.PI) / 180;
  const a1 = (XKE / no) ** (2 / 3), c = Math.cos(i), b = 1.5 * k2 * (3 * c * c - 1) / (1 - e * e) ** 1.5;
  const d1 = b / (a1 * a1), a0 = a1 * (1 - d1 / 3 - d1 * d1 - (134 / 81) * d1 ** 3), d0 = b / (a0 * a0);
  const altitude = (a0 / (1 - d0)) * RE - RE;
  const r = REGIMES.findIndex((g) => e >= g.eccentricity[0] && e < g.eccentricity[1] && altitude >= g.altitudeKm[0] && altitude < g.altitudeKm[1]);
  return { regime: r, altitude };
}
const binOf = (age) => BINS.findIndex(([lo, hi], k) => age >= lo && (age < hi || (k === BINS.length - 1 && age <= hi)));

const tests = new Map(JSON.parse(fs.readFileSync(TESTS, 'utf8')).map((t) => [t.key, t]));
let rows = fs.readdirSync(ERRORS).filter((f) => /^rows-\d+\.jsonl$/.test(f))
  .flatMap((f) => fs.readFileSync(path.join(ERRORS, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)))
  .filter((r) => r.at && r.fitStart && r.fitStop && Number.isFinite(r.seedEpochMs));

let heoCount = 0;
if (HEO_ERRORS && fs.existsSync(HEO_ERRORS)) {
  const heoTestsPath = path.join(HEO_ERRORS, 'heo-tests.json');
  if (fs.existsSync(heoTestsPath)) {
    for (const t of JSON.parse(fs.readFileSync(heoTestsPath, 'utf8'))) tests.set(t.key, t);
  }
  const heoRows = fs.readdirSync(HEO_ERRORS).filter((f) => /^rows-heo-\d+\.jsonl$/.test(f))
    .flatMap((f) => fs.readFileSync(path.join(HEO_ERRORS, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)))
    .filter((r) => r.at && r.theory === 5 && r.fitStart && r.fitStop && Number.isFinite(r.seedEpochMs));
  heoCount = heoRows.length;
  rows = rows.concat(heoRows);
}

// The split of the realism experiment (PLAN.md amendment 1): within each group, before the group's median start.
const median = {};
for (const g of new Set(rows.map((r) => r.group))) { const s = rows.filter((r) => r.group === g).map((r) => r.startUtc).sort(); median[g] = s[Math.floor(s.length / 2)]; }
const isDev = (r) => r.startUtc < median[r.group];

const samples = [];
for (const r of rows) {
  const t = tests.get(r.key);
  const seedSet = t.sets.filter((s) => s.creationMs <= t.cutoffMs && s.epochMs < t.cutoffMs).sort((a, b) => a.epochMs - b.epochMs).at(-1);
  const { regime } = regimeOf(seedSet.row);
  const anchor = r.seedEpochMs;
  const fitMid = (utcMs(r.fitStart) + utcMs(r.fitStop)) / 2;
  for (const [h, v] of Object.entries(r.at)) {
    if (!v?.e || !v?.ev) continue;
    const age = Math.max(0, (utcMs(r.startUtc) + Number(h) * HOUR_MS - anchor) / DAY_MS);
    samples.push({ dev: isDev(r), regime, bin: binOf(age), age, lead: Number(h), group: r.group, norad: r.norad, x: [...v.e, ...v.ev], seedLagDays: (fitMid - anchor) / DAY_MS });
  }
}

// --- 3x3 and 6x6 algebra (the score's; the model's numbers are moments) ---
const quantile = (xs, p) => { const s = [...xs].sort((a, b) => a - b); const h = (s.length - 1) * p, lo = Math.floor(h); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (h - lo); };
function inv3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 0)) return null;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}
const d2Of = (P3inv, e) => e.reduce((s, x, a) => s + x * P3inv[a].reduce((q, y, b) => q + y * e[b], 0), 0);
const pos3 = (M) => [0, 1, 2].map((a) => [0, 1, 2].map((b) => M[a][b]));
const lower21 = (M) => { const out = []; for (let a = 0; a < 6; a++) for (let b = 0; b <= a; b++) out.push(M[a][b]); return out; };

function fitCell(xs) {
  const objects = new Set(xs.map((s) => s.norad)).size;
  if (xs.length < MIN_SAMPLES || objects < MIN_OBJECTS) return { n: xs.length, objects, fitted: false };
  // Unclipped diagonal 6x6 RTN second moment about zero (PLAN.md Amendment 2):
  // zero pre-fit clipping eliminates the 12-22% truncation bias of v1; diagonal RTN eliminates noisy
  // finite-sample off-diagonal correlation inversion across multi-satellite populations.
  const M = Array.from({ length: 6 }, () => Array(6).fill(0));
  for (const s of xs) for (let a = 0; a < 6; a++) M[a][a] += (s.x[a] * s.x[a]) / xs.length;
  const Pi = inv3(pos3(M));
  const k2 = quantile(xs.map((s) => d2Of(Pi, s.x.slice(0, 3))), 0.95) / CHI3_95;
  const P = M.map((row) => row.map((x) => x * k2));
  return { n: xs.length, samples: xs.length, objects, clipped: 0, k2, P, fitted: true };
}

// Interpolation in age between populated bin centers, held beyond: calibrate_covariance's evaluator, for the score.
const centre = (k) => (BINS[k][0] + BINS[k][1]) / 2;
function evaluate(cells, regime, age) {
  const have = BINS.map((_, k) => k).filter((k) => cells.has(`${regime}|${k}`));
  if (!have.length) return null;
  const at = (k) => cells.get(`${regime}|${k}`).P;
  if (age <= centre(have[0])) return at(have[0]);
  if (age >= centre(have.at(-1))) return at(have.at(-1));
  for (let j = 0; j + 1 < have.length; j++) {
    const [a, b] = [have[j], have[j + 1]];
    if (age >= centre(a) && age <= centre(b)) { const w = (age - centre(a)) / (centre(b) - centre(a)); return at(a).map((row, p) => row.map((x, q) => (1 - w) * x + w * at(b)[p][q])); }
  }
  return null;
}

const fitted = new Map(), report = { cells: [], confirmation: [], byGroupLead: [] };
for (let r = 0; r < REGIMES.length; r++) for (let k = 0; k < BINS.length; k++) {
  const cell = fitCell(samples.filter((s) => s.dev && s.regime === r && s.bin === k));
  report.cells.push({ regime: REGIMES[r].id, ageIndex: k, ...Object.fromEntries(Object.entries(cell).filter(([key]) => key !== 'P')), sigmaRtnKm: cell.P ? [0, 1, 2].map((a) => Math.sqrt(cell.P[a][a])) : null });
  if (cell.fitted) fitted.set(`${r}|${k}`, cell);
}
// Scored once on the confirmation half, with the interpolated model at each sample's own exact seed-epoch age.
const conf = samples.filter((s) => !s.dev && s.regime >= 0);
for (const s of conf) { const P = evaluate(fitted, s.regime, s.age); s.P = P; }
const cellsOut = [];
for (let r = 0; r < REGIMES.length; r++) for (let k = 0; k < BINS.length; k++) {
  const xs = conf.filter((s) => s.regime === r && s.bin === k && s.P);
  if (!xs.length) continue;
  const d2 = xs.map((s) => d2Of(inv3(pos3(s.P)), s.x.slice(0, 3)));
  const mean = d2.reduce((a, b) => a + b, 0) / d2.length / 3, cov = d2.filter((x) => x <= CHI3_95).length / d2.length;
  const objects = new Set(xs.map((s) => s.norad)).size, enough = xs.length >= MIN_SAMPLES && objects >= MIN_OBJECTS;
  const realistic = enough && mean >= 0.8 && mean <= 1.25 && cov >= 0.93 && cov <= 0.97;
  const decision = !enough ? 'INSUFFICIENT' : realistic ? 'REALISTIC' : cov < 0.93 || (cov <= 0.97 && mean > 1.25) ? 'NOT REALISTIC (overconfident)' : 'NOT REALISTIC (underconfident)';
  const c = { regimeIndex: r, regime: REGIMES[r].id, ageIndex: k, horizonDays: HORIZONS[k], decision, calibration: 'UNCALIBRATED', meanD2Over3: mean, coverage95: cov, samples: xs.length, objects };
  cellsOut.push(c);
  report.confirmation.push({ ...c, medianD2: quantile(d2, 0.5) });
}
// Beside it, the realism experiment's cells (group x lead), for the results page.
for (const g of [...new Set(conf.map((s) => s.group))].sort()) for (const h of [...new Set(conf.map((s) => s.lead))].sort((a, b) => a - b)) {
  const xs = conf.filter((s) => s.group === g && s.lead === h && s.P);
  if (!xs.length) continue;
  const d2 = xs.map((s) => d2Of(inv3(pos3(s.P)), s.x.slice(0, 3)));
  report.byGroupLead.push({ group: g, leadHours: h, n: xs.length, sats: new Set(xs.map((s) => s.norad)).size, meanD2Over3: d2.reduce((a, b) => a + b, 0) / d2.length / 3, coverage95: d2.filter((x) => x <= CHI3_95).length / d2.length, medianD2: quantile(d2, 0.5) });
}

const strata = [...fitted.entries()].map(([key, cell]) => { const [r, k] = key.split('|').map(Number); return { regimeIndex: r, regime: REGIMES[r].id, ageIndex: k, n: cell.n, covariance: lower21(cell.P) }; });
let heoNote = heoCount
  ? ` Includes ${heoCount} SDN-AP 0.7.26 HEO tests across THEMIS-A/D/E (NASA SPDF SSCWeb GEI J2000 1-min reference orbits, 2026-09-06..2026-12-03).`
  : '';
if (HEO_FALLBACK && !heoCount) {
  const old = JSON.parse(fs.readFileSync(HEO_FALLBACK, 'utf8'));
  const carried = old.strata.filter((s) => s.regime === 'HEO' && !fitted.has(`5|${s.ageIndex}`));
  strata.push(...carried);
  cellsOut.push(...old.cells.filter((c) => c.regime === 'HEO'));
  heoNote = carried.length ? ` HEO strata and cells carried unchanged from ${old.id}.` : '';
}
strata.sort((a, b) => a.regimeIndex - b.regimeIndex || a.ageIndex - b.ageIndex);
cellsOut.sort((a, b) => a.regimeIndex - b.regimeIndex || a.ageIndex - b.ageIndex);
const starts = rows.map((r) => r.startUtc).sort();
const model = {
  kind: 'e14-s3-kc',
  id: 'sdn-ap-0726-public-v2',
  calibrationVersion: 'sdn-ap-0726-public-v2',
  candidate: 'SDN-AP-0.7.26-DIAG-KC',
  basis: 'Unclipped diagonal 6x6 RTN second moment about zero of SDN-AP 0.7.26 (catalog-builder 0.2.25) public-set errors against precise orbits (km, km/s), ' +
    'times the unclipped factor k^2 putting all development samples\' 95% coverage at 0.95; ' +
    'age = exact time past the seed element set epoch (OCM.SEED_SETS[i].EPOCH, #2884); fitted on the development half of each group (orbit-accuracy-experiments ' +
    'sdn-ap-population-covariance, stack #2852 / #2884).' + heoNote,
  measuredOn: {
    lineages: ['public-gp-catalog-usspacecom'],
    window: `${starts[0].slice(0, 10)}..${starts.at(-1).slice(0, 10)}`,
    rule: 'CALIBRATED only where the confirmation half passes mean d^2/3 in [0.8, 1.25], 95% coverage in [0.93, 0.97], samples >= 30, objects >= 3',
    evidence: 'orbit-accuracy-experiments sdn-ap-population-covariance (stack #2852 / #2884), confirmation half',
  },
  regimes: REGIMES,
  ageBinsDays: BINS,
  horizonsDays: HORIZONS,
  strata,
  cells: cellsOut,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(model, null, 1) + '\n');
report.tests = { total: rows.length, leoMeoGeo: rows.length - heoCount, heo: heoCount, medians: median };
report.samples = { total: samples.length, development: samples.filter((s) => s.dev).length, confirmation: conf.length, noRegime: samples.filter((s) => s.regime < 0).length };
report.seedLagDays = { note: 'middle of the fitted span minus the seed set epoch, per sample (diagnostic only; model uses exact seed epoch)', p05: quantile(samples.map((s) => s.seedLagDays), 0.05), median: quantile(samples.map((s) => s.seedLagDays), 0.5), p95: quantile(samples.map((s) => s.seedLagDays), 0.95) };
fs.writeFileSync(REPORT, JSON.stringify(report, null, 1) + '\n');

const judged = report.confirmation.filter((c) => c.decision !== 'INSUFFICIENT');
const real = judged.filter((c) => c.decision === 'REALISTIC').length;
const covOk = judged.filter((c) => c.coverage95 >= 0.93 && c.coverage95 <= 0.97).length;
const meanOk = judged.filter((c) => c.meanD2Over3 >= 0.8 && c.meanD2Over3 <= 1.25).length;
const c90_99 = judged.filter((c) => c.coverage95 >= 0.90 && c.coverage95 <= 0.99).length;
console.log(`tests ${rows.length} (LEO/MEO/GEO ${rows.length - heoCount}, HEO ${heoCount}); samples ${report.samples.total} (dev ${report.samples.development}, conf ${report.samples.confirmation})`);
console.log(`HELD-OUT CONFIRMATION (ONE-SHOT): REALISTIC=${real}/${judged.length} (cov[93-97%]=${covOk}/${judged.length}, mean[0.8-1.25]=${meanOk}/${judged.length}, cov[90-99%]=${c90_99}/${judged.length})`);
console.log('development fit (regime age-bin: n objects clipped k^2 sigma RTN km)');
for (const c of report.cells) if (c.samples || c.n) console.log(`  ${c.regime.padEnd(5)} ${c.ageIndex} ${String(c.n).padStart(5)} ${String(c.objects).padStart(3)} ${c.fitted ? `${(100 * c.clipped).toFixed(1).padStart(5)}% ${c.k2.toFixed(2).padStart(7)} ${c.sigmaRtnKm.map((x) => x.toFixed(3)).join(' ')}` : 'not fitted'}`);
console.log('confirmation (regime age-bin: n objects mean d2/3 in-95% median d2 decision)');
for (const c of report.confirmation) console.log(`  ${c.regime.padEnd(5)} ${c.ageIndex} ${String(c.samples).padStart(5)} ${String(c.objects).padStart(3)} ${c.meanD2Over3.toFixed(3).padStart(9)} ${(100 * c.coverage95).toFixed(1).padStart(5)}% ${c.medianD2.toFixed(3).padStart(7)} ${c.decision}`);
console.log(`wrote ${OUT} and ${REPORT}`);
