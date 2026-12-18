Report. Measure: whether the position uncertainty an SDN-AP record states is realistic, for records the catalog builder made from public element sets only (no tracking data), judged against operator and laser-ranging reference orbits at leads of 1 h to 5 days. Gaussian realism (the preregistered Cramer-von Mises test of d^2 against chi-square(3)): the records as published pass 0 of 45 judged cells; the best of four models fitted on the development half passes 7 of 27 there, so none was carried to confirmation. Calibrated containment (Amendment 3, rule fixed on the development half, applied once to the confirmation half): the stated 99 % region held in 27 of 27 judged cells; the stated 95 % region held in 19, fell short in 4 and was wider than needed in 4.

# Public-set covariance realism (PLAN.md)

Records: SDN-AP propagator/sdn-ap from modules d6de5d905a (wasm 30fda66964157b2ad03b98b1b03bc5e82719ee5d9ae3464392d86bddc6e6cfa5), built by flows/catalog-builder (wasm cae200bb85ff6f87b8f0be8cc4ace5298a466c998acdfa0f1414a1cd588931c2) from Space-Track gp_history sets created before each test's start; 2043 tests on 54 satellites, starts 2025-10-04 to 2026-05-31, the tests of the site's public-only benchmark. Each record is a retrospective forecast: only sets created before the start were read; the reference orbits were read only to score. Reference orbits: operator ephemerides and laser-ranging/precise orbit products in the SDN archive, matched within 150 s of each lead.

## 1. The records as published (all tests)

Mean d^2/3 should be 1, and 95 % of tests should fall inside the 95 % ellipsoid.

