#!/usr/bin/env node
// ca-live-messages-076 (stack #1296): score one or more screening epochs (screen-match.mjs run folders, pooled)
// against the archived Space-Track public conjunction messages (R1), as PLAN.md registers it.
// Output: one aggregates-only JSON (no message row, object identifier, message id or name) and a short text summary.
//
//   node score.mjs --runs <run1,run2,...> [--out results/ca-live-messages-076/score.json] [--draws 10000]
//     [--tca-from ISO] [--tca-to ISO] [--gate <ca-rollup-075 audit json> | --gate none] [--seed 1296]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DAY_MS, HOUR_MS, MATCH_SEC, readProviderMessages, groupProviderEvents, providerIndex, clusterArmEvents, isNearEarth,
  meetsEmergency, pairKey, quantile, clusterBootstrap, bootSummary, holm, weightedQuantileSorted,
} from './match-lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const OAE = path.resolve(path.dirname(SELF), '../..');
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const ARCHIVE = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const ARMS = ['S', 'X', 'A', 'O'];
const COMPARE = [['A', 'S'], ['O', 'S']];
const GATE_SIDE = { S: 'S', X: 'Xp', A: 'Op', O: 'O' }; // ca-rollup-075 amendment 6 arm letters
const r4 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? null : +x.toPrecision(4));
const inc = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };

// Orbit group of the registered realism check (ca-public-limits-076 alerts-eval.mjs regimeOf, Starlink apart).
const groupOf = (o) => (o.starlink ? 'SL' : o.hp < 600 ? 'SD' : o.hp < 750 ? 'S1' : o.hp < 2000 ? 'DO' : o.hp < 15000 ? 'GD' : o.hp < 30000 ? 'GN' : o.inc < 5 ? 'GE' : 'IG');
const bandOf = (oA, oB) => {
  const h = Math.max(oA.hp, oB.hp);
  return h < 600 ? 'higher perigee under 600 km' : h < 750 ? 'higher perigee 600 to 750 km' : h < 2000 ? 'higher perigee 750 to 2000 km'
    : h < 30000 ? 'higher perigee 2000 to 30000 km' : 'higher perigee 30000 km or more';
};
const typeOf = (oA, oB) => ['other-other', 'payload-other', 'payload-payload'][(oA.type === 'PAYLOAD') + (oB.type === 'PAYLOAD')];

function loadGate(spec) {
  if (spec === 'none') return { source: 'none', validated: () => false };
  const file = spec ?? path.join(OAE, 'results/ca-rollup-075/amendment6-alerts-3arm.json');
  const audit = JSON.parse(fs.readFileSync(file, 'utf8')).covarianceMethodology.heldOutAudit;
  const ok = new Set(audit.filter((r) => r.studentTStatus === 'CALIBRATED_STUDENT_T').map((r) => `${r.side}|${r.lead}|${r.regime}`));
  return {
    source: path.relative(OAE, file),
    validated: (arm, oA, oB, leadMs) => {
      const lead = leadMs <= 2 * DAY_MS ? 1 : 3;
      return ok.has(`${GATE_SIDE[arm]}|${lead}|${groupOf(oA)}`) && ok.has(`${GATE_SIDE[arm]}|${lead}|${groupOf(oB)}`);
    },
  };
}

function loadRun(dir) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  const objects = new Map(Object.entries(JSON.parse(fs.readFileSync(path.join(dir, 'objects.json'), 'utf8'))).map(([k, v]) => [Number(k), v]));
  const T = Date.parse(meta.t0);
  const arms = {};
  for (const k of ARMS) {
    if (meta.arms[k]?.status !== 'screened') continue;
    const ev = JSON.parse(fs.readFileSync(path.join(dir, `events-${meta.arms[k].sameAs ?? k}.json`), 'utf8')).events;
    const pairs = JSON.parse(fs.readFileSync(path.join(dir, `pairs-${k}.json`), 'utf8'));
    const pairIdx = new Map();
    for (const p of pairs) { const key = pairKey(p.a, p.b); if (!pairIdx.has(key)) pairIdx.set(key, []); pairIdx.get(key).push(p); }
    arms[k] = { events: ev.map((e) => ({ ...e, T })), pairIdx };
  }
  return { dir, meta, T, end: T + meta.days * DAY_MS, objects, arms };
}

