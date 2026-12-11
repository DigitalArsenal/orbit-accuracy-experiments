# Historical drag uncertainty comparison after canonical tide correction

**abs(log(B_AP / B_FFM)) / sigma_log_B on original 72-hour windows — FAIL on the unchanged historical gate.** Each group requires median at most 1 and share above 3 at most 5%. The only request change is the canonical tide enum (`NONE` to `IERS_2010`); the exact full WASM, all OEM/SPW input bytes, references, 404 windows and fitted-parameter settings are unchanged.

This is **consumed historical regression / hindcast**, neither a nowcast nor prospective forecast acceptance. It does not establish covariance realism. Both runs retain every original window, all 404 candidate fits converge, and neither run passes all groups. No threshold, scale or denominator was changed.

| Group | Windows | Original median | Original >3 | Corrected median | Corrected >3 | Corrected gate |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Laser spheres | 77 | 3.3422 | 40/77 (51.95%) | 1.2909 | 14/77 (18.18%) | FAIL |
| Altimetry | 119 | 3.4820 | 66/119 (55.46%) | 0.8723 | 9/119 (7.56%) | FAIL |
| Near 700 km | 55 | 2.8226 | 24/55 (43.64%) | 0.5790 | 7/55 (12.73%) | FAIL |
| Swarm | 153 | 0.4334 | 5/153 (3.27%) | 0.4219 | 1/153 (0.65%) | PASS |

Original archive membership/reference rows were read 2026-12-11T09:59:24.993Z through 2026-12-11T09:59:25.108Z; the frozen manifest was available 2026-12-11T09:59:25.118Z. The original source acquisition chronology is not established. The original invocation began 2026-12-11T10:03:34.296Z; all original fit results were available 2026-12-11T10:29:21.590Z, and its aggregate 2026-12-11T10:29:33.849Z. Per-invocation input and completion times remain in the private immutable rows.

The force-label defect was confirmed 2026-12-11T10:34:29.830Z. The separate registration was committed before this diagnostic. All corrected requests were saved and available 2026-12-11T10:38:39.348Z; all corrected fits completed 2026-12-11T11:03:30.398Z. This aggregate became available 2026-12-11T13:57:34.359Z, and the independent extraction/input audit completed 2026-12-11T13:57:34.976Z. These steps use already consumed inputs, with one predeclared force variant and no search over covariance scales.

The audit checked all 404 unique identities and 1348 saved evidence-file hashes, equal OEM/SPW/WASM bytes, exactly one changed PCF byte per request, raw IERS 2010 OCM declarations, convergence and exact B/sigma/RMS extraction. Every OEM state lies inside its 72-hour fit arc and at or before its cutoff.

The original FFM 2.2.0 request encoder correctly uses its then-current generated IERS enum (ordinal 1). Current SDS 1.321.0 uses IERS ordinal 2; ordinal 1 means NONE. The original FFM request bytes and full input acquisition chronology are absent, so historical exact force/input identity is unproven. One originally included FFM reference marked STALLED remains in the Swarm denominator; it was not removed.

The producer defect is fixed by [OAE PR122](https://github.com/DigitalArsenal/orbit-accuracy-experiments/pull/122) / [stack #2035](https://github.com/DigitalArsenal/spacedatanetwork-stack/issues/2035). The broader [#463](https://github.com/DigitalArsenal/spacedatanetwork-stack/issues/463) remains open. The first failed run stays unchanged and is explicitly labeled as tides disabled.

Exact aggregate values, input/run digests and audit summary are in [2026-12-11-tides-summary.json](2026-12-11-tides-summary.json). Raw input/output records remain private and are not redistributed.

Candidate full WASM SHA-256: `9c38a001a839fbd5df9eadcb8aa3e0225019d376784122887ff5a9ae6089c28b`; source `a34004242100c14375aecc7b54f28984514d9ab7`. The unreleased candidate is not a shipped product result.

Reproduction: use the frozen `experiments/drag-term-sigma-463/tides-2035.json`, run `tides-2035.mjs run` on the preserved original run and manifest, then use the unchanged `run.mjs score` with that same manifest. The recipe E2E runs the real pinned module on its preselected saved arc and validates all 404 corrected PCFs.
