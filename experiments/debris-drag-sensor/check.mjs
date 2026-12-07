// End-to-end verification for #1445 (4th preregistered band-height debris drag sensor test).
// Checks: license tests, manifest hashes, zero raw TLE/element-set/per-object rows,
// summary invariants, and deterministic local archive recomputation when private files exist.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EXP = path.join(ROOT, 'experiments/debris-drag-sensor');
const RES = path.join(ROOT, 'results/debris-drag-sensor');
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

execFileSync(process.execPath, ['--test', path.join(ROOT, 'test/site-licences.test.mjs')], { stdio: 'inherit' });

const readme = fs.readFileSync(path.join(RES, 'README.md'), 'utf8');
assert.match(readme, /REFUTED/);
assert.match(readme, /NOWCAST/);
assert.match(readme, /Space-Track\.org/);

const manifest = JSON.parse(fs.readFileSync(path.join(RES, 'manifest.json'), 'utf8'));
for (const [name, expected] of Object.entries(manifest.scripts)) {
  assert.equal(sha256(path.join(EXP, name)), expected, `script hash mismatch: ${name}`);
}
for (const [name, expected] of Object.entries(manifest.outputs)) {
  assert.equal(sha256(path.join(RES, name)), expected, `output hash mismatch: ${name}`);
}

// Guard against accidentally committing raw TLE lines or VCM text in results/.
for (const file of fs.readdirSync(RES)) {
  const text = fs.readFileSync(path.join(RES, file), 'utf8');
  assert.ok(!/^<>SATELLITE NUMBER:/m.test(text), `${file} contains raw VCM text`);
  assert.ok(!/^[12] \d{5}[U ] \d{5}/m.test(text), `${file} contains raw TLE lines`);
}

const s = JSON.parse(fs.readFileSync(path.join(RES, 'fourth-test-summary.json'), 'utf8'));
assert.equal(s.verdict, 'REFUTED');
assert.equal(s.period.from, '2026-06-01');
assert.equal(s.period.to, '2026-07-30');
assert.equal(s.period.cutoffs, 60);
assert.equal(s.ffmCounts.okRows, 300);
assert.equal(s.ffmCounts.errorRows, 0);
assert.equal(s.primarySummary.allTargetsPass, false);
assert.equal(s.primarySummary.d3['Swarm B'].below1_95, true);
assert.equal(s.primarySummary.d3['GRACE-FO 1'].below1_95, true);
assert.equal(s.primarySummary.d3['GRACE-FO 2'].below1_95, true);
assert.equal(s.primarySummary.d3['Swarm A'].below1_95, false);
assert.equal(s.primarySummary.d3['Swarm C'].below1_95, false);

const privDir = process.env.DENSITY_BENCH_FOURTH || path.join(os.homedir(), 'software/private/density-bench-1423/fourth');
const causalNpz = path.join(privDir, 'ourway-F4-causal.npz');
const lookNpz = path.join(privDir, 'ourway-F4-lookahead.npz');
const signedJsonl = path.join(privDir, 'signed-F4.jsonl');
const venvPy = path.join(os.homedir(), 'software/private/density-bench-1423/.venv/bin/python');
const py = fs.existsSync(venvPy) ? venvPy : 'python3';

if (fs.existsSync(causalNpz) && fs.existsSync(lookNpz) && fs.existsSync(signedJsonl)) {
  const tmpOut = path.join(os.tmpdir(), `fourth-test-check-${process.pid}.json`);
  try {
    execFileSync(py, ['-I', path.join(EXP, 'aggregate-fourth-test.py'), causalNpz, lookNpz, signedJsonl, tmpOut], { stdio: 'inherit' });
    assert.equal(sha256(tmpOut), manifest.outputs['fourth-test-summary.json'], 'recomputed fourth-test-summary.json differs');
    console.log('debris-drag-sensor: local 4th test verification PASSED');
  } finally {
    fs.rmSync(tmpOut, { force: true });
  }
} else {
  console.log('debris-drag-sensor: SKIP local 4th test recomputation (private files absent)');
}
