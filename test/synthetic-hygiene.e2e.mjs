// End-to-end verification of synthetic-orbit tool hygiene, cache keys, case preservation and no-drag fit keying (stack #538).
// Run: node test/synthetic-hygiene.e2e.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO, MODULES_ROOT, BINDINGS, usePackages } from '../experiments/headline-loop/lib/env.mjs';
import { cases as makeCases, termsOf, ORIGINAL_CASE_COUNT } from '../experiments/synthetic-orbits/cases.mjs';
import * as WAYS from '../experiments/synthetic-orbits/fits.mjs';
import {
  CLEAN_TREE_PATHS,
  assertCleanTree,
  TRUTH_CACHE_V,
  TRUTH_CODE_FILES,
  truthCodeHash,
  truthHashOf,
  truthCache,
  NO_DRAG_PRIOR,
  NO_SRP_PRIOR,
  settingsOf,
  fitSettingsHash,
  slotPcfFor,
  expectedApSettings,
  isScratchRow,
  rowsDirOf,
  checkRowCurrent,
  validateEphemerisStates,
} from '../experiments/synthetic-orbits/hygiene.mjs';
import { createExpectations } from '../experiments/synthetic-orbits/run.mjs';

const ORIG_965_SHA256 = '58568bdcd214971201798631764a067b8450f7d8abd49db44d0434253c2a8c7a';
const REF_COMMIT = '7ed7cf88';
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const caseHash = (c) => sha256(JSON.stringify(c)).slice(0, 16);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdn-synthetic-hygiene-e2e-'));
const passed = [];
const step = async (name, fn) => {
  await fn();
  passed.push(name);
  console.error(`ok   ${name}`);
};

