import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { loadSdsAndSdk, buildArchivedSpwRecords } from '../experiments/ca-rollup-075/amendment6-lib.mjs';

// Public GFZ archive -> the experiment's actual loader -> canonical SDS bytes
// -> generated SDS reader, including the persisted availability evidence.
test('archived weather retains public three-hour Ap and discloses its availability', async (t) => {
  const archiveRoot = process.env.SDN_ARCHIVE_ROOT || '/opt/data/sdn-archive';
  const relative = 'hac/gfz-kp/20261009/Kp_ap_Ap_SN_F107_since_1932.txt';
  const input = path.join(archiveRoot, relative);
  if (!fs.existsSync(input) || !fs.existsSync(`${input}.provenance.json`)) {
    t.skip('Real GFZ archive and retrieval receipt absent; no weather evidence was verified.');
    return;
  }
  const source = fs.readFileSync(input);
  const receipt = JSON.parse(fs.readFileSync(`${input}.provenance.json`, 'utf8'));
  const fields = source.toString('utf8').split('\n').find((line) => /^2026\s+01\s+02\s/.test(line))?.trim().split(/\s+/);
  assert.ok(fields, 'the public verification date exists in the archive');
  const expectedAp = fields.slice(15, 23).map(Number);
  assert.ok(expectedAp.every((v) => v >= 0));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archived-weather-e2e-'));
  const evidencePath = path.join(dir, 'weather.json');
  const sds = await loadSdsAndSdk(process.env.SDN_MODULES_ROOT || path.resolve('modules-not-needed-for-sds'));
  const records = buildArchivedSpwRecords({ archiveRoot, firstDate: '2026-01-02', lastDate: '2026-01-05', cutoffDate: '2026-01-03', evidencePath, sds });
  const decoded = records.map((b) => sds.SPW_MOD.SPW.getSizePrefixedRootAsSPW(new sds.fb.ByteBuffer(b)).unpack());
  assert.deepEqual(decoded.map((r) => r.DATE), ['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05']);
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => decoded[0][`AP${i + 1}`]), expectedAp);
  assert.equal(decoded[0].F107_OBS, Math.fround(Number(fields[25])));
  assert.equal(decoded[0].AP_AVG, Number(fields[23]));
  assert.equal(decoded[0].F107_DATA_TYPE, sds.F107DataType.OBS);
  assert.equal(decoded[3].F107_DATA_TYPE, sds.F107DataType.PRD);
  const evidence = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
  const historical = evidence.inputs.find((i) => i.path === relative);
  assert.equal(historical.sha256, createHash('sha256').update(source).digest('hex'));
  assert.equal(historical.provenanceHashMatches, true);
  assert.equal(historical.availableToUsAt, new Date(receipt.retrieved_utc).toISOString());
  assert.equal(evidence.assessment, 'hindcast');
  assert.equal(evidence.acceptanceEvidence, false);
  assert.equal(evidence.cutoffAt, '2026-01-03T00:00:00.000Z');
  assert.ok(Date.parse(evidence.generatedAt) > Date.parse(evidence.cutoffAt));
  assert.ok(evidence.availabilityProblems.some((p) => p.path === relative && p.reason === 'retrieved-after-cutoff'));
  assert.ok(evidence.availabilityProblems.some((p) => p.reason === 'cutoff-day-observation-not-complete-at-midnight'));
  assert.equal(evidence.rows[0].threeHourAp, 'archive');
  assert.equal(evidence.rows[0].method, 'archived-observation');
  assert.equal(evidence.rows[3].method, '27-day-recurrence');
  assert.equal(evidence.recordsSha256, createHash('sha256').update(Buffer.concat(records)).digest('hex'));
  t.diagnostic(`Verified public archive SHA-256 ${historical.sha256}; evidence: ${evidencePath}`);
});
