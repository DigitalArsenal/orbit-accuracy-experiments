// End-to-end verification for #1446 (Lavezzi 2024 VCM debris reference aggregates).
// Checks: license tests, credit-lines check, manifest hashes, zero raw TLE/VCM rows,
// and exact recomputation of census-uncertainty-summary.json when local derived files exist.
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

const archiveDir = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
const censusFile = path.join(archiveDir, 'lavezzi-2024-vcm/derived/census-objects.jsonl');
const gpVcmNpz = path.join(archiveDir, 'lavezzi-2024-vcm/derived/gp-vs-vcm.npz');
const satcatGz = path.join(archiveDir, 'spacetrack/satcat/2026/2026-12-05.json.gz');
const py = fs.existsSync('/tmp/sdnap-goal/venv-1445/bin/python') ? '/tmp/sdnap-goal/venv-1445/bin/python' : 'python3';

if (fs.existsSync(censusFile) && fs.existsSync(gpVcmNpz) && fs.existsSync(satcatGz)) {
  const tmpOut = path.join(os.tmpdir(), `census-check-${process.pid}.json`);
  try {
    execFileSync(py, ['-I', path.join(EXP, 'census_uncertainty.py'), censusFile, gpVcmNpz, satcatGz, tmpOut], { stdio: 'inherit' });
    assert.equal(sha256(tmpOut), manifest.outputs['census-uncertainty-summary.json'], 'recomputed census-uncertainty-summary.json differs');
    console.log('debris-vcm-lavezzi: local archive verification PASSED');
  } finally {
    fs.rmSync(tmpOut, { force: true });
  }
} else {
  console.log('debris-vcm-lavezzi: SKIP local derived archive recomputation (archive files absent)');
}