| Group | Lead | n | Satellites | No covariance | Mean d^2/3 | Inside 95 % | Median d^2 | CvM |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Low orbit, laser spheres | 1 h | 78 | 6 | 1 | 0.0146 | 100.0 % | 0.0225 | fails |
| Low orbit, laser spheres | 3 h | 78 | 6 | 1 | 0.0143 | 100.0 % | 0.0206 | fails |
| Low orbit, laser spheres | 6 h | 77 | 6 | 1 | 0.0147 | 100.0 % | 0.0211 | fails |
| Low orbit, laser spheres | 12 h | 76 | 6 | 1 | 0.0141 | 100.0 % | 0.0250 | fails |
| Low orbit, laser spheres | 24 h | 78 | 6 | 1 | 0.0154 | 100.0 % | 0.0295 | fails |
| Low orbit, laser spheres | 48 h | 72 | 6 | 1 | 0.0197 | 100.0 % | 0.0354 | fails |
| Low orbit, laser spheres | 72 h | 72 | 6 | 1 | 0.0241 | 100.0 % | 0.0482 | fails |
| Low orbit, laser spheres | 96 h | 72 | 6 | 1 | 0.0298 | 100.0 % | 0.0482 | fails |
| Low orbit, laser spheres | 120 h | 72 | 6 | 1 | 0.0323 | 100.0 % | 0.0556 | fails |
| Low orbit, altimetry | 1 h | 133 | 10 | 1 | 0.104 | 98.5 % | 0.0661 | fails |
| Low orbit, altimetry | 3 h | 133 | 10 | 1 | 0.141 | 97.7 % | 0.0588 | fails |
| Low orbit, altimetry | 6 h | 133 | 10 | 1 | 0.146 | 98.5 % | 0.0650 | fails |
| Low orbit, altimetry | 12 h | 133 | 10 | 1 | 0.229 | 97.7 % | 0.0730 | fails |
| Low orbit, altimetry | 24 h | 133 | 10 | 1 | 0.445 | 97.0 % | 0.0801 | fails |
| Low orbit, altimetry | 48 h | 133 | 10 | 1 | 1.02e+3 | 91.7 % | 0.104 | fails |
| Low orbit, altimetry | 72 h | 133 | 10 | 1 | 7.72e+3 | 86.4 % | 0.131 | fails |
| Low orbit, altimetry | 96 h | 133 | 10 | 1 | 1.41e+4 | 86.4 % | 0.139 | fails |
| Low orbit, altimetry | 120 h | 133 | 10 | 1 | 2.84e+4 | 85.6 % | 0.207 | fails |
| Strong drag | 1 h | 745 | 5 | 0 | 0.108 | 99.7 % | 0.0647 | fails |
| Strong drag | 3 h | 745 | 5 | 0 | 0.132 | 99.7 % | 0.0750 | fails |
| Strong drag | 6 h | 745 | 5 | 0 | 0.182 | 99.6 % | 0.103 | fails |
| Strong drag | 12 h | 745 | 5 | 0 | 0.329 | 98.3 % | 0.167 | fails |
| Strong drag | 24 h | 745 | 5 | 0 | 0.830 | 94.5 % | 0.414 | fails |
| Strong drag | 48 h | 745 | 5 | 0 | 2.63 | 81.1 % | 1.10 | fails |
| Strong drag | 72 h | 745 | 5 | 0 | 3.87 | 73.7 % | 1.92 | fails |
| Strong drag | 96 h | 745 | 5 | 0 | 4.77 | 69.7 % | 2.44 | fails |
| Strong drag | 120 h | 745 | 5 | 0 | 5.53 | 67.9 % | 3.02 | fails |
| Near 700 km | 1 h | 268 | 2 | 10 | 0.157 | 98.8 % | 0.0955 | not judged |
| Near 700 km | 3 h | 261 | 2 | 10 | 0.180 | 98.8 % | 0.123 | not judged |
| Near 700 km | 6 h | 260 | 2 | 10 | 0.211 | 98.8 % | 0.139 | not judged |
| Near 700 km | 12 h | 260 | 2 | 10 | 0.298 | 98.0 % | 0.163 | not judged |
| Near 700 km | 24 h | 267 | 2 | 10 | 0.489 | 96.1 % | 0.264 | not judged |
| Near 700 km | 48 h | 267 | 2 | 9 | 1.19 | 93.8 % | 0.536 | not judged |
| Near 700 km | 72 h | 267 | 2 | 9 | 2.12 | 87.2 % | 1.02 | not judged |
| Near 700 km | 96 h | 267 | 2 | 10 | 2.57 | 82.1 % | 1.37 | not judged |
| Near 700 km | 120 h | 267 | 2 | 10 | 2.18 | 82.1 % | 1.18 | not judged |
| Laser geodetic | 1 h | 39 | 5 | 1 | 4.22 | 97.4 % | 0.000132 | not judged |
| Laser geodetic | 3 h | 39 | 5 | 1 | 4.19 | 94.7 % | 0.000164 | not judged |
| Laser geodetic | 6 h | 39 | 5 | 1 | 5.30 | 94.7 % | 0.000103 | not judged |
| Laser geodetic | 12 h | 39 | 5 | 1 | 2.52 | 97.4 % | 0.000127 | not judged |
| Laser geodetic | 24 h | 39 | 5 | 1 | 3.86 | 97.4 % | 0.000142 | not judged |
| Laser geodetic | 48 h | 39 | 5 | 1 | 2.80 | 94.7 % | 0.000194 | not judged |
| Laser geodetic | 72 h | 39 | 5 | 1 | 0.967 | 97.4 % | 0.000234 | not judged |
| Laser geodetic | 96 h | 39 | 5 | 1 | 1.58 | 94.7 % | 0.000253 | not judged |
| Laser geodetic | 120 h | 39 | 5 | 1 | 0.623 | 97.4 % | 0.000345 | not judged |
| Navigation (MEO) | 1 h | 693 | 5 | 13 | 1.09 | 98.5 % | 0.000398 | fails |
| Navigation (MEO) | 3 h | 693 | 5 | 13 | 0.812 | 98.4 % | 0.000406 | fails |
| Navigation (MEO) | 6 h | 693 | 5 | 13 | 1.38 | 98.2 % | 0.000483 | fails |
| Navigation (MEO) | 12 h | 693 | 5 | 13 | 1.40 | 98.4 % | 0.000496 | fails |
| Navigation (MEO) | 24 h | 693 | 5 | 13 | 1.43 | 98.4 % | 0.000614 | fails |
| Navigation (MEO) | 48 h | 693 | 5 | 13 | 1.71 | 98.1 % | 0.000927 | fails |
| Navigation (MEO) | 72 h | 693 | 5 | 13 | 2.15 | 98.4 % | 0.00119 | fails |
| Navigation (MEO) | 96 h | 693 | 5 | 13 | 2.07 | 98.5 % | 0.00139 | fails |
| Navigation (MEO) | 120 h | 693 | 5 | 13 | 2.47 | 98.4 % | 0.00161 | fails |
| Inclined geosynchronous | 1 h | 50 | 12 | 1 | 0.000109 | 100.0 % | 0.0000283 | fails |
| Inclined geosynchronous | 3 h | 50 | 12 | 1 | 0.000108 | 100.0 % | 0.0000290 | fails |
| Inclined geosynchronous | 6 h | 50 | 12 | 1 | 0.0000932 | 100.0 % | 0.0000353 | fails |
| Inclined geosynchronous | 12 h | 50 | 12 | 1 | 0.0000335 | 100.0 % | 0.0000382 | fails |
| Inclined geosynchronous | 24 h | 50 | 12 | 1 | 0.000122 | 100.0 % | 0.0000452 | fails |
| Inclined geosynchronous | 48 h | 50 | 12 | 1 | 0.000109 | 100.0 % | 0.0000718 | fails |
| Inclined geosynchronous | 72 h | 50 | 12 | 1 | 0.0000925 | 100.0 % | 0.000110 | fails |
| Inclined geosynchronous | 96 h | 50 | 12 | 1 | 0.0000858 | 100.0 % | 0.000151 | fails |
| Inclined geosynchronous | 120 h | 50 | 12 | 1 | 0.00296 | 100.0 % | 0.000160 | fails |
| Geostationary | 1 h | 32 | 9 | 0 | 0.00000908 | 100.0 % | 0.00000736 | not judged |
| Geostationary | 3 h | 32 | 9 | 0 | 0.00000983 | 100.0 % | 0.00000787 | not judged |
| Geostationary | 6 h | 32 | 9 | 0 | 0.0000118 | 100.0 % | 0.0000105 | not judged |
| Geostationary | 12 h | 32 | 9 | 0 | 0.0000131 | 100.0 % | 0.0000125 | not judged |
| Geostationary | 24 h | 34 | 9 | 0 | 0.000414 | 100.0 % | 0.0000143 | not judged |
| Geostationary | 48 h | 35 | 9 | 0 | 0.00146 | 100.0 % | 0.0000373 | not judged |
| Geostationary | 72 h | 33 | 9 | 0 | 0.00366 | 100.0 % | 0.0000575 | not judged |
| Geostationary | 96 h | 35 | 9 | 0 | 0.00632 | 100.0 % | 0.0000949 | not judged |
| Geostationary | 120 h | 34 | 9 | 0 | 0.00991 | 100.0 % | 0.000121 | not judged |

