#!/usr/bin/env node
// ca-live-messages-076 (stack #1296): score one or more screening epochs (screen-match.mjs run folders, pooled)
// against the archived Space-Track public conjunction messages (R1), as PLAN.md and its Amendment 1 register it.
// Output: one aggregates-only JSON (no message row, object identifier, message id or name) and a short text summary.
//
//   node score.mjs --runs <run1,run2,...> [--window development|confirmatory] [--out results/ca-live-messages-076/<label>.json]
//     [--draws 10000] [--seed 1296] [--tca-from ISO --tca-to ISO]
// Closest approaches in the confirmatory window (2026-12-04 to 2026-12-21) are scored only on or after 2026-12-22.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DAY_MS, HOUR_MS, MATCH_SEC, readProviderMessages, groupProviderEvents, providerIndex, clusterArmEvents, isNearEarth,
  meetsEmergency, pairKey, quantile, clusterBootstrap, bootSummary, holm, weightedQuantileSorted,
  CADENCE_NOTE, WINDOWS, scoringAllowed,
} from './match-lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const ARCHIVE = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const ARMS = ['S', 'X', 'A', 'O'];
const COMPARE = [['A', 'S'], ['O', 'S']];
const PRIMARY_RULE = 'distance'; // Amendment 1, point 7: no arm's uncertainty is validated for this study
const RULES = ['distance', 'probability'];
const RULE_LABEL = {
  distance: 'distance part of the criteria (miss 1 km or less near Earth, 5 km or less in deep space): primary endpoints 1 and 2',
  probability: 'the criteria as the provider states them, with each arm\'s own collision probability: descriptive, uncertainty not validated',
};
const r4 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : +x.toPrecision(4));
const inc = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
const bandOf = (oA, oB) => {
  const h = Math.max(oA.hp, oB.hp);
  return h < 600 ? 'higher perigee under 600 km' : h < 750 ? 'higher perigee 600 to 750 km' : h < 2000 ? 'higher perigee 750 to 2000 km'
    : h < 30000 ? 'higher perigee 2000 to 30000 km' : 'higher perigee 30000 km or more';
};
const typeOf = (oA, oB) => ['other-other', 'payload-other', 'payload-payload'][(oA.type === 'PAYLOAD') + (oB.type === 'PAYLOAD')];

function loadRun(dir) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  const objects = new Map(Object.entries(JSON.parse(fs.readFileSync(path.join(dir, 'objects.json'), 'utf8'))).map(([k, v]) => [Number(k), v]));
  const T = Date.parse(meta.t0);
  const arms = {};
  for (const k of ARMS) {
    if (meta.arms[k]?.status !== 'screened') continue;
    const ev = JSON.parse(fs.readFileSync(path.join(dir, `events-${meta.arms[k].sameAs ?? k}.json`), 'utf8')).events;
    const pairIdx = new Map();
    for (const p of JSON.parse(fs.readFileSync(path.join(dir, `pairs-${k}.json`), 'utf8'))) { const key = pairKey(p.a, p.b); if (!pairIdx.has(key)) pairIdx.set(key, []); pairIdx.get(key).push(p); }
    const byPair = new Map();
    for (const e of ev) { const key = pairKey(e.a, e.b); if (!byPair.has(key)) byPair.set(key, []); byPair.get(key).push({ ...e, T }); }
    arms[k] = { events: [...byPair.values()].flat(), byPair, pairIdx };
  }
  return { dir, meta, T, end: T + meta.days * DAY_MS, objects, arms };
}

