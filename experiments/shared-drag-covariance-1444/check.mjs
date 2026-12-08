// End-to-end verification for #1444 (Condition-dependent shared-drag covariance realism).
// Checks: license tests, zero home paths, zero raw GP/TLE/VCM rows, manifest SHA-256 hashes,
// summary invariants, and deterministic local private-bench recomputation parity.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EXP = path.join(ROOT, 'experiments/shared-drag-covariance-1444');
const RES = path.join(ROOT, 'results/shared-drag-covariance-1444');
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

execFileSync(process.execPath, ['--test', path.join(ROOT, 'test/site-licences.test.mjs')], { stdio: 'inherit' });

const HOME_RE = /\/(?:Users|home)\/(?!runner\/|user\/|username\/|you\/|me\/|name\/|example\/|shared\/|Shared\/)[A-Za-z0-9._-]+\//;
for (const dir of [EXP, RES]) {
  for (const file of fs.readdirSync(dir)) {
    const full = path.join(dir, file);
    if (!fs.statSync(full).isFile()) continue;
    const text = fs.readFileSync(full, 'utf8');
    assert.ok(!HOME_RE.test(text), `${file} contains a personal home path`);
    assert.ok(!/^[12] \d{5}[U ] \d{5}/m.test(text), `${file} contains raw TLE lines`);
    assert.ok(!/^<>SATELLITE NUMBER:/m.test(text), `${file} contains raw VCM text`);
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(RES, 'manifest.json'), 'utf8'));
for (const [name, expected] of Object.entries(manifest.scripts)) {
  assert.equal(sha256(path.join(EXP, name)), expected, `script hash mismatch: ${name}`);
}
for (const [name, expected] of Object.entries(manifest.outputs)) {
  assert.equal(sha256(path.join(RES, name)), expected, `output hash mismatch: ${name}`);
}

const mixManifest = JSON.parse(fs.readFileSync(path.join(RES, 'mixture-manifest.json'), 'utf8'));
for (const [name, expected] of Object.entries(mixManifest.scripts)) {
  assert.equal(sha256(path.join(EXP, name)), expected, `mixture script hash mismatch: ${name}`);
}
for (const [name, expected] of Object.entries(mixManifest.outputs)) {
  assert.equal(sha256(path.join(RES, name)), expected, `mixture output hash mismatch: ${name}`);
}

const facManifest = JSON.parse(fs.readFileSync(path.join(RES, 'factorized-manifest.json'), 'utf8'));
for (const [name, expected] of Object.entries(facManifest.scripts)) {
  assert.equal(sha256(path.join(EXP, name)), expected, `factorized script hash mismatch: ${name}`);
}
for (const [name, expected] of Object.entries(facManifest.outputs)) {
  assert.equal(sha256(path.join(RES, name)), expected, `factorized output hash mismatch: ${name}`);
}