Judged cells: 45; pass CvM: 0; inside SPEC 12.7's band: 1.

## 2. Models fitted on the development half (development half only)

The split is within each group: a test is in the development half when its start is before its group's median start (Amendment 1).

| Model | What it is | Judged | Pass CvM | Inside SPEC 12.7 band |
|---|---|---:|---:|---:|
| v2 | the object's own set-to-set disagreement curve x one factor per orbit class, lead and axis | 27 | 2 | 0 |
| v3 | v2 x fit residual^beta per orbit class | 27 | 7 | 0 |
| v4 | the object's own record-against-later-sets curve (lags 2, 4, 6 d) x one factor per class, lead and axis | 27 | 4 | 0 |
| v5 | v4 x fit residual^beta per orbit class | 27 | 4 | 0 |

Share inside the stated 95 % ellipsoid, development half, per model (judged cells only):

| Group | Lead | v2 | v3 | v4 | v5 |
|---|---:|---:|---:|---:|---:|
| Low orbit, altimetry | 1 h | 74.6 % | 71.4 % | 68.3 % | 65.1 % |
| Low orbit, altimetry | 3 h | 77.8 % | 76.2 % | 65.1 % | 61.9 % |
| Low orbit, altimetry | 6 h | 71.4 % | 69.8 % | 71.4 % | 73.0 % |
| Low orbit, altimetry | 12 h | 76.2 % | 74.6 % | 79.4 % | 74.6 % |
| Low orbit, altimetry | 24 h | 73.0 % | 74.6 % | 88.9 % | 85.7 % |
| Low orbit, altimetry | 48 h | 74.6 % | 71.4 % | 81.0 % | 74.6 % |
| Low orbit, altimetry | 72 h | 73.0 % | 73.0 % | 76.2 % | 74.6 % |
| Low orbit, altimetry | 96 h | 76.2 % | 76.2 % | 71.4 % | 69.8 % |
| Low orbit, altimetry | 120 h | 68.3 % | 66.7 % | 68.3 % | 65.1 % |
| Strong drag | 1 h | 76.8 % | 86.8 % | 70.0 % | 75.9 % |
| Strong drag | 3 h | 80.3 % | 85.9 % | 74.6 % | 76.8 % |
| Strong drag | 6 h | 78.6 % | 87.8 % | 72.7 % | 75.7 % |
| Strong drag | 12 h | 78.6 % | 91.1 % | 81.1 % | 88.6 % |
| Strong drag | 24 h | 82.4 % | 90.3 % | 86.2 % | 87.8 % |
| Strong drag | 48 h | 80.8 % | 88.1 % | 85.9 % | 87.3 % |
| Strong drag | 72 h | 82.4 % | 89.2 % | 86.8 % | 88.1 % |
| Strong drag | 96 h | 82.2 % | 87.3 % | 81.1 % | 81.6 % |
| Strong drag | 120 h | 85.7 % | 86.2 % | 77.8 % | 77.8 % |
| Navigation (MEO) | 1 h | 55.8 % | 64.2 % | 46.5 % | 54.0 % |
| Navigation (MEO) | 3 h | 60.7 % | 68.5 % | 48.8 % | 55.5 % |
| Navigation (MEO) | 6 h | 56.6 % | 62.4 % | 46.8 % | 54.0 % |
| Navigation (MEO) | 12 h | 56.4 % | 67.6 % | 44.2 % | 55.8 % |
| Navigation (MEO) | 24 h | 57.2 % | 67.1 % | 51.2 % | 55.5 % |
| Navigation (MEO) | 48 h | 59.5 % | 69.9 % | 51.4 % | 55.8 % |
| Navigation (MEO) | 72 h | 61.6 % | 68.2 % | 51.4 % | 58.4 % |
| Navigation (MEO) | 96 h | 60.1 % | 69.9 % | 51.4 % | 56.6 % |
| Navigation (MEO) | 120 h | 59.5 % | 68.8 % | 50.9 % | 55.8 % |

