// Pure functions for ca-live-messages-076 (stack #1296): provider message grouping, the matching rule, the
// Space-Track emergency criteria as PLAN.md states them, the cluster bootstrap and Holm's correction.
// No module calls and no file writes here; test-match.mjs proves them on synthetic events.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const DAY_MS = 86400000;
export const HOUR_MS = 3600000;
export const MATCH_SEC = 60;
export const NEAR_PERIGEE_KM = 2000;

/** Provider time text ("2026-11-24 13:20:29.000000", "2026-11-24T05:29:06.411000") to ms UTC. */
export function providerMs(s) {
  const t = String(s ?? '').trim().replace(' ', 'T');
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?/.exec(t);
  if (!m) return NaN;
  const frac = m[2] ? m[2].slice(0, 4).padEnd(4, '0') : '.000';
  return Date.parse(`${m[1]}${frac}Z`);
}

export const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
export const isNearEarth = (oA, oB) => Boolean(oA && oB && oA.hp < NEAR_PERIGEE_KM && oB.hp < NEAR_PERIGEE_KM);

/**
 * Space-Track emergency criteria (PLAN.md): near Earth (both perigees under 2,000 km) miss <= 1 km and collision
 * probability >= 1e-4; deep space miss <= 5 km. rule 'pc' applies both parts, 'distance' the distance part alone.
 * An event without a probability fails the near-Earth probability part.
 */
export function meetsEmergency({ missM, pc }, near, rule) {
  if (!near) return missM <= 5000;
  if (missM > 1000) return false;
  if (rule === 'distance') return true;
  return pc !== null && pc !== undefined && pc >= 1e-4;
}

/** Same event: same pair and closest approaches within 60 s (PLAN.md). */
export const sameEvent = (x, y, tolSec = MATCH_SEC) => pairKey(x.a, x.b) === pairKey(y.a, y.b) && Math.abs(x.t - y.t) <= tolSec * 1000;

/** Read every archived public message (one file a day). Returns rows with numbers parsed; nothing else. */
export function readProviderMessages(archiveRoot) {
  const dir = path.join(archiveRoot, 'spacetrack/cdm_public');
  const out = [];
  const files = [];
  for (const y of fs.readdirSync(dir).filter((x) => /^\d{4}$/.test(x)).sort()) {
    for (const f of fs.readdirSync(path.join(dir, y)).filter((x) => /^\d{4}-\d\d-\d\d\.json\.gz$/.test(x)).sort()) files.push(path.join(dir, y, f));
  }
  for (const f of files) {
    for (const r of JSON.parse(zlib.gunzipSync(fs.readFileSync(f)))) {
      out.push({
        id: String(r.CDM_ID), createdMs: providerMs(r.CREATED), t: providerMs(r.TCA),
        a: Number(r.SAT_1_ID), b: Number(r.SAT_2_ID), missM: Number(r.MIN_RNG),
        pc: r.PC === null || r.PC === undefined || r.PC === '' ? null : Number(r.PC),
        emergency: r.EMERGENCY_REPORTABLE === 'Y', file: path.basename(f, '.json.gz'),
      });
    }
  }
  return { messages: out, files: files.map((f) => path.basename(f, '.json.gz')) };
}

/**
 * Group messages into provider events: same pair, closest approaches chained within 60 s. A message seen in several
 * daily files counts once (by message id). Each event: pair, TCA of its newest message, first creation time, its last
 * message created before the closest approach, and the message count.
 */
export function groupProviderEvents(messages) {
  const byId = new Map();
  const bad = { unparsedTime: 0, duplicateMessage: 0 };
  for (const m of messages) {
    if (!Number.isFinite(m.t) || !Number.isFinite(m.createdMs) || !Number.isFinite(m.missM)) { bad.unparsedTime++; continue; }
    if (byId.has(m.id)) { bad.duplicateMessage++; continue; }
    byId.set(m.id, m);
  }
  const byPair = new Map();
  for (const m of byId.values()) {
    const k = pairKey(m.a, m.b);
    if (!byPair.has(k)) byPair.set(k, []);
    byPair.get(k).push(m);
  }
  const events = [];
  for (const list of byPair.values()) {
    list.sort((x, y) => x.t - y.t);
    let cur = null;
    for (const m of list) {
      if (cur && m.t - cur.msgs.at(-1).t <= MATCH_SEC * 1000) cur.msgs.push(m);
      else { cur = { msgs: [m] }; events.push(cur); }
    }
  }
  return {
    events: events.map(({ msgs }) => {
      const byCreated = msgs.slice().sort((x, y) => x.createdMs - y.createdMs);
      const newest = byCreated.at(-1);
      const before = byCreated.filter((m) => m.createdMs < m.t);
      const last = before.at(-1) ?? null;
      return {
        a: Math.min(newest.a, newest.b), b: Math.max(newest.a, newest.b), t: newest.t,
        tcas: msgs.map((m) => m.t), firstMs: byCreated[0].createdMs,
        last: last ? { createdMs: last.createdMs, missM: last.missM, pc: last.pc, t: last.t } : null,
        messages: msgs.length,
      };
    }),
    bad,
  };
}

