#!/usr/bin/env node
// Stack #2852: score the rows measure.mjs writes. Per orbit group and lead, d^2 (the squared Mahalanobis distance of the position
// error under the stated position covariance) must follow chi-square with 3 degrees of freedom:
//   - the site's test: Cramer-von Mises W^2 of F(d^2) against the uniform, failing at a 2% false-fail rate; the critical value is
//     simulated for each sample size (seeded, 20,000 draws), so small cells are judged at their own size;
//   - SDN-AP SPEC 12.7's band, reported beside it: mean d^2/3 in [0.8, 1.25] and the share inside the 95% ellipsoid in [0.93, 0.97].
// A cell is judged only with at least 50 tests from at least 5 satellites. A test without a stated covariance counts as a failure of
// that cell (reported as "no covariance").
//   node score.mjs <rows dir> [--split all|development|confirmation] [--json <out>]
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const opt = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const split = opt('--split', 'all');
const LEADS = ['1', '3', '6', '12', '24', '48', '72', '96', '120'];
const CHI3_95 = 7.814727903251178;
const ALPHA = 0.02, MIN_N = 50, MIN_SATS = 5;
const NAMES = { LS: 'Low orbit, laser spheres', DO: 'Low orbit, altimetry', P: 'Strong drag', S1: 'Near 700 km', GD: 'Laser geodetic', GN: 'Navigation (MEO)', IG: 'Inclined geosynchronous', GE: 'Geostationary' };

// erf to 1.2e-7 (Numerical Recipes erfc), chi-square(3) CDF in closed form.
function erf(x) {
  const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? 1 - r : r - 1;
}
const chi3cdf = (x) => (x <= 0 ? 0 : erf(Math.sqrt(x / 2)) - Math.sqrt((2 * x) / Math.PI) * Math.exp(-x / 2));
function w2(us) {
  const u = [...us].sort((a, b) => a - b), n = u.length;
  return 1 / (12 * n) + u.reduce((s, x, i) => s + (x - (2 * i + 1) / (2 * n)) ** 2, 0);
}
// Under the null F(d^2) is uniform, so W^2's distribution at size n is that of n uniforms: simulate it once per n.
const critCache = new Map();
function critical(n) {
  if (critCache.has(n)) return critCache.get(n);
  let s = 0x2852 ^ n;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const draws = Array.from({ length: 20000 }, () => w2(Array.from({ length: n }, rnd))).sort((a, b) => a - b);
  const c = draws[Math.floor((1 - ALPHA) * draws.length)];
  critCache.set(n, c);
  return c;
}

const allRows = fs.readdirSync(dir).filter((f) => /^rows-\d+\.jsonl$/.test(f))
  .flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)))
  ;
// Split (stack #2852, amendment 1): within each group, tests ordered by start; before the group's median start is development.
const groupMedian = {};
for (const g of new Set(allRows.map((r) => r.group))) {
  const s = allRows.filter((r) => r.group === g).map((r) => r.startUtc).sort();
  groupMedian[g] = s[Math.floor(s.length / 2)];
}
const isDevelopment = (r) => r.dev ?? r.startUtc < groupMedian[r.group];
const rows = allRows.filter((r) => split === 'all' || (split === 'development' ? isDevelopment(r) : !isDevelopment(r)));

const cells = [];
for (const g of Object.keys(NAMES)) {
  const mine = rows.filter((r) => r.group === g && r.at);
  if (!mine.length) continue;
  for (const h of LEADS) {
    const have = mine.filter((r) => r.at[h]);
    const sats = new Set(have.map((r) => r.norad)).size;
    const d2 = have.map((r) => r.at[h].d2).filter((x) => Number.isFinite(x));
    const noCov = have.length - d2.length;
    const cell = { group: g, lead: Number(h), n: have.length, sats, noCov };
    if (d2.length) {
      cell.meanD2over3 = d2.reduce((s, x) => s + x, 0) / d2.length / 3;
      cell.inside95 = d2.filter((x) => x <= CHI3_95).length / d2.length;
      cell.w2 = w2(d2.map(chi3cdf));
      cell.critical = critical(d2.length);
      const sorted = [...d2].sort((a, b) => a - b);
      cell.medianD2 = sorted[Math.floor(sorted.length / 2)];
    }
    cell.judged = have.length >= MIN_N && sats >= MIN_SATS;
    cell.passesCvm = cell.judged ? noCov === 0 && cell.w2 <= cell.critical : null;
    cell.inBand = cell.judged && d2.length ? cell.meanD2over3 >= 0.8 && cell.meanD2over3 <= 1.25 && cell.inside95 >= 0.93 && cell.inside95 <= 0.97 : null;
    cells.push(cell);
  }
}

console.log(`${rows.length} tests (${split}); d^2 against chi-square(3) by group and lead; median d^2 of 2.37 and 95% inside 7.81 are the target`);
console.log(`${'group'.padEnd(26)} ${'lead h'.padStart(6)} ${'n'.padStart(4)} ${'sats'.padStart(4)} ${'no cov'.padStart(6)} ${'mean d2/3'.padStart(9)} ${'in 95%'.padStart(7)} ${'median d2'.padStart(9)}  CvM (2%)`);
for (const c of cells) {
  const v = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : '-');
  const verdict = c.judged ? (c.passesCvm ? 'passes' : 'fails') : 'not judged';
  console.log(`${(c.lead === 1 ? NAMES[c.group] : '').padEnd(26)} ${String(c.lead).padStart(6)} ${String(c.n).padStart(4)} ${String(c.sats).padStart(4)} ${String(c.noCov).padStart(6)} ${v(c.meanD2over3).padStart(9)} ${(Number.isFinite(c.inside95) ? (100 * c.inside95).toFixed(1) + '%' : '-').padStart(7)} ${v(c.medianD2).padStart(9)}  ${verdict}`);
}
const judged = cells.filter((c) => c.judged);
console.log(`\njudged cells: ${judged.length}; pass CvM: ${judged.filter((c) => c.passesCvm).length}; inside SPEC 12.7 band: ${judged.filter((c) => c.inBand).length}`);
const out = opt('--json', null);
if (out) fs.writeFileSync(out, JSON.stringify({ schema: 'public-gp-covariance-realism-score/1', split, tests: rows.length, alpha: ALPHA, minN: MIN_N, minSats: MIN_SATS, cells }, null, 1));
