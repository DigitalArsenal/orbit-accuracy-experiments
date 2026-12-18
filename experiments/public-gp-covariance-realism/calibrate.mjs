#!/usr/bin/env node
// Stack #2852: a stated position covariance for an SDN-AP record made from public element sets, from the object's own sets.
//
// Shape (per test and RTN axis, from consistency.mjs's pairs only; no precise orbit): the robust variance of the set-to-set
// differences in bins of days apart (median of the squares over the median of chi-square(1), so a burn in the history moves a
// bin's median, not its mean), interpolated linearly in D between the bins' mean D, held at the first bin's value below it, and
// grown as D^2 from the last bin beyond it. The record's shape at lead L is that curve at D = the seed's age at the start + L.
// Class, from the seed's own elements so the rule applies to any object: LEO-low (n >= 11.25 rev/day, perigee below 600 km),
// LEO-high (perigee 600 km or above), MEO (1.5 <= n < 11.25), GEO (n < 1.5).
// Scale, per class, axis and lead: k = median(e^2 / shape) / median(chi-square(1)) over the DEVELOPMENT half only (amendment 1:
// within each group, starts before the group's median start), so a Gaussian of variance k * shape has the errors' median.
// Output: rows in measure.mjs's layout (at[lead].d2 under the new covariance, dev flag) for score.mjs, and the frozen model.
//   node calibrate.mjs <baseline rows dir> <consistency rows dir> <tests.json> <out dir>
import fs from 'node:fs';
import path from 'node:path';