/** Index of provider events by pair for the matching rule (an arm event matches when any message TCA is within 60 s). */
export function providerIndex(events) {
  const idx = new Map();
  events.forEach((e, i) => { const k = pairKey(e.a, e.b); if (!idx.has(k)) idx.set(k, []); idx.get(k).push(i); });
  return {
    match(armEv) {
      for (const i of idx.get(pairKey(armEv.a, armEv.b)) ?? []) {
        if (events[i].tcas.some((t) => Math.abs(t - armEv.t) <= MATCH_SEC * 1000)) return i;
      }
      return -1;
    },
  };
}

/** Cluster one arm's events from several epochs into distinct events (same pair, TCAs chained within 60 s). */
export function clusterArmEvents(rows) {
  const byPair = new Map();
  for (const r of rows) { const k = pairKey(r.a, r.b); if (!byPair.has(k)) byPair.set(k, []); byPair.get(k).push(r); }
  const out = [];
  for (const list of byPair.values()) {
    list.sort((x, y) => x.t - y.t);
    let cur = null;
    for (const r of list) {
      if (cur && r.t - cur.at(-1).t <= MATCH_SEC * 1000) cur.push(r);
      else { cur = [r]; out.push(cur); }
    }
  }
  return out;
}

// ---- statistics ---------------------------------------------------------------------------------------------

/** Small fast seeded generator (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Resample counts: n draws with replacement from n clusters. */
export function resampleCounts(n, rand, out = new Uint32Array(n)) {
  out.fill(0);
  for (let i = 0; i < n; i++) out[Math.floor(rand() * n)]++;
  return out;
}

/** Quantile (type 7) of a numeric array. */
export function quantile(arr, p) {
  if (!arr.length) return null;
  const s = Float64Array.from(arr).sort();
  const h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h);
  return s[lo] + (s[hi] - s[lo]) * (h - lo);
}

/** Weighted quantile of pre-sorted values with integer weights (lower value at the crossing). */
export function weightedQuantileSorted(sortedVals, weightsInOrder, p) {
  let total = 0;
  for (let i = 0; i < weightsInOrder.length; i++) total += weightsInOrder[i];
  if (!(total > 0)) return null;
  const target = p * total;
  let acc = 0;
  for (let i = 0; i < sortedVals.length; i++) {
    acc += weightsInOrder[i];
    if (acc >= target && weightsInOrder[i] > 0) return sortedVals[i];
  }
  return sortedVals.at(-1);
}

/**
 * Cluster bootstrap over objects and days (PLAN.md), the pigeonhole form: each draw resamples the days and the
 * objects with replacement, and a unit (an event) weighs the product of its day's count and both its objects' counts.
 * units: [{ day, objA, objB }] with dense integer indices; statFn(weights) returns a number or null (skipped draw).
 */
export function clusterBootstrap({ units, nDays, nObjects, draws = 10000, seed = 1296, statFns }) {
  const rand = rng(seed);
  const dayC = new Uint32Array(nDays), objC = new Uint32Array(nObjects);
  const w = new Float64Array(units.length);
  const out = statFns.map(() => []);
  let skipped = statFns.map(() => 0);
  for (let d = 0; d < draws; d++) {
    resampleCounts(nDays, rand, dayC);
    resampleCounts(nObjects, rand, objC);
    for (let i = 0; i < units.length; i++) { const u = units[i]; w[i] = dayC[u.day] * objC[u.objA] * objC[u.objB]; }
    statFns.forEach((f, j) => { const v = f(w, dayC); if (v === null || !Number.isFinite(v)) skipped[j]++; else out[j].push(v); });
  }
  return { samples: out, skipped };
}

