#!/usr/bin/env node
// Stack #2852, Amendment 3: calibrated containment regions. The Gaussian test (score.mjs) fails, so this asks the weaker question an
// operator can still use: does the region the record states as 95% (and 99%) hold that share of the true positions?
// The rule is fixed on the development half only: for each orbit class and lead, the factor k_p is the p-quantile of d^2 among the
// development tests divided by the chi-square(3) p-quantile, so the stated p-region is the ellipsoid d^2 <= k_p * chi2_3(p).
// It is then applied once to the confirmation half. A cell is judged with at least 50 tests from at least 5 satellites; it holds
// when p lies inside the Wilson 95% interval of the observed share, and is "short" when the interval lies below p (the dangerous
// side) or "wide" when it lies above.
//   node containment.mjs <rows dir written by calibrate.mjs> [--json <out>]
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const opt = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const LEADS = ['1', '3', '6', '12', '24', '48', '72', '96', '120'];
const CHI3 = { 0.95: 7.814727903251178, 0.99: 11.344866730144373 };
const MIN_N = 50, MIN_SATS = 5, MIN_FIT = 20;
const rows = fs.readdirSync(dir).filter((f) => /^rows-\d+\.jsonl$/.test(f))
  .flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));

const quantile = (xs, p) => { const s = [...xs].sort((a, b) => a - b), i = p * (s.length - 1), lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
const wilson = (k, n, z = 1.959964) => { const p = k / n, d = 1 + (z * z) / n, c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d; return [c - h, c + h]; };

const factor = {};
for (const cls of ['LEO-low', 'LEO-high', 'MEO', 'GEO']) for (const h of LEADS) {
  const d2 = rows.filter((r) => r.dev && r.cls === cls && r.at[h]).map((r) => r.at[h].d2);
  if (d2.length < MIN_FIT) continue;
  factor[`${cls}/${h}`] = Object.fromEntries(Object.entries(CHI3).map(([p, c]) => [p, +(quantile(d2, Number(p)) / c).toPrecision(4)]));
}

const cells = [];
for (const g of [...new Set(rows.map((r) => r.group))]) for (const h of LEADS) {
  const v = rows.filter((r) => !r.dev && r.group === g && r.at[h] && factor[`${r.cls}/${h}`]);
  const n = v.length, sats = new Set(v.map((r) => r.norad)).size;
  const cell = { group: g, lead: Number(h), n, satellites: sats, judged: n >= MIN_N && sats >= MIN_SATS };
  for (const p of Object.keys(CHI3)) {
    const k = v.filter((r) => r.at[h].d2 <= factor[`${r.cls}/${h}`][p] * CHI3[p]).length;
    const [lo, hi] = n ? wilson(k, n) : [NaN, NaN];
    cell[p] = { inside: n ? +(k / n).toFixed(4) : null, interval: [+lo.toFixed(4), +hi.toFixed(4)], reading: !cell.judged ? 'not judged' : hi < Number(p) ? 'short' : lo > Number(p) ? 'wide' : 'holds' };
  }
  cells.push(cell);
}
const judged = cells.filter((c) => c.judged);
const tally = (p) => Object.fromEntries(['holds', 'short', 'wide'].map((r) => [r, judged.filter((c) => c[p].reading === r).length]));
const out = { rows: dir, rule: 'k_p per orbit class and lead = development-half p-quantile of d^2 / chi2_3(p)', factor, judgedCells: judged.length, '0.95': tally('0.95'), '0.99': tally('0.99'), cells };
for (const c of cells) console.log(`${c.group.padEnd(3)} ${String(c.lead).padStart(3)} h  n=${String(c.n).padStart(4)} sats=${String(c.satellites).padStart(2)}  95%: ${(100 * c['0.95'].inside).toFixed(1).padStart(5)}% ${c['0.95'].reading.padEnd(10)} 99%: ${(100 * c['0.99'].inside).toFixed(1).padStart(5)}% ${c['0.99'].reading}`);
console.log(`judged cells ${judged.length}; 95% region ${JSON.stringify(out['0.95'])}; 99% region ${JSON.stringify(out['0.99'])}`);
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(out, null, 1));
