# Registered test: SDN-AP 0.7.27 with a forward fit, against SGP4, on conjunctions still to come

Stack issue DigitalArsenal/spacedatanetwork-stack#3715. Registered by the commit that merges this folder, before the first closest approach it scores (2026-12-23T00:00Z).

## Question

0.7.27 with the daily job's recipe failed (`../../results/conjunction-miss-0727`). On the same events the same build passed with another fitting arc (`../../results/conjunction-miss-forward`), but that recipe was chosen after seeing the failure. **Does 0.7.27 with the November recipe predict the miss distance of new conjunctions better than SGP4 from the same public element sets, up to 3 days ahead, without missing more close ones?**

It decides whether the Status page may say: "Recommended over SGP4 for screening close approaches from public element sets, up to 3 days ahead. Not for maneuver decisions on its own." A PASS allows that sentence only for a release whose published records are made with this recipe and this build. The daily job does not do so today.

**Changed from the earlier plan.** `../conjunction-miss-0727/PLAN.md` also required the final result of the earlier test (0.6.57). That test cannot be finished as registered: a weather file is missing. This test stands alone in its place. That is easier than two passes, and is said here because it was decided after look 3 stopped.

## What kind of evidence this is

Every scored approach happens after registration, so nobody can have seen its outcome. The predictions are computed after the window, from inputs that had been received before the message they are compared at: a retrospective computation on unseen events, not a live forecast.

## Events, rows, reference, arm S

The frozen code of `../conjunction-miss-from-public-sets`, as in `../conjunction-miss-0727`: final approaches from 2026-12-23T00:00Z; one row per event and lead bin (0 to 0.5, 0.5 to 1, 1 to 2, 2 to 3 days), chosen by lead alone; the reference is the provider's last message; PRIMARY events have a reference created at most 12 h before the approach. Arm S is each object's newest public set created at or before the message, on SGP4.

**The end of the window is fixed by a count alone** (`make-config.py`): the first midnight UTC from 2027-01-09 at which the window holds 110 primary events with a row, or 2027-02-01. No miss distance is printed or used for it. Messages created up to one day after the end are read. There is one look and one verdict.

## Arm W

`../conjunction-miss-forward/fly-forward.mjs --recipe november`. The same newest set as arm S, flown on SGP4 from 2.5 days before its epoch to 5 days after, every 300 s, is fitted with the AP theory by the 0.7.27 build: zonal terms to 20, tesseral to 31 (none above eccentricity 0.048), NRLMSISE-00, weather horizon 25 days, the record's epoch at the first state. A fit that does not converge counts as no answer. The shipped evaluator flies the record. The build is a copy pinned on 2026-12-22 (`BUILD.sha256`).

Weather is the daily job's own input, built by `environments.sh` from what the archive had received by 12:00 UTC of each day; a prediction uses the newest day already made at the message's time. **A day that cannot be built is skipped and the day before it serves.** Skipped days are published with the result.

## Pass rules

PRIMARY population. **PASS needs all five.** Anything else is FAIL. They are the rules of `../conjunction-miss-0727`, unchanged.

- **A.** The scorer prints CONFIRMED at 95 %: closer in more than half the rows with the interval above 50 %; ratio of median errors below 1 with the interval below 1; the guard holds; at least 100 events. (It adds "not the registered run" because its own registered configuration is the earlier test's.)
- **B.** In each lead bin, closer in more than half the rows and a median error ratio below 1 (point values; a bin with under 20 events fails).
- **C.** Among rows whose final miss is under 1 km, SDN-AP predicts 1 km or more in no more rows than SGP4 does.
- **D.** SDN-AP's 95th percentile error is no larger than SGP4's.
- **E.** SDN-AP gives no answer in at most 5 % of the rows SGP4 answers, and is still closer in more than half of all of them when those count against it.

One run (`run.sh`). A run that stops on an error is repeated from an empty folder only if nothing was scored. The result is published either way. No score of these events by any arm is computed before then.

## What a PASS does not show

- **False warnings.** The provider publishes only events that met its own emergency criteria.
- **Collision probability.** SDN-AP's stated uncertainty passes 0 of 38 strict realism cells.
- **Truth.** The reference is the provider's last computed miss, not a measured one.
- Records made from operator orbits, conjunctions the provider does not publish, and anything beyond 3 days.

## Data

Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org. Aggregates only are published. Weather: GFZ Potsdam and NOAA SWPC.

## Amendment, 2026-12-31: scored early, on the owner's ruling

Written before any score of these events was computed; only events were counted. The text above is unchanged. As registered, this file had SHA-256 `ece45e12bcf79ee66e1ee448bdc12968a87e81c59806e3b59338a44754d9c8ac`, and `make-config.py` and `run.sh` stay as they were registered.

**Reason.** The owner's ruling of 2026-12-31 (DigitalArsenal/spacedatanetwork-stack#4624) removes the hold until January: messages archived so far may be scored now, aggregates only.

**What changes: the window, and two more arms.** The registered stopping rule (110 primary events, not before 2027-01-09) is not met, so **this is not the registered run.** The pass rules A to E, the minimum of 100 events, the statistics and the scorer are unchanged.

| Window (final approaches) | Primary events with a row, counted before scoring | What it is |
| --- | --- | --- |
| `registered`: 2026-12-23 to 12-28 | 27 | approaches after registration |
| `unseen`: 2026-12-21 to 12-28 | 30 | adds the two days after the 0727 test's window, which are before registration and in no earlier score |

Both end at 2026-12-29T00:00Z, the last midnight that `make-config.py` accepts on 2026-12-31. Earlier approaches were all scored before (`../conjunction-miss-0727`, `../conjunction-miss-forward`) and are not added to reach 100.

**Known before the run: no arm can pass.** Rule A needs 100 primary events, and rule B needs 20 in each lead bin. The verdict can only be FAIL for want of events. It says nothing by itself about accuracy, and the figures are descriptive.

**Arms.** `0727-november` is the registered arm. `0737-november` and `0737-job` were not registered, so they are diagnostic: sdn-ap 0.7.37 (modules commit `6c1200a9`), same driver and SGP4 arc (flown by the same reader package as for 0.7.27). `job` is that build's own fit call on the forward arc, not the daily job's live recipe. All arms read the same weather, built by the pinned 0.7.27 code. 2026-12-22 cannot be built (a flux value is missing), so 12-21 serves, as registered.

**Consequence.** The approaches from 2026-12-21 to 12-28 are now seen. A later test with enough events must be registered anew and start after them.

Run: `run-4624.sh`, configurations by `make-config-4624.py`. Results: `../../results/conjunction-miss-new-events`.

**Restarts, written before any score.** The run was started three times on 2026-12-31. The first stopped before any flight (the files were on a disk too busy to read), the second after arm S and before any fit (a package was missing beside the bindings). Nothing was scored. Each start used an empty folder and nothing in the method changed.

**Collision probability, a diagnostic outside rules A to E** (`pc-diagnostic.mjs`, written before any score). For the primary rows of `0737-job`, conjunction-assessment 0.23.0 computes the probability from the 0.7.37 tools' stated covariance for public sets, with and without that build's candidate error mixtures, and it is compared with the provider's last published probability. The covariance sizes were measured on the daily job's records, not on this fit; the mixtures are candidates that no published record uses, and none exists under 600 km; the radii are the provider's exclusion volumes, read as meters.
