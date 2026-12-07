// End-to-end verification for #1446 (Lavezzi 2024 VCM debris reference aggregates: Step 1 + Step 2 + Step 3).
// Checks: license tests, credit-lines check, manifest hashes, zero raw TLE/VCM rows,
// summary invariants, optional sdn-ap 0.7.11 synthetic self-check, and exact recomputation
// of census-uncertainty-summary.json, xp-ap-vs-vcm-summary.json, & step3-learned-correction-summary.json when local derived files exist.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EXP = path.join(ROOT, 'experiments/debris-vcm-lavezzi');
const RES = path.join(ROOT, 'results/debris-vcm-lavezzi');
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

execFileSync(process.execPath, ['--test', path.join(ROOT, 'test/site-licences.test.mjs')], { stdio: 'inherit' });

const readme = fs.readFileSync(path.join(RES, 'README.md'), 'utf8');
assert.match(readme, /10\.5281\/zenodo\.13892132/);
assert.match(readme, /CC BY 4\.0/);
assert.match(readme, /Space-Track\.org/);

const manifest = JSON.parse(fs.readFileSync(path.join(RES, 'manifest.json'), 'utf8'));
for (const [name, expected] of Object.entries(manifest.scripts)) {
  assert.equal(sha256(path.join(EXP, name)), expected, `script hash mismatch: ${name}`);
}
for (const [name, expected] of Object.entries(manifest.outputs)) {
  assert.equal(sha256(path.join(RES, name)), expected, `output hash mismatch: ${name}`);
}

// Guard against accidentally committing raw VCM messages or TLE lines in results/.
for (const file of fs.readdirSync(RES)) {
  const text = fs.readFileSync(path.join(RES, file), 'utf8');
  assert.ok(!/^<>SATELLITE NUMBER:/m.test(text), `${file} contains raw VCM text`);
  assert.ok(!/^[12] \d{5}[U ] \d{5}/m.test(text), `${file} contains raw TLE lines`);
}

const gp = JSON.parse(fs.readFileSync(path.join(RES, 'gp-vs-vcm-summary.json'), 'utf8'));
assert.equal(gp.rows, 1703671);
assert.equal(gp.leoDebris.objects, 9169);
assert.equal(gp.leoDebris.median3dKm, 0.581);

const step2 = JSON.parse(fs.readFileSync(path.join(RES, 'xp-ap-vs-vcm-summary.json'), 'utf8'));
assert.equal(step2.counts.totalTasks, 4556);
assert.equal(step2.counts.commonPaired, 4539);
assert.equal(step2.counts.commonObjects, 592);
assert.equal(step2.commonPaired.sgp4.median3dKm, 0.667);
assert.equal(step2.commonPaired.sgp4xp.median3dKm, 0.819);
assert.equal(step2.commonPaired.sdnap.median3dKm, 0.663);
assert.equal(step2.postStratifiedWeighted.sdnap.weightedMedian3dKm, 0.525);

const step3 = JSON.parse(fs.readFileSync(path.join(RES, 'step3-learned-correction-summary.json'), 'utf8'));
assert.equal(step3.temporalSplit.testCounts.rows, 304426);
assert.equal(step3.temporalSplit.overall.sgp4.median3dKm, 0.598);
assert.equal(step3.temporalSplit.overall.sgp4Gbm.median3dKm, 0.569);
assert.equal(step3.unseenObjectSplit.unseenLateTest.sgp4Gbm.median3dKm, 0.566);
assert.equal(step3.step2LateHeadToHead.sgp4ParityMaxKm, 5.870222);
assert.equal(step3.uncertaintyCalibration.sgp4.lt600Km.sgp4LearnedQuantile.coverage95Ellipsoid, 0.918);
assert.equal(step3.uncertaintyCalibration.sdnap.lt600Km.calibratedSdnap.coverage95, 0.9696);

