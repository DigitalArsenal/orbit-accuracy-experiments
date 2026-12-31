// The fit inputs of published Starlink records, to make them again with another build: the first n that hold their height and the first m that do not, in the order of a hash.
//   node prepare-published.mjs <forecast rows .jsonl> <starlink day file> <n held> <m not held> <out.jsonl> <wanted.json>
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { heights } from './lib/facts.mjs';
import { jsonLines } from '/opt/data/sdn-ap-daily/bin/ap-starlink.mjs';
const [rows, day, n, more, out, wanted] = process.argv.slice(2), all = fs.readFileSync(rows, 'utf8').split('\n').filter((l) => l.includes('"kind":"starlink"')).map((l) => JSON.parse(l)), key = (r) => createHash('sha256').update('0737-' + r.norad).digest('hex');
const order = all.sort((a, b) => (key(a) < key(b) ? -1 : 1)), is = (r) => r.covariance.kind === 'trajectory, height held', held = order.filter(is).slice(0, +n), want = new Map([...order.filter((r) => !is(r)).slice(0, +more), ...held].map((r) => [r.norad, r])), o = [];
for (const r of jsonLines(fs.readFileSync(day))) { const q = want.get(r.norad); if (!q || r.made !== q.made) continue; const { cov, ...x } = r; o.push({ case: q.case, kind: 'starlink', key: `${r.norad}:spacex-starlink`, name: `STARLINK-${r.norad}`, source: 'spacex-starlink', cutoff: q.cutoff, frame: 'EME2000', file: heights([...r.rows, ...r.ahead]), norad: r.norad, made: r.made, received: r.received, rows: r.rows, ahead: r.ahead, cov }); }
fs.writeFileSync(out, o.map((x) => JSON.stringify(x) + '\n').join('')); fs.writeFileSync(wanted, JSON.stringify(Object.fromEntries(o.map((x) => [x.norad, [[x.cutoff - 15 * 86400, x.cutoff]]])))); console.log(o.length, 'inputs,', held.length, 'held');
