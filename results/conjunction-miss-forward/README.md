# Development: 0.7.27 with a forward fit beats SGP4 on the events it had failed on

Run 2026-12-22, 22:19:56Z to 22:52:59Z. Plan and choice rule: [`DEVELOPMENT.md`](../../experiments/conjunction-miss-forward/DEVELOPMENT.md), committed at 22:19:51Z, before scoring. Retrospective: final approaches 2026-11-30 to 2026-12-20.

**This is not a test and supports no recommendation.** The recipe was tried on these events because the shipped one had failed on them. The proof is a [new test on conjunctions still to come](../../experiments/conjunction-miss-new-events/PLAN.md).

Primary population: 128 events. All three SDN-AP columns are the same 0.7.27 build.

| | SGP4 | Daily job's recipe | `job`: same, new arc only | `november` recipe |
| --- | --- | --- | --- | --- |
| Rows closer than SGP4 | | 44.0 % | 71.2 % [63.8..78.3] | 70.3 % [62.7..77.2] |
| Median error | 398 m | 634 m | 181 m | 201 m |
| Ratio of medians to SGP4 | | 1.61 | 0.46 [0.33..0.62] | 0.50 [0.34..0.65] |
| Rows under 1 km (298) missed | 60 | 120 | 54 | 53 |
| 95th percentile error | 7,965 m | 9,423 m | 6,440 m | 6,445 m |
| Five rules | | FAIL | PASS | PASS |

SGP4's figures are over the 344 rows both new arms answered; the daily recipe answered 343, on which SGP4's were 394 m and 7,976 m.

**Cause.** `job` changes only the arc and how often it is sampled (every 1500 s): the newest set's own flight from 2.5 days before its epoch to 5 days after, in place of successive sets over the 24 hours before the message. That one change turns the failure into a pass on these events. The November recipe's other settings make no clear difference.

**Choice.** Both passed, so the committed rule decides by missed approaches under 1 km: `november`, 53 against 54. That is practically a tie.

The [limits of the failed test](../conjunction-miss-0727/README.md#limits) apply: no false warnings measured, the reference is the provider's last computed miss, public element sets only.

Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org. Weather: GFZ Potsdam, NOAA SWPC. Aggregates only.