const fullWasm = process.env.SDN_AP_FULL_WASM || '/tmp/sdn-modules-0711/propagator/sdn-ap/.build-full/dist/isomorphic/module.wasm';
if (fs.existsSync(fullWasm)) {
  execFileSync(process.execPath, [path.join(EXP, 'xp-ap-vs-vcm.mjs'), '--check', '--wasm', fullWasm], { stdio: 'inherit' });
} else {
  console.log('debris-vcm-lavezzi: SKIP sdn-ap 0.7.11 full --check (build-full wasm absent)');
}

const archiveDir = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const censusFile = path.join(archiveDir, 'lavezzi-2024-vcm/derived/census-objects.jsonl');
const gpVcmNpz = path.join(archiveDir, 'lavezzi-2024-vcm/derived/gp-vs-vcm.npz');
const satcatGz = path.join(archiveDir, 'spacetrack/satcat/2026/2026-12-05.json.gz');
const step2Tasks = path.join(archiveDir, 'lavezzi-2024-vcm/derived/step2-sample-tasks.json');
const step2Rows = path.join(archiveDir, 'lavezzi-2024-vcm/derived/step2-xp-ap-rows.jsonl');
const step3Feat = path.join(archiveDir, 'lavezzi-2024-vcm/derived/step3-causal-features.npz');
const py = fs.existsSync('/tmp/sdnap-goal/venv-1445/bin/python') ? '/tmp/sdnap-goal/venv-1445/bin/python' : 'python3';

if (fs.existsSync(censusFile) && fs.existsSync(gpVcmNpz) && fs.existsSync(satcatGz)) {
  const tmpOut = path.join(os.tmpdir(), `census-check-${process.pid}.json`);
  try {
    execFileSync(py, ['-I', path.join(EXP, 'census_uncertainty.py'), censusFile, gpVcmNpz, satcatGz, tmpOut], { stdio: 'inherit' });
    assert.equal(sha256(tmpOut), manifest.outputs['census-uncertainty-summary.json'], 'recomputed census-uncertainty-summary.json differs');
    console.log('debris-vcm-lavezzi: local Step 1 archive verification PASSED');
  } finally {
    fs.rmSync(tmpOut, { force: true });
  }
} else {
  console.log('debris-vcm-lavezzi: SKIP local Step 1 derived archive recomputation (archive files absent)');
}

if (fs.existsSync(step2Tasks) && fs.existsSync(step2Rows)) {
  const tmpOut2 = path.join(os.tmpdir(), `step2-check-${process.pid}.json`);
  try {
    execFileSync(py, ['-I', path.join(EXP, 'aggregate-step2.py'), step2Rows, step2Tasks, tmpOut2], { stdio: 'inherit' });
    assert.equal(sha256(tmpOut2), manifest.outputs['xp-ap-vs-vcm-summary.json'], 'recomputed xp-ap-vs-vcm-summary.json differs');
    console.log('debris-vcm-lavezzi: local Step 2 archive verification PASSED');
  } finally {
    fs.rmSync(tmpOut2, { force: true });
  }
} else {
  console.log('debris-vcm-lavezzi: SKIP local Step 2 derived archive recomputation (archive files absent)');
}

if (fs.existsSync(step3Feat) && fs.existsSync(gpVcmNpz) && fs.existsSync(satcatGz) && fs.existsSync(step2Rows) && fs.existsSync(step2Tasks)) {
  const tmpOut3 = path.join(os.tmpdir(), `step3-check-${process.pid}.json`);
  try {
    execFileSync(py, ['-I', path.join(EXP, 'step3-learned-correction.py'), step3Feat, gpVcmNpz, satcatGz, step2Rows, step2Tasks, tmpOut3], { stdio: 'inherit' });
    assert.equal(sha256(tmpOut3), manifest.outputs['step3-learned-correction-summary.json'], 'recomputed step3-learned-correction-summary.json differs');
    console.log('debris-vcm-lavezzi: local Step 3 archive verification PASSED');
  } finally {
    fs.rmSync(tmpOut3, { force: true });
  }
} else {
  console.log('debris-vcm-lavezzi: SKIP local Step 3 derived archive recomputation (archive files absent)');
}
