// End-to-end verification for #1428 (Stage 1 thermosphere model ranking: density + strong-drag orbits).
// Checks: license tests, zero home paths, zero raw GP/TLE/VCM rows or licensed code/coefficients,
// manifest SHA-256 hashes, summary invariants, and optional exact recomputation from local private bench data.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EXP = path.join(ROOT, 'experiments/thermosphere-ranking-1428');
const RES = path.join(ROOT, 'results/thermosphere-ranking-1428');
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

execFileSync(process.execPath, ['--test', path.join(ROOT, 'test/site-licences.test.mjs')], { stdio: 'inherit' });

// Guard against accidentally committing home paths, raw TLE/VCM rows, or licensed model code/tables.
const HOME_RE = /\/(?:Users|home)\/(?!runner\/|user\/|username\/|you\/|me\/|name\/|example\/|shared\/|Shared\/)[A-Za-z0-9._-]+\//;
for (const dir of [EXP, RES]) {
  for (const file of fs.readdirSync(dir)) {
    const full = path.join(dir, file);
    if (!fs.statSync(full).isFile()) continue;
    const text = fs.readFileSync(full, 'utf8');
    assert.ok(!HOME_RE.test(text), `${file} contains a personal home path`);
    assert.ok(!/^[12] \d{5}[U ] \d{5}/m.test(text), `${file} contains raw TLE lines`);
    assert.ok(!/^<>SATELLITE NUMBER:/m.test(text), `${file} contains raw VCM text`);
    assert.ok(!/DTM_2020_F(?:107_Kp|30_ap60)|dtm2020_coefficients\.h/i.test(text), `${file} references restricted DTM table payload`);
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(RES, 'manifest.json'), 'utf8'));
for (const [name, expected] of Object.entries(manifest.scripts)) {
  assert.equal(sha256(path.join(EXP, name)), expected, `script hash mismatch: ${name}`);
}
for (const [name, expected] of Object.entries(manifest.outputs)) {
  assert.equal(sha256(path.join(RES, name)), expected, `output hash mismatch: ${name}`);
}

const readme = fs.readFileSync(path.join(RES, 'README.md'), 'utf8');
assert.match(readme, /#1428/);
assert.match(readme, /DTM2020/);
assert.match(readme, /NRLMSIS 2\.1/);
assert.match(readme, /JB2008/);
assert.match(readme, /NRLMSISE-00/);
assert.match(readme, /effectiveBlocks|effective sample/i);

const summary = JSON.parse(fs.readFileSync(path.join(RES, 'stage1-summary.json'), 'utf8'));
assert.equal(summary.issue, 'DigitalArsenal/spacedatanetwork-stack#1428');
assert.equal(summary.parentIssue, 'DigitalArsenal/spacedatanetwork-stack#1423');

// Density checks: 4 satellites x 6 models + pooled slices
const sats = ['Swarm A', 'Swarm B', 'Swarm C', 'GRACE-FO 1'];
const models = ['NRLMSISE-00', 'NRLMSIS 2.0', 'NRLMSIS 2.1', 'DTM2020 operational', 'DTM2020 research', 'JB2008'];
for (const sat of sats) {
  for (const m of models) {
    assert.ok(summary.density.observed[sat][m]?.all?.n > 100000, `missing observed density for ${sat} / ${m}`);
  }
}
assert.ok(summary.density.pooledSlices['DTM2020 operational']?.alt_lt_440km?.n > 500000);
assert.ok(summary.density.forecastPairedVsNrlmsise00Frozen.frozen['DTM2020 operational']['days 1-1'].block8d.effectiveBlocks >= 30);

// Orbit checks: 2026 Group P (first + second pass) and 2025 Group T
const inv = summary.orbits.inventory;
assert.equal(inv['dtm2020-P'].okRows, 510);
assert.equal(inv['dtm2020-P-kp'].okRows, 1227);
assert.equal(inv['dtm2020-P-kp'].passes.first, 510);
assert.equal(inv['dtm2020-P-kp'].passes.second, 717);
assert.equal(inv['msis-aphold-P'].okRows, 510);
assert.equal(inv['msis-aphold3-P'].okRows, 510);
assert.equal(inv['msis-aphold3-T'].okRows, 944);
assert.equal(inv['dtm2020-T'].okRows, 944);
assert.equal(inv['dtm2020-T-daily'].okRows, 944);

for (const key of ['dtm2020-P_vs_stored_P_first', 'dtm2020-P-kp_all_vs_stored_P_all', 'dtm2020-T_vs_stored_T', 'dtm2020-T-daily_vs_stored_T', 'dtm2020-T_vs_msis-aphold3-T']) {
  assert.ok(summary.orbits.comparisons[key], `missing comparison ${key}`);
}
const tComp = summary.orbits.comparisons['dtm2020-T_vs_stored_T'];
assert.equal(tComp.byArc['24'].all.pairs, 944);
assert.equal(tComp.byArc['24'].all.days.day1.block.blockDays, 8);
assert.ok(tComp.byArc['24'].all.days.day1.block.effectiveBlocks >= 30);
assert.ok(tComp.byArc['24'].all.days.day5.block.effectiveBlocks >= 30);

const benchDir = process.env.DENSITY_BENCH_DIR || '';
const storeDir = process.env.HEADLINE_LOOP_STORE || '/opt/data/sdn-archive/headline-loop/f0b8352a43f3';
if (benchDir && fs.existsSync(path.join(benchDir, 'results.json')) && fs.existsSync(storeDir)) {
  const tmpOut = path.join(os.tmpdir(), `stage1-check-${process.pid}.json`);
  try {
    execFileSync('python3', ['-I', path.join(EXP, 'aggregate.py'), '--bench-dir', benchDir, '--store', storeDir, '--out', tmpOut], { stdio: 'inherit' });
    assert.equal(sha256(tmpOut), manifest.outputs['stage1-summary.json'], 'recomputed stage1-summary.json differs from manifest');
    console.log('thermosphere-ranking-1428: local private bench recomputation PASSED');
  } finally {
    fs.rmSync(tmpOut, { force: true });
  }
} else {
  console.log('thermosphere-ranking-1428: SKIP local private bench recomputation (DENSITY_BENCH_DIR or store absent)');
}
console.log('thermosphere-ranking-1428: CHECK PASSED');
