// Height facts of the SpaceX files behind published Starlink records: {case: {change, net, slope}}.   node facts-published.mjs <forecast rows .jsonl> <starlink day file> <out.json>
import fs from 'node:fs';
import { heights } from './lib/facts.mjs';
import { jsonLines } from '/opt/data/sdn-ap-daily/bin/ap-starlink.mjs';
const [rows, day, out] = process.argv.slice(2), want = new Map(fs.readFileSync(rows, 'utf8').split('\n').filter((l) => l.includes('"kind":"starlink"')).map((l) => JSON.parse(l)).map((r) => [r.norad, r])), o = {}; let off = 0;
for (const r of jsonLines(fs.readFileSync(day))) { const q = want.get(r.norad); if (!q || r.made !== q.made) continue; const h = heights([...r.rows, ...r.ahead]); o[q.case] = h; const told = q.covariance?.facts?.changeKm; if (told !== undefined) off = Math.max(off, Math.abs(told - h.change)); }
fs.writeFileSync(out, JSON.stringify(o)); console.log(Object.keys(o).length, 'of', want.size, 'largest difference to the record\'s own height change', off.toFixed(4), 'km');
