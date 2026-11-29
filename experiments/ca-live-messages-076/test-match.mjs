// Self-test of match-lib.mjs on synthetic events: the matching rule, the emergency criteria, provider message
// grouping, and the cluster bootstrap and Holm code.   node --test experiments/ca-live-messages-076/test-match.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  providerMs, groupProviderEvents, providerIndex, sameEvent, meetsEmergency, isNearEarth, clusterArmEvents,
  clusterBootstrap, bootSummary, holm, resampleCounts, rng, quantile, weightedQuantileSorted,
  pickNewest, cycleBefore, scoringAllowed, WINDOWS, CADENCE_NOTE, judgeEphemeris, auditOperatorCycle,
} from './match-lib.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const T = Date.parse('2026-12-01T00:00:00Z');
const msg = (id, a, b, tSec, createdSec, missM = 500, pc = 2e-4) => ({ id, a, b, t: T + tSec * 1000, createdMs: T + createdSec * 1000, missM, pc });

test('provider time text', () => {
  assert.equal(providerMs('2026-11-24 13:20:29.000000'), Date.parse('2026-11-24T13:20:29.000Z'));
  assert.equal(providerMs('2026-11-24T05:29:06.411000'), Date.parse('2026-11-24T05:29:06.411Z'));
  assert.ok(Number.isNaN(providerMs('')));
});

test('matching rule: same pair, closest approaches within 60 s, either order', () => {
  assert.ok(sameEvent({ a: 1, b: 2, t: T }, { a: 2, b: 1, t: T + 60000 }));
  assert.ok(!sameEvent({ a: 1, b: 2, t: T }, { a: 1, b: 2, t: T + 60001 }));
  assert.ok(!sameEvent({ a: 1, b: 2, t: T }, { a: 1, b: 3, t: T }));
});

test('provider messages group into events and the index matches any message time', () => {
  const m = [
    msg('m1', 10, 20, 0, -50000), msg('m2', 20, 10, 40, -30000, 300), msg('m3', 10, 20, 90, -1000, 250), // chained: 40 s, 50 s
    msg('m4', 10, 20, 400, -2000), // 310 s later: a second event
    msg('m2', 20, 10, 40, -30000, 300), // the same message in a later daily file
    msg('m5', 10, 20, 400, 500), // created after its closest approach: never the "last before"
  ];
  const { events, bad } = groupProviderEvents(m);
  assert.equal(bad.duplicateMessage, 1);
  assert.equal(events.length, 2);
  const e1 = events.find((e) => e.messages === 3);
  assert.equal(e1.firstMs, T - 50000 * 1000);
  assert.equal(e1.last.missM, 250);
  const e2 = events.find((e) => e.messages === 2);
  assert.equal(e2.last.createdMs, T - 2000 * 1000);
  const idx = providerIndex(events);
  assert.ok(idx.match({ a: 20, b: 10, t: T + 145 * 1000 }) >= 0); // within 60 s of m3 only
  assert.equal(idx.match({ a: 10, b: 20, t: T + 200 * 1000 }), -1); // 110 s from m3, 200 s from m4
});

test('Space-Track emergency criteria as PLAN.md states them', () => {
  const near = isNearEarth({ hp: 1999 }, { hp: 500 });
  assert.ok(near);
  assert.ok(!isNearEarth({ hp: 2000 }, { hp: 500 }));
  assert.ok(meetsEmergency({ missM: 1000, pc: 1e-4 }, true, 'pc'));
  assert.ok(!meetsEmergency({ missM: 1000.1, pc: 1e-2 }, true, 'pc'));
  assert.ok(!meetsEmergency({ missM: 10, pc: 9.9e-5 }, true, 'pc'));
  assert.ok(!meetsEmergency({ missM: 10, pc: null }, true, 'pc'));
  assert.ok(meetsEmergency({ missM: 10, pc: null }, true, 'distance'));
  assert.ok(meetsEmergency({ missM: 5000, pc: null }, false, 'pc'));
  assert.ok(!meetsEmergency({ missM: 5000.1, pc: 1 }, false, 'pc'));
});

test('arm events from several epochs cluster into distinct events', () => {
  const rows = [{ a: 1, b: 2, t: T }, { a: 1, b: 2, t: T + 50000 }, { a: 1, b: 2, t: T + 100000 }, { a: 1, b: 2, t: T + 200000 }, { a: 1, b: 3, t: T }];
  const c = clusterArmEvents(rows);
  assert.equal(c.length, 3);
  assert.equal(c.find((x) => x.length === 3).at(-1).t, T + 100000);
});