function main() {
  const runDirs = (arg('--runs') ?? '').split(',').filter(Boolean).map((d) => path.resolve(d));
  if (!runDirs.length) throw new Error('--runs <dir,...> is required');
  const windowName = arg('--window', 'development');
  if (!WINDOWS[windowName]) throw new Error('--window is development or confirmatory');
  const tcaFrom = arg('--tca-from') ? Date.parse(arg('--tca-from')) : WINDOWS[windowName][0];
  const tcaTo = arg('--tca-to') ? Date.parse(arg('--tca-to')) : WINDOWS[windowName][1];
  const allowed = scoringAllowed(tcaFrom, tcaTo, Date.now());
  if (!allowed.ok) throw new Error(`not scored: ${allowed.reason}`);
  const draws = Number(arg('--draws', '10000')), seed = Number(arg('--seed', '1296'));
  const outPath = path.resolve(arg('--out') ?? path.join(OAE, 'results/ca-live-messages-076', `score-${windowName}.json`));
  const runs = runDirs.map(loadRun).sort((x, y) => x.T - y.T);
  const armsAvail = ARMS.filter((k) => runs.every((r) => r.arms[k]));
  const armsPartial = ARMS.filter((k) => !armsAvail.includes(k) && runs.some((r) => r.arms[k]));
  const inWin = (t) => t >= tcaFrom && t < tcaTo;

  const { messages, files } = readProviderMessages(ARCHIVE);
  const { events: prov, bad } = groupProviderEvents(messages);
  const pIdx = providerIndex(prov);
  const coverageEnd = messages.reduce((x, m) => (Number.isFinite(m.createdMs) ? Math.max(x, m.createdMs) : x), -Infinity);
  const fileDays = files.map((f) => Date.parse(`${f}T00:00:00Z`));
  const missingDays = fileDays.length ? Math.round((fileDays.at(-1) - fileDays[0]) / DAY_MS) + 1 - fileDays.length : 0;

  // Covered closest-approach time: union of the epochs' 3 days, inside the window and the archive.
  const spans = runs.map((r) => [Math.max(r.T, tcaFrom), Math.min(r.end, tcaTo, coverageEnd)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const s of spans) { if (merged.length && s[0] <= merged.at(-1)[1]) merged.at(-1)[1] = Math.max(merged.at(-1)[1], s[1]); else merged.push([...s]); }
  const dayLen = new Map();
  for (const [a, b] of merged) for (let d = Math.floor(a / DAY_MS); d * DAY_MS < b; d++) dayLen.set(d, (dayLen.get(d) ?? 0) + (Math.min(b, (d + 1) * DAY_MS) - Math.max(a, d * DAY_MS)) / DAY_MS);
  const covered = (t) => merged.some(([a, b]) => t > a && t <= b);
  const coveredDays = [...dayLen.values()].reduce((s, x) => s + x, 0);

  const excl = { provider: {}, providerByArm: Object.fromEntries(armsAvail.map((k) => [k, {}])), armEvents: Object.fromEntries(armsAvail.map((k) => [k, {}])), messages: { ...bad } };
  const covering = (t) => runs.filter((r) => t > r.T && t <= r.end);
  const rowFor = (r, k, E) => (r.arms[k].byPair.get(pairKey(E.a, E.b)) ?? []).find((e) => E.tcas.some((t) => Math.abs(t - e.t) <= MATCH_SEC * 1000));
  const passes = (row, oA, oB, rule) => meetsEmergency(row, isNearEarth(oA, oB), rule === 'distance' ? 'distance' : 'pc');

  // ---- provider events -------------------------------------------------------------------------------------
  const P = [];
  for (const E of prov) {
    if (!inWin(E.t) || !covered(E.t)) { inc(excl.provider, 'closest approach outside the screened window'); continue; }
    const cov = covering(E.t);
    const oA = cov[0].objects.get(E.a), oB = cov[0].objects.get(E.b);
    if (!oA || !oB) { inc(excl.provider, 'object not in the screened catalog'); continue; }
    const p = { E, oA, oB, near: isNearEarth(oA, oB), band: bandOf(oA, oB), type: typeOf(oA, oB), arms: {} };
    const rMiss = E.last ? cov.filter((r) => r.T <= E.last.createdMs).at(-1) : null;
    if (!E.last) inc(excl.provider, 'no message before closest approach (endpoint 3)');
    else if (!rMiss) inc(excl.provider, 'no screening epoch at or before the last message (endpoint 3)');
    for (const k of armsAvail) {
      const a = { reported: {}, firstReportT: {} };
      for (const rule of RULES) {
        // Endpoint 1 (Amendment 1, point 5): reported at one or more epochs before the closest approach.
        const first = cov.find((r) => { const row = rowFor(r, k, E); return row && passes(row, r.objects.get(E.a), r.objects.get(E.b), rule); });
        a.reported[rule] = Boolean(first);
        a.firstReportT[rule] = first ? first.T : null;
      }
      if (rMiss) {
        const m = (rMiss.arms[k].pairIdx.get(pairKey(E.a, E.b)) ?? []).filter((q) => Math.abs(q.t - E.t) <= 600000).sort((x, y) => Math.abs(x.t - E.t) - Math.abs(y.t - E.t))[0];
        if (m?.ok) a.err = m.missM - E.last.missM;
        else inc(excl.providerByArm[k], `pair not measured (endpoint 3): ${m ? m.reason : 'not requested at that epoch'}`);
      }
      p.arms[k] = a;
    }
    P.push(p);
  }

  // ---- extra warnings: arm events the provider never reports -----------------------------------------------
  const extras = {};
  for (const k of armsAvail) {
    extras[k] = {};
    for (const rule of RULES) {
      const qual = [];
      for (const r of runs) for (const e of r.arms[k].events) {
        if (!inWin(e.t)) continue;
        const oA = r.objects.get(e.a), oB = r.objects.get(e.b);
        if (!oA || !oB || !passes(e, oA, oB, rule)) continue;
        qual.push({ ...e, oA, oB });
      }
      const list = [];
      for (const c of clusterArmEvents(qual)) {
        if (c.some((e) => pIdx.match(e) >= 0)) continue;
        if (c[0].t > coverageEnd) { if (rule === PRIMARY_RULE) inc(excl.armEvents[k], 'closest approach after the provider archive ends'); continue; }
        list.push({ t: c[0].t, a: c[0].a, b: c[0].b, band: bandOf(c[0].oA, c[0].oB), type: typeOf(c[0].oA, c[0].oB) });
      }
      extras[k][rule] = list;
    }
  }

  // ---- point estimates -------------------------------------------------------------------------------------
  const endpointSet = (sub, ex, k, rule) => {
    const errs = sub.map((p) => p.arms[k]?.err).filter((x) => x !== undefined).map(Math.abs);
    const rep = sub.filter((p) => p.arms[k].reported[rule]).length;
    return {
      providerEvents: sub.length, reported: rep, recall: sub.length ? r4(rep / sub.length) : null,
      extraWarnings: ex.length, extraPerDay: coveredDays ? r4(ex.length / coveredDays) : null,
      missErrorN: errs.length, missErrorMedianM: r4(quantile(errs, 0.5)), missErrorWorst1in20M: r4(quantile(errs, 0.95)),
    };
  };
  const perArm = {};
  for (const k of armsAvail) {
    perArm[k] = { rules: {} };
    for (const rule of RULES) perArm[k].rules[rule] = { label: RULE_LABEL[rule], ...endpointSet(P, extras[k][rule], k, rule) };
    perArm[k].missErrorSignedMedianM = r4(quantile(P.map((p) => p.arms[k]?.err).filter((x) => x !== undefined), 0.5));
    // Lead time (secondary): first epoch reporting it against the provider's first message; quantized to a day.
    const leads = P.filter((p) => p.arms[k].firstReportT[PRIMARY_RULE] !== null).map((p) => ({ arm: (p.E.t - p.arms[k].firstReportT[PRIMARY_RULE]) / HOUR_MS, prov: (p.E.t - p.E.firstMs) / HOUR_MS }));
    perArm[k].leadTime = {
      note: 'one epoch a day: the arm\'s lead time is quantized to a day', reported: leads.length,
      armMedianHours: r4(quantile(leads.map((x) => x.arm), 0.5)), providerMedianHours: r4(quantile(leads.map((x) => x.prov), 0.5)),
      medianArmMinusProviderHours: r4(quantile(leads.map((x) => x.arm - x.prov), 0.5)),
      shareAtOrBeforeProviderFirstMessage: leads.length ? r4(leads.filter((x) => x.arm >= x.prov).length / leads.length) : null,
    };
    perArm[k].byBand = {};
    perArm[k].byType = {};
    for (const b of new Set([...P.map((p) => p.band), ...extras[k][PRIMARY_RULE].map((e) => e.band)])) perArm[k].byBand[b] = endpointSet(P.filter((p) => p.band === b), extras[k][PRIMARY_RULE].filter((e) => e.band === b), k, PRIMARY_RULE);
    for (const t of new Set([...P.map((p) => p.type), ...extras[k][PRIMARY_RULE].map((e) => e.type)])) perArm[k].byType[t] = endpointSet(P.filter((p) => p.type === t), extras[k][PRIMARY_RULE].filter((e) => e.type === t), k, PRIMARY_RULE);
  }

  // ---- cluster bootstrap and Holm --------------------------------------------------------------------------
  const units = [], objIdx = new Map(), dayIdx = new Map([...dayLen.keys()].map((d, i) => [d, i]));
  const oi = (id) => { if (!objIdx.has(id)) objIdx.set(id, objIdx.size); return objIdx.get(id); };
  const unit = (t, a, b) => { units.push({ day: dayIdx.get(Math.floor(t / DAY_MS)) ?? 0, objA: oi(a), objB: oi(b) }); return units.length - 1; };
  const pU = P.map((p) => unit(p.E.t, p.E.a, p.E.b));
  const exU = {};
  for (const k of armsAvail) { exU[k] = {}; for (const rule of RULES) exU[k][rule] = extras[k][rule].map((e) => unit(e.t, e.a, e.b)); }
  const lenArr = [...dayLen.values()];
  const statMeta = [];
  for (const [k, ref] of COMPARE) {
    const ok = armsAvail.includes(k) && armsAvail.includes(ref);
    for (const rule of RULES) {
      const primary = rule === PRIMARY_RULE;
      const id = (e) => `${e}: ${k} against ${ref}${primary ? '' : ' (probability, uncertainty not validated)'}`;
      const names = primary ? ['recall', 'extra warnings per day', 'miss-distance error median', 'miss-distance error worst 1 in 20'] : ['recall', 'extra warnings per day'];
      if (!ok) { names.forEach((n) => statMeta.push({ id: id(n), holm: primary && n !== 'miss-distance error worst 1 in 20', fn: null })); continue; }
      statMeta.push({ id: id('recall'), holm: primary, point: perArm[k].rules[rule].recall - perArm[ref].rules[rule].recall, fn: (w) => {
        let sw = 0, sd = 0;
        P.forEach((p, i) => { const wi = w[pU[i]]; sw += wi; sd += wi * ((p.arms[k].reported[rule] ? 1 : 0) - (p.arms[ref].reported[rule] ? 1 : 0)); });
        return sw > 0 ? sd / sw : null;
      } });
      statMeta.push({ id: id('extra warnings per day'), holm: primary, point: perArm[k].rules[rule].extraPerDay - perArm[ref].rules[rule].extraPerDay, fn: (w, dayC) => {
        let den = 0;
        for (let d = 0; d < lenArr.length; d++) den += dayC[d] * lenArr[d];
        if (!(den > 0)) return null;
        let s = 0;
        for (const u of exU[k][rule]) s += w[u];
        for (const u of exU[ref][rule]) s -= w[u];
        return s / den;
      } });
      if (!primary) continue;
      // Endpoint 3, paired on events both arms measured; Holm covers the difference in medians (point 8).
      const both = P.map((p, i) => [i, p]).filter(([, p]) => p.arms[k].err !== undefined && p.arms[ref].err !== undefined);
      const sortBy = (arm) => both.map(([i, p]) => [Math.abs(p.arms[arm].err), pU[i]]).sort((x, y) => x[0] - y[0]);
      const sk = sortBy(k), sr = sortBy(ref);
      const wq = (s, w, q) => weightedQuantileSorted(s.map((x) => x[0]), s.map((x) => w[x[1]]), q);
      for (const [n, q] of [['miss-distance error median', 0.5], ['miss-distance error worst 1 in 20', 0.95]]) {
        const pt = both.length ? quantile(both.map(([, p]) => Math.abs(p.arms[k].err)), q) - quantile(both.map(([, p]) => Math.abs(p.arms[ref].err)), q) : null;
        statMeta.push({ id: id(n), holm: q === 0.5, point: pt, pairedEvents: both.length, fn: both.length ? (w) => { const a = wq(sk, w, q), b = wq(sr, w, q); return a === null || b === null ? null : a - b; } : null });
      }
    }
  }
  const live = statMeta.filter((s) => s.fn);
  const boot = live.length && units.length ? clusterBootstrap({ units, nDays: Math.max(1, dayLen.size), nObjects: Math.max(1, objIdx.size), draws, seed, statFns: live.map((s) => s.fn) }) : { samples: [], skipped: [] };
  live.forEach((s, j) => { s.samples = boot.samples[j]; s.skipped = boot.skipped[j]; });
  const holmRes = holm(statMeta.filter((s) => s.holm).map((s) => ({ id: s.id, samples: s.samples ?? [] })));
  const nProvider = P.length;
  const insufficient = nProvider < 300;
  const comparisons = statMeta.map((s) => {
    const h = holmRes.find((x) => x.id === s.id);
    const b = s.samples?.length ? bootSummary(s.samples) : null;
    return { id: s.id, inHolmFamily: s.holm, point: r4(s.point ?? null), interval95: b ? [r4(b.lo), r4(b.hi)] : null, draws: b?.n ?? 0, skippedDraws: s.skipped ?? null,
      pairedEvents: s.pairedEvents, ...(h ? { holm: { p: h.p, level: h.holmLevel, rank: h.holmRank, interval: h.interval } } : {}),
      result: !s.fn ? 'arm not available' : !s.holm ? 'reported outside the Holm family' : insufficient ? 'INSUFFICIENT' : h?.confirmed ? 'CONFIRMED' : 'NOT CONFIRMED' };
  });

  // ---- TraCSS and SpaceX limits on our own screens (counts only, Amendment 1, point 10) ------------------------
  const BOX = { LEO1: [0.4, 44, 51], LEO2: [0.4, 25, 25], LEO3: [0.4, 12, 12], LEO4: [0.4, 2, 2], DEEP: [24.5, 24.5, 24.5] };
  const boxRegime = (hp) => (hp <= 500 ? 'LEO1' : hp <= 750 ? 'LEO2' : hp <= 1200 ? 'LEO3' : hp <= 2000 ? 'LEO4' : 'DEEP');
  const inBox = (rel, box) => rel && Math.abs(rel[0]) <= box[0] && Math.abs(rel[1]) <= box[1] && Math.abs(rel[2]) <= box[2];
  const runAt = new Map(runs.map((r) => [r.T, r]));
  const limits = {};
  for (const k of armsAvail) {
    const rows = [];
    for (const r of runs) for (const e of r.arms[k].events) if (inWin(e.t)) rows.push(e);
    const tr = { label: 'TraCSS screening volumes counted inside the 3-day 5 km screen: lower bounds (TraCSS volumes reach 44 to 51 km over 5 and 10 days)', total: 0, byVolume: {} };
    const sx = { label: 'SpaceX limits judged at the latest epoch at least 12 hours (maneuver) or 48 hours (operator alert) before closest approach', pc3e7OrBox: { all: 0, withStarlink: 0 }, pc1e6OrBox: { all: 0, withStarlink: 0 }, pc1e5At48h: { all: 0, withStarlink: 0 }, noEpochAt12h: 0, noEpochAt48h: 0, judgedWithoutProbability: 0 };
    for (const c of clusterArmEvents(rows)) {
      const hit = c.find((e) => { const o = runAt.get(e.T).objects; return inBox(e.rA, BOX[boxRegime(o.get(e.a)?.hp ?? 0)]) || inBox(e.rB, BOX[boxRegime(o.get(e.b)?.hp ?? 0)]); });
      if (hit) { tr.total++; inc(tr.byVolume, boxRegime(runAt.get(hit.T).objects.get(hit.a)?.hp ?? 0)); }
      const o0 = runAt.get(c[0].T).objects;
      const sl = o0.get(c[0].a)?.starlink || o0.get(c[0].b)?.starlink;
      const judge = (h) => c.filter((e) => e.t - e.T >= h * HOUR_MS).sort((x, y) => y.T - x.T)[0];
      const j12 = judge(12), j48 = judge(48);
      const box = (e) => inBox(e.rA, [0.1, 1.5, 1.5]) || inBox(e.rB, [0.1, 1.5, 1.5]);
      const add = (o) => { o.all++; if (sl) o.withStarlink++; };
      if (!j12) sx.noEpochAt12h++; else {
        if (j12.pc === null) sx.judgedWithoutProbability++;
        if ((j12.pc ?? 0) >= 3e-7 || box(j12)) add(sx.pc3e7OrBox);
        if ((j12.pc ?? 0) >= 1e-6 || box(j12)) add(sx.pc1e6OrBox);
      }
      if (!j48) sx.noEpochAt48h++; else if ((j48.pc ?? 0) >= 1e-5) add(sx.pc1e5At48h);
    }
    limits[k] = { tracss: tr, spaceX: sx };
  }

  // ---- output ---------------------------------------------------------------------------------------------
  const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
  const causality = runs.map((r) => ({ t0: r.meta.t0, violations: r.meta.causality?.violations ?? null }));
  const doc = {
    schema: 'ca-live-messages-076-score-2', generatedUtc: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    registration: 'experiments/ca-live-messages-076/PLAN.md (with Amendment 1)', cadence: CADENCE_NOTE,
    window: { name: arg('--tca-from') || arg('--tca-to') ? 'custom' : windowName, closestApproachFrom: iso(tcaFrom), closestApproachBefore: iso(tcaTo) },
    epochs: runs.map((r) => r.meta.t0), epochsNotAt0000Z: runs.filter((r) => r.T % DAY_MS !== 0).length,
    lookAheadDays: runs[0].meta.days, objectsPerEpoch: runs.map((r) => r.meta.objects), limitedSmoke: runs.some((r) => r.meta.limit),
    coveredDays: r4(coveredDays), providerArchive: { dailyFiles: files.length, firstDay: files[0], lastDay: files.at(-1), missingDays, lastMessageCreatedUtc: iso(coverageEnd) },
    arms: Object.fromEntries(ARMS.map((k) => [k, armsAvail.includes(k) ? { status: 'scored', uncertainty: runs[0].meta.arms[k].uncertainty, note: runs[0].meta.arms[k].note ?? null }
      : { status: armsPartial.includes(k) ? 'not screened at every epoch' : 'not available', reason: runs[0].meta.arms[k]?.reason ?? runs[0].meta.arms[k]?.status ?? null }])),
    rules: RULE_LABEL,
    providerEvents: { inWindow: nProvider, nearEarth: P.filter((p) => p.near).length, deepSpace: P.filter((p) => !p.near).length,
      nearEarthByPerigeeButLastMissOver1km: P.filter((p) => p.near && p.E.last && p.E.last.missM > 1000).length,
      lastMessageWithoutProbability: P.filter((p) => p.E.last && p.E.last.pc === null).length },
    exclusions: excl,
    endpoints: perArm,
    comparisons,
    verdict: insufficient ? 'INSUFFICIENT (fewer than 300 provider events)' : 'SEE COMPARISONS',
    limitsCountsOnly: limits,
    statistics: { draws, seed, bootstrap: 'days and objects resampled with replacement; an event weighs its day\'s count times both its objects\' counts', holm: 'step-down across the three primary endpoints (distance part; endpoint 3 as the difference in medians) and the two comparisons, 6 tests; a test is confirmed when its interval at its Holm level excludes no difference', days: dayLen.size, objects: objIdx.size },
    causality,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(doc, null, 2) + '\n');
  const lines = [
    `ca-live-messages-076 score (${doc.window.name} window): ${doc.epochs.length} epoch(s), ${doc.coveredDays} covered days, verdict ${doc.verdict}`,
    CADENCE_NOTE,
    `provider events in window ${nProvider}; arms scored ${armsAvail.join(',')}${ARMS.filter((k) => !armsAvail.includes(k)).length ? `; not available ${ARMS.filter((k) => !armsAvail.includes(k)).join(',')}` : ''}`,
    ...armsAvail.map((k) => { const d = perArm[k].rules.distance, p = perArm[k].rules.probability; return `  ${k}: recall ${d.recall} (probability, not validated: ${p.recall}), extra/day ${d.extraPerDay} (${p.extraPerDay}), miss error median ${d.missErrorMedianM} m, worst 1 in 20 ${d.missErrorWorst1in20M} m (n ${d.missErrorN})`; }),
    ...comparisons.filter((c) => c.inHolmFamily).map((c) => `  ${c.id}: ${c.point} [${c.interval95?.join(', ') ?? '-'}] ${c.result}`),
    `causality violations: ${causality.map((c) => JSON.stringify(c.violations)).join(' ')}`,
  ];
  fs.writeFileSync(outPath.replace(/\.json$/, '.txt'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

main();
