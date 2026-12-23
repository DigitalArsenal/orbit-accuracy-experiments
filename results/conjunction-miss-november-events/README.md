# SDN-AP 0.7.27 with the November recipe, against SGP4, on past conjunctions: PASS

Plan: [`PLAN.md`](../../experiments/conjunction-miss-november-events/PLAN.md), merged 2026-12-23T00:13:04Z, restart disclosed 00:15:23Z. Run 00:15:30Z to 00:43:11Z. Retrospective: final approaches 2026-11-16 to 2026-11-29; each prediction uses only element sets and weather received before the message it is compared at.

**This is not the catalog published today.** The daily job uses another recipe, which [failed](../conjunction-miss-0727/README.md). The result supports a recommendation only for a release made with this recipe and this build.

| Rule | SDN-AP 0.7.27, November recipe | SGP4 | |
| --- | --- | --- | --- |
| A. Closer (90 events, 268 rows) | 70.5 % [61.6..78.7] of rows | | holds |
| A. Median error | 138 m | 352 m | holds; ratio 0.39 [0.28..0.50] |
| A. Guard: events much worse than the other | 2 | 8 | holds |
| B. Better in every lead bin | 66 to 74 % closer; ratios 0.30 to 0.41 | | holds |
| C. Rows under 1 km (258) predicted at 1 km or more | 19 | 33 | holds |
| D. 95th percentile error | 1,601 m | 1,862 m | holds |
| E. No answer in at most 5 % of rows | 1.1 % (3 of 271) | | holds; 69.7 % closer counting them |

## What was tuned, seen and unseen

- **Recipe tuned on** conjunctions with final approaches up to 2026-11-15, and frozen on 2026-11-14.
- **These events:** 0.7.27 had never been scored on them. They are not blind: the same recipe with the older build 0.6.57 had already beaten SGP4 on them ([look 2](../conjunction-miss-from-public-sets/LOOK2.md)), so a pass was expected.
- **2026-11-30 to 12-20:** 0.7.27 with this recipe also met the five rules there ([development](../conjunction-miss-forward/README.md)), after the daily job's recipe had failed on the same events.
- **The January test was not used.** It stays registered, unchanged, as a later check; a fail there withdraws the recommendation.
- The minimum was 80 events, not the 100 of the failed test, set before the run because the window is short.

## Limits

No false warnings measured: the provider publishes only events that met its own criteria. The reference is its last computed miss, not a measurement. Collision probability is not tested here, and SDN-AP's stated uncertainty passes 0 of 38 strict cells. Public element sets only; nothing beyond 3 days. For 2026-11-12 to 11-21 measured solar flux came from the provider's nowcast files, as the plan states.

Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org. Weather: GFZ Potsdam, NOAA SWPC. Aggregates only.