const readme = fs.readFileSync(path.join(RES, 'README.md'), 'utf8');
assert.match(readme, /#1444/);
assert.match(readme, /FAIL/);
assert.match(readme, /Space-Track\.org/);
assert.match(readme, /GFZ/);

const mixReadme = fs.readFileSync(path.join(RES, 'MIXTURE-README.md'), 'utf8');
assert.match(mixReadme, /#1444/);
assert.match(mixReadme, /M2_student_t_shared/);
assert.match(mixReadme, /Space-Track\.org/);
assert.match(mixReadme, /GFZ/);

const facReadme = fs.readFileSync(path.join(RES, 'FACTORIZED-README.md'), 'utf8');
assert.match(facReadme, /#1444/);
assert.match(facReadme, /M4_factorized_t_shared/);
assert.match(facReadme, /M5_factorized_gmm_cond/);
assert.match(facReadme, /Space-Track\.org/);
assert.match(facReadme, /GFZ/);

const summary = JSON.parse(fs.readFileSync(path.join(RES, 'summary.json'), 'utf8'));
assert.equal(summary.issue, 'DigitalArsenal/spacedatanetwork-stack#1444');
assert.equal(summary.parentIssue, 'DigitalArsenal/spacedatanetwork-stack#1423');

const variants = [
  'V0_fixed',
  'V1_geomag_regime',
  'V2_geomag_kernel',
  'V3_debris_kernel',
  'V4_geomag_debris_varscale',
];
for (const v of variants) {
  const entry = summary.variants[v];
  assert.ok(entry, `missing variant ${v}`);
  assert.equal(entry.gate2025.verdict, 'FAIL');
  for (const L of [1, 2, 3, 5, 7]) {
    const d = entry.rolling['2025']['24h'][`d${L}`];
    assert.equal(d.oneObject.n, 863);
    assert.equal(d.oneObject.effectiveBlocks, 25);
    assert.equal(d.pairsShared.n, 1258);
    assert.equal(d.pairsShared.effectiveBlocks, 25);
  }
}
assert.ok(summary.postHocTailDiagnostics2025?.d3?.rT_all?.excessKurtosis > 10);

const mixSummary = JSON.parse(fs.readFileSync(path.join(RES, 'mixture-summary.json'), 'utf8'));
assert.equal(mixSummary.issue, 'DigitalArsenal/spacedatanetwork-stack#1444');
assert.equal(mixSummary.parentIssue, 'DigitalArsenal/spacedatanetwork-stack#1423');
for (const mv of [
  'M0_single_gaussian_v4',
  'M1_two_comp_gmm_shared',
  'M2_student_t_shared',
  'M3_gmm_cond_varscale',
]) {
  const entry = mixSummary.variants[mv];
  assert.ok(entry, `missing mixture variant ${mv}`);
  assert.ok(['PASS', 'FAIL'].includes(entry.gate2025.verdict));
  for (const L of [1, 2, 3, 5, 7]) {
    const d = entry.rolling['2025']['24h'][`d${L}`];
    assert.equal(d.oneObject.n, 863);
    assert.equal(d.oneObject.effectiveBlocks, 25);
    assert.equal(d.pairsShared.n, 1258);
    assert.equal(d.pairsShared.effectiveBlocks, 25);
  }
}
assert.ok(mixSummary.workedExamplePc?.pairs?.['GRACE-FO 1__vs__Swarm B']);
assert.ok(mixSummary.workedExamplePc?.pairs?.['GRACE-FO 1__vs__2.5x_drag_object']);

const facSummary = JSON.parse(fs.readFileSync(path.join(RES, 'factorized-summary.json'), 'utf8'));
assert.equal(facSummary.issue, 'DigitalArsenal/spacedatanetwork-stack#1444');
assert.equal(facSummary.parentIssue, 'DigitalArsenal/spacedatanetwork-stack#1423');
for (const fv of [
  'M2_student_t_shared',
  'M4_factorized_t_shared',
  'M5_factorized_gmm_cond',
]) {
  const entry = facSummary.variants[fv];
  assert.ok(entry, `missing factorized variant ${fv}`);
  assert.ok(['PASS', 'FAIL'].includes(entry.gate2025.verdict));
  for (const L of [1, 2, 3, 5, 7]) {
    const d = entry.rolling['2025']['24h'][`d${L}`];
    assert.equal(d.oneObject.n, 863);
    assert.equal(d.oneObject.effectiveBlocks, 25);
    assert.equal(d.pairsShared.n, 1258);
    assert.equal(d.pairsShared.effectiveBlocks, 25);
  }
}
assert.ok(facSummary.workedExamplePc?.pairs?.['GRACE-FO 1__vs__Swarm B']);
assert.ok(facSummary.workedExamplePc?.pairs?.['GRACE-FO 1__vs__2.5x_drag_object']);

const corrDir = process.env.DENSITY_BENCH_CORR || path.join(os.homedir(), 'software/private/density-bench-1423/correlation');
const debrisDir = process.env.DENSITY_BENCH_DEBRIS || path.join(os.homedir(), 'software/private/density-bench-1423/debris-drag');
const gfzKp = path.join(ROOT, 'data/e7/Kp_ap_Ap_SN_F107_since_1932.txt.gz');
const venvPy = path.join(os.homedir(), 'software/private/density-bench-1423/.venv/bin/python');
const py = fs.existsSync(venvPy) ? venvPy : 'python3';

execFileSync(py, ['-B', '-I', path.join(EXP, 'evaluate_mixture.py'), '--self-test'], { stdio: 'inherit' });
execFileSync(py, ['-B', '-I', path.join(EXP, 'evaluate_factorized.py'), '--self-test'], { stdio: 'inherit' });

if (fs.existsSync(path.join(corrDir, 'signed-T.jsonl')) && fs.existsSync(path.join(debrisDir, 'ourway-T-causal.npz')) && fs.existsSync(gfzKp)) {
  const tmpOut = path.join(os.tmpdir(), `shared-drag-1444-check-${process.pid}.json`);
  const tmpMixOut = path.join(os.tmpdir(), `shared-drag-1444-mix-check-${process.pid}.json`);
  const tmpFacOut = path.join(os.tmpdir(), `shared-drag-1444-fac-check-${process.pid}.json`);
  try {
    execFileSync(py, ['-B', '-I', path.join(EXP, 'evaluate.py'), '--corr-dir', corrDir, '--debris-dir', debrisDir, '--gfz-kp', gfzKp, '--out', tmpOut], { stdio: 'inherit' });
    assert.equal(sha256(tmpOut), manifest.outputs['summary.json'], 'recomputed summary.json differs from manifest');
    execFileSync(py, ['-B', '-I', path.join(EXP, 'evaluate_mixture.py'), '--corr-dir', corrDir, '--debris-dir', debrisDir, '--gfz-kp', gfzKp, '--out', tmpMixOut], { stdio: 'inherit' });
    assert.equal(sha256(tmpMixOut), mixManifest.outputs['mixture-summary.json'], 'recomputed mixture-summary.json differs from mixture-manifest');
    execFileSync(py, ['-B', '-I', path.join(EXP, 'evaluate_factorized.py'), '--corr-dir', corrDir, '--debris-dir', debrisDir, '--gfz-kp', gfzKp, '--out', tmpFacOut], { stdio: 'inherit' });
    assert.equal(sha256(tmpFacOut), facManifest.outputs['factorized-summary.json'], 'recomputed factorized-summary.json differs from factorized-manifest');
    console.log('shared-drag-covariance-1444: local private bench SHA-256 parity PASSED');
  } finally {
    fs.rmSync(tmpOut, { force: true });
    fs.rmSync(tmpMixOut, { force: true });
    fs.rmSync(tmpFacOut, { force: true });
  }
} else {
  console.log('shared-drag-covariance-1444: SKIP local private bench recomputation (private files absent)');
}
console.log('shared-drag-covariance-1444: CHECK PASSED');
