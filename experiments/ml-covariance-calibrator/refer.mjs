// Reference states at the seven marks of each forecast day, one line a case and day: {case, d, how, r: 7 positions (km, inertial), received}.
//   node refer.mjs files <producers root> <cases.jsonl> <raw archive> <raw-map.json> <batches> <day files, comma separated> <supgp.jsonl or -> <out.jsonl> <received before, UTC>
//       Starlink: SpaceX's file that starts last before the mark; where there is none, the CelesTrak SupGP set nearest the mark, flown on SGP4.
//   node refer.mjs sets <producers root> <reader install> <cases.jsonl> <sets.jsonl> <env.json or -> <out.jsonl> <created before, UTC> [i/n] [days]
//       Public sets: an AP fit through the sets of the day before and after the mark, blended from one to the next (as the daily scorecard makes it).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { producer, DAY } from './lib/engine.mjs';
import { thin, jsonLines } from '/opt/data/sdn-ap-daily/bin/ap-starlink.mjs';

const [mode, root, ...rest] = process.argv.slice(2), P = await producer(root), MARKS = [-2700, -1800, -900, 0, 900, 1800, 2700];
const light = async (f) => { const m = []; for await (const l of readline.createInterface({ input: fs.createReadStream(f), crlfDelay: Infinity })) if (l) { const x = JSON.parse(l); m.push({ case: x.case, norad: x.norad, cutoff: x.cutoff, env: x.env }); } return m; };
// Position at t from [t, x, y, z, vx, vy, vz] rows: the polynomial through position and velocity of the four nearest rows (daily scorecard, `between`).
function between(rows, t) {
  let k = rows.findIndex((r) => r[0] >= t); if (k < 0 || rows[0][0] > t) return null;
  k = Math.max(0, Math.min(k - 2, rows.length - 4)); const w = rows.slice(k, k + 4); if (w.length < 4 || w[3][0] - w[0][0] > 2400) return null;
  const z = w.flatMap((r) => [r[0] - t, r[0] - t]);
  return [0, 1, 2].map((j) => {
    let q = w.flatMap((r) => [r[1 + j], r[1 + j]]); const c = [q[0]];
    for (let n = 1; n < 8; n++) { const p = []; for (let i = 0; i + n < 8; i++) p.push(z[i + n] === z[i] ? w[i >> 1][4 + j] : (q[i + 1] - q[i]) / (z[i + n] - z[i])); q = p; c.push(q[0]); }
    let v = 0; for (let n = 7; n >= 0; n--) v = v * (0 - (n < 7 ? z[n] : 0)) + c[n]; return v;
  });
}
if (mode === 'files') {
  const [cases, archive, map, batches, days, supgp, out, before] = rest, C = await light(cases), end = Date.parse(before) / 1000, want = new Set(C.map((c) => c.norad)), files = new Map(), put = (n, x) => files.get(n)?.push(x) ?? files.set(n, [x]);
  if (batches !== '-') for (const r of JSON.parse(fs.readFileSync(map))) if (batches.split(',').includes(r.batch) && want.has(r.norad)) put(r.norad, { start: r.start, file: path.join(archive, r.path) });
  if (days !== '-') for (const f of days.split(',')) for (const r of jsonLines(fs.readFileSync(f))) if (want.has(r.norad) && r.received < end) put(r.norad, { start: r.rows[0][0], rows: r.rows, received: r.received });
  const S = new Map(); if (supgp !== '-') for (const l of fs.readFileSync(supgp, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); if (r[2] < end) S.get(r[0])?.push(r) ?? S.set(r[0], [r]); }
  const fd = fs.openSync(out, 'w'), n = { file: 0, supgp: 0, none: 0 };
  for (const c of C) for (let d = 0; d < 7; d++) {
    const mark = c.cutoff + d * DAY, own = (files.get(c.norad) ?? []).filter((f) => f.start <= mark - 2700 && f.start > mark - DAY).sort((a, b) => b.start - a.start); let r = null, how = null, received = null, age = null;
    for (const f of own) { try { const rows = f.rows ?? thin(fs.readFileSync(f.file, 'latin1'), mark).rows, p = MARKS.map((m) => between(rows, mark + m)); if (p.every(Boolean)) { r = p; how = 'file'; received = f.received ?? null; age = (mark - f.start) / DAY; break; } } catch (e) { if (e.code !== 'ERR_ASSERTION') throw e; } }
    if (!r) { const s = (S.get(c.norad) ?? []).filter((q) => q[2] > c.cutoff).sort((a, b) => Math.abs(a[1] - mark) - Math.abs(b[1] - mark))[0];
      if (s && Math.abs(s[1] - mark) < DAY / 2) { const [f] = await P.fly([{ omm: P.omm(s).data }], MARKS.map((m) => mark + m)); if (f.states) { r = f.states.map((q) => q.slice(0, 3)); how = 'supgp'; received = s[2]; age = (mark - s[1]) / DAY; } } }
    n[how ?? 'none'] += 1; if (r) fs.writeSync(fd, JSON.stringify({ case: c.case, d, how, received, age, r }) + '\n');
  }
  console.log(C.length, 'cases', JSON.stringify(n));
} else {
  const [install, cases, sets, env, out, before, shard = '0/1', count = '6'] = rest, [si, sn] = shard.split('/').map(Number), end = Date.parse(before) / 1000, C = (await light(cases)), client = await P.reader(install), all = new Map(), made = new Map();
  const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter((l) => l.endsWith('}')).map((l) => { const x = JSON.parse(l); return x.case + x.d; }) : []);
  for (const l of fs.readFileSync(sets, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); if (r[2] < end) all.get(r[0])?.push(r) ?? all.set(r[0], [r]); } for (const l of all.values()) l.sort((a, b) => a[1] - b[1]);
  const fd = fs.openSync(out, 'a'); let W = null, own = null, kept = null;
  const norads = [...new Set(C.map((c) => c.norad))];
  for (const c of C) {
    if (norads.indexOf(c.norad) % sn !== si) continue; if (kept !== c.norad && made.size > 5000) made.clear(); kept = c.norad; const e = env === '-' ? c.env : env;
    if (own !== e) { if (W) await W.close(); const j = JSON.parse(fs.readFileSync(e)); W = await P.writers(j.data ?? j); own = e; }
    for (let d = 0; d < +count; d++) {
      if (done.has(c.case + d)) continue; const mark = c.cutoff + d * DAY, key = c.norad + ' ' + mark, o = { case: c.case, d, how: 'sets' }; let v = made.get(key);
      if (!v) { const l = all.get(c.norad) ?? []; try {
        const times = Array.from({ length: 193 }, (_, i) => mark - DAY + 900 * i), pos = times.map(() => null), use = new Map();
        if (!l.some((s) => s[1] >= mark && s[1] <= mark + 1.5 * DAY) || !l.some((s) => s[1] <= mark && s[1] >= mark - 1.5 * DAY)) throw Error('no set on both sides');
        times.forEach((t, i) => { const a = l.filter((s) => s[1] <= t && t - s[1] <= 1.5 * DAY).at(-1), b = l.find((s) => s[1] > t && s[1] - t <= 1.5 * DAY), w = a && b ? [[a, 1 - (t - a[1]) / (b[1] - a[1])], [b, (t - a[1]) / (b[1] - a[1])]] : a ?? b ? [[a ?? b, 1]] : []; for (const [s, u] of w) use.get(s)?.push([i, u]) ?? use.set(s, [[i, u]]); });
        for (const [s, w] of use) { const { pv } = await client.single(P.omm(s), times[w[0][0]], 900, w.at(-1)[0] - w[0][0] + 1); for (const [i, u] of w) { pos[i] ??= [0, 0, 0]; for (let j = 0; j < 3; j++) pos[i][j] += u * pv[6 * (i - w[0][0]) + j]; } }
        const rows = times.map((t, i) => pos[i] && [t, ...pos[i]]).filter(Boolean); if (rows.length < 0.7 * times.length) throw Error('gaps in the sets');
        const source = { norad: c.norad, source: 'later sets', kind: 'pseudo-observations', frame: 'GCRF', name: String(c.norad), cutoff: mark, rows }, m = await W.fit(source, P.arc(source), 'AP'); if (m.converged !== true) throw Error('no orbit through the sets');
        const [f] = await P.fly([{ ocm: m.data }], MARKS.map((q) => mark + q)); if (!f.states) throw Error(f.error); v = { r: f.states.map((q) => q.slice(0, 3)), rmsKm: m.rmsKm, sets: use.size, received: Math.max(...[...use.keys()].map((s) => s[2])) };
      } catch (x) { if (x instanceof TypeError || x instanceof ReferenceError || x instanceof WebAssembly.RuntimeError) throw x; v = { no: String(x.message).slice(0, 80) }; } made.set(key, v); }
      fs.writeSync(fd, JSON.stringify({ ...o, ...v }) + '\n');
    }
  }
  await W?.close();
}
process.exit(0);