## 3. Calibrated containment (Amendment 3; confirmation half, scored once)

Rule: k_p per orbit class and lead = development-half p-quantile of d^2 / chi2_3(p), on model v3's shape. A cell holds when p lies inside the Wilson 95 % interval of the observed share; "short" means the interval lies below p (the region is too small), "wide" that it lies above.

| Group | Lead | n | Satellites | Inside stated 95 % | Reading | Inside stated 99 % | Reading |
|---|---:|---:|---:|---:|---|---:|---|
| Navigation (MEO) | 1 h | 347 | 5 | 96.0 % | holds | 98.6 % | holds |
| Navigation (MEO) | 3 h | 347 | 5 | 96.0 % | holds | 98.9 % | holds |
| Navigation (MEO) | 6 h | 347 | 5 | 96.5 % | holds | 98.6 % | holds |
| Navigation (MEO) | 12 h | 347 | 5 | 92.2 % | short | 99.1 % | holds |
| Navigation (MEO) | 24 h | 347 | 5 | 94.0 % | holds | 99.4 % | holds |
| Navigation (MEO) | 48 h | 347 | 5 | 95.4 % | holds | 99.1 % | holds |
| Navigation (MEO) | 72 h | 347 | 5 | 96.8 % | holds | 99.4 % | holds |
| Navigation (MEO) | 96 h | 347 | 5 | 96.5 % | holds | 100.0 % | holds |
| Navigation (MEO) | 120 h | 347 | 5 | 97.4 % | wide | 100.0 % | holds |
| Low orbit, altimetry | 1 h | 70 | 10 | 92.9 % | holds | 100.0 % | holds |
| Low orbit, altimetry | 3 h | 70 | 10 | 95.7 % | holds | 100.0 % | holds |
| Low orbit, altimetry | 6 h | 70 | 10 | 95.7 % | holds | 100.0 % | holds |
| Low orbit, altimetry | 12 h | 70 | 10 | 94.3 % | holds | 100.0 % | holds |
| Low orbit, altimetry | 24 h | 70 | 10 | 92.9 % | holds | 100.0 % | holds |
| Low orbit, altimetry | 48 h | 70 | 10 | 90.0 % | holds | 98.6 % | holds |
| Low orbit, altimetry | 72 h | 70 | 10 | 87.1 % | short | 98.6 % | holds |
| Low orbit, altimetry | 96 h | 70 | 10 | 90.0 % | holds | 97.1 % | holds |
| Low orbit, altimetry | 120 h | 70 | 10 | 92.9 % | holds | 98.6 % | holds |
| Strong drag | 1 h | 375 | 5 | 90.4 % | short | 98.4 % | holds |
| Strong drag | 3 h | 375 | 5 | 92.8 % | holds | 98.7 % | holds |
| Strong drag | 6 h | 375 | 5 | 96.8 % | holds | 98.4 % | holds |
| Strong drag | 12 h | 375 | 5 | 92.5 % | short | 99.2 % | holds |
| Strong drag | 24 h | 375 | 5 | 94.1 % | holds | 100.0 % | holds |
| Strong drag | 48 h | 375 | 5 | 97.6 % | wide | 100.0 % | holds |
| Strong drag | 72 h | 375 | 5 | 97.3 % | wide | 100.0 % | holds |
| Strong drag | 96 h | 375 | 5 | 95.7 % | holds | 100.0 % | holds |
| Strong drag | 120 h | 375 | 5 | 98.9 % | wide | 100.0 % | holds |

