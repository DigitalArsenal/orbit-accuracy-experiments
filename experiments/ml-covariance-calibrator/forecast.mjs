// Forecasts with their stated covariance, one line a case: states at the seven marks of each day (d days after the cutoff, 45 minutes either side) and the
// covariance at the middle one, along the velocity, normal and outward, m^2.
//   node forecast.mjs fit <producers root> <reader install, or own: the tree's evaluator> <cases.jsonl> <sets.jsonl> <env.json or -> <out.jsonl> [i/n] [days] [one]  fits each case first (one: a single fit)
//   node forecast.mjs published <producers root> <run dir> <shares as JSON> <sets.jsonl or -> <out.jsonl> [list.json]                    the day's published records
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { producer, axesOf, dot, DAY } from './lib/engine.mjs';
import { setHistory, weatherOf } from './lib/facts.mjs';

const [mode, root, ...rest] = process.argv.slice(2), P = await producer(root);
export const MARKS = [-2700, -1800, -900, 0, 900, 1800, 2700];
const setsOf = (f) => { const m = new Map(); for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); m.get(r[0])?.push(r) ?? m.set(r[0], [r]); } for (const l of m.values()) l.sort((a, b) => a[2] - b[2] || a[1] - b[1]); return m; };
async function days(ocm, cutoff, count) {
  const list = Array.from({ length: count }, (_, d) => d), [f] = await P.fly([{ ocm }], list.flatMap((d) => MARKS.map((m) => cutoff + d * DAY + m)));
  if (f.error) return { error: f.error };
  return list.map((d) => {
    const s = f.states.slice(7 * d, 7 * d + 7), C = f.covariances?.[7 * d + 3]; if (!C) return { d, s };
    const A = axesOf(s[3]), Q = A.map((x) => A.map((y) => 1e6 * dot(x, C.map((row) => dot(row, y)))));
    return { d, s, P: [Q[0][0], Q[1][0], Q[1][1], Q[2][0], Q[2][1], Q[2][2]] };
  });
}
const need = await import('node:module').then((m) => m.createRequire(path.join(root, 'propagator/sdn-ap/tools/sources/engine.mjs')));
const { OCM } = await import(need.resolve('spacedatastandards.org/lib/js/OCM/OCM.js'));
function elementsOf(bytes) {
  const m = OCM.getRootAsOCM(new P.fb.ByteBuffer(Uint8Array.from(bytes))).unpack().MEAN_ELEMENTS, a = (398600.4418 / (m.MEAN_MOTION * 2 * Math.PI / DAY) ** 2) ** (1 / 3);
  return { a, e: m.ECCENTRICITY, inc: m.INCLINATION, bterm: m.BTERM ?? null, agom: m.AGOM ?? null };
}
if (mode === 'fit') {
  const [install, cases, sets, env, out, shard = '0/1', count = '8', recipe = ''] = rest, [si, sn] = shard.split('/').map(Number), known = setsOf(sets), done = new Set(fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter((l) => l.endsWith('}')).map((l) => JSON.parse(l).case) : []);
  const client = install === 'own' ? P.ownReader : await P.reader(install), fd = fs.openSync(out, 'a'); let W = null, own = null, k = -1, E = null;
  for await (const l of readline.createInterface({ input: fs.createReadStream(cases), crlfDelay: Infinity })) {
    k += 1; if (k % sn !== si || !l) continue; const x = JSON.parse(l); if (done.has(x.case)) continue; const e = env === '-' ? x.env : env;
    if (own !== e) { if (W) await W.close(); const j = JSON.parse(fs.readFileSync(e)); E = j.data ?? j; W = await P.writers(E); own = e; }
    const mine = (known.get(x.norad) ?? []).filter((s) => s[2] < x.cutoff && s[1] > x.cutoff - 15 * DAY), item = {}, row = { case: x.case, kind: x.kind, norad: x.norad, cutoff: x.cutoff, made: x.made, weight: x.weight ?? 1, file: x.file, type: x.type };
    const started = Date.now();
    try {
      let m;
      if (x.kind === 'starlink') m = await P.trajectoryFit(W, client, { ...x, known: mine.filter((s) => s[1] >= x.cutoff - 14 * DAY).map(P.omm) }, item);
      else {
        if (!mine.length) throw Error('no public set before the cutoff');
        const last = P.history.newest(mine.map(P.omm)); row.setAge = (x.cutoff - last.epoch) / DAY;
        if (recipe === 'one') m = await P.oneFit(W, client, mine.filter((s) => s[1] >= last.epoch - 10.5 * DAY).map(P.omm), x.cutoff, item);
        else m = await P.publicFit(W, client, mine.filter((s) => s[1] >= last.epoch - 10.5 * DAY).map(P.omm), x.cutoff, item, () => { throw Error('the 24-hour fit is not made here'); }, undefined);
      }
      Object.assign(row, { recipe: recipe || 'day', rmsKm: m.rmsKm, el: elementsOf(m.data), covariance: item.covariance, held: item.held, history: setHistory(mine, x.cutoff), weather: weatherOf(E, x.cutoff), sha256: createHash('sha256').update(m.data).digest('hex'), days: await days(m.data, x.cutoff, +count) });
    } catch (q) { if (q instanceof TypeError || q instanceof ReferenceError || q instanceof WebAssembly.RuntimeError) throw q; row.error = String(q.message).slice(0, 200); }
    row.ms = Date.now() - started; fs.writeSync(fd, JSON.stringify(row) + '\n');
  }
  await W?.close();
} else {
  // Objects are drawn by a hash of their number, the same on every day; the record is the one the catalog published (release/routes).
  const [run, shares, sets, out, list] = rest, part = JSON.parse(shares), known = sets === '-' ? new Map() : setsOf(sets), E = JSON.parse(fs.readFileSync(path.join(run, 'env/environment.json'))).data, fd = fs.openSync(out, 'w'), seen = {}, kept = {}, gp = []; let n = 0;
  const route = new Map(gunzipSync(fs.readFileSync(path.join(run, 'release/routes/solutions.jsonl.gz'))).toString().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.use.includes('primary')).map((r) => [r.norad, r.group]));
  const drawn = (norad) => parseInt(createHash('sha256').update('4653-' + norad).digest('hex').slice(0, 8), 16) / 2 ** 32;
  for (const group of ['provider', 'gp']) for (const f of fs.readdirSync(path.join(run, group)).filter((q) => /^\d+\.json\.gz$/.test(q)).sort()) for (const r of JSON.parse(gunzipSync(fs.readFileSync(path.join(run, group, f)))).records) {
    const kind = r.AP?.covariance?.kind ?? (r.AP?.covariance?.refused && r.input.source === 'spacex-starlink' ? 'trajectory' : null), grp = { trajectory: 'moving', 'trajectory, height held': 'held', low: 'low', 'low, one fit': 'low', mid: 'mid', 'mid, two fits': 'mid', 'mid, old set': 'mid' }[kind];
    if (!grp || route.get(r.norad) !== (group === 'provider' ? 'direct' : group) || !r.AP?.elements) continue; seen[grp] = (seen[grp] ?? 0) + 1; if (drawn(r.norad) >= part[grp]) continue; kept[grp] = (kept[grp] ?? 0) + 1;
    if (list) { if (group === 'gp') gp.push(r.norad); continue; }
    const bytes = Buffer.from(r.AP.elements, 'base64'), cutoff = r.input.cutoff, mine = (known.get(r.norad) ?? []).filter((s) => s[2] < cutoff), row = { case: `pub-${path.basename(run)}-${r.norad}`, kind: group === 'provider' ? 'starlink' : 'gp', norad: r.norad, cutoff, made: r.input.made, weight: 1 };
    Object.assign(row, { rmsKm: r.AP.member.rmsKm, el: elementsOf(bytes), covariance: r.AP.covariance, held: r.AP.held, weather: weatherOf(E, cutoff), days: await days(bytes, cutoff, 6) });
    if (row.kind === 'gp') { row.history = setHistory(mine, cutoff); if (mine.length) row.setAge = (cutoff - mine.reduce((a, b) => (b[2] >= a[2] ? b : a))[1]) / DAY; }
    fs.writeSync(fd, JSON.stringify(row) + '\n'); n += 1;
  }
  if (list) fs.writeFileSync(list, JSON.stringify(gp));
  console.log(path.basename(run), 'published', JSON.stringify(seen), 'drawn', JSON.stringify(kept), 'flown', n);
}
process.exit(0);