const [baseDir, consDir, testsPath, outDir] = process.argv.slice(2);
const read = (d) => fs.readdirSync(d).filter((f) => /^rows-\d+\.jsonl$/.test(f)).flatMap((f) => fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const baseAll = read(baseDir);
const base = new Map(baseAll.filter((r) => r.at).map((r) => [r.key, r]));
const cons = new Map(read(consDir).map((r) => [r.key, r]));
const trackDir = process.argv.includes('--track') ? process.argv[process.argv.indexOf('--track') + 1] : null;
const track = trackDir ? new Map(read(trackDir).map((r) => [r.key, r])) : null;

// The split, from all tests of the benchmark.
const groupMedian = {};
for (const g of new Set(baseAll.map((r) => r.group))) {
  const s = baseAll.filter((r) => r.group === g).map((r) => r.startUtc).sort();
  groupMedian[g] = s[Math.floor(s.length / 2)];
}
const MU = 398600.4418, RE = 6378.137;
const classOf = new Map(JSON.parse(fs.readFileSync(testsPath, 'utf8')).map((t) => {
  const s = (t.sets || []).filter((x) => x.creationMs <= t.cutoffMs && x.epochMs < t.cutoffMs).sort((a, b) => a.epochMs - b.epochMs).at(-1);
  if (!s) return [t.key, null];
  const n = Number(s.row.MEAN_MOTION), e = Number(s.row.ECCENTRICITY);
  const a = Math.cbrt(MU / ((n * 2 * Math.PI) / 86400) ** 2), hp = a * (1 - e) - RE;
  return [t.key, n >= 11.25 ? (hp < 600 ? 'LEO-low' : 'LEO-high') : n >= 1.5 ? 'MEO' : 'GEO'];
}));

const MED_CHI1 = 0.4549364231195724;
const BINS = [[0, 0.5], [0.5, 1], [1, 2], [2, 3], [3, 5], [5, 7]];
const MIN_PER_BIN = 3;
function curve(pairs, axis) {
  const pts = [];
  for (const [lo, hi] of BINS) {
    const inBin = pairs.filter((p) => p[0] > lo && p[0] <= hi);
    if (inBin.length < MIN_PER_BIN) continue;
    const sq = inBin.map((p) => p[axis] ** 2).sort((a, b) => a - b);
    const mid = sq.length % 2 ? sq[(sq.length - 1) / 2] : (sq[sq.length / 2 - 1] + sq[sq.length / 2]) / 2;
    pts.push({ D: inBin.reduce((s, p) => s + p[0], 0) / inBin.length, v: Math.max(mid / MED_CHI1, 1e-6) });
  }
  if (!pts.length) return null;
  return (D) => {
    if (D <= pts[0].D) return pts[0].v;
    for (let i = 1; i < pts.length; i++) if (D <= pts[i].D) { const f = (D - pts[i - 1].D) / (pts[i].D - pts[i - 1].D); return pts[i - 1].v + f * (pts[i].v - pts[i - 1].v); }
    const last = pts.at(-1);
    return last.v * (D / last.D) ** 2;
  };
}

const LEADS = ['1', '3', '6', '12', '24', '48', '72', '96', '120'];
const HETERO = process.argv.includes('--hetero');
const tests = [];
for (const [key, b] of base) {
  const c = cons.get(key);
  const cls = classOf.get(key);
  if (!c?.pairs?.length || !cls) continue;
  let cv = [1, 2, 3].map((a) => curve(c.pairs, a));
  if (cv.some((f) => !f)) continue;
  let fromTrack = false;
  if (track) {
    // A track-record curve is a function of the lead from the record's own start: shift it so shapeAt's D (seed age + lead) maps back.
    const tp = (track.get(key)?.pairs || []).map((p) => [p[1], p[2], p[3], p[4]]);
    const tc = [1, 2, 3].map((a) => curve(tp, a));
    if (tc.every(Boolean)) { const age = c.seedAgeDays; cv = tc.map((f) => (D) => f(Math.max(D - age, 0))); fromTrack = true; }
  }
  if (HETERO && !(b.fitRmsKm > 0)) continue;
  tests.push({ key, b, c, cv, cls, fromTrack, dev: b.startUtc < groupMedian[b.group], lf: HETERO ? Math.log(b.fitRmsKm) : 0 });
}
const shapeRaw = (t, a, h) => t.cv[a](t.c.seedAgeDays + Number(h) / 24);
// beta per class: OLS of log(e^2/shape) on one intercept per (lead, axis) plus log fitRMS, development half only.
const beta = {};
for (const cls of ['LEO-low', 'LEO-high', 'MEO', 'GEO']) {
  if (!HETERO) { beta[cls] = 0; continue; }
  const cells = new Map(); // (lead,axis) -> [{x, y}]
  for (const t of tests.filter((x) => x.dev && x.cls === cls)) for (const h of LEADS) if (t.b.at[h]) for (const a of [0, 1, 2]) {
    const k = h + ':' + a; if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push({ x: t.lf, y: Math.log(Math.max(t.b.at[h].e[a] ** 2, 1e-12) / shapeRaw(t, a, h)) });
  }
  let sxy = 0, sxx = 0; // within-cell (demeaned) regression = OLS with cell intercepts
  for (const pts of cells.values()) { const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length, my = pts.reduce((s, p) => s + p.y, 0) / pts.length; for (const p of pts) { sxy += (p.x - mx) * (p.y - my); sxx += (p.x - mx) ** 2; } }
  beta[cls] = sxx > 0 ? +(sxy / sxx).toPrecision(4) : 0;
}
const shapeAt = (t, a, h) => shapeRaw(t, a, h) * Math.exp(beta[t.cls] * t.lf);

const scale = {};
for (const cls of ['LEO-low', 'LEO-high', 'MEO', 'GEO']) {
  scale[cls] = {};
  for (const h of LEADS) {
    scale[cls][h] = [0, 1, 2].map((a) => {
      const r = tests.filter((t) => t.dev && t.cls === cls && t.b.at[h]).map((t) => t.b.at[h].e[a] ** 2 / shapeAt(t, a, h)).sort((x, y) => x - y);
      if (r.length < 10) return null;
      const med = r.length % 2 ? r[(r.length - 1) / 2] : (r[r.length / 2 - 1] + r[r.length / 2]) / 2;
      return +(med / MED_CHI1).toPrecision(5);
    });
  }
}

fs.mkdirSync(outDir, { recursive: true });
const rows = [];
for (const t of tests) {
  const at = {};
  for (const h of LEADS) {
    const x = t.b.at[h], k = scale[t.cls][h];
    if (!x || !k || k.some((v) => v == null)) continue;
    const s2 = [0, 1, 2].map((a) => k[a] * shapeAt(t, a, h));
    at[h] = { e: x.e, d2: x.e.reduce((s, e, a) => s + (e * e) / s2[a], 0), sigmaKm: s2.map((v) => +Math.sqrt(v).toPrecision(4)) };
  }
  rows.push(JSON.stringify({ key: t.key, group: t.b.group, norad: t.b.norad, startUtc: t.b.startUtc, cls: t.cls, dev: t.dev, at }));
}
fs.writeFileSync(path.join(outDir, 'rows-0.jsonl'), rows.join('\n') + '\n');
const model = {
  schema: 'public-gp-consistency-covariance/2', issue: 'DigitalArsenal/spacedatanetwork-stack#2852',
  shape: { bins: BINS, minPerBin: MIN_PER_BIN, variance: 'median(x^2)/median(chi-square(1)) per bin', between: 'linear in D', below: 'first bin', beyond: 'last bin times (D/D_last)^2', lead: 'D = seed age at start + lead' },
  classes: 'LEO-low n >= 11.25 rev/day and perigee < 600 km; LEO-high perigee >= 600 km; MEO 1.5 <= n < 11.25; GEO n < 1.5',
  hetero: HETERO ? { multiplier: 'fitRmsKm^beta per class', beta } : null,
  scale: { rule: 'median(e^2/shape)/median(chi-square(1)) per class, RTN axis and lead hours, development half only', byClassLeadAxis: scale },
  shapeSource: track ? 'AP track record against later public sets (lags 2, 4, 6 d), consistency curve where too sparse' : 'set-to-set consistency',
  tests: { fromTrack: tests.filter((t) => t.fromTrack).length, used: tests.length, development: tests.filter((t) => t.dev).length, byClass: Object.fromEntries(['LEO-low', 'LEO-high', 'MEO', 'GEO'].map((c) => [c, tests.filter((t) => t.cls === c).length])) },
};
fs.writeFileSync(path.join(outDir, 'model.json'), JSON.stringify(model, null, 1));
console.log(JSON.stringify(model.tests), HETERO ? 'beta ' + JSON.stringify(beta) : '');
for (const [c, byLead] of Object.entries(scale)) console.log(c, Object.entries(byLead).map(([h, k]) => `${h}h:${k.map((v) => (v == null ? '-' : v.toPrecision(2))).join('/')}`).join(' '));
