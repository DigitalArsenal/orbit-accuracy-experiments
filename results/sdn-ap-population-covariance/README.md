Report. Measure: SDN-AP's own population covariance, fitted on its errors against precise orbits so that an object SDN-AP flies carries a covariance and every approach gets a Pc (owner 2026-12-18). On the held-out half, 5 of 32 judged regime-and-age cells are REALISTIC (mean d²/3 in [0.8, 1.25] and 95 % coverage in [93 %, 97 %]); 12 of 32 put between 90 % and 99 % of errors inside the stated 95 % ellipsoid. Low orbit below 800 km is near its stated coverage (86 % to 98 % inside). Low orbit above 800 km falls short (75 % to 87 %) because of maneuvering altimetry satellites, and MEO and GEO are overconfident (69 % to 88 %). The model ships with these figures beside every row; no result withholds it.

# SDN-AP population covariance (PLAN.md)

Errors: `measure.mjs` on the realism experiment's 2,043 tests and records: SDN-AP 0.7.26 (propagator/sdn-ap wasm 30fda669…), catalog-builder 0.2.25, modules d6de5d905a; the realism experiment's 2,043 tests. Leads 1 h to 192 h; position and velocity error in RTN against operator and laser-ranging reference orbits. 24,406 samples: 11,952 development (each group's tests before its median start) and 12,454 confirmation.

Model age: the time past the middle of the record's fitted span, clamped at 0 (PLAN.md, Amendment). Middle minus seed, per sample: p05 -4.00 d, median -0.00 d, p95 1.25 d.

Model: `sdn-ap-0726-public-v1` (SDN-AP-0.7.26-KC), 39 strata. analysis/gp-error-model 0.20.0 embeds this model as data/sdn-ap-0726-public.erm (space-data-network-modules #442, merge 56183b01).

## 1. The fit (development half)

A cell needs 30 samples from 3 satellites. σ is the fitted 1-σ RTN position.

| Regime | Age | Samples | Satellites | Clipped | k² | σ R / T / N (km) |
|---|---|---:|---:|---:|---:|---|
| LEO-L | 0–0.25 d | 324 | 1 | — | not fitted | — |
| LEO-L | 0.25–0.75 d | 561 | 5 | 1.6 % | 1.02 | 0.0247 / 0.244 / 0.0137 |
| LEO-L | 0.75–1.5 d | 798 | 5 | 3.4 % | 1.54 | 0.0470 / 0.979 / 0.0213 |
| LEO-L | 1.5–2.5 d | 383 | 5 | 2.8 % | 1.56 | 0.0699 / 2.83 / 0.0313 |
| LEO-L | 2.5–4 d | 557 | 5 | 1.6 % | 1.35 | 0.0769 / 6.83 / 0.0373 |
| LEO-L | 4–6 d | 725 | 5 | 2.0 % | 1.30 | 0.108 / 17.5 / 0.0507 |
| LEO-L | 6–8 d | 681 | 5 | 3.3 % | 1.71 | 0.232 / 41.7 / 0.0783 |
| LEO-M | 0–0.25 d | 743 | 8 | 3.4 % | 1.09 | 0.0782 / 0.471 / 0.0618 |
| LEO-M | 0.25–0.75 d | 57 | 8 | 6.6 % | 1.04 | 0.0727 / 1.25 / 0.0475 |
| LEO-M | 0.75–1.5 d | 170 | 8 | 2.9 % | 1.12 | 0.0989 / 1.47 / 0.0641 |
| LEO-M | 1.5–2.5 d | 166 | 8 | 4.6 % | 1.17 | 0.120 / 2.35 / 0.0634 |
| LEO-M | 2.5–4 d | 255 | 8 | 4.1 % | 1.08 | 0.134 / 3.58 / 0.0667 |
| LEO-M | 4–6 d | 335 | 8 | 2.9 % | 1.34 | 0.186 / 7.78 / 0.0772 |
| LEO-M | 6–8 d | 263 | 8 | 1.9 % | 1.41 | 0.227 / 14.2 / 0.0902 |
| LEO-H | 0–0.25 d | 263 | 9 | 3.0 % | 0.950 | 0.0368 / 0.134 / 0.0927 |
| LEO-H | 0.25–0.75 d | 27 | 9 | — | not fitted | — |
| LEO-H | 0.75–1.5 d | 52 | 9 | 5.5 % | 0.832 | 0.0391 / 0.137 / 0.0920 |
| LEO-H | 1.5–2.5 d | 56 | 9 | 6.7 % | 0.900 | 0.0432 / 0.193 / 0.0817 |
| LEO-H | 2.5–4 d | 79 | 9 | 12.2 % | 1.23 | 0.0641 / 0.262 / 0.0940 |
| LEO-H | 4–6 d | 105 | 9 | 12.5 % | 0.911 | 0.0561 / 0.603 / 0.0714 |
| LEO-H | 6–8 d | 84 | 9 | 11.6 % | 1.10 | 0.0741 / 1.16 / 0.0873 |
| MEO | 0–0.25 d | 114 | 5 | 2.6 % | 0.883 | 0.504 / 1.49 / 0.165 |
| MEO | 0.25–0.75 d | 211 | 8 | 18.2 % | 2.22 | 0.0761 / 0.440 / 0.0797 |
| MEO | 0.75–1.5 d | 386 | 10 | 18.4 % | 1.92 | 0.0676 / 0.488 / 0.0755 |
| MEO | 1.5–2.5 d | 345 | 10 | 21.2 % | 1.97 | 0.100 / 0.561 / 0.101 |
| MEO | 2.5–4 d | 372 | 10 | 22.0 % | 1.94 | 0.134 / 0.729 / 0.127 |
| MEO | 4–6 d | 859 | 10 | 6.3 % | 1.52 | 0.494 / 1.50 / 0.100 |
| MEO | 6–8 d | 709 | 10 | 8.8 % | 1.63 | 0.592 / 1.81 / 0.0969 |
| GEO | 0–0.25 d | 21 | 3 | — | not fitted | — |
| GEO | 0.25–0.75 d | 41 | 11 | 0.0 % | 0.832 | 0.0783 / 0.602 / 0.0953 |
| GEO | 0.75–1.5 d | 49 | 16 | 3.9 % | 0.771 | 0.146 / 0.680 / 0.0931 |
| GEO | 1.5–2.5 d | 42 | 18 | 2.3 % | 0.993 | 0.306 / 1.31 / 0.116 |
| GEO | 2.5–4 d | 39 | 18 | 4.9 % | 1.01 | 0.437 / 1.30 / 0.114 |
| GEO | 4–6 d | 55 | 18 | 8.3 % | 0.913 | 0.586 / 1.72 / 0.106 |
| GEO | 6–8 d | 52 | 18 | 11.9 % | 1.05 | 0.800 / 2.44 / 0.104 |
| HEO | 0–0.25 d | 0 | 0 | — | not fitted | — |
| HEO | 0.25–0.75 d | 0 | 0 | — | not fitted | — |
| HEO | 0.75–1.5 d | 0 | 0 | — | not fitted | — |
| HEO | 1.5–2.5 d | 0 | 0 | — | not fitted | — |
| HEO | 2.5–4 d | 0 | 0 | — | not fitted | — |
| HEO | 4–6 d | 0 | 0 | — | not fitted | — |
| HEO | 6–8 d | 0 | 0 | — | not fitted | — |

## 2. Realism on the confirmation half (scored once)

Mean d²/3 should be 1, and 95 % of errors should fall inside the 95 % ellipsoid (median d² 2.37).

| Regime | Age | Samples | Satellites | Mean d²/3 | Inside 95 % | Median d² | Decision |
|---|---|---:|---:|---:|---:|---:|---|
| LEO-L | 0–0.25 d | 364 | 1 | 12.3 | 8.2 % | 33.9 | INSUFFICIENT |
| LEO-L | 0.25–0.75 d | 614 | 5 | 1.05 | 95.4 % | 1.64 | REALISTIC |
| LEO-L | 0.75–1.5 d | 825 | 5 | 0.829 | 94.7 % | 1.10 | REALISTIC |
| LEO-L | 1.5–2.5 d | 390 | 5 | 0.642 | 95.4 % | 0.964 | NOT REALISTIC (underconfident) |
| LEO-L | 2.5–4 d | 537 | 5 | 0.689 | 96.1 % | 1.13 | NOT REALISTIC (underconfident) |
| LEO-L | 4–6 d | 750 | 5 | 0.569 | 98.4 % | 0.972 | NOT REALISTIC (underconfident) |
| LEO-L | 6–8 d | 705 | 5 | 0.540 | 97.4 % | 0.795 | NOT REALISTIC (underconfident) |
| LEO-M | 0–0.25 d | 747 | 8 | 1.24 | 86.2 % | 2.05 | NOT REALISTIC (overconfident) |
| LEO-M | 0.25–0.75 d | 85 | 8 | 1.22 | 91.8 % | 2.54 | NOT REALISTIC (overconfident) |
| LEO-M | 0.75–1.5 d | 189 | 8 | 0.991 | 93.1 % | 1.88 | REALISTIC |
| LEO-M | 1.5–2.5 d | 183 | 8 | 1.46 | 92.3 % | 1.97 | NOT REALISTIC (overconfident) |
| LEO-M | 2.5–4 d | 259 | 8 | 1.33 | 91.5 % | 1.94 | NOT REALISTIC (overconfident) |
| LEO-M | 4–6 d | 358 | 8 | 1.08 | 95.0 % | 1.39 | REALISTIC |
| LEO-M | 6–8 d | 286 | 8 | 1.14 | 95.5 % | 1.08 | REALISTIC |
| LEO-H | 0–0.25 d | 307 | 10 | 1.94 | 86.6 % | 2.88 | NOT REALISTIC (overconfident) |
| LEO-H | 0.25–0.75 d | 16 | 9 | 2.78 | 75.0 % | 1.78 | INSUFFICIENT |
| LEO-H | 0.75–1.5 d | 60 | 10 | 6.84e+4 | 75.0 % | 4.02 | NOT REALISTIC (overconfident) |
| LEO-H | 1.5–2.5 d | 61 | 10 | 3.12e+5 | 77.0 % | 2.69 | NOT REALISTIC (overconfident) |
| LEO-H | 2.5–4 d | 89 | 10 | 4.30e+5 | 84.3 % | 2.13 | NOT REALISTIC (overconfident) |
| LEO-H | 4–6 d | 123 | 10 | 2.85e+6 | 78.9 % | 2.66 | NOT REALISTIC (overconfident) |
| LEO-H | 6–8 d | 101 | 10 | 2.54e+7 | 79.2 % | 2.36 | NOT REALISTIC (overconfident) |
| MEO | 0–0.25 d | 183 | 7 | 7.84 | 88.0 % | 2.95 | NOT REALISTIC (overconfident) |
| MEO | 0.25–0.75 d | 262 | 10 | 98.1 | 78.2 % | 0.852 | NOT REALISTIC (overconfident) |
| MEO | 0.75–1.5 d | 508 | 10 | 101 | 71.7 % | 2.06 | NOT REALISTIC (overconfident) |
| MEO | 1.5–2.5 d | 511 | 10 | 98.8 | 69.9 % | 2.78 | NOT REALISTIC (overconfident) |
| MEO | 2.5–4 d | 538 | 10 | 39.1 | 74.3 % | 2.60 | NOT REALISTIC (overconfident) |
| MEO | 4–6 d | 839 | 10 | 38.2 | 84.9 % | 1.10 | NOT REALISTIC (overconfident) |
| MEO | 6–8 d | 776 | 10 | 33.7 | 83.2 % | 1.31 | NOT REALISTIC (overconfident) |
| GEO | 0–0.25 d | 18 | 10 | 120 | 66.7 % | 3.89 | INSUFFICIENT |
| GEO | 0.25–0.75 d | 83 | 18 | 3.58 | 68.7 % | 3.73 | NOT REALISTIC (overconfident) |
| GEO | 0.75–1.5 d | 105 | 21 | 11.2 | 85.7 % | 2.67 | NOT REALISTIC (overconfident) |
| GEO | 1.5–2.5 d | 80 | 21 | 11.8 | 83.8 % | 2.65 | NOT REALISTIC (overconfident) |
| GEO | 2.5–4 d | 74 | 21 | 39.0 | 83.8 % | 2.58 | NOT REALISTIC (overconfident) |
| GEO | 4–6 d | 109 | 21 | 81.9 | 81.7 % | 3.07 | NOT REALISTIC (overconfident) |
| GEO | 6–8 d | 107 | 21 | 1.48e+3 | 76.6 % | 3.24 | NOT REALISTIC (overconfident) |

HEO strata and cells are carried from `sdn-ap-073-public-v1` and named; no test is in an eccentric orbit.

## 3. By satellite group and lead (confirmation half)

| Group | Lead | n | Satellites | Mean d²/3 | Inside 95 % | Median d² |
|---|---:|---:|---:|---:|---:|---:|
| Low orbit, laser spheres | 1 h | 40 | 6 | 0.616 | 97.5 % | 1.22 |
| Low orbit, laser spheres | 3 h | 40 | 6 | 0.565 | 97.5 % | 1.18 |
| Low orbit, laser spheres | 6 h | 40 | 6 | 0.605 | 97.5 % | 1.25 |
| Low orbit, laser spheres | 12 h | 40 | 6 | 0.615 | 97.5 % | 1.44 |
| Low orbit, laser spheres | 24 h | 40 | 6 | 0.580 | 95.0 % | 0.956 |
| Low orbit, laser spheres | 48 h | 34 | 6 | 0.635 | 97.1 % | 1.21 |
| Low orbit, laser spheres | 72 h | 34 | 6 | 0.662 | 97.1 % | 1.22 |
| Low orbit, laser spheres | 96 h | 34 | 6 | 0.549 | 97.1 % | 0.907 |
| Low orbit, laser spheres | 120 h | 34 | 6 | 0.544 | 97.1 % | 1.03 |
| Low orbit, laser spheres | 144 h | 40 | 6 | 0.696 | 95.0 % | 1.75 |
| Low orbit, laser spheres | 168 h | 35 | 6 | 0.597 | 97.1 % | 1.12 |
| Low orbit, laser spheres | 192 h | 35 | 6 | 0.636 | 100.0 % | 1.24 |
| Low orbit, altimetry | 1 h | 70 | 10 | 1.50 | 91.4 % | 2.69 |
| Low orbit, altimetry | 3 h | 70 | 10 | 1.54 | 91.4 % | 2.76 |
| Low orbit, altimetry | 6 h | 70 | 10 | 1.68 | 84.3 % | 2.24 |
| Low orbit, altimetry | 12 h | 70 | 10 | 1.74 | 88.6 % | 2.43 |
| Low orbit, altimetry | 24 h | 70 | 10 | 3.05 | 81.4 % | 2.96 |
| Low orbit, altimetry | 48 h | 70 | 10 | 5.86e+4 | 77.1 % | 2.91 |
| Low orbit, altimetry | 72 h | 70 | 10 | 2.72e+5 | 74.3 % | 2.41 |
| Low orbit, altimetry | 96 h | 70 | 10 | 5.46e+5 | 80.0 % | 2.35 |
| Low orbit, altimetry | 120 h | 70 | 10 | 9.70e+5 | 78.6 % | 2.22 |
| Low orbit, altimetry | 144 h | 70 | 10 | 4.04e+6 | 80.0 % | 2.47 |
| Low orbit, altimetry | 168 h | 70 | 10 | 1.14e+7 | 78.6 % | 2.27 |
| Low orbit, altimetry | 192 h | 70 | 10 | 2.52e+7 | 75.7 % | 2.50 |
| Strong drag | 1 h | 375 | 5 | 3.02 | 78.9 % | 2.26 |
| Strong drag | 3 h | 375 | 5 | 2.92 | 80.0 % | 1.98 |
| Strong drag | 6 h | 375 | 5 | 2.89 | 81.9 % | 1.48 |
| Strong drag | 12 h | 375 | 5 | 2.98 | 81.1 % | 1.70 |
| Strong drag | 24 h | 375 | 5 | 2.95 | 81.6 % | 0.978 |
| Strong drag | 48 h | 375 | 5 | 1.22 | 87.5 % | 1.09 |
| Strong drag | 72 h | 375 | 5 | 0.725 | 95.7 % | 1.18 |
| Strong drag | 96 h | 375 | 5 | 0.711 | 95.7 % | 1.10 |
| Strong drag | 120 h | 375 | 5 | 0.607 | 97.9 % | 0.972 |
| Strong drag | 144 h | 375 | 5 | 0.590 | 97.1 % | 0.902 |
| Strong drag | 168 h | 375 | 5 | 0.656 | 95.7 % | 0.927 |
| Strong drag | 192 h | 375 | 5 | 1.19 | 92.3 % | 1.22 |
| Near 700 km | 1 h | 134 | 2 | 1.27 | 87.3 % | 2.34 |
| Near 700 km | 3 h | 132 | 2 | 1.36 | 84.8 % | 2.84 |
| Near 700 km | 6 h | 130 | 2 | 1.36 | 87.7 % | 2.41 |
| Near 700 km | 12 h | 130 | 2 | 1.52 | 79.2 % | 2.83 |
| Near 700 km | 24 h | 135 | 2 | 1.52 | 80.0 % | 2.98 |
| Near 700 km | 48 h | 135 | 2 | 1.12 | 92.6 % | 2.25 |
| Near 700 km | 72 h | 135 | 2 | 1.03 | 92.6 % | 2.13 |
| Near 700 km | 96 h | 135 | 2 | 0.985 | 93.3 % | 2.14 |
| Near 700 km | 120 h | 135 | 2 | 0.828 | 94.8 % | 1.67 |
| Near 700 km | 144 h | 135 | 2 | 0.717 | 94.8 % | 1.40 |
| Near 700 km | 168 h | 135 | 2 | 0.640 | 95.6 % | 1.13 |
| Near 700 km | 192 h | 135 | 2 | 0.641 | 97.0 % | 1.06 |
| Laser geodetic | 1 h | 21 | 5 | 0.0760 | 100.0 % | 0.0832 |
| Laser geodetic | 3 h | 21 | 5 | 0.0977 | 100.0 % | 0.0810 |
| Laser geodetic | 6 h | 21 | 5 | 0.0956 | 100.0 % | 0.0849 |
| Laser geodetic | 12 h | 21 | 5 | 0.187 | 95.2 % | 0.0727 |
| Laser geodetic | 24 h | 21 | 5 | 0.0971 | 100.0 % | 0.0507 |
| Laser geodetic | 48 h | 21 | 5 | 0.105 | 100.0 % | 0.0503 |
| Laser geodetic | 72 h | 21 | 5 | 0.0430 | 100.0 % | 0.0203 |
| Laser geodetic | 96 h | 21 | 5 | 0.0575 | 100.0 % | 0.0302 |
| Laser geodetic | 120 h | 21 | 5 | 0.0782 | 100.0 % | 0.0346 |
| Laser geodetic | 144 h | 21 | 5 | 0.0833 | 100.0 % | 0.0266 |
| Laser geodetic | 168 h | 21 | 5 | 0.0787 | 100.0 % | 0.0220 |
| Laser geodetic | 192 h | 21 | 5 | 0.110 | 100.0 % | 0.0431 |
| Navigation (MEO) | 1 h | 347 | 5 | 48.6 | 81.6 % | 1.91 |
| Navigation (MEO) | 3 h | 347 | 5 | 33.8 | 80.7 % | 1.57 |
| Navigation (MEO) | 6 h | 347 | 5 | 83.7 | 80.7 % | 1.92 |
| Navigation (MEO) | 12 h | 347 | 5 | 91.8 | 79.0 % | 2.37 |
| Navigation (MEO) | 24 h | 347 | 5 | 87.8 | 76.7 % | 2.78 |
| Navigation (MEO) | 48 h | 347 | 5 | 57.2 | 74.6 % | 2.60 |
| Navigation (MEO) | 72 h | 347 | 5 | 42.8 | 76.9 % | 1.49 |
| Navigation (MEO) | 96 h | 347 | 5 | 46.4 | 80.1 % | 1.24 |
| Navigation (MEO) | 120 h | 347 | 5 | 45.4 | 80.7 % | 1.32 |
| Navigation (MEO) | 144 h | 347 | 5 | 37.4 | 79.5 % | 1.51 |
| Navigation (MEO) | 168 h | 347 | 5 | 45.6 | 78.7 % | 1.79 |
| Navigation (MEO) | 192 h | 346 | 5 | 59.0 | 76.9 % | 2.13 |
| Inclined geosynchronous | 1 h | 33 | 12 | 10.6 | 75.8 % | 3.03 |
| Inclined geosynchronous | 3 h | 33 | 12 | 21.5 | 72.7 % | 1.69 |
| Inclined geosynchronous | 6 h | 33 | 12 | 34.5 | 60.6 % | 3.16 |
| Inclined geosynchronous | 12 h | 33 | 12 | 3.88 | 75.8 % | 4.24 |
| Inclined geosynchronous | 24 h | 33 | 12 | 7.68 | 84.8 % | 2.89 |
| Inclined geosynchronous | 48 h | 33 | 12 | 7.12 | 87.9 % | 2.57 |
| Inclined geosynchronous | 72 h | 33 | 12 | 3.32 | 87.9 % | 2.82 |
| Inclined geosynchronous | 96 h | 33 | 12 | 4.46 | 87.9 % | 3.07 |
| Inclined geosynchronous | 120 h | 33 | 12 | 42.4 | 84.8 % | 3.24 |
| Inclined geosynchronous | 144 h | 33 | 12 | 100 | 84.8 % | 3.07 |
| Inclined geosynchronous | 168 h | 33 | 12 | 243 | 72.7 % | 3.90 |
| Inclined geosynchronous | 192 h | 33 | 12 | 453 | 69.7 % | 4.57 |
| Geostationary | 1 h | 20 | 9 | 1.22 | 90.0 % | 2.23 |
| Geostationary | 3 h | 20 | 9 | 1.12 | 100.0 % | 3.47 |
| Geostationary | 6 h | 20 | 9 | 1.56 | 80.0 % | 3.99 |
| Geostationary | 12 h | 20 | 9 | 1.41 | 80.0 % | 3.39 |
| Geostationary | 24 h | 22 | 9 | 38.9 | 86.4 % | 2.78 |
| Geostationary | 48 h | 22 | 9 | 36.1 | 86.4 % | 1.81 |
| Geostationary | 72 h | 21 | 9 | 125 | 76.2 % | 2.59 |
| Geostationary | 96 h | 22 | 9 | 175 | 72.7 % | 2.91 |
| Geostationary | 120 h | 21 | 9 | 232 | 71.4 % | 3.80 |
| Geostationary | 144 h | 21 | 9 | 249 | 66.7 % | 4.33 |
| Geostationary | 168 h | 21 | 9 | 7.02e+3 | 61.9 % | 5.15 |
| Geostationary | 192 h | 21 | 9 | 7.23e+3 | 52.4 % | 6.74 |

## Reading it

- The mean d²/3 in low orbit above 800 km and in MEO is set by a few maneuvering or mismodelled satellites: their medians sit near 2.37 while their means run to 10⁶. A maneuver is outside any population covariance, as in CARA's practice. The clipped share of each cell is stated above.
- Where coverage is below 95 % (MEO, GEO, low orbit above 800 km) the covariance is too small. A Pc from it can be too low when the miss is several σ away, and too high in the dilution region. The row's realism figures say which cells these are.
- A record states neither its seed nor its recipe, so the age counts from the middle of its fitted span. A record that states its seed would make the age exact.

## Provenance

```json
{
  "experimentCommit": "2c49e2d36d76f0a0bc1b07d50bbba599bdd7ce33",
  "scriptsSha256": {
    "measure.mjs": "019c758f6acca85d21c133f66efae19842e697d53985c38723541e54a3b3117b",
    "fit.mjs": "ee507bc25682d6febb83f77134903e1457d9320b4ae6edbfb124cfe640d6a53c",
    "report.mjs": "758d732a9ece228eec7bdd62ab6173e9c771576ff8a57c35667b867a14fc3eb7",
    "PLAN.md": "04722096649456b602323bf311bae4eba42c237b880cf5fa4e5b528a2e2a3348"
  },
  "modelSha256": "643ed58ee88cd56b312d0113a6304a5949fb70bb40841b6b25eab0cc81581266",
  "fitReportSha256": "1b9e695ecdb8f9168225d4102c4511ecd00e0a9cce136e654193c0ce827c7674",
  "errorRowsSha256": {
    "rows-0.jsonl": "e1391b6b96352d2a3413ed759ae2931c804f4f526cd3b437be92d8aa4ac1c725",
    "rows-1.jsonl": "169454cade381db6fc318757fc34cffcc04ae94a3dde0289144e920651d17ad5",
    "rows-2.jsonl": "668ba339425f953a87181f61fa10f116ce10c945926620aed7237baa3f4cc922",
    "rows-3.jsonl": "2ad010ab79ae35e0c69b885450e6d928ac25d39bd56f0707a21df091cb457829",
    "rows-4.jsonl": "a3ccd7b37b1a369c0d0c5a9968284f5326d5d5d29f59e0f4cc7504ccfaedcf56",
    "rows-5.jsonl": "b34c3e637e6281ad140209e5c6da95db6eec8f1c78d61becb23a34e64d67ba2d",
    "rows-6.jsonl": "596529485f15e05af203e47b2e3bd664db697d265990d5f1c11ba673f7e83b82",
    "rows-7.jsonl": "616beb3f09a062d9114b125dcf7fe01b904cc8aeb7ce46e3cc0b4a48ee4ff5be",
    "rows-8.jsonl": "6037f7c5c81d84b51494b2af7df0df19f06301a896a90defe8e023a395b8ce06",
    "rows-9.jsonl": "5864a19b33759c0519508e13b97a0eac32b3ae0ef25371ba847c55a9ac516101",
    "rows-10.jsonl": "ac5d10f8203d5f80c0551b7927521a494d2c6232effb7d5a4d1bc9bf7b96758b",
    "rows-11.jsonl": "96b3c7a7f0c5e1b72bbdea32d674be4afc456ccc8cc68003f5ddf63f7ae23311",
    "rows-12.jsonl": "54b7fc2742d680133d1dd13e21c51231e352baf76cec9e0c52c8b7f2f6797e18",
    "rows-13.jsonl": "472c9545da0497499cf5dacd9f6a0208e7365bcdc4f9d257f639c02ae22799bf",
    "rows-14.jsonl": "ae37edaa53a727d8dde302127d49174bcd79c9349d066c5fd77ed14dc2583578",
    "rows-15.jsonl": "d9af3691fddacafe3fb24a79d7c3e8150eab3c3b086fc4052f810d6ffa71e25f",
    "rows-16.jsonl": "c7a81ad3fe69cb136a9e0b814bb09101c7f5810003367c443e1f39d05d081f68",
    "rows-17.jsonl": "92d864ace3650feaba20e4b2d174de33e4194e21efc9f5a96f8d97539a81e8da",
    "rows-18.jsonl": "9c278a91d8e36dd14522223e44b3a8dc769617a71ac1bc044adb126523de782a",
    "rows-19.jsonl": "ca83e47bb17b8bd7e60b6e7435c6d07faa0c0120301677e6a6d1dde835e6e2ff"
  },
  "records": "SDN-AP 0.7.26 (propagator/sdn-ap wasm 30fda669…), catalog-builder 0.2.25, modules d6de5d905a; the realism experiment's 2,043 tests",
  "module": "analysis/gp-error-model 0.20.0 embeds this model as data/sdn-ap-0726-public.erm (space-data-network-modules #442, merge 56183b01)"
}
```
