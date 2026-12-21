#!/usr/bin/env node
// E2E (stack #585): flatc-wasm Emscripten stack exhaustion guard for
// harness/ffm-fit-v3.mjs (estimationCodecV3) and the e2/e5 estimation-wire
// codecs. Without stackSave()/stackRestore(), flatc.callMain() leaks 224 B/call
// of argv onto flatc's 2 MiB Emscripten stack and traps permanently at call
// ~9,304 (~1,789 multi-round GRACE-FO fits).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { estimationCodecV3 } from '../harness/ffm-fit-v3.mjs';
import { estimationCodec as estimationCodecE2, positionObservation } from '../experiments/e2-catalog-covariance/estimation-wire.mjs';
import { estimationCodec as estimationCodecE5 } from '../experiments/e5-density-calibration/estimation-wire.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modulesCandidates = [
  process.env.SDN_MODULES_ROOT,
  path.join(REPO, '../../main-packages/space-data-network-modules'),
  path.join(REPO, '../modules'),
].filter(Boolean);
const modulesDir = modulesCandidates.find((d) => fs.existsSync(path.join(d, 'analysis/estimation/schemas/Estimation.fbs')));
if (!modulesDir) {
  throw new Error(`space-data-network-modules not found (checked ${modulesCandidates.join(', ')}; set SDN_MODULES_ROOT)`);
}
const sdkSchemas = path.join(REPO, 'node_modules/space-data-module-sdk/schemas/orbpro');

const CALLS = 10000;
const epoch = { jd_day: 2460310.5, seconds: 0 };
const v3Payload = {
  request: {
    config: {
      initial_epoch: epoch,
      initial_state: [6878137, 0, 0, 0, 7612.6, 0],
      initial_covariance: Array(36).fill(0),
      process_noise_spectral_density: Array(6).fill(0),
      state_convergence_tolerance: 0,
      rms_convergence_tolerance: 0,
      sigma_edit_threshold: 0,
      dynamic_model_correlation_time_seconds: 0,
      maximum_iterations: 0,
      reference_frame: 'ICRF',
      estimator: 'BATCH_WEIGHTED_LEAST_SQUARES',
      process_noise: 'NONE',
      flags: 0,
    },
    extended_observations: [
      { observation: positionObservation(epoch, [0, 0, 0]), values: [6878137, 0, 0], sigmas: [1, 1, 1] },
    ],
    propagator_port_id: 'propagator/ffm',
    propagator_capability: 'plugin_propagate plugin_compute_stm',
    batch_options: {
      parameter_kinds: [1],
      parameter_values: [0.02],
      apriori_covariance: [],
      observation_covariances: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      covariance_axes: 0,
      parameter_lower_bounds: [0],
      parameter_upper_bounds: [Number.NaN],
      maximum_iterations: 10,
      correction_tolerance: 1e-6,
      sigma_edit_threshold: 0,
    },
  },
  propagation_answers: [],
};

// 1. estimationCodecV3 (harness/ffm-fit-v3.mjs): 10,000 consecutive encodes (past the ~9,304-call Emscripten stack trap).
const codecV3 = await estimationCodecV3(modulesDir, sdkSchemas);
const spBeforeV3 = codecV3.stackPointer();
assert.equal(typeof spBeforeV3, 'number', 'flatc stackSave() must be available');
let firstV3 = null;
let lastV3 = null;
for (let i = 0; i < CALLS; ++i) {
  const bytes = codecV3.encode(v3Payload);
  if (i === 0) firstV3 = bytes;
  if (i === CALLS - 1) lastV3 = bytes;
}
const spAfterV3 = codecV3.stackPointer();
assert.equal(spAfterV3, spBeforeV3, `estimationCodecV3 stack drifted by ${spBeforeV3 - spAfterV3} B over ${CALLS} encodes`);
assert.equal(Buffer.from(firstV3.subarray(4, 8)).toString('ascii'), '$EST');
assert.deepEqual(lastV3, firstV3, 'encode 0 and encode 9999 must be byte-identical');

// 2. e2 and e5 estimationCodec: 1,000 encodes each with 0 B stack drift.
const legacyPayload = {
  request: {
    config: v3Payload.request.config,
    observations: [positionObservation(epoch, [6878137, 0, 0])],
    propagator_port_id: 'propagator/ffm',
    propagator_capability: 'plugin_propagate plugin_compute_stm',
  },
};
for (const [label, factory] of [['e2', estimationCodecE2], ['e5', estimationCodecE5]]) {
  const codec = await factory(modulesDir, sdkSchemas);
  const spBefore = codec.stackPointer();
  assert.equal(typeof spBefore, 'number', `${label} flatc stackSave() must be available`);
  let first = null;
  let last = null;
  for (let i = 0; i < 1000; ++i) {
    const bytes = codec.encode(legacyPayload);
    if (i === 0) first = bytes;
    if (i === 999) last = bytes;
  }
  const spAfter = codec.stackPointer();
  assert.equal(spAfter, spBefore, `${label} stack drifted by ${spBefore - spAfter} B over 1,000 encodes`);
  assert.deepEqual(last, first, `${label} encode 0 and encode 999 must be byte-identical`);
}

console.log(`FFM-FIT-V3 STACK E2E PASS: estimationCodecV3 ${CALLS} encodes (0 B stack drift, sp=${spAfterV3}, ${firstV3.byteLength} B $EST), e2 & e5 1,000 encodes each (0 B stack drift)`);
