import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

test('original drag uncertainty regression reproduces the published 404-window baseline', (t) => {
  const archive = process.env.SDN_ARCHIVE || '/opt/data/sdn-archive';
  const rows = path.join(archive, 'headline-loop/table/cc24c0de6b65/rows.jsonl');
  if (!fs.existsSync(rows)) { t.skip('Original AP/FFM archive absent; no real-window regression verified.'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drag-regression-e2e-'));
  const manifest = path.join(dir, 'manifest.json'), score = path.join(dir, 'score.json');
  const cli = (...args) => spawnSync(process.execPath, ['experiments/drag-term-sigma-463/run.mjs', ...args], { encoding: 'utf8', maxBuffer: 8 << 20 });
  const prepared = cli('prepare', '--archive', archive, '--out', manifest);
  assert.equal(prepared.status, 0, prepared.stderr);
  const bytes = fs.readFileSync(manifest), frozen = JSON.parse(bytes), digest = crypto.createHash('sha256').update(bytes).digest('hex');
  assert.equal(frozen.windows.length, 404);
  const scored = cli('score', '--manifest', manifest, '--manifest-sha', digest, '--rows', rows, '--out', score);
  assert.equal(scored.status, 1, 'the historically overconfident baseline fails the original gate');
  const result = JSON.parse(fs.readFileSync(score));
  assert.equal(result.status, 'fail');
  assert.equal(result.independentValidation, false);
  for (const [g, n, med, tail] of [['LS', 77, 2.69, 36], ['DO', 119, 9.67, 91], ['S1', 55, 11.06, 44], ['P', 153, 7.46, 118]]) {
    assert.equal(result.groups[g].scored, n);
    assert.equal(Number(result.groups[g].medianAbsoluteZ.toFixed(2)), med);
    assert.equal(result.groups[g].beyondThree, tail);
    assert.equal(result.groups[g].complete, true);
  }
  assert.ok(result.referenceFitsNotConverged.some((r) => r.key === 'P|39451|2026-01-08' && r.included && r.statuses.includes('STALLED')));
  t.diagnostic(`Reproduced #463 baseline; immutable manifest ${manifest}, SHA-256 ${digest}.`);
});