95 % region: holds 19, short 4, wide 4. 99 % region: holds 27, short 0, wide 0. Groups with fewer than 5 satellites (laser spheres, near 700 km, laser geodetic, inclined geosynchronous, geostationary) are not judged.

Factors k_p (development half), by orbit class and lead:

| Class/lead | k_0.95 | k_0.99 |
|---|---:|---:|
| LEO-low/1 h | 1.536 | 2.022 |
| LEO-low/3 h | 1.745 | 2.812 |
| LEO-low/6 h | 1.745 | 1.782 |
| LEO-low/12 h | 1.613 | 2.575 |
| LEO-low/24 h | 1.381 | 2.296 |
| LEO-low/48 h | 1.611 | 3.001 |
| LEO-low/72 h | 1.721 | 3.247 |
| LEO-low/96 h | 1.705 | 2.921 |
| LEO-low/120 h | 2.191 | 3.772 |
| LEO-high/1 h | 2.708 | 19.5 |
| LEO-high/3 h | 3.354 | 22.91 |
| LEO-high/6 h | 2.701 | 13.82 |
| LEO-high/12 h | 2.931 | 27.69 |
| LEO-high/24 h | 2.988 | 60.52 |
| LEO-high/48 h | 4.596 | 106 |
| LEO-high/72 h | 10.97 | 261 |
| LEO-high/96 h | 17.62 | 281.4 |
| LEO-high/120 h | 39.3 | 284.4 |
| MEO/1 h | 12.9 | 50.87 |
| MEO/3 h | 9.135 | 30.78 |
| MEO/6 h | 13.54 | 82.82 |
| MEO/12 h | 10.02 | 112.3 |
| MEO/24 h | 13.91 | 122.4 |
| MEO/48 h | 14.48 | 98.05 |
| MEO/72 h | 23.13 | 164 |
| MEO/96 h | 20.51 | 469.5 |
| MEO/120 h | 25.06 | 468.4 |
| GEO/1 h | 3.476 | 2.675 |
| GEO/3 h | 8.445 | 6.417 |
| GEO/6 h | 5.316 | 9.035 |
| GEO/12 h | 1.821 | 1.614 |
| GEO/24 h | 1.923 | 1.674 |
| GEO/48 h | 1.297 | 3.965 |
| GEO/72 h | 1.178 | 4.098 |
| GEO/96 h | 2.723 | 2.622 |
| GEO/120 h | 7.235 | 12.49 |

## What this means

- A record built from public element sets alone cannot state a Gaussian covariance that is realistic object by object: on the development half the errors have much heavier tails than any of the four models, because the largest errors come in episodes that neither the sets' disagreement with each other (v2) nor the record's disagreement with later sets (v4) predicts. For example NORAD 43058, median error at 1 h by month of start: 2026-01 954 m (25), 2026-02 166 m (25), 2026-03 384 m (29), 2026-04 306 m (25), 2026-05 1664 m (27).
- Collision probability needs a realistic Gaussian covariance, so it stays withheld for these records.
- A containment region calibrated by orbit class and lead can be stated: its 99 % level held in every judged cell of the confirmation half. It is a population statement for a class, not a per-object covariance.

Provenance: table.json, block "provenance".
