// Fit inputs of past Starlink cutoffs: the newest SpaceX file received before the cutoff, thinned by the daily collector's own `thin`.
//   node prepare-starlink.mjs <raw archive> <raw-map.json> <batch> <cutoff UTC> <n random> <n more that change height> <looked at> <out.jsonl> <wanted.json>
//   node prepare-starlink.mjs daily <starlink day file .jsonl.gz> - <cutoff UTC> <n> <n more> <looked at> <out.jsonl> <wanted.json>
// The random part is drawn first; the rest are the first others whose file shows over 1 km of height change. No error is read.
import fs from 'node:fs';
import path from 'node:path';
import { heights } from './lib/facts.mjs';
import { thin, jsonLines } from '/opt/data/sdn-ap-daily/bin/ap-starlink.mjs';

const [archive, map, batch, cut, nr, nm, look, out, wanted] = process.argv.slice(2), cutoff = Date.parse(cut) / 1000;
let x = 4653 + cutoff; // mulberry32
const random = () => { x |= 0; x = x + 0x6D2B79F5 | 0; let t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shuffle = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
function* inputs() {
  if (archive === 'daily') { // the file is read once in its own order; the order of the draw comes from the shuffle of the object numbers
    const all = new Map(); for (const r of jsonLines(fs.readFileSync(map))) if (r.received < cutoff) all.set(r.norad, r);
    for (const n of shuffle([...all.keys()].sort((a, b) => a - b))) { const { cov, ...r } = all.get(n); yield r; }
    return;
  }
  const raw = JSON.parse(fs.readFileSync(map)).filter((r) => r.batch === batch && r.created < cutoff && r.start < cutoff - 3600 && r.start > cutoff - 12 * 3600).sort((a, b) => a.norad - b.norad || a.created - b.created);
  const newest = new Map(raw.map((r) => [r.norad, r]));
  for (const n of shuffle([...newest.keys()])) {
    const r = newest.get(n);
    try { const { cov, ...t } = thin(fs.readFileSync(path.join(archive, r.path), 'latin1'), cutoff); yield { norad: n, received: null, ...t }; } catch (e) { if (e.code !== 'ERR_ASSERTION') throw e; unreadable += 1; }
  }
}
let unreadable = 0;
const rows = []; let seen = 0, more = 0, moving = 0;
for (const r of inputs()) {
  if (seen >= +look || (seen >= +nr && more >= +nm)) break;
  const h = heights([...r.rows, ...r.ahead]), changes = h.change > 1; seen += 1; moving += changes;
  if (seen > +nr && !(changes && more < +nm)) continue;
  if (seen > +nr) more += 1;
  rows.push({ case: `sl-${cut.slice(0, 10)}-${r.norad}`, kind: 'starlink', key: `${r.norad}:spacex-starlink`, name: `STARLINK-${r.norad}`, source: 'spacex-starlink', cutoff, frame: 'EME2000', extra: seen > +nr, changes, file: h, norad: r.norad, made: r.made, received: r.received ?? cutoff - 600, rows: r.rows, ahead: r.ahead });
}
const share = moving / seen; // of all looked at: the weight of the oversampled ones
for (const r of rows) r.weight = r.changes ? share / (rows.filter((q) => q.changes).length / rows.length) : (1 - share) / (rows.filter((q) => !q.changes).length / rows.length);
fs.writeFileSync(out, rows.map((r) => JSON.stringify(r) + '\n').join(''));
fs.writeFileSync(wanted, JSON.stringify(Object.fromEntries(rows.map((r) => [r.norad, [[cutoff - 15 * 86400, cutoff]]]))));
console.log(cut, 'looked at', seen, 'kept', rows.length, 'changing', rows.filter((r) => r.changes).length, `share changing ${share.toFixed(3)}`, 'unreadable files', unreadable);