test('resampling, quantiles and the weighted median', () => {
  const r = rng(7);
  const c = resampleCounts(50, r);
  assert.equal(c.reduce((s, x) => s + x, 0), 50);
  assert.equal(quantile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(weightedQuantileSorted([1, 2, 3], [0, 1, 5], 0.5), 3);
  assert.equal(weightedQuantileSorted([1, 2, 3], [0, 0, 0], 0.5), null);
  assert.deepEqual([rng(1)(), rng(1)()], [rng(1)(), rng(1)()]);
});

test('cluster bootstrap: no difference stays unconfirmed, a clear difference is confirmed', () => {
  const units = Array.from({ length: 400 }, (_, i) => ({ day: i % 10, objA: i % 97, objB: (i * 7) % 89 + 97 }));
  const r = rng(11);
  const reportedA = units.map(() => r() < 0.9), reportedS = units.map(() => r() < 0.5);
  const diff = (ra, rs) => (w) => { let sw = 0, sd = 0; w.forEach((wi, i) => { sw += wi; sd += wi * (ra[i] - rs[i]); }); return sw > 0 ? sd / sw : null; };
  const { samples } = clusterBootstrap({ units, nDays: 10, nObjects: 186, draws: 2000, seed: 3, statFns: [diff(reportedA, reportedS), diff(reportedS, reportedS)] });
  const clear = bootSummary(samples[0]), none = bootSummary(samples[1]);
  assert.ok(clear.lo > 0.2 && clear.hi < 0.6, `interval ${clear.lo}..${clear.hi}`);
  assert.equal(none.p, 1);
  const again = clusterBootstrap({ units, nDays: 10, nObjects: 186, draws: 50, seed: 3, statFns: [diff(reportedA, reportedS)] });
  assert.deepEqual(again.samples[0], samples[0].slice(0, 50));
  const h = holm([{ id: 'clear', samples: samples[0] }, { id: 'none', samples: samples[1] }]);
  assert.equal(h.find((x) => x.id === 'clear').confirmed, true);
  assert.equal(h.find((x) => x.id === 'none').confirmed, false);
});

test("Holm's step-down across six tests", () => {
  const at = (n, below) => Array.from({ length: n }, (_, i) => (i < below ? -1 : 1)); // `below` of n draws at or under 0
  const tests = [
    { id: 'p0a', samples: at(1000, 0) }, { id: 'p0b', samples: at(1000, 0) },
    { id: 'p02', samples: at(1000, 10) }, // two-sided p = 0.02: rank 3, level 0.05/4 = 0.0125, not confirmed
    { id: 'p004', samples: at(1000, 2) }, // p = 0.004 sorts before it and is confirmed at 0.05/4
    { id: 'zero', samples: Array(1000).fill(0) }, { id: 'missing', samples: [] },
  ];
  const h = Object.fromEntries(holm(tests).map((x) => [x.id, x]));
  assert.equal(h.p0a.confirmed, true);
  assert.equal(h.p0b.confirmed, true);
  assert.equal(h.p004.holmRank, 3);
  assert.equal(h.p004.confirmed, true);
  assert.equal(h.p02.holmRank, 4);
  assert.equal(h.p02.holmLevel, 0.01667);
  assert.equal(h.p02.confirmed, false);
  assert.equal(h.zero.confirmed, false);
  assert.equal(h.missing.confirmed, false);
  assert.equal(h.missing.p, 1);
});

test('starting sets: newest public set created at or before T0 (Amendment 1, point 2)', () => {
  const t0 = Date.parse('2026-12-02T00:00:00Z');
  const rows = [
    { NORAD_CAT_ID: '5', CREATION_DATE: '2026-12-01T10:00:00', EPOCH: '2026-12-01T06:00:00' },
    { NORAD_CAT_ID: '5', CREATION_DATE: '2026-12-01T22:00:00', EPOCH: '2026-12-01T12:00:00' },
    { NORAD_CAT_ID: '5', CREATION_DATE: '2026-12-02T00:00:01', EPOCH: '2026-12-01T20:00:00' }, // created after T0
    { NORAD_CAT_ID: '7', CREATION_DATE: '2026-12-01T22:00:00', EPOCH: '2026-12-01T01:00:00' },
    { NORAD_CAT_ID: '7', CREATION_DATE: '2026-12-01T22:00:00', EPOCH: '2026-12-01T03:00:00' }, // tie: later epoch
    { NORAD_CAT_ID: '9', CREATION_DATE: '2026-12-01T23:00:00', EPOCH: '2026-12-02T06:00:00' }, // epoch after T0: kept
  ];
  const counts = { read: 0, createdAfterT0: 0 };
  const best = pickNewest(rows, t0, null, counts);
  assert.equal(best.get(5).r.EPOCH, '2026-12-01T12:00:00');
  assert.equal(best.get(7).r.EPOCH, '2026-12-01T03:00:00');
  assert.equal(best.get(9).r.EPOCH, '2026-12-02T06:00:00');
  assert.deepEqual(counts, { read: 6, createdAfterT0: 1 });
  assert.equal(pickNewest(rows, t0, new Set([7])).size, 1);
});

test('operator ephemeris cycle: the newest captured before T0', () => {
  const names = ['2026-12-01T08-57-57-986Z', '2026-12-01T16-57-57-984Z', '2026-12-02T00-57-57-985Z', 'notes'];
  assert.equal(cycleBefore(names, Date.parse('2026-12-02T00:00:00Z')).name, '2026-12-01T16-57-57-984Z');
  assert.equal(cycleBefore(names, Date.parse('2026-12-01T08:57:57.986Z')), null);
});

test('windows and the scoring guard (Amendment 1, point 12)', () => {
  const before = Date.parse('2026-12-10T00:00:00Z'), after = Date.parse('2026-12-22T00:00:00Z');
  assert.equal(scoringAllowed(...WINDOWS.development, before).ok, true);
  assert.equal(scoringAllowed(...WINDOWS.confirmatory, before).ok, false);
  assert.equal(scoringAllowed(-Infinity, Infinity, before).ok, false);
  assert.equal(scoringAllowed(...WINDOWS.confirmatory, after).ok, true);
  assert.equal(WINDOWS.confirmatory[1] - WINDOWS.confirmatory[0], 18 * 86400000);
  assert.match(CADENCE_NOTE, /one screening epoch a day at 00:00Z/);
});

test('operator ephemerides are judged by the operator\'s creation time, not the archive copy\'s time', () => {
  const t0 = Date.parse('2026-11-24T17:00:00Z');
  // Created before T0, copied into the archive after it (the first build's cycle): it existed at T0, so it passes.
  assert.deepEqual(judgeEphemeris({ createdUtc: '2026-11-24T13:19:52Z', retrievedUtc: '2026-11-24T17:30:06Z' }, t0), { ok: true, reason: null, copiedAfterT0: true });
  assert.equal(judgeEphemeris({ createdUtc: '2026-11-24T17:00:01Z', retrievedUtc: '2026-11-24T17:05:00Z' }, t0).reason, 'created by the operator after T0');
  assert.equal(judgeEphemeris({ retrievedUtc: '2026-11-24T16:00:00Z' }, t0).reason, 'no operator creation time');
  assert.equal(judgeEphemeris(null, t0).ok, false);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ca076-cycle-'));
  const put = (cycle, id, source) => {
    fs.mkdirSync(path.join(root, cycle), { recursive: true });
    fs.writeFileSync(path.join(root, cycle, `${id}.ocm`), 'x');
    if (source) fs.writeFileSync(path.join(root, cycle, `${id}.json.gz`), zlib.gzipSync(JSON.stringify({ source })));
  };
  const c = '2026-11-24T16-57-57-960Z';
  put(c, 1, { createdUtc: '2026-11-24T13:00:00Z', retrievedUtc: '2026-11-24T18:00:00Z' });
  put(c, 2, { createdUtc: '2026-11-24T17:10:00Z', retrievedUtc: '2026-11-24T17:20:00Z' });
  put(c, 3, null);
  put(c, 4, { createdUtc: '2026-11-24T12:00:00Z', retrievedUtc: '2026-11-24T16:59:00Z' });
  const a = auditOperatorCycle(root, c, [1, 2, 3, 4, 5], t0);
  assert.deepEqual([a.ephemerides, a.createdAfterT0, a.withoutCreationTime, a.copiesRetrievedAfterT0, [...a.failing].sort()], [4, 1, 1, 2, [2, 3]]);
  put('2026-11-24T17-10-00-000Z', 1, { createdUtc: '2026-11-24T13:00:00Z', retrievedUtc: '2026-11-24T17:11:00Z' });
  const late = auditOperatorCycle(root, '2026-11-24T17-10-00-000Z', [1], t0);
  assert.equal(late.startedBeforeT0, false);
  assert.equal(late.failing.size, 1);
  fs.rmSync(root, { recursive: true, force: true });
});