function main() {
  const runDirs = (arg('--runs') ?? '').split(',').filter(Boolean).map((d) => path.resolve(d));
  if (!runDirs.length) throw new Error('--runs <dir,...> is required');
  const draws = Number(arg('--draws', '10000')), seed = Number(arg('--seed', '1296'));
  const outPath = path.resolve(arg('--out') ?? path.join(OAE, 'results/ca-live-messages-076/score.json'));
  const gate = loadGate(arg('--gate'));
  const runs = runDirs.map(loadRun).sort((x, y) => x.T - y.T);
  const tcaFrom = arg('--tca-from') ? Date.parse(arg('--tca-from')) : -Infinity, tcaTo = arg('--tca-to') ? Date.parse(arg('--tca-to')) : Infinity;
  const armsAvail = ARMS.filter((k) => runs.every((r) => r.arms[k]));
  const armsPartial = ARMS.filter((k) => !armsAvail.includes(k) && runs.some((r) => r.arms[k]));

  const { messages, files } = readProviderMessages(ARCHIVE);
  const { events: prov, bad } = groupProviderEvents(messages);
  const pIdx = providerIndex(prov);
  const coverageEnd = messages.reduce((x, m) => (Number.isFinite(m.createdMs) ? Math.max(x, m.createdMs) : x), -Infinity);
  const fileDays = files.map((f) => Date.parse(`${f}T00:00:00Z`));
  const missingDays = fileDays.length ? Math.round((fileDays.at(-1) - fileDays[0]) / DAY_MS) + 1 - fileDays.length : 0;

  // Covered closest-approach time: union of the epochs' look-ahead, inside the TCA window and the archive.
  const spans = runs.map((r) => [Math.max(r.T, tcaFrom), Math.min(r.end, tcaTo, coverageEnd)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const s of spans) { if (merged.length && s[0] <= merged.at(-1)[1]) merged.at(-1)[1] = Math.max(merged.at(-1)[1], s[1]); else merged.push([...s]); }
  const dayLen = new Map();
  for (const [a, b] of merged) for (let d = Math.floor(a / DAY_MS); d * DAY_MS < b; d++) dayLen.set(d, (dayLen.get(d) ?? 0) + (Math.min(b, (d + 1) * DAY_MS) - Math.max(a, d * DAY_MS)) / DAY_MS);
  const covered = (t) => merged.some(([a, b]) => t > a && t <= b);
  const coveredDays = [...dayLen.values()].reduce((s, x) => s + x, 0);

  const excl = { provider: {}, providerByArm: Object.fromEntries(armsAvail.map((k) => [k, {}])), armEvents: Object.fromEntries(armsAvail.map((k) => [k, {}])), messages: { ...bad } };
  const runCovering = (t) => runs.find((r) => t > r.T && t <= r.end);
  const rules = ['confirmatory', 'probability', 'distance'];

  // Does arm k report provider event E at run r, under rule? (an arm row of that epoch, same event, meeting the criteria)
  const rowFor = (r, k, E) => r.arms[k].events.find((e) => e.a === E.a && e.b === E.b && E.tcas.some((t) => Math.abs(t - e.t) <= MATCH_SEC * 1000));
  const passes = (k, row, oA, oB, T, rule) => {
    const near = isNearEarth(oA, oB);
    if (rule === 'distance') return meetsEmergency(row, near, 'distance');
    if (rule === 'probability') return meetsEmergency(row, near, 'pc');
    return meetsEmergency(row, near, near && gate.validated(k, oA, oB, row.t - T) ? 'pc' : 'distance');
  };

  // ---- provider events -------------------------------------------------------------------------------------
  const P = [];
  for (const E of prov) {
    if (!(E.t >= tcaFrom && E.t <= tcaTo) || !covered(E.t)) { inc(excl.provider, 'closest approach outside the screened window'); continue; }
    const r0 = runCovering(E.t);
    const oA = r0.objects.get(E.a), oB = r0.objects.get(E.b);
    if (!oA || !oB) { inc(excl.provider, 'object not in the screened catalog'); continue; }
    const rec = runs.filter((r) => r.T <= E.firstMs && E.t > r.T && E.t <= r.end);
    const p = { E, oA, oB, near: isNearEarth(oA, oB), band: bandOf(oA, oB), type: typeOf(oA, oB), rec: rec.length > 0, arms: {} };
    if (!p.rec) inc(excl.provider, 'no screening epoch at or before the first message (endpoint 1)');
    const rMiss = E.last ? runs.filter((r) => r.T <= E.last.createdMs && E.t > r.T && E.t <= r.end).at(-1) : null;
    if (!E.last) inc(excl.provider, 'no message before closest approach (endpoint 3)');
    else if (!rMiss) inc(excl.provider, 'no screening epoch at or before the last message (endpoint 3)');
    for (const k of armsAvail) {
      const a = { reported: {}, firstReportT: {} };
      for (const rule of rules) {
        a.reported[rule] = rec.some((r) => { const row = rowFor(r, k, E); return row && passes(k, row, r.objects.get(E.a), r.objects.get(E.b), r.T, rule); });
        const ever = runs.filter((r) => E.t > r.T && E.t <= r.end).find((r) => { const row = rowFor(r, k, E); return row && passes(k, row, r.objects.get(E.a), r.objects.get(E.b), r.T, rule); });
        a.firstReportT[rule] = ever ? ever.T : null;
      }
      if (p.rec) {
        const rows = rec.map((r) => rowFor(r, k, E)).filter(Boolean);
        a.probNotValidated = rows.some((row) => p.near && !gate.validated(k, oA, oB, row.t - row.T));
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

  // ---- arm events: extra warnings --------------------------------------------------------------------------
  const extras = {};
  for (const k of armsAvail) {
    extras[k] = {};
    for (const rule of rules) {
      const qual = [];
      for (const r of runs) for (const e of r.arms[k].events) {
        if (!(e.t >= tcaFrom && e.t <= tcaTo)) continue;
        const oA = r.objects.get(e.a), oB = r.objects.get(e.b);
        if (!oA || !oB || !passes(k, e, oA, oB, r.T, rule)) continue;
        qual.push({ ...e, oA, oB });
      }
      const list = [];
      for (const c of clusterArmEvents(qual)) {
        if (c.some((e) => pIdx.match(e) >= 0)) continue;
        if (c[0].t > coverageEnd) { if (rule === 'confirmatory') inc(excl.armEvents[k], 'closest approach after the provider archive ends'); continue; }
        list.push({ t: c[0].t, a: c[0].a, b: c[0].b, band: bandOf(c[0].oA, c[0].oB), type: typeOf(c[0].oA, c[0].oB) });
      }
      extras[k][rule] = list;
    }
  }

  // ---- point estimates -------------------------------------------------------------------------------------
  const Prec = P.filter((p) => p.rec);
  const endpointSet = (sub, exSel, k, rule) => {
    const rec = sub.filter((p) => p.rec);
    const errs = sub.map((p) => p.arms[k]?.err).filter((x) => x !== undefined).map(Math.abs);
    const ex = exSel(extras[k][rule]);
    return {
      providerEvents: rec.length, reported: rec.filter((p) => p.arms[k].reported[rule]).length,
      recall: rec.length ? r4(rec.filter((p) => p.arms[k].reported[rule]).length / rec.length) : null,
      extraWarnings: ex.length, extraPerDay: coveredDays ? r4(ex.length / coveredDays) : null,
      missErrorN: errs.length, missErrorMedianM: r4(quantile(errs, 0.5)), missErrorWorst1in20M: r4(quantile(errs, 0.95)),
    };
  };
  const perArm = {};
  for (const k of armsAvail) {
    perArm[k] = {};
    for (const rule of rules) perArm[k][rule] = endpointSet(P, (x) => x, k, rule);
    const nv = Prec.filter((p) => p.arms[k].probNotValidated).length;
    perArm[k].probability.label = 'probability counts; events in groups whose uncertainty is not validated are counted here and marked';
    perArm[k].probability.providerEventsUncertaintyNotValidated = nv;
    const signed = P.map((p) => p.arms[k]?.err).filter((x) => x !== undefined);
    perArm[k].confirmatory.missErrorSignedMedianM = r4(quantile(signed, 0.5));
    // Lead time of first report (any epoch before closest approach), against the provider's first message.
    const leads = P.filter((p) => p.arms[k].firstReportT.confirmatory !== null).map((p) => ({ arm: (p.E.t - p.arms[k].firstReportT.confirmatory) / HOUR_MS, prov: (p.E.t - p.E.firstMs) / HOUR_MS }));
    perArm[k].leadTime = {
      reported: leads.length, armMedianHours: r4(quantile(leads.map((x) => x.arm), 0.5)), providerMedianHours: r4(quantile(leads.map((x) => x.prov), 0.5)),
      medianArmMinusProviderHours: r4(quantile(leads.map((x) => x.arm - x.prov), 0.5)), shareEarlierThanProvider: leads.length ? r4(leads.filter((x) => x.arm > x.prov).length / leads.length) : null,
    };
    perArm[k].byBand = {};
    perArm[k].byType = {};
    for (const b of new Set([...P.map((p) => p.band), ...extras[k].confirmatory.map((e) => e.band)])) perArm[k].byBand[b] = endpointSet(P.filter((p) => p.band === b), (x) => x.filter((e) => e.band === b), k, 'confirmatory');
    for (const t of new Set([...P.map((p) => p.type), ...extras[k].confirmatory.map((e) => e.type)])) perArm[k].byType[t] = endpointSet(P.filter((p) => p.type === t), (x) => x.filter((e) => e.type === t), k, 'confirmatory');
  }

  // ---- cluster bootstrap and Holm --------------------------------------------------------------------------
  const units = [], objIdx = new Map(), dayIdx = new Map([...dayLen.keys()].map((d, i) => [d, i]));
  const oi = (id) => { if (!objIdx.has(id)) objIdx.set(id, objIdx.size); return objIdx.get(id); };
  const unit = (t, a, b) => { units.push({ day: dayIdx.get(Math.floor(t / DAY_MS)) ?? 0, objA: oi(a), objB: oi(b) }); return units.length - 1; };
  const pU = P.map((p) => unit(p.E.t, p.E.a, p.E.b));
  const exU = {};
  for (const k of armsAvail) { exU[k] = {}; for (const rule of rules) exU[k][rule] = extras[k][rule].map((e) => unit(e.t, e.a, e.b)); }
  const lenArr = [...dayLen.values()];
  const stats = [], statMeta = [];
  for (const [k, ref] of COMPARE) {
    for (const rule of ['confirmatory', 'distance']) {
      const ok = armsAvail.includes(k) && armsAvail.includes(ref);
      const id = (e) => `${e}: ${k} against ${ref}${rule === 'distance' ? ' (distance only)' : ''}`;
      if (!ok) { for (const e of ['recall', 'extra warnings per day', 'miss-distance error median'].slice(0, rule === 'distance' ? 2 : 3)) statMeta.push({ id: id(e), primary: rule === 'confirmatory', fn: null }); continue; }
      const ri = P.map((p, i) => [i, p]).filter(([, p]) => p.rec);
      statMeta.push({ id: id('recall'), primary: rule === 'confirmatory', point: perArm[k][rule].recall - perArm[ref][rule].recall, fn: (w) => {
        let sw = 0, sd = 0;
        for (const [i, p] of ri) { const wi = w[pU[i]]; sw += wi; sd += wi * ((p.arms[k].reported[rule] ? 1 : 0) - (p.arms[ref].reported[rule] ? 1 : 0)); }
        return sw > 0 ? sd / sw : null;
      } });
      statMeta.push({ id: id('extra warnings per day'), primary: rule === 'confirmatory', point: perArm[k][rule].extraPerDay - perArm[ref][rule].extraPerDay, fn: (w, dayC) => {
        let den = 0;
        for (let d = 0; d < lenArr.length; d++) den += dayC[d] * lenArr[d];
        if (!(den > 0)) return null;
        let s = 0;
        for (const u of exU[k][rule]) s += w[u];
        for (const u of exU[ref][rule]) s -= w[u];
        return s / den;
      } });
      if (rule !== 'confirmatory') continue;
      const both = P.map((p, i) => [i, p]).filter(([, p]) => p.arms[k].err !== undefined && p.arms[ref].err !== undefined);
      const sortBy = (arm) => both.map(([i, p]) => [Math.abs(p.arms[arm].err), pU[i]]).sort((x, y) => x[0] - y[0]);
      const sk = sortBy(k), sr = sortBy(ref);
      const pointBoth = quantile(both.map(([, p]) => Math.abs(p.arms[k].err)), 0.5) - quantile(both.map(([, p]) => Math.abs(p.arms[ref].err)), 0.5);
      const wq = (s, w) => weightedQuantileSorted(s.map((x) => x[0]), s.map((x) => w[x[1]]), 0.5);
      statMeta.push({ id: id('miss-distance error median'), primary: true, point: both.length ? pointBoth : null, pairedEvents: both.length, fn: both.length ? (w) => {
        const a = wq(sk, w), b = wq(sr, w);
        return a === null || b === null ? null : a - b;
      } : null });
    }
  }
  const live = statMeta.filter((s) => s.fn);
  const boot = live.length && units.length ? clusterBootstrap({ units, nDays: Math.max(1, dayLen.size), nObjects: Math.max(1, objIdx.size), draws, seed, statFns: live.map((s) => s.fn) }) : { samples: [], skipped: [] };
  live.forEach((s, j) => { s.samples = boot.samples[j]; s.skipped = boot.skipped[j]; });
  const primaries = statMeta.filter((s) => s.primary);
  const holmRes = holm(primaries.map((s) => ({ id: s.id, samples: s.samples ?? [] })));
  const nProvider = P.length;
  const verdict = nProvider < 300 ? 'INSUFFICIENT' : null;
  const comparisons = statMeta.map((s) => {
    const h = holmRes.find((x) => x.id === s.id);
    const b = s.samples?.length ? bootSummary(s.samples) : null;
    return { id: s.id, primary: s.primary, point: r4(s.point ?? null), interval95: b ? [r4(b.lo), r4(b.hi)] : null, draws: b?.n ?? 0, skippedDraws: s.skipped ?? null,
      pairedEvents: s.pairedEvents, ...(h ? { holm: { p: h.p, level: h.holmLevel, rank: h.holmRank, interval: h.interval } } : {}),
      result: s.fn ? (s.primary ? (verdict ?? (h?.confirmed ? 'CONFIRMED' : 'NOT CONFIRMED')) : 'secondary') : 'arm not available' };
  });

  // ---- TraCSS and SpaceX limits on our own screens (counts only) ---------------------------------------------
  const BOX = { LEO1: [0.4, 44, 51], LEO2: [0.4, 25, 25], LEO3: [0.4, 12, 12], LEO4: [0.4, 2, 2], DEEP: [24.5, 24.5, 24.5] };
  const boxRegime = (hp) => (hp <= 500 ? 'LEO1' : hp <= 750 ? 'LEO2' : hp <= 1200 ? 'LEO3' : hp <= 2000 ? 'LEO4' : 'DEEP');
  const inBox = (rel, box) => rel && Math.abs(rel[0]) <= box[0] && Math.abs(rel[1]) <= box[1] && Math.abs(rel[2]) <= box[2];
  const limits = {};
  for (const k of armsAvail) {
    const rows = [];
    for (const r of runs) for (const e of r.arms[k].events) if (e.t >= tcaFrom && e.t <= tcaTo) rows.push(e);
    const clusters = clusterArmEvents(rows);
    const tr = { label: 'TraCSS screening volumes inside our 3-day, 5 km screen: a lower bound for the LEO1 to LEO3 and deep volumes (TraCSS screens 5 days low, 10 days above)', total: 0, byVolume: {} };
    const sx = { label: 'SpaceX limits judged at the latest epoch 12 h (48 h for 1e-5) or more before closest approach', pc3e7OrBox: { all: 0, withStarlink: 0 }, pc1e6OrBox: { all: 0, withStarlink: 0 }, pc1e5At48h: { all: 0, withStarlink: 0 }, noEpochAt12h: 0, noEpochAt48h: 0, withoutProbability: 0 };
    for (const c of clusters) {
      const objsAt = (e) => runs.find((r) => r.T === e.T).objects;
      const hit = c.find((e) => { const o = objsAt(e); return inBox(e.rA, BOX[boxRegime(o.get(e.a)?.hp ?? 0)]) || inBox(e.rB, BOX[boxRegime(o.get(e.b)?.hp ?? 0)]); });
      if (hit) { tr.total++; inc(tr.byVolume, boxRegime(objsAt(hit).get(hit.a)?.hp ?? 0)); }
      const o0 = objsAt(c[0]);
      const sl = o0.get(c[0].a)?.starlink || o0.get(c[0].b)?.starlink;
      const judge = (h) => c.filter((e) => e.t - e.T >= h * HOUR_MS).sort((x, y) => y.T - x.T)[0];
      const j12 = judge(12), j48 = judge(48);
      const box = (e) => inBox(e.rA, [0.1, 1.5, 1.5]) || inBox(e.rB, [0.1, 1.5, 1.5]);
      const add = (o) => { o.all++; if (sl) o.withStarlink++; };
      if (!j12) sx.noEpochAt12h++; else {
        if (j12.pc === null) sx.withoutProbability++;
        if ((j12.pc ?? 0) >= 3e-7 || box(j12)) add(sx.pc3e7OrBox);
        if ((j12.pc ?? 0) >= 1e-6 || box(j12)) add(sx.pc1e6OrBox);
      }
      if (!j48) sx.noEpochAt48h++; else if ((j48.pc ?? 0) >= 1e-5) add(sx.pc1e5At48h);
    }
    limits[k] = { tracss: tr, spaceX: sx };
  }

  // ---- output ---------------------------------------------------------------------------------------------
  const causality = runs.map((r) => ({ t0: r.meta.t0, violations: r.meta.causality?.violations ?? null, buildInputsAudited: r.meta.causality?.buildInputsAudited?.creationDates ?? null }));
  const doc = {
    schema: 'ca-live-messages-076-score-1', generatedUtc: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    registration: 'experiments/ca-live-messages-076/PLAN.md',
    epochs: runs.map((r) => r.meta.t0), lookAheadDays: runs[0].meta.days, objectsPerEpoch: runs.map((r) => r.meta.objects), limitedSmoke: runs.some((r) => r.meta.limit),
    tcaWindow: [Number.isFinite(tcaFrom) ? new Date(tcaFrom).toISOString() : null, Number.isFinite(tcaTo) ? new Date(tcaTo).toISOString() : null],
    coveredDays: r4(coveredDays), providerArchive: { dailyFiles: files.length, firstDay: files[0], lastDay: files.at(-1), missingDays, lastMessageCreatedUtc: new Date(coverageEnd).toISOString() },
    arms: Object.fromEntries(ARMS.map((k) => [k, armsAvail.includes(k) ? { status: 'scored', uncertainty: runs[0].meta.arms[k].uncertainty, note: runs[0].meta.arms[k].note ?? null }
      : { status: armsPartial.includes(k) ? 'not screened at every epoch' : 'not available', reason: runs[0].meta.arms[k]?.reason ?? runs[0].meta.arms[k]?.status ?? null }])),
    realismGate: { source: gate.source, armLetters: GATE_SIDE, rule: 'near-Earth probability part applies only when both objects\' groups passed at the lead nearest the event (1 or 3 days); otherwise the distance part alone' },
    providerEvents: { inWindow: nProvider, scoreableForRecall: Prec.length, nearEarth: P.filter((p) => p.near).length, deepSpace: P.filter((p) => !p.near).length,
      nearEarthByPerigeeButLastMissOver1km: P.filter((p) => p.near && p.E.last && p.E.last.missM > 1000).length,
      lastMessageWithoutProbability: P.filter((p) => p.E.last && p.E.last.pc === null).length },
    exclusions: excl,
    endpoints: perArm,
    comparisons,
    verdict: verdict ?? 'SEE COMPARISONS',
    limitsCountsOnly: limits,
    statistics: { draws, seed, bootstrap: 'pigeonhole cluster bootstrap: days and objects resampled with replacement; an event weighs its day count times both objects\' counts', holm: 'step-down across the three primary endpoints and the two comparisons (6 tests); a test is confirmed when its interval at its Holm level excludes no difference', days: dayLen.size, objects: objIdx.size },
    causality,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(doc, null, 2) + '\n');
  const lines = [
    `ca-live-messages-076 score: ${doc.epochs.length} epoch(s), ${doc.coveredDays} covered days, verdict ${doc.verdict}`,
    `provider events in window ${nProvider} (scoreable for recall ${Prec.length}); arms scored ${armsAvail.join(',')}${ARMS.filter((k) => !armsAvail.includes(k)).length ? `; not available ${ARMS.filter((k) => !armsAvail.includes(k)).join(',')}` : ''}`,
    ...armsAvail.map((k) => { const c = perArm[k].confirmatory, d = perArm[k].distance; return `  ${k}: recall ${c.recall} (distance only ${d.recall}), extra/day ${c.extraPerDay} (distance only ${d.extraPerDay}), miss error median ${c.missErrorMedianM} m, worst 1 in 20 ${c.missErrorWorst1in20M} m (n ${c.missErrorN})`; }),
    ...comparisons.filter((c) => c.primary).map((c) => `  ${c.id}: ${c.point} [${c.interval95?.join(', ') ?? '-'}] ${c.result}`),
    `causality violations: ${causality.map((c) => JSON.stringify(c.violations)).join(' ')}`,
  ];
  fs.writeFileSync(outPath.replace(/\.json$/, '.txt'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

main();