/** Two-sided bootstrap p-value for "no difference" and the percentile interval at level 1 - alpha. */
export function bootSummary(samples, alpha = 0.05) {
  const n = samples.length;
  if (!n) return { n: 0, p: 1, lo: null, hi: null };
  const le = samples.filter((x) => x <= 0).length, ge = samples.filter((x) => x >= 0).length;
  return { n, p: Math.min(1, (2 * Math.min(le, ge)) / n), lo: quantile(samples, alpha / 2), hi: quantile(samples, 1 - alpha / 2) };
}

/**
 * Holm's step-down over tests [{ id, samples }] at family level alpha. Each test gets its Holm level, its interval at
 * that level, and confirmed = rejected by the step-down and that interval excluding no difference. A test without
 * samples (an arm that could not be built) keeps p = 1 and is never confirmed.
 */
export function holm(tests, alpha = 0.05) {
  const m = tests.length;
  const withP = tests.map((t) => ({ ...t, p: t.samples?.length ? bootSummary(t.samples).p : 1 }));
  const order = withP.map((_, i) => i).sort((i, j) => withP[i].p - withP[j].p);
  let stopped = false;
  const out = new Array(m);
  order.forEach((i, rank) => {
    const level = alpha / (m - rank);
    const t = withP[i];
    const s = t.samples?.length ? bootSummary(t.samples, level) : { lo: null, hi: null, n: 0 };
    const excludesZero = s.lo !== null && (s.lo > 0 || s.hi < 0);
    const rejected = !stopped && t.p <= level && excludesZero;
    if (!rejected) stopped = true;
    out[i] = { id: t.id, p: +t.p.toPrecision(4), holmLevel: +level.toPrecision(4), holmRank: rank + 1,
      interval: [s.lo === null ? null : +s.lo.toPrecision(5), s.hi === null ? null : +s.hi.toPrecision(5)], draws: s.n, confirmed: rejected };
  });
  return out;
}

// ---- Amendment 1: cadence, windows, starting sets ------------------------------------------------------------

export const CADENCE_NOTE = 'Cadence: one screening epoch a day at 00:00Z; the provider re-screens every 8 hours. '
  + 'This is a departure from the provider\'s method (PLAN.md Amendment 1, point 3).';
export const CONFIRMATORY_FROM = Date.parse('2026-12-04T00:00:00Z');
export const CONFIRMATORY_TO = Date.parse('2026-12-22T00:00:00Z');
export const CONFIRMATORY_SCORING_FROM = Date.parse('2026-12-22T00:00:00Z');
/** Closest-approach windows of Amendment 1, point 12: [from, to) in ms. */
export const WINDOWS = { development: [-Infinity, CONFIRMATORY_FROM], confirmatory: [CONFIRMATORY_FROM, CONFIRMATORY_TO] };

/** No endpoint over a confirmatory closest approach before the single scoring run on or after 2026-12-22. */
export function scoringAllowed(tcaFrom, tcaTo, nowMs) {
  if (tcaTo > CONFIRMATORY_FROM && tcaFrom < CONFIRMATORY_TO && nowMs < CONFIRMATORY_SCORING_FROM) {
    return { ok: false, reason: 'the window reaches confirmatory closest approaches (2026-12-04 to 2026-12-21); they are scored once, on or after 2026-12-22' };
  }
  return { ok: true };
}

const isoMs = (s) => Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(String(s)) ? String(s) : `${String(s).replace(' ', 'T')}Z`);

/** Each object's newest public set created at or before t0Ms (latest creation; a tie goes to the later epoch). */
export function pickNewest(rows, t0Ms, universe = null, counts = { read: 0, createdAfterT0: 0 }, into = new Map()) {
  for (const r of rows) {
    const id = Number(r.NORAD_CAT_ID);
    if (universe && !universe.has(id)) continue;
    counts.read++;
    const c = isoMs(r.CREATION_DATE);
    if (!(c <= t0Ms)) { counts.createdAfterT0++; continue; }
    const p = into.get(id);
    if (!p || c > p.c || (c === p.c && isoMs(r.EPOCH) > isoMs(p.r.EPOCH))) into.set(id, { c, r });
  }
  return into;
}

/**
 * Every object's newest public set created at or before T0 (Amendment 1, point 2), from the two newest daily
 * snapshots dated on or before T0's day and the by-creation history of the days before T0. Rows created after T0
 * are counted and never used.
 */
