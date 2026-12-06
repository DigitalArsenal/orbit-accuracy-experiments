# Five-day study (`ap-five-day-accuracy`): withdrawn

**Withdrawn on 2026-11-10** from the SDN-AP site and whitepaper ([stack #284](https://github.com/DigitalArsenal/spacedatanetwork-stack/issues/284)). The figures below tell you nothing about how SDN-AP does on satellites it has not seen. There are three reasons:

1. **It was tuned on the satellites it reports.** The estimator's settings were chosen over 50 rounds (`optimize-50-rounds.mjs`) by scoring each round against the precise orbits of the same satellites that Tables 1 and 2 report. Those two tables are in-sample results.
2. **Nothing was registered first.** `PLAN.md` and these results were committed in the same second (2026-11-09 15:05:44 UTC, commits `6e6d795e` and `2d48e6b3`). Nothing shows the plan, the measure or the groups were fixed before the results existed ([stack #306](https://github.com/DigitalArsenal/spacedatanetwork-stack/issues/306)). This applies to Table 3 too, even though its objects were not used for tuning.
3. **It is a hindcast.** It ran on 2026-11-09, after every reference orbit and element set it scores against was already in our archive.

An earlier version of this page led with the groups where AP did best (for example "2.81x closer" in low orbit). That headline was picked after the results were in. Every group the study measured is shown below, including the ones where AP lost. Overall, on the catalog-wide check (Table 3), **AP was farther off than SGP4**: median 3,798 m for AP against 2,929 m for SGP4 over 841 objects.

## What is measured, and when each input was available

- **Product and arms.** `sdn-ap` 0.6.5 (`MEAN_ELEMENT_THEORY = AP`) is compared against SGP4 run on the newest public element set made before the cutoff.
- **Measure.** `PLAN.md` lists the median 3-D position error, for both arms, first among its metrics. Because of reason 2 above, that ordering cannot be shown to predate the results. Next to the median, each table gives the 68th percentile and the share of objects where AP was closer. No other measure is used here.
- **Tables 1 and 2: reference and cutoffs.** The reference is each satellite's orbit as published by its operator, an analysis center or, for WAAS, the broadcast service. Most satellites are cut off 122 hours before the end of their reference series (series end on or before 2026-11-08). The exceptions are the WAAS geostationary satellites (cut off 2026-10-28 23:55 UTC) and Metop-SG A1 (2026-11-05 23:55 UTC).
- **Table 3: reference and cutoff.** Objects are sampled across the catalog. The cutoff is 2026-11-03 23:59:59 UTC. The reference is each object's public element set of 2026-11-08, evaluated at that set's own epoch. That element set has its own error, so this table compares AP and SGP4 against another element set, not against a precise orbit.
- **Element sets.** Both arms use only element sets whose creation date is before the cutoff. The creation date is when the set became available, not when it was observed.
- **Space weather.** Inputs come from the archived GFZ and NOAA SWPC files in directories dated on or before the cutoff day. The check is by day, not by hour, so a file archived later on the cutoff day could hold values from after the cutoff time.
- **Forecast or nowcast.** Each fit uses only data from before its cutoff, so in that sense each result is a forecast. But for Tables 1 and 2 the fit settings were chosen with the reference orbits already in hand, so they are not forecasts of unseen satellites. Table 3 is a forecast hindcast: its inputs were causal, but its settings were not frozen before its reference existed.
- **Statistics.** Each satellite or object is counted once. No intervals are given.
- **Source.** All figures come from the committed aggregates in `table.json`. The per-object rows were never committed (`PLAN.md` rule 3), so these figures cannot be recomputed from this repository.

Regimes are assigned from the last element set before the cutoff:

| Regime | Rule |
| --- | --- |
| `HEO` | eccentricity ≥ 0.15 |
| `LOW_LEO` | perigee height < 500 km |
| `MID_LEO` | perigee height 500 to 750 km |
| `HIGH_LEO` | perigee height 750 to 2,000 km |
| `GEO` | semi-major axis 38,000 to 46,000 km |
| `MEO` | everything else |

All errors are 3-D position errors in meters. "AP closer on" is the share of objects where AP's error was smaller than SGP4's.

## Table 1: satellites with precise orbits, AP fitted to precise positions or direct observations (in-sample)

Each family is shown at the start (+0 h) and at the longest lead it reached. SatNOGS reached +96 h.

| Family, lead | n | AP median (m) | SGP4 median (m) | AP p68 (m) | SGP4 p68 (m) | AP closer on | Lower median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `SUN_SYNC_POD_LEO` +0h | 1 | 28.2 | 689 | 28.2 | 689 | 100 % | AP |
| `SUN_SYNC_POD_LEO` +120h | 1 | 393 | 1,380 | 393 | 1,380 | 100 % | AP |
| `SATNOGS_OPTICAL_UNSEEDED_LEO` +0h | 2 | 1,990 | 269 | 2,039 | 270 | 0 % | SGP4 |
| `SATNOGS_OPTICAL_UNSEEDED_LEO` +96h | 2 | 5,483 | 519 | 5,782 | 521 | 0 % | SGP4 |
| `WAAS_SBAS_GEO` +0h | 2 | 4,711 | 24,812 | 6,117 | 26,979 | 100 % | AP |
| `WAAS_SBAS_GEO` +120h | 2 | 10,285 | 21,695 | 13,274 | 25,259 | 50 % | AP |
| `ESA_GNSS` +0h | 112 | 12.1 | 950 | 14.9 | 1,923 | 100 % | AP |
| `ESA_GNSS` +120h | 112 | 85.8 | 1,880 | 133 | 2,815 | 99.1 % | AP |
| `COPERNICUS_S1_POD` +0h | 2 | 173 | 345 | 213 | 405 | 50 % | AP |
| `COPERNICUS_S1_POD` +120h | 2 | 4,084 | 5,073 | 5,180 | 5,737 | 50 % | AP |
| `ILRS_SLR_MEO` +0h | 4 | 3.6 | 838 | 3.8 | 1,259 | 100 % | AP |
| `ILRS_SLR_MEO` +120h | 4 | 5.6 | 732 | 8.1 | 1,013 | 100 % | AP |
| `LOW_ORBIT_ALTIMETRY` +0h | 6 | 26.2 | 429 | 33.0 | 622 | 100 % | AP |
| `LOW_ORBIT_ALTIMETRY` +120h | 6 | 1,020 | 1,369 | 1,326 | 1,945 | 66.7 % | AP |

In this table AP was fitted to the reference satellites' own precise positions or observations from before the cutoff, while SGP4 flew a public element set. The two arms had different inputs, and AP's settings were tuned on these satellites.

## Table 2: the same satellites, AP fitted to public element-set histories only (in-sample)

| Regime, lead | n | AP median (m) | SGP4 median (m) | AP p68 (m) | SGP4 p68 (m) | AP closer on | Lower median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| All, +0h | 117 | 684 | 694 | 1,337 | 1,197 | 46.2 % | AP |
| All, +120h | 118 | 1,120 | 1,349 | 1,877 | 2,014 | 59.3 % | AP |
| `HIGH_LEO` +0h | 6 | 150 | 598 | 167 | 608 | 100 % | AP |
| `HIGH_LEO` +120h | 6 | 891 | 474 | 1,546 | 1,841 | 50 % | SGP4 |
| `MID_LEO` +0h | 3 | 47.0 | 221 | 98.2 | 361 | 100 % | AP |
| `MID_LEO` +120h | 3 | 2,985 | 3,195 | 3,468 | 4,166 | 100 % | AP |
| `MEO` +0h | 103 | 844 | 758 | 1,450 | 1,316 | 39.8 % | SGP4 |
| `MEO` +120h | 104 | 1,143 | 1,349 | 1,856 | 1,891 | 57.7 % | AP |
| `HEO` +0h | 2 | 403 | 401 | 421 | 420 | 50 % | SGP4 |
| `HEO` +120h | 2 | 353 | 533 | 397 | 538 | 100 % | AP |
| `GEO` +0h | 3 | 1,457 | 1,710 | 2,521 | 2,685 | 100 % | AP |
| `GEO` +120h | 3 | 1,102 | 3,946 | 2,850 | 5,092 | 66.7 % | AP |

By family at +120 h:

| Family | n | AP median (m) | SGP4 median (m) | AP p68 (m) | SGP4 p68 (m) | AP closer on | Lower median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `SUN_SYNC_POD_LEO` | 1 | 133 | 467 | 133 | 467 | 100 % | AP |
| `ESA_GNSS` | 105 | 1,149 | 1,474 | 1,881 | 2,023 | 57.1 % | AP |
| `COPERNICUS_S1_POD` | 2 | 3,646 | 4,523 | 3,888 | 5,009 | 100 % | AP |
| `ILRS_SLR_MEO` | 4 | 113 | 519 | 150 | 893 | 100 % | AP |
| `LOW_ORBIT_ALTIMETRY` | 6 | 891 | 459 | 1,546 | 1,841 | 50 % | SGP4 |

`table.json` also holds a second run of this table (`tier2WithSolidEarthTidesWasm`). Its medians are within 140 m of the run above in every regime and lead (all objects at +120 h: 1,121 m against 1,120 m).

## Table 3: catalog-wide sample, about 120 hours ahead, scored against later public element sets

These objects were not the satellites used for tuning. Objects were sampled at an even stride from each regime's candidates, aiming for about 150 per regime. To be a candidate, an object needed at least two element sets before the cutoff and one dated 2026-11-08.

| Group | n | Median lead (h) | AP median (m) | SGP4 median (m) | AP p68 (m) | SGP4 p68 (m) | AP closer on | Lower median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| All | 841 | 120.9 | 3,798 | 2,929 | 8,306 | 7,970 | 52.6 % | SGP4 |
| Debris and rocket bodies | 372 | 125.7 | 3,663 | 2,995 | 6,941 | 7,268 | 53.2 % | SGP4 |
| `LOW_LEO` | 140 | 109.7 | 9,595 | 27,000 | 16,066 | 48,743 | 77.9 % | AP |
| `MID_LEO` | 146 | 114 | 5,270 | 6,581 | 8,276 | 9,916 | 67.8 % | AP |
| `HIGH_LEO` | 144 | 115.2 | 1,377 | 727 | 2,275 | 1,327 | 39.6 % | SGP4 |
| `MEO` | 135 | 130.4 | 642 | 824 | 1,251 | 1,194 | 57.8 % | AP |
| `HEO` | 133 | 129.3 | 6,628 | 5,043 | 13,323 | 11,694 | 39.8 % | SGP4 |
| `GEO` | 143 | 126.1 | 6,754 | 2,442 | 10,583 | 4,917 | 32.2 % | SGP4 |

`table.json` also gives these figures after subtracting an assumed error floor for the 2026-11-08 element sets (`deconvM`). That adjustment was chosen after the results, was the only variant computed, and is not used on this page. It does not change which arm has the lower median in any group. For `MEO` it is recorded as zero and was not computed.

## Files

- `table.json`: the aggregates above, plus covariance-containment counts and a summary of the catalog built in the same run.
- `ablation.json`, `optimization.json`: the study's development record. They belong to the withdrawn study, and this page draws no figures from them. Their record-making settings and step names were removed on 2026-12-06 (owner ruling 2026-11-26); every measured figure in them is unchanged.
