// The primary rows of the close-approach run (events, messages and sets chosen by its frozen scripts), each pair fitted by the 0.7.37 job recipe and flown to its closest
// approach: states and covariances of both, once by the 0.7.27 sizes and once by those of 0.7.37, and what the model reads. Rows stay on the scratch disk.
//   CONJ_STORE=<store> node store-pairs.mjs <0.7.37 producers root> <0.7.27 producers root> <reader install> <archive root> <env dirs, comma separated> <out.jsonl> [i/n]
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { producer, DAY } from './lib/engine.mjs';
import { setHistory, weatherOf } from './lib/facts.mjs';

const [root, old, install, archive, envDirs, out, shard = '0/1'] = process.argv.slice(2), [si, sn] = shard.split('/').map(Number), STORE = process.env.CONJ_STORE;
const P = await producer(root), before = await import(pathToFileURL(path.join(old, 'propagator/sdn-ap/tools/sources/covariance.mjs')).href), client = await P.reader(install), json = (f) => JSON.parse(fs.readFileSync(path.join(STORE, f)));
const sec = (s) => { const m = /^(.*?)(\.\d+)?Z?$/.exec(s.replace(' ', 'T')); return Date.parse(m[1] + 'Z') / 1000 + Number(m[2] ?? 0); };
const events = json('events.json'), index = json('sets_index.json'), volumes = new Map();
for (const f of json('inputs-messages.json').files) for (const r of JSON.parse(gunzipSync(fs.readFileSync(path.join(archive, 'spacetrack/cdm_public/2026', f.file))))) volumes.set(String(r.CDM_ID), { [Number(r.SAT_1_ID)]: Number(r.SAT_1_EXCL_VOL), [Number(r.SAT_2_ID)]: Number(r.SAT_2_EXCL_VOL) });
const envs = envDirs.split(',').flatMap((e) => fs.readdirSync(e).filter((d) => fs.existsSync(path.join(e, d, 'environment.json'))).map((d) => ({ f: path.join(e, d, 'environment.json'), t: Date.parse(`${d}T12:00:00Z`) / 1000 }))).sort((a, b) => a.t - b.t);
let W = null, own = null, E = null;
async function writer(c) { const e = envs.filter((x) => x.t <= c).at(-1); if (!e) throw Error('no weather before the message'); if (own !== e.f) { if (W) await W.close(); const j = JSON.parse(fs.readFileSync(e.f)); E = j.data ?? j; W = await P.writers(E); own = e.f; } return W; }
const picks = events.filter((e) => e.strong).flatMap((e) => Object.entries(e.picks).map(([bin, id]) => ({ e, bin, m: e.msgs.find((q) => q.id === id) }))).sort((a, b) => a.m.c - b.m.c || a.e.idx - b.e.idx);
const HALF = 120, STEP = 30, fd = fs.openSync(out, 'w');
const newest = (norad, c) => { const l = (index[String(norad)] ?? []).filter((s) => sec(s.cr) <= c); return l.sort((a, b) => sec(a.cr) - sec(b.cr) || sec(a.ep) - sec(b.ep)); };
async function closest(a, b, center) { // the instant from the module's own states: a coarse grid, then Newton on the range rate
  let step = 5, t = center, n = 60;
  for (let k = 0; k < 6; k++) {
    const times = k === 0 ? Array.from({ length: 2 * n + 1 }, (_, i) => t + (i - n) * step) : [t], [x, y] = await P.fly([{ ocm: a }, { ocm: b }], times, 'TEME'); if (x.error || y.error) throw Error(x.error ?? y.error);
    let i = 0; if (k === 0) { const d = x.states.map((s, q) => Math.hypot(...[0, 1, 2].map((j) => s[j] - y.states[q][j]))); i = d.indexOf(Math.min(...d)); if ((i === 0 || i === times.length - 1) && n === 60) { n = 300; k = -1; continue; } }
    const r = [0, 1, 2].map((j) => y.states[i][j] - x.states[i][j]), v = [3, 4, 5].map((j) => y.states[i][j] - x.states[i][j]), dt = -(r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) / (v[0] ** 2 + v[1] ** 2 + v[2] ** 2); t = times[i] + dt; if (Math.abs(dt) < 1e-4) break;
  }
  return t;
}
const mine = picks.slice(Math.floor(picks.length * si / sn), Math.floor(picks.length * (si + 1) / sn));
for (const { e, bin, m } of mine) {
  const row = { ev: e.idx, bin, id: m.id, c: m.c, tcaMessage: m.tca, missMessage: m.miss, pcMessage: m.pc, pcLast: e.msgs.at(-1).pc, missLast: e.miss_f, tcaLast: e.tca_f, types: [e.type1, e.type2], radii: [e.primary, e.secondary].map((n) => volumes.get(m.id)?.[n]) };
  try {
    const w = await writer(m.c), sides = [];
    for (const norad of [e.primary, e.secondary]) {
      const raw = newest(norad, m.c).map((s) => [norad, sec(s.ep), sec(s.cr), s.n, s.e, s.inc, s.raan, s.argp, s.ma, s.bstar, s.ndot, s.nddot]); if (!raw.length) throw Error('no set');
      const item = {}, sets = raw.filter((s) => s[1] > m.c - 25 * DAY).map(P.omm), f = await P.oneFit(w, client, sets, m.c, item, [before, P.covariance]);
      const el = P.covariance.elements(P.history.newest(sets)); sides.push({ f, item, raw, norad, el, kind: P.covariance.regime(el) });
    }
    row.sides = sides.map((s) => ({ kind: s.kind, refused: s.item.all.map((q) => q.refused ?? null), covariance: s.item.covariance, rmsKm: s.f.rmsKm, setAge: (m.c - P.history.newest(s.raw.map(P.omm)).epoch) / DAY, el: { a: s.el.a, e: s.el.e, inc: s.raw.at(-1)[5], bstar: s.raw.at(-1)[9] }, bterm: null, history: setHistory(s.raw, m.c), weather: weatherOf(E, m.c) }));
    const tca = await closest(sides[0].f.data, sides[1].f.data, m.tca), t0 = Math.round(tca), times = Array.from({ length: 2 * HALF / STEP + 1 }, (_, i) => t0 - HALF + i * STEP); Object.assign(row, { tca, t0, times });
    for (const [k, name] of [[0, 'v27'], [1, 'v37']]) { const data = sides.map((s) => s.item.all[k].data); if (data.every(Boolean)) row[name] = (await P.fly(data.map((ocm) => ({ ocm })), times, 'TEME')).map((x) => ({ states: x.states, cov: x.covariances })); }
    const s0 = (row.v27 ?? row.v37 ?? await P.fly(sides.map((s) => ({ ocm: s.f.data })), times, 'TEME')).map((x) => x.states[times.indexOf(t0)]), dt = tca - t0; row.miss = 1000 * Math.hypot(...[0, 1, 2].map((j) => s0[0][j] + dt * s0[0][j + 3] - s0[1][j] - dt * s0[1][j + 3]));
  } catch (x) { if (x instanceof TypeError || x instanceof ReferenceError || x instanceof WebAssembly.RuntimeError) throw x; row.error = String(x.message).slice(0, 160); }
  fs.writeSync(fd, JSON.stringify(row) + '\n');
}
await W?.close(); process.exit(0);
