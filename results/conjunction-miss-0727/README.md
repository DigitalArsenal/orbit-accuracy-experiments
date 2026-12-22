# SDN-AP 0.7.27 against SGP4 on real conjunctions: FAIL

Plan: [`experiments/conjunction-miss-0727/PLAN.md`](../../experiments/conjunction-miss-0727/PLAN.md), merged 2026-12-22T22:07:54Z. Run once, 22:08:02Z to 22:14:04Z. Retrospective: final approaches 2026-11-30 to 2026-12-20; each prediction uses only element sets and weather available before the message it is compared at.

**The shipped product, with the daily catalog's public-GP recipe, predicted miss distances worse than SGP4 from the same public element sets. All five pass rules failed.** Primary population: 128 events, 343 scored rows.

| Rule | SDN-AP 0.7.27 | SGP4 | Result |
| --- | --- | --- | --- |
| A. Closer in more than half the rows, with its interval | 44.0 % [37.3..50.9] | | fails; scorer verdict REFUTED |
| A. Median error | 634 m | 394 m | fails; ratio 1.61 [1.16..2.15] |
| A. Guard: events much worse than the other | 44 | 7 | fails |
| B. Better in every lead bin | first 12 h only | | fails |
| C. Rows under 1 km (298) predicted at 1 km or more | 120 | 60 | fails |
| D. 95th percentile error | 9,423 m | 7,976 m | fails |
| E. No answer in at most 5 % of rows, and still closer in over half | 0.3 %; 43.9 % | | fails on the second part |

| Lead | Closer than SGP4 | Median error, SDN-AP vs SGP4 |
| --- | --- | --- |
| 0 to 0.5 d | 58.2 % | 358 m vs 419 m |
| 0.5 to 1 d | 43.8 % | 820 m vs 334 m |
| 1 to 2 d | 32.2 % | 1,013 m vs 414 m |
| 2 to 3 d | 35.1 % | 1,202 m vs 534 m |

## Is it the test or the product?

After the result, 32 AP records rebuilt with this test's code at 2026-12-21T12:00Z were compared with the records the daily job made that day. 11 agree to under half a metre at every time checked out to 3 days. Of the rest, most are within 1 km at 3 days and the largest difference is 8.7 km (sets from Space-Track here, from CelesTrak there). The job's own records depart from SGP4 on the newest set by up to 47 km in 3 days. So the result describes the recipe in use.

## What is known about the cause, and what is not

An earlier build (0.6.57) with another recipe beat SGP4 on earlier events ([look 2](../conjunction-miss-from-public-sets/LOOK2.md)). That recipe fits the newest set's own SGP4 flight from 2.5 days before its epoch to 5 days after. The daily job fits only the 24 hours before the issue, from successive sets. The build, the recipe and the events all differ, so the recipe is a likely cause, not a measured one.

## Limits

The provider publishes only its emergency-reportable events, so false warnings are not measured. The reference is its last computed miss, not a measured one. The test covers public element sets only, not records made from operator orbits. The live job issues once a day; here both arms use sets as fresh as the message.

Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org. Weather: GFZ Potsdam, NOAA SWPC. Aggregates only.
