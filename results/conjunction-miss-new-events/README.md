# SDN-AP 0.7.27 and 0.7.37 against SGP4 on conjunctions of 2026-12-21 to 12-28: FAIL, too few events

Plan: [`PLAN.md`](../../experiments/conjunction-miss-new-events/PLAN.md) with its [amendment of 2026-12-31](../../experiments/conjunction-miss-new-events/PLAN.md#amendment-2026-12-31-scored-early-on-the-owners-ruling). Flown and scored 2026-12-31, 17:15:36Z to 17:52:13Z. **This is not the registered run:** the owner's ruling of that day (DigitalArsenal/spacedatanetwork-stack#4624) lifted the hold until January, so the window ends early.

**No arm passes, and none could.** Rule A needs 100 primary events and there are 27; rule B needs 20 events in each lead bin, and two bins have 16 and 11. The rules were not changed. SDN-AP was closer than SGP4 in about two thirds of the rows, but the events are too few to show that its typical error is smaller: the interval of the ratio of medians reaches 1.63. **So rule A would not hold on these events even without the minimum of 100.** This supports no recommendation.

## Registered window: 2026-12-23 to 12-28

27 primary events, 74 rows. Every fit converged and every row was answered.

| Rule | SGP4 | 0.7.27 `november` (registered arm) | 0.7.37 `november` (diagnostic) | 0.7.37 `job` (diagnostic) |
| --- | --- | --- | --- | --- |
| A. Closer than SGP4, rows | | 68.9 % [51.6..82.9] | 68.9 % [51.6..82.9] | 68.9 % [51.6..82.9] |
| A. Median error | 308 m | 167 m | 170 m | 171 m |
| A. Ratio of medians | | 0.54 [0.34..1.63] | 0.55 [0.32..1.63] | 0.55 [0.32..1.65] |
| A. Guard: events much worse, SDN-AP / SGP4 | | 0 / 3 | 0 / 3 | 0 / 3 |
| **A. Scorer's verdict (at least 100 events)** | | **fails**: INSUFFICIENT | **fails**: INSUFFICIENT | **fails**: INSUFFICIENT |
| **B. Better in every lead bin, 20 events each** | | **fails**: 2 bins too few | **fails**: 2 bins too few | **fails**: 2 bins too few |
| C. Rows under 1 km (68) predicted at 1 km or more | 10 | 7, holds | 7, holds | 7, holds |
| D. 95th percentile error | 1,597 m | 1,449 m, holds | 1,450 m, holds | 1,453 m, holds |
| E. Rows without an answer | | 0 %, holds | 0 %, holds | 0 %, holds |
| **Five rules** | | **FAIL** | **FAIL** | **FAIL** |

By lead, 0.7.27 / 0.7.37 `november`. Point values; the last two bins are too small for the scorer to state.

| Lead | Events | Closer than SGP4 | Median error, m: SDN-AP vs SGP4 | 95th percentile, m: SDN-AP vs SGP4 |
| --- | --- | --- | --- | --- |
| 0 to 0.5 d | 25 | 68.0 / 68.0 % | 145 / 138 vs 256 | 371 / 371 vs 1,062 |
| 0.5 to 1 d | 22 | 59.1 / 59.1 % | 195 / 201 vs 325 | 1,356 / 1,357 vs 1,622 |
| 1 to 2 d | 16 | 68.8 / 68.8 % | 148 / 152 vs 308 | 1,008 / 1,013 vs 998 |
| 2 to 3 d | 11 | 90.9 / 90.9 % | 236 / 236 vs 420 | 1,229 / 1,266 vs 2,205 |

## All unseen events: 2026-12-21 to 12-28

This contains the window above and adds 3 primary events of 12-22, before registration and in no earlier score. 30 primary events, 78 rows, all answered. Earlier events had been scored before and were not added.

| | SGP4 | 0.7.27 `november` | 0.7.37 `november` | 0.7.37 `job` |
| --- | --- | --- | --- | --- |
| Closer than SGP4, rows | | 66.7 % [50.7..80.3] | 66.7 % [50.7..80.3] | 66.7 % [50.7..80.3] |
| Median error | 268 m | 174 m | 175 m | 177 m |
| Ratio of medians | | 0.65 [0.36..1.46] | 0.65 [0.34..1.49] | 0.66 [0.34..1.50] |
| Rows under 1 km (72) missed | 11 | 7 | 7 | 7 |
| 95th percentile error | 1,589 m | 1,396 m | 1,397 m | 1,399 m |
| Five rules | | FAIL (A, B) | FAIL (A, B) | FAIL (A, B) |

**0.7.37 predicts what 0.7.27 predicts.** With the `november` recipe the two builds' misses differ by 2 m in the median row and 88 m at most.

## Collision probability, a diagnostic outside the rules

conjunction-assessment 0.23.0 on the 78 primary rows of 0.7.37 `job`, all unseen events. 66 rows have a probability; in 12 a public set was over 5 days old, for which the tools state no covariance. The provider's last message gives one for 60 of the 66, and all 60 are at 1e-4 or more, because the provider publishes only such urgent events.

| Same 60 rows | Median probability | Within a factor of 10 of the provider's last | At 1e-4 or more |
| --- | --- | --- | --- |
| SDN-AP, with the candidate mixture | 2.4e-5 | 40 % | 7 of 60 |
| SDN-AP, one Gaussian | 2.4e-5 | 42 % | 7 of 60 |
| Provider, the message compared at | 2.4e-4 | 97 % | 60 of 60 |

**An alert at 1e-4 on these probabilities would have missed 53 of 60 rows.** The median is 13 times below the provider's. The mixture changes little (median factor 1.05). Limits: the covariance sizes were measured on the daily job's records, not on this fit; the mixtures are candidates that no published record uses; the radii are the provider's exclusion volumes, read as meters; rows of one event are not independent.

## When each input was available

A **retrospective forecast**: computed on 2026-12-31 for approaches 0 to 3 days after the message compared at. Nothing here was predicted live.

- **Element sets:** created by the provider at or before that message. The provider's creation time decides, not the time our archive received the set.
- **Conjunction messages:** archive files of 2026-12-17 to 12-30, one download a day at about 17:14Z, none missing. The reference is the provider's last message, created at most 12 h before the approach.
- **Weather:** what our archive had received by 12:00Z of each day, newest day before the message. One day, 2026-12-22, could not be built (a flux value was missing), so 12-21 served in its place.
- **Pre-registered:** rules A to E, the scorer and the 0.7.27 arm. **Not:** this window, chosen on 2026-12-31 from event counts before any score, both 0.7.37 arms and the probability.

## Limits

False warnings are not measured: the provider publishes only events that met its own criteria. The reference is its last computed miss, not a measurement. Public element sets only, nothing beyond 3 days. `november` and `job` fit the newest set's own flight from 2.5 days before its epoch to 5 days after; the daily catalog is made another way, so this does not describe it. These approaches are now seen: a test with enough events needs a new registration and later approaches.

`summary.json` holds the figures of every arm, window and lead bin. Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org. Weather: GFZ Potsdam, NOAA SWPC. Aggregates only.