export function newestPublicSets(archiveRoot, t0Ms, { universe = null, daysBack = 3 } = {}) {
  const counts = { read: 0, createdAfterT0: 0 };
  const best = new Map();
  const files = [];
  const t0Day = new Date(t0Ms).toISOString().slice(0, 10);
  const fromDay = new Date(t0Ms - daysBack * DAY_MS).toISOString().slice(0, 10);
  const gpDir = path.join(archiveRoot, 'spacetrack/gp/2026');
  for (const f of fs.readdirSync(gpDir).filter((x) => /^\d{4}-\d\d-\d\d\.json\.gz$/.test(x) && x.slice(0, 10) <= t0Day).sort().slice(-2)) {
    files.push(`spacetrack/gp/2026/${f}`);
    pickNewest(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(gpDir, f)))), t0Ms, universe, counts, best);
  }
  const histDir = path.join(archiveRoot, 'spacetrack/gp_history/by-creation/2026');
  let lastEnd = -Infinity;
  for (const f of fs.readdirSync(histDir).filter((x) => x.endsWith('.json.gz')).sort()) {
    const m = /^(\d{4}-\d\d-\d\d)T(\d\d)(\d\d)(\d\d)Z--(\d{4}-\d\d-\d\d)T(\d\d)(\d\d)(\d\d)Z/.exec(f);
    if (!m || m[1] < fromDay) continue;
    if (Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) > t0Ms) continue;
    lastEnd = Math.max(lastEnd, Date.parse(`${m[5]}T${m[6]}:${m[7]}:${m[8]}Z`));
    files.push(`spacetrack/gp_history/by-creation/2026/${f}`);
    pickNewest(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(histDir, f)))), t0Ms, universe, counts, best);
  }
  return { sets: best, counts, historyReachesT0: lastEnd >= t0Ms, files: files.length };
}

/** The newest operator ephemeris cycle captured before t0Ms, from cycle folder names like 2026-11-24T16-57-57-960Z. */
export function cycleBefore(names, t0Ms) {
  let best = null, bestMs = -Infinity;
  for (const n of names) {
    const m = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/.exec(n);
    if (!m) continue;
    const ms = Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`);
    if (ms < t0Ms && ms > bestMs) { best = n; bestMs = ms; }
  }
  return best ? { name: best, ms: bestMs } : null;
}

// ---- operator ephemerides: the causality rule judges the operator's creation time --------------------------

/**
 * One captured ephemeris against T0. PLAN.md: nothing created after the screening epoch is read. An ephemeris counts
 * by the time the operator created it (its sidecar's source.createdUtc); a missing or unreadable time fails. The
 * archive copy's own time (retrieval) is reported, not judged: a copy taken after T0 of a file created before it holds
 * what existed at T0.
 */
export function judgeEphemeris(source, t0Ms) {
  const c = Date.parse(source?.createdUtc ?? '');
  const r = Date.parse(source?.retrievedUtc ?? '');
  return { ok: Number.isFinite(c) && c <= t0Ms, reason: !Number.isFinite(c) ? 'no operator creation time' : c > t0Ms ? 'created by the operator after T0' : null,
    copiedAfterT0: Number.isFinite(r) && r > t0Ms };
}

/** Audit a capture cycle's ephemerides of the given objects; returns counts and the objects that fail. */
export function auditOperatorCycle(cyclesDir, cycleName, ids, t0Ms) {
  const dir = path.join(cyclesDir, cycleName);
  const startedBeforeT0 = Boolean(cycleBefore([cycleName], t0Ms));
  const out = { cycle: cycleName, startedBeforeT0, ephemerides: 0, createdAfterT0: 0, withoutCreationTime: 0, copiesRetrievedAfterT0: 0, failing: new Set() };
  for (const id of ids) {
    const ocm = path.join(dir, `${id}.ocm`);
    if (!fs.existsSync(ocm)) continue;
    out.ephemerides++;
    let source = null;
    try { source = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, `${id}.json.gz`)))).source; } catch { source = null; }
    const j = judgeEphemeris(source, t0Ms);
    if (j.copiedAfterT0) out.copiesRetrievedAfterT0++;
    if (!startedBeforeT0 || !j.ok) {
      out.failing.add(id);
      if (j.reason === 'no operator creation time') out.withoutCreationTime++; else out.createdAfterT0++;
    }
  }
  return out;
}