try {
  // 1. Items 3 & 4: Clean-tree check across ALL imported directories + truthCodeHash sensitivity on a real git repo
  await step('clean-tree check covers all imported dirs and truthCodeHash reacts to every encoder/seed/binding change', async () => {
    const fakeRepo = path.join(tmp, 'repo');
    fs.mkdirSync(fakeRepo, { recursive: true });
    for (const rel of CLEAN_TREE_PATHS) {
      const dst = path.join(fakeRepo, rel);
      if (rel.endsWith('.json')) {
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.writeFileSync(dst, JSON.stringify({ name: rel }) + '\n');
      } else {
        fs.mkdirSync(dst, { recursive: true });
        fs.writeFileSync(path.join(dst, 'sentinel.mjs'), `export const p = ${JSON.stringify(rel)};\n`);
      }
    }
    for (const rel of TRUTH_CODE_FILES) {
      const dst = path.join(fakeRepo, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, fs.readFileSync(path.join(REPO, rel)));
    }
    const git = (...a) => execFileSync('git', ['-C', fakeRepo, ...a], { stdio: ['ignore', 'pipe', 'pipe'] });
    git('init', '-q');
    git('config', 'user.email', 'e2e@example.invalid');
    git('config', 'user.name', 'e2e');
    git('add', '.');
    git('commit', '-q', '-m', 'clean baseline');

    const clean = assertCleanTree(fakeRepo, false);
    assert.equal(clean.dirty, false);
    assert.ok(!clean.harness.endsWith('+scratch'));

    // Dirty an imported dir outside synthetic-orbits/ and headline-loop/
    for (const relDir of ['experiments/operator-theory/lib', 'experiments/xp-atmosphere-merit', 'harness']) {
      const f = path.join(fakeRepo, relDir, 'sentinel.mjs');
      const before = fs.readFileSync(f, 'utf8');
      fs.writeFileSync(f, before + '// dirty\n');
      assert.throws(() => assertCleanTree(fakeRepo, false), /refused/);
      const sc = assertCleanTree(fakeRepo, true);
      assert.equal(sc.dirty, true);
      assert.ok(sc.harness.endsWith('+scratch'));
      fs.writeFileSync(f, before);
    }

    // truthCodeHash reacts to each file in TRUTH_CODE_FILES and to installed binding versions
    const basePkgs = { flatbuffers: '25.12.19', 'spacedatastandards.org': '1.298.0' };
    const h0 = truthCodeHash(fakeRepo, basePkgs);
    for (const rel of TRUTH_CODE_FILES) {
      const p = path.join(fakeRepo, rel);
      const orig = fs.readFileSync(p);
      fs.writeFileSync(p, Buffer.concat([orig, Buffer.from('\n// probe\n')]));
      const h1 = truthCodeHash(fakeRepo, basePkgs);
      assert.notEqual(h1, h0, `truthCodeHash must change when ${rel} changes`);
      fs.writeFileSync(p, orig);
    }
    const hPkg = truthCodeHash(fakeRepo, { ...basePkgs, 'spacedatastandards.org': '1.299.0' });
    assert.notEqual(hPkg, h0, 'truthCodeHash must change when binding version changes');

    // truthHashOf changes when codeHash or span count changes
    const baseArgs = {
      codeHash: h0,
      start: { epoch: '2026-06-01T00:00:00.000Z', r: [7000, 0, 0], v: [0, 7.5, 0] },
      ffmBuild: { ffm: 'aaa', kernel: 'bbb', eop: 'ccc' },
      setting: 'L70S13',
      forces: { degree: 70, drag: true },
      integrator: { tolerance: 1e-13 },
      fixed: {},
      parameters: [{ kind: 'DRAG_AREA_OVER_MASS', value: 0.022 }],
      weather: [{ date: '2026-06-01', f107: 150 }],
      span: { from: '2026-06-01T00:00:00.000Z', stepS: 300, count: 2881 },
    };
    assert.notEqual(truthHashOf(baseArgs), truthHashOf({ ...baseArgs, codeHash: hPkg }));
    assert.notEqual(truthHashOf(baseArgs), truthHashOf({ ...baseArgs, span: { ...baseArgs.span, count: 1441 } }));
  });

  // 2. Items 5 & 6: truthCache never caches failed or truncated flights, rejects v1/error/short entries, and refreshes locks
  await step('truthCache refuses to cache failed/short flights, ignores v1/short files, and refreshes slow-flight locks', async () => {
    const truthDir = path.join(tmp, 'truth-cache');
    const cache = truthCache({ truthDir, lockRefreshMs: 40, lockStaleMs: 180, pollMs: 25 });
    const makeStates = (n) => Array.from({ length: n }, (_, k) => ({ r: [7000 + k, 1, 2], v: [0, 7.5, 0.1] }));

    // Failed flight is not cached
    let failCalls = 0;
    const rFail1 = await cache('failkey1', 5, async () => { failCalls += 1; return { error: 'reentry below 100 km', flightS: 0.1 }; });
    const rFail2 = await cache('failkey1', 5, async () => { failCalls += 1; return { error: 'reentry below 100 km', flightS: 0.1 }; });
    assert.equal(rFail1.cache, 'failed');
    assert.equal(rFail2.cache, 'failed');
    assert.equal(failCalls, 2);
    assert.equal(fs.existsSync(path.join(truthDir, 'failkey1.json')), false);
    assert.equal(fs.existsSync(path.join(truthDir, 'failkey1.bin')), false);

    // Truncated flight is not cached
    let shortCalls = 0;
    const rShort = await cache('shortkey1', 5, async () => { shortCalls += 1; return { states: makeStates(3), flightS: 0.1 }; });
    assert.equal(rShort.cache, 'failed');
    assert.equal(shortCalls, 1);
    assert.equal(fs.existsSync(path.join(truthDir, 'shortkey1.json')), false);

    // Pre-existing v1 or error or truncated .bin file is ignored and replaced by valid v2
    fs.writeFileSync(path.join(truthDir, 'legacykey.json'), JSON.stringify({ v: 1, count: 4, flownToDay: null, error: null }));
    fs.writeFileSync(path.join(truthDir, 'legacykey.bin'), Buffer.alloc(4 * 48));
    let legCalls = 0;
    const rLeg = await cache('legacykey', 4, async () => { legCalls += 1; return { states: makeStates(4), flightS: 0.2 }; });
    assert.equal(rLeg.cache, 'flown');
    assert.equal(legCalls, 1);
    const meta = JSON.parse(fs.readFileSync(path.join(truthDir, 'legacykey.json'), 'utf8'));
    assert.equal(meta.v, TRUTH_CACHE_V);
    const rLeg2 = await cache('legacykey', 4, async () => { legCalls += 1; return { states: makeStates(4) }; });
    assert.equal(rLeg2.cache, 'read');
    assert.equal(legCalls, 1);

    // Slow flight longer than lockStaleMs (420 ms > 180 ms) keeps lock fresh; second caller waits and does NOT re-fly
    let slowCalls = 0;
    const p1 = cache('slowkey1', 3, async () => {
      slowCalls += 1;
      await new Promise((r) => setTimeout(r, 420));
      return { states: makeStates(3), flightS: 0.4 };
    });
    await new Promise((r) => setTimeout(r, 60));
    const p2 = cache('slowkey1', 3, async () => {
      slowCalls += 1;
      return { states: makeStates(3), flightS: 0.4 };
    });
    const [res1, res2] = await Promise.all([p1, p2]);
    assert.equal(slowCalls, 1, 'lock mtime refresh must prevent a second flight while holder is alive');
    assert.equal(res1.cache, 'flown');
    assert.equal(res2.cache, 'waited');
    assert.equal(res2.states.length, 3);
  });

  // 3. Items 2, 7, 11, 13: no-drag held at 0, row currency keys, scratch isolation, short ephemeris rejection
  await step('no-drag holds drag at 0, row currency keys isolate stale/scratch/cost rows, short ephemeris rejected', async () => {
    usePackages();
    const A = await import(path.join(REPO, 'experiments/headline-loop/lib/arms.mjs'));
    const APL = await import(path.join(REPO, 'experiments/operator-theory/lib/ap.mjs'));
    const S = A.S;
    const list = makeCases(498).cases;
    const highCase = list.find((c) => c.hpKm >= 5000);
    const lowCase = list.find((c) => c.hpKm <= 500 && c.e <= 0.05);

    // Scratch directory isolation
    assert.equal(rowsDirOf('/tmp/x', false), '/tmp/x');
    assert.equal(rowsDirOf('/tmp/x', true), '/tmp/x/scratch');
    assert.equal(isScratchRow({ harness: 'abc+scratch' }), true);
    assert.equal(isScratchRow({ harness: 'abc', scratch: true }), true);
    assert.equal(isScratchRow({ harness: 'abc' }), false);

    // No-drag modes hold dragPrior at 0, distinct from legacy AP_VACUUM_TIDES
    const legacyNoDrag = settingsOf(S, A.PCF.AP_VACUUM_TIDES, false);
    assert.equal(legacyNoDrag.dragPrior, 'default');
    for (const [mode, c, rung, fit] of [
      ['full', highCase, null, 'arc72'],
      ['no-drag', lowCase, null, 'arc72'],
      ['no-drag-no-radiation', lowCase, null, 'arc72'],
      ['no-drag', lowCase, 'ap-d4-z20', 'arc72'],
      ['no-drag', lowCase, null, 'held-terms'],
    ]) {
      const exp = expectedApSettings({ S, A, APL, WAYS, c, version: '0.6.47', mode, rung, fit, terms: termsOf(c.am) });
      assert.deepEqual(exp.settings.dragPrior, NO_DRAG_PRIOR, `${mode}/${rung}/${fit} must hold drag at 0`);
      if (mode === 'no-drag-no-radiation') assert.deepEqual(exp.settings.srpPrior, NO_SRP_PRIOR);
      assert.notEqual(exp.settingsHash, fitSettingsHash(legacyNoDrag));
    }

    // checkRowCurrent enforces truth hash, fit settings hash, scratch isolation, --cost and scanDigest
    const exp = expectedApSettings({ S, A, APL, WAYS, c: highCase, version: '0.6.47', mode: 'full', fit: 'arc72', terms: termsOf(highCase.am) });
    const expectedTruth = { fullHash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', shortHashOf: (d) => `short_${d}`.padEnd(32, '0') };
    const goodRow = {
      wasmSha256: 'wasm1',
      harness: 'deadbeef',
      truth: { hash: expectedTruth.fullHash, requestedHash: expectedTruth.fullHash },
      ap: { settings: exp.settings, record: { file: 'r.fsdata', offset: 0, size: 10, sha256: 'x' } },
      xp: { record: { file: 'r.fsdata', offset: 14, size: 10, sha256: 'y' } },
      costUsPerState: { ap: 5.1, xp: 1.2, states: 2016 },
      scanDigest: 'scan1',
    };
    assert.equal(checkRowCurrent({ row: goodRow, wasmSha: 'wasm1', expectedTruth, expectedApSettingsHash: exp.settingsHash, requireCost: true, expectsXp: true, perigeeScan: true, scanDigest: 'scan1' }).ok, true);
    assert.equal(checkRowCurrent({ row: { ...goodRow, truth: { hash: 'oldhash' } }, wasmSha: 'wasm1', expectedTruth, expectedApSettingsHash: exp.settingsHash }).reason, 'stale-truth');
    assert.equal(checkRowCurrent({ row: { ...goodRow, ap: { ...goodRow.ap, settings: legacyNoDrag } }, wasmSha: 'wasm1', expectedTruth, expectedApSettingsHash: exp.settingsHash }).reason, 'stale-fit-settings');
    assert.equal(checkRowCurrent({ row: { ...goodRow, harness: 'deadbeef+scratch' }, wasmSha: 'wasm1', expectedTruth, expectedApSettingsHash: exp.settingsHash, scratch: false }).reason, 'scratch-row');
    assert.equal(checkRowCurrent({ row: { ...goodRow, costUsPerState: undefined }, wasmSha: 'wasm1', expectedTruth, expectedApSettingsHash: exp.settingsHash, requireCost: true, expectsXp: true }).reason, 'missing-cost');
    assert.equal(checkRowCurrent({ row: { ...goodRow, scanDigest: 'oldscan' }, wasmSha: 'wasm1', expectedTruth, expectedApSettingsHash: exp.settingsHash, perigeeScan: true, scanDigest: 'scan1' }).reason, 'other-scan-definition');

    // Item 11: validateEphemerisStates rejects short prefix and non-finite coordinates
    const okStates = [{ r: [7000, 0, 0], v: [0, 7.5, 0] }, { r: [7001, 1, 0], v: [0, 7.5, 0] }];
    assert.equal(validateEphemerisStates(okStates, 2).length, 2);
    assert.throws(() => validateEphemerisStates(okStates.slice(0, 1), 2), /1 of 2 states/);
    assert.throws(() => validateEphemerisStates([okStates[0], { r: [NaN, 0, 0], v: [0, 7.5, 0] }], 2), /non-finite/);
  });

  // 4. Items 9 & 10: original 965 cases byte-for-byte unchanged, appended true-repeat & shadow-entry cases verified
  await step('original 965 cases preserved byte-for-byte; appended true-repeat & shadow-entry cases satisfy geometry', async () => {
    const all = makeCases(498).cases;
    assert.equal(ORIGINAL_CASE_COUNT, 965);
    assert.equal(all.length, 984);
    const origSha = sha256(JSON.stringify(all.slice(0, ORIGINAL_CASE_COUNT)));
    assert.equal(origSha, ORIG_965_SHA256, 'original 965 cases must remain identical to pre-#538');

    // Distinct operational GPS case appended without mutating edge-gps-like
    const gpsLegacy = all.find((c) => c.id === 'edge-gps-like');
    const res2to1 = all.find((c) => c.id === 'edge-res-2to1-exact');
    const gpsOp = all.find((c) => c.id === 'edge-gps-operational');
    assert.ok(gpsLegacy && res2to1 && gpsOp);
    assert.equal(gpsLegacy.n, res2to1.n);
    assert.notEqual(gpsOp.n, res2to1.n);
    assert.notEqual(gpsOp.e, res2to1.e);

    // Placed MEO shadow-entry stays in full Sun during -72..0 h and enters shadow cone during 0..120 h
    const RAD = Math.PI / 180, RE = 6378.137, J2 = 1.08262668e-3, MU = 398600.4418;
    const sunDir = (utcMs) => {
      const d = (utcMs - Date.UTC(2000, 0, 1, 12, 0, 0)) / 86400000;
      const g = (357.529 + 0.98560028 * d) * RAD, q = (280.459 + 0.98564736 * d) * RAD;
      const L = q + (1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, eps = 23.439 * RAD;
      return [Math.cos(L), Math.cos(eps) * Math.sin(L), Math.sin(eps) * Math.sin(L)];
    };
    const placed = all.find((c) => c.id === 'edge-meo-shadow-entry-placed');
    const a = (placed.hpKm + RE) / (1 - placed.e);
    const betaCrit = Math.asin(RE / a) / RAD;
    const t0 = Date.parse(`${placed.cutoff}T00:00:00Z`);
    const nRad = Math.sqrt(MU / (a * a * a));
    const nodeDot = -1.5 * J2 * nRad * (RE / a) ** 2 * Math.cos(placed.i * RAD) * 86400 / RAD;
    const absBetaAt = (h) => {
      const raan = (placed.raan + nodeDot * (h / 24)) * RAD, inc = placed.i * RAD;
      const hvec = [Math.sin(inc) * Math.sin(raan), -Math.sin(inc) * Math.cos(raan), Math.cos(inc)];
      const s = sunDir(t0 + h * 3600000);
      return Math.abs(Math.asin(hvec[0] * s[0] + hvec[1] * s[1] + hvec[2] * s[2]) / RAD);
    };
    assert.ok(absBetaAt(-72) > betaCrit && absBetaAt(0) > betaCrit, 'must be in full Sun during 72 h fit');
    assert.ok(absBetaAt(48) < betaCrit && absBetaAt(120) < betaCrit, 'must enter shadow cone during 0..120 h forecast');
  });

  // 5. Subprocess E2E: run.mjs --report against a temp store filters stale truth, stale fit settings and scratch rows
  const hasRefModules = (() => {
    try {
      execFileSync('git', ['-C', MODULES_ROOT, 'rev-parse', '--verify', `${REF_COMMIT}^{commit}`], { stdio: 'ignore' });
      return true;
    } catch { return false; }
  })();
  await step('run.mjs --report subprocess excludes stale truth, legacy AP_VACUUM_TIDES and scratch rows', async () => {
    if (!hasRefModules) {
      console.error('skip run.mjs --report subprocess (reference modules commit 7ed7cf88 not available in SDN_MODULES_ROOT)');
      return;
    }
    usePackages();
    const A = await import(path.join(REPO, 'experiments/headline-loop/lib/arms.mjs'));
    const APL = await import(path.join(REPO, 'experiments/operator-theory/lib/ap.mjs'));
    const wasmBytes = execFileSync('git', ['-C', MODULES_ROOT, 'show', `${REF_COMMIT}:propagator/sdn-ap/dist/isomorphic/module.wasm`], { maxBuffer: 1 << 26 });
    const wasmSha = sha256(wasmBytes);
    const store = path.join(tmp, 'store');
    const refDir = path.join(store, 'synthetic', 'reference');
    const wasmDir = path.join(store, 'synthetic', wasmSha.slice(0, 12));
    const scratchDir = path.join(wasmDir, 'scratch');
    fs.mkdirSync(refDir, { recursive: true });
    fs.mkdirSync(scratchDir, { recursive: true });
    const refFile = path.join(refDir, `${wasmSha.slice(0, 16)}.wasm`);
    fs.writeFileSync(refFile, wasmBytes);

    // Pick 4 non-drag cases in the guard set so we exercise both truth hash and no-drag held-at-0 fit settings
    const all = makeCases(498).cases;
    const highCases = all.filter((c) => c.hpKm >= 5000 && c.kind === 'edge').slice(0, 4);
    assert.equal(highCases.length, 4);

    const codeHash = truthCodeHash(REPO, BINDINGS.installed);
    const exp = createExpectations({
      A, version: '0.6.26', mode: 'full', rung: null, truthStartH: 72, refFile, codeHash,
    });
    const legacySettings = settingsOf(A.S, A.PCF.AP_VACUUM_TIDES, false);
    const makeRow = async (c, { staleTruth = false, legacyFit = false, scratchRow = false } = {}) => {
      const tr = await exp.truthFor(c);
      const apSet = expectedApSettings({ S: A.S, A, APL, WAYS, c, version: '0.6.26', mode: 'full', fit: 'arc72', terms: termsOf(c.am) });
      return {
        id: c.id,
        kind: c.kind,
        name: c.name ?? null,
        am: c.am,
        caseHash: caseHash(c),
        version: '0.6.26',
        wasmSha256: wasmSha,
        harness: scratchRow ? 'deadbeef+scratch' : 'deadbeef',
        ...(scratchRow ? { scratch: true } : {}),
        elements: { n: c.n, e: c.e, i: c.i, raan: c.raan, argp: c.argp, ma: c.ma, hpKm: c.hpKm, haKm: c.haKm, cutoff: c.cutoff },
        truth: {
          setting: 'Ffull',
          tolerance: 1e-10,
          hash: staleTruth ? '00000000000000000000000000000000' : tr.fullHash,
          requestedHash: staleTruth ? '00000000000000000000000000000000' : tr.fullHash,
          codeHash,
        },
        ap: {
          pcf: 'test',
          settings: legacyFit ? legacySettings : apSet.settings,
          settingsHash: legacyFit ? fitSettingsHash(legacySettings) : apSet.settingsHash,
          fitRmsM: 1.0,
          bterm: 0,
          maxDistance: { maxM: 12.3, atH: 60, firstOver100mH: null, spanH: 120, pass: true },
          days: { 1: 2, 2: 4, 3: 6, 4: 8, 5: 10 },
        },
        wallS: 1.0,
      };
    };

    const rows = [
      await makeRow(highCases[0]),
      await makeRow(highCases[1], { staleTruth: true }),
      await makeRow(highCases[2], { legacyFit: true }),
      await makeRow(highCases[3], { scratchRow: true }),
    ];
    await exp.close();
    fs.writeFileSync(path.join(wasmDir, 'rows.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    // Also place one isolated scratch row in scratch/rows.jsonl
    fs.writeFileSync(path.join(scratchDir, 'rows.jsonl'), JSON.stringify(rows[3]) + '\n');

    const outClean = path.join(tmp, 'out-clean');
    execFileSync(process.execPath, [
      path.join(REPO, 'experiments/synthetic-orbits/run.mjs'),
      '--report',
      '--modules-commit', REF_COMMIT,
      '--modules-root', MODULES_ROOT,
      '--guard',
      '--out', outClean,
    ], { env: { ...process.env, HEADLINE_LOOP_STORE: store }, stdio: ['ignore', 'pipe', 'pipe'] });

    const cleanJsonFile = fs.readdirSync(outClean).find((f) => f.endsWith('.json'));
    assert.ok(cleanJsonFile, 'clean report must produce JSON');
    const cleanDoc = JSON.parse(fs.readFileSync(path.join(outClean, cleanJsonFile), 'utf8'));
    assert.equal(cleanDoc.excludedRows.total, 3);
    assert.equal(cleanDoc.excludedRows.byReason['stale-truth'], 1);
    assert.equal(cleanDoc.excludedRows.byReason['stale-fit-settings'], 1);
    assert.equal(cleanDoc.excludedRows.byReason['scratch-row'], 1);
    const flownIds = cleanDoc.cases.filter((x) => x.flown).map((x) => x.id);
    assert.deepEqual(flownIds, [highCases[0].id]);

    // --scratch report reads only scratch/rows.jsonl
    const outScratch = path.join(tmp, 'out-scratch');
    execFileSync(process.execPath, [
      path.join(REPO, 'experiments/synthetic-orbits/run.mjs'),
      '--report',
      '--scratch',
      '--modules-commit', REF_COMMIT,
      '--modules-root', MODULES_ROOT,
      '--guard',
      '--out', outScratch,
    ], { env: { ...process.env, HEADLINE_LOOP_STORE: store }, stdio: ['ignore', 'pipe', 'pipe'] });

    const scratchJsonFile = fs.readdirSync(outScratch).find((f) => f.endsWith('.json'));
    const scratchDoc = JSON.parse(fs.readFileSync(path.join(outScratch, scratchJsonFile), 'utf8'));
    assert.equal(scratchDoc.scratch, true);
    const scratchFlownIds = scratchDoc.cases.filter((x) => x.flown).map((x) => x.id);
    assert.deepEqual(scratchFlownIds, [highCases[3].id]);
  });

  console.log(`SYNTHETIC HYGIENE E2E: PASS (${passed.length} checks)`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
