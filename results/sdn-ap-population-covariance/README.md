Report. Measure (named before confirmation): SDN-AP 0.7.26's population covariance (`sdn-ap-0726-public-v2`), fitted on retrospective-forecast errors against independent precise orbits using exact seed-element-set epoch age (`$OCM SEED_SETS[i].EPOCH`, #2884), zero pre-fit clipping, and diagonal RTN second moments scaled by unclipped `k²`. On the held-out confirmation half (scored once after freezing on development), **0 of 38** judged regime-and-age cells are REALISTIC (mean d²/3 in [0.8, 1.25] and 95 % coverage in [93 %, 97 %]), **10 of 38** lie in [93 %, 97 %], and **30 of 38** put between 90 % and 99 % of errors inside the stated 95 % ellipsoid (vs v1's 5 of 32 judged cells and 0 HEO tests).

# SDN-AP population covariance (PLAN.md Amendment 2)

Errors: SDN-AP 0.7.26 + catalog-builder 0.2.25; 2043 LEO/MEO/GEO tests (2025-10-04..2026-05-31) + 214 HEO THEMIS A/D/E tests (2026-09-06..2026-12-03, NASA SPDF SSCWeb GEI J2000 1-min truth, archived 2026-10-25..2026-12-17). Retrospective forecasts: every test builds its SDN-AP record strictly from public GP sets with creationMs <= cutoffMs && epochMs < cutoffMs and archived space-weather cutoffs <= cutoffDate; truth orbits were never used by any program. Leads 1 h to 192 h; position and velocity error in RTN. 26,524 samples: 12,837 development (each group's tests before its median start) and 13,687 confirmation.

Model age (#2884): exact time past the seed element set's epoch (`$OCM SEED_SETS[i].EPOCH`), clamped at 0. (Diagnostic: fit-middle minus seed epoch was p05 -4.00 d, median -0.00 d, p95 1.25 d.)

Model: `sdn-ap-0726-public-v2` (SDN-AP-0.7.26-DIAG-KC), 38 strata. analysis/gp-error-model 0.22.0 embeds this model as data/sdn-ap-0726-public.erm. Estimator (unclipped diagonal 6x6 RTN second moment + unclipped 95% coverage scale k^2) chosen strictly on 5-fold time-blocked CV inside the development half across 14 candidate variants; confirmation half scored once after freezing.

## 1. The fit (development half)

A cell needs 30 samples from 3 satellites. Zero pre-fit clipping; σ is the fitted 1-σ diagonal RTN position.

| Regime | Age | Samples | Satellites | Clipped | k² | σ R / T / N (km) |
|---|---|---:|---:|---:|---:|---|
| LEO-L | 0–0.25 d | 139 | 5 | 0.0 % | 1.39 | 0.0856 / 0.309 / 0.0248 |
| LEO-L | 0.25–0.75 d | 1057 | 5 | 0.0 % | 1.67 | 0.0733 / 0.555 / 0.0236 |
| LEO-L | 0.75–1.5 d | 580 | 5 | 0.0 % | 1.54 | 0.0742 / 2.32 / 0.0260 |
| LEO-L | 1.5–2.5 d | 388 | 5 | 0.0 % | 1.15 | 0.0685 / 4.32 / 0.0269 |
| LEO-L | 2.5–4 d | 413 | 5 | 0.0 % | 1.08 | 0.0711 / 9.01 / 0.0334 |
| LEO-L | 4–6 d | 740 | 5 | 0.0 % | 1.08 | 0.122 / 19.6 / 0.0457 |
| LEO-L | 6–8 d | 740 | 5 | 0.0 % | 1.11 | 0.363 / 41.4 / 0.0646 |
| LEO-M | 0–0.25 d | 97 | 6 | 0.0 % | 1.06 | 0.0847 / 0.395 / 0.0654 |
| LEO-M | 0.25–0.75 d | 426 | 8 | 0.0 % | 0.826 | 0.0648 / 0.524 / 0.105 |
| LEO-M | 0.75–1.5 d | 292 | 8 | 0.0 % | 1.14 | 0.0806 / 1.45 / 0.0871 |
| LEO-M | 1.5–2.5 d | 183 | 8 | 0.0 % | 0.818 | 0.0829 / 1.91 / 0.139 |
| LEO-M | 2.5–4 d | 201 | 8 | 0.0 % | 0.951 | 0.106 / 3.63 / 0.157 |
| LEO-M | 4–6 d | 346 | 8 | 0.0 % | 1.15 | 0.148 / 6.29 / 0.151 |
| LEO-M | 6–8 d | 347 | 8 | 0.0 % | 1.20 | 0.182 / 10.5 / 0.172 |
| LEO-H | 0–0.25 d | 22 | 8 | — | not fitted | — |
| LEO-H | 0.25–0.75 d | 123 | 9 | 0.0 % | 0.827 | 0.0329 / 0.147 / 0.0887 |
| LEO-H | 0.75–1.5 d | 126 | 9 | 0.0 % | 0.780 | 0.0364 / 0.785 / 0.0774 |
| LEO-H | 1.5–2.5 d | 60 | 9 | 0.0 % | 0.814 | 0.0422 / 1.11 / 0.0896 |
| LEO-H | 2.5–4 d | 87 | 9 | 0.0 % | 0.989 | 0.0454 / 2.42 / 0.0829 |
| LEO-H | 4–6 d | 120 | 9 | 0.0 % | 1.46 | 0.0767 / 4.54 / 0.101 |
| LEO-H | 6–8 d | 120 | 9 | 0.0 % | 2.02 | 0.125 / 8.00 / 0.114 |
| MEO | 0–0.25 d | 6 | 2 | — | not fitted | — |
| MEO | 0.25–0.75 d | 322 | 9 | 0.0 % | 1.68 | 0.370 / 1.06 / 0.0919 |
| MEO | 0.75–1.5 d | 705 | 9 | 0.0 % | 1.37 | 0.450 / 1.38 / 0.164 |
| MEO | 1.5–2.5 d | 640 | 9 | 0.0 % | 1.76 | 0.615 / 2.09 / 0.221 |
| MEO | 2.5–4 d | 670 | 10 | 0.0 % | 1.61 | 0.663 / 1.82 / 0.219 |
| MEO | 4–6 d | 728 | 10 | 0.0 % | 1.59 | 0.667 / 2.47 / 0.201 |
| MEO | 6–8 d | 728 | 10 | 0.0 % | 1.41 | 0.718 / 2.56 / 0.182 |
| GEO | 0–0.25 d | 0 | 0 | — | not fitted | — |
| GEO | 0.25–0.75 d | 47 | 12 | 0.0 % | 1.04 | 0.127 / 0.691 / 0.185 |
| GEO | 0.75–1.5 d | 53 | 15 | 0.0 % | 1.53 | 0.224 / 0.967 / 0.152 |
| GEO | 1.5–2.5 d | 50 | 18 | 0.0 % | 2.39 | 0.993 / 7.11 / 0.199 |
| GEO | 2.5–4 d | 40 | 18 | 0.0 % | 1.16 | 0.561 / 2.57 / 0.127 |
| GEO | 4–6 d | 60 | 18 | 0.0 % | 1.23 | 0.984 / 4.78 / 0.135 |
| GEO | 6–8 d | 60 | 18 | 0.0 % | 0.814 | 1.10 / 13.3 / 0.104 |
| HEO | 0–0.25 d | 0 | 0 | — | not fitted | — |
| HEO | 0.25–0.75 d | 34 | 3 | 0.0 % | 1.15 | 9.85 / 19.5 / 2.79 |
| HEO | 0.75–1.5 d | 124 | 3 | 0.0 % | 1.63 | 24.4 / 31.5 / 3.48 |
| HEO | 1.5–2.5 d | 123 | 3 | 0.0 % | 1.16 | 15.7 / 18.9 / 3.27 |
| HEO | 2.5–4 d | 130 | 3 | 0.0 % | 1.24 | 14.5 / 21.1 / 2.78 |
| HEO | 4–6 d | 171 | 3 | 0.0 % | 1.36 | 25.4 / 30.0 / 3.48 |
| HEO | 6–8 d | 151 | 3 | 0.0 % | 1.23 | 32.4 / 35.5 / 4.13 |

## 2. Realism on the confirmation half (scored once)

Mean d²/3 should be 1 ([0.8, 1.25]), and 95 % of errors should fall inside the 95 % ellipsoid ([93 %, 97 %]; median d² 2.37).

| Regime | Age | Samples | Satellites | Mean d²/3 | Inside 95 % | Median d² | Decision |
|---|---|---:|---:|---:|---:|---:|---|
| LEO-L | 0–0.25 d | 228 | 5 | 0.519 | 98.2 % | 0.716 | NOT REALISTIC (underconfident) |
| LEO-L | 0.25–0.75 d | 996 | 5 | 0.478 | 98.7 % | 0.671 | NOT REALISTIC (underconfident) |
| LEO-L | 0.75–1.5 d | 604 | 5 | 0.459 | 97.8 % | 0.619 | NOT REALISTIC (underconfident) |
| LEO-L | 1.5–2.5 d | 375 | 5 | 0.631 | 97.1 % | 1.10 | NOT REALISTIC (underconfident) |
| LEO-L | 2.5–4 d | 422 | 5 | 0.690 | 97.4 % | 1.31 | NOT REALISTIC (underconfident) |
| LEO-L | 4–6 d | 750 | 5 | 0.594 | 97.9 % | 1.13 | NOT REALISTIC (underconfident) |
| LEO-L | 6–8 d | 750 | 5 | 0.592 | 96.4 % | 0.931 | NOT REALISTIC (underconfident) |
| LEO-M | 0–0.25 d | 97 | 8 | 1.26 | 82.5 % | 1.91 | NOT REALISTIC (overconfident) |
| LEO-M | 0.25–0.75 d | 440 | 8 | 0.836 | 91.6 % | 1.27 | NOT REALISTIC (overconfident) |
| LEO-M | 0.75–1.5 d | 300 | 8 | 0.730 | 96.0 % | 1.25 | NOT REALISTIC (underconfident) |
| LEO-M | 1.5–2.5 d | 188 | 8 | 0.587 | 98.9 % | 1.09 | NOT REALISTIC (underconfident) |
| LEO-M | 2.5–4 d | 212 | 8 | 0.557 | 99.1 % | 1.03 | NOT REALISTIC (underconfident) |
| LEO-M | 4–6 d | 356 | 8 | 0.528 | 98.6 % | 0.841 | NOT REALISTIC (underconfident) |
| LEO-M | 6–8 d | 358 | 8 | 0.496 | 98.3 % | 0.785 | NOT REALISTIC (underconfident) |
| LEO-H | 0–0.25 d | 21 | 7 | 1.32 | 85.7 % | 3.62 | INSUFFICIENT |
| LEO-H | 0.25–0.75 d | 172 | 10 | 1.29 | 93.6 % | 2.50 | NOT REALISTIC (overconfident) |
| LEO-H | 0.75–1.5 d | 119 | 10 | 1.78 | 91.6 % | 1.77 | NOT REALISTIC (overconfident) |
| LEO-H | 1.5–2.5 d | 61 | 10 | 1.14e+3 | 88.5 % | 1.98 | NOT REALISTIC (overconfident) |
| LEO-H | 2.5–4 d | 74 | 10 | 2.97e+4 | 87.8 % | 1.70 | NOT REALISTIC (overconfident) |
| LEO-H | 4–6 d | 122 | 10 | 2.15e+5 | 93.4 % | 0.985 | NOT REALISTIC (overconfident) |
| LEO-H | 6–8 d | 127 | 10 | 1.90e+6 | 94.5 % | 0.708 | NOT REALISTIC (overconfident) |
| MEO | 0–0.25 d | 10 | 4 | 1.24 | 90.0 % | 2.82 | INSUFFICIENT |
| MEO | 0.25–0.75 d | 295 | 9 | 0.743 | 92.5 % | 0.417 | NOT REALISTIC (overconfident) |
| MEO | 0.75–1.5 d | 673 | 10 | 2.33 | 93.0 % | 0.359 | NOT REALISTIC (overconfident) |
| MEO | 1.5–2.5 d | 670 | 10 | 5.71 | 94.0 % | 0.271 | NOT REALISTIC (overconfident) |
| MEO | 2.5–4 d | 688 | 10 | 9.13 | 92.7 % | 0.323 | NOT REALISTIC (overconfident) |
| MEO | 4–6 d | 736 | 10 | 6.95 | 94.7 % | 0.495 | NOT REALISTIC (overconfident) |
| MEO | 6–8 d | 736 | 10 | 14.9 | 92.0 % | 0.752 | NOT REALISTIC (overconfident) |
| GEO | 0–0.25 d | 13 | 9 | 0.319 | 100.0 % | 0.983 | INSUFFICIENT |
| GEO | 0.25–0.75 d | 83 | 18 | 1.08 | 89.2 % | 1.16 | NOT REALISTIC (overconfident) |
| GEO | 0.75–1.5 d | 104 | 20 | 4.24 | 99.0 % | 0.834 | NOT REALISTIC (underconfident) |
| GEO | 1.5–2.5 d | 84 | 21 | 1.22 | 91.7 % | 0.372 | NOT REALISTIC (overconfident) |
| GEO | 2.5–4 d | 73 | 21 | 6.05 | 90.4 % | 0.891 | NOT REALISTIC (overconfident) |
| GEO | 4–6 d | 109 | 21 | 9.34 | 89.0 % | 0.981 | NOT REALISTIC (overconfident) |
| GEO | 6–8 d | 108 | 21 | 1.32e+3 | 81.5 % | 1.26 | NOT REALISTIC (overconfident) |
| HEO | 0–0.25 d | 5 | 2 | 0.379 | 100.0 % | 1.05 | INSUFFICIENT |
| HEO | 0.25–0.75 d | 114 | 3 | 0.618 | 97.4 % | 1.07 | NOT REALISTIC (underconfident) |
| HEO | 0.75–1.5 d | 223 | 3 | 0.544 | 97.8 % | 0.633 | NOT REALISTIC (underconfident) |
| HEO | 1.5–2.5 d | 207 | 3 | 0.841 | 92.8 % | 1.21 | NOT REALISTIC (overconfident) |
| HEO | 2.5–4 d | 151 | 3 | 0.972 | 91.4 % | 1.13 | NOT REALISTIC (overconfident) |
| HEO | 4–6 d | 203 | 3 | 0.706 | 95.1 % | 1.30 | NOT REALISTIC (underconfident) |
| HEO | 6–8 d | 190 | 3 | 0.562 | 95.8 % | 0.753 | NOT REALISTIC (underconfident) |

## 3. By satellite group and lead (confirmation half)

| Group | Lead | n | Satellites | Mean d²/3 | Inside 95 % | Median d² |
|---|---:|---:|---:|---:|---:|---:|
| Low orbit, laser spheres | 1 h | 40 | 6 | 0.468 | 97.5 % | 0.716 |
| Low orbit, laser spheres | 3 h | 40 | 6 | 0.425 | 97.5 % | 0.739 |
| Low orbit, laser spheres | 6 h | 40 | 6 | 0.436 | 97.5 % | 0.781 |
| Low orbit, laser spheres | 12 h | 40 | 6 | 0.460 | 100.0 % | 0.828 |
| Low orbit, laser spheres | 24 h | 40 | 6 | 0.418 | 97.5 % | 0.545 |
| Low orbit, laser spheres | 48 h | 34 | 6 | 0.357 | 97.1 % | 0.511 |
| Low orbit, laser spheres | 72 h | 34 | 6 | 0.397 | 97.1 % | 0.698 |
| Low orbit, laser spheres | 96 h | 34 | 6 | 0.315 | 100.0 % | 0.524 |
| Low orbit, laser spheres | 120 h | 34 | 6 | 0.243 | 100.0 % | 0.426 |
| Low orbit, laser spheres | 144 h | 40 | 6 | 0.263 | 100.0 % | 0.633 |
| Low orbit, laser spheres | 168 h | 35 | 6 | 0.259 | 100.0 % | 0.649 |
| Low orbit, laser spheres | 192 h | 35 | 6 | 0.302 | 100.0 % | 0.591 |
| Low orbit, altimetry | 1 h | 70 | 10 | 1.29 | 92.9 % | 2.31 |
| Low orbit, altimetry | 3 h | 70 | 10 | 1.48 | 92.9 % | 1.45 |
| Low orbit, altimetry | 6 h | 70 | 10 | 1.38 | 92.9 % | 1.93 |
| Low orbit, altimetry | 12 h | 70 | 10 | 1.27 | 94.3 % | 1.32 |
| Low orbit, altimetry | 24 h | 70 | 10 | 1.33 | 94.3 % | 1.55 |
| Low orbit, altimetry | 48 h | 70 | 10 | 993 | 88.6 % | 1.56 |
| Low orbit, altimetry | 72 h | 70 | 10 | 3.14e+4 | 88.6 % | 1.57 |
| Low orbit, altimetry | 96 h | 70 | 10 | 1.22e+5 | 90.0 % | 1.24 |
| Low orbit, altimetry | 120 h | 70 | 10 | 2.53e+5 | 91.4 % | 1.20 |
| Low orbit, altimetry | 144 h | 70 | 10 | 7.94e+5 | 92.9 % | 0.660 |
| Low orbit, altimetry | 168 h | 70 | 10 | 2.65e+6 | 88.6 % | 0.878 |
| Low orbit, altimetry | 192 h | 70 | 10 | 6.94e+6 | 85.7 % | 1.08 |
| Strong drag | 1 h | 375 | 5 | 0.474 | 98.7 % | 0.633 |
| Strong drag | 3 h | 375 | 5 | 0.468 | 98.4 % | 0.654 |
| Strong drag | 6 h | 375 | 5 | 0.479 | 98.1 % | 0.666 |
| Strong drag | 12 h | 375 | 5 | 0.500 | 98.4 % | 0.772 |
| Strong drag | 24 h | 375 | 5 | 0.471 | 98.1 % | 0.632 |
| Strong drag | 48 h | 375 | 5 | 0.641 | 97.1 % | 1.17 |
| Strong drag | 72 h | 375 | 5 | 0.699 | 97.3 % | 1.34 |
| Strong drag | 96 h | 375 | 5 | 0.623 | 97.9 % | 1.20 |
| Strong drag | 120 h | 375 | 5 | 0.564 | 97.9 % | 1.08 |
| Strong drag | 144 h | 375 | 5 | 0.532 | 97.6 % | 0.882 |
| Strong drag | 168 h | 375 | 5 | 0.652 | 95.2 % | 0.973 |
| Strong drag | 192 h | 375 | 5 | 1.07 | 90.9 % | 1.28 |
| Near 700 km | 1 h | 134 | 2 | 1.13 | 85.8 % | 1.91 |
| Near 700 km | 3 h | 132 | 2 | 1.16 | 87.9 % | 2.03 |
| Near 700 km | 6 h | 130 | 2 | 1.01 | 89.2 % | 1.82 |
| Near 700 km | 12 h | 130 | 2 | 0.968 | 91.5 % | 1.92 |
| Near 700 km | 24 h | 135 | 2 | 0.805 | 96.3 % | 1.48 |
| Near 700 km | 48 h | 135 | 2 | 0.605 | 100.0 % | 1.12 |
| Near 700 km | 72 h | 135 | 2 | 0.515 | 100.0 % | 1.03 |
| Near 700 km | 96 h | 135 | 2 | 0.450 | 100.0 % | 0.902 |
| Near 700 km | 120 h | 135 | 2 | 0.396 | 100.0 % | 0.888 |
| Near 700 km | 144 h | 135 | 2 | 0.356 | 100.0 % | 0.788 |
| Near 700 km | 168 h | 135 | 2 | 0.370 | 100.0 % | 0.812 |
| Near 700 km | 192 h | 135 | 2 | 0.472 | 100.0 % | 0.860 |
| Laser geodetic | 1 h | 21 | 5 | 0.0401 | 100.0 % | 0.0195 |
| Laser geodetic | 3 h | 21 | 5 | 0.0367 | 100.0 % | 0.0148 |
| Laser geodetic | 6 h | 21 | 5 | 0.0237 | 100.0 % | 0.0228 |
| Laser geodetic | 12 h | 21 | 5 | 0.0264 | 100.0 % | 0.0176 |
| Laser geodetic | 24 h | 21 | 5 | 0.00991 | 100.0 % | 0.00666 |
| Laser geodetic | 48 h | 21 | 5 | 0.0115 | 100.0 % | 0.00851 |
| Laser geodetic | 72 h | 21 | 5 | 0.00904 | 100.0 % | 0.00553 |
| Laser geodetic | 96 h | 21 | 5 | 0.0158 | 100.0 % | 0.00936 |
| Laser geodetic | 120 h | 21 | 5 | 0.0213 | 100.0 % | 0.00891 |
| Laser geodetic | 144 h | 21 | 5 | 0.0237 | 100.0 % | 0.00838 |
| Laser geodetic | 168 h | 21 | 5 | 0.0226 | 100.0 % | 0.00571 |
| Laser geodetic | 192 h | 21 | 5 | 0.0318 | 100.0 % | 0.0117 |
| Navigation (MEO) | 1 h | 347 | 5 | 7.08 | 91.1 % | 0.527 |
| Navigation (MEO) | 3 h | 347 | 5 | 3.34 | 91.6 % | 0.410 |
| Navigation (MEO) | 6 h | 347 | 5 | 7.07 | 91.9 % | 0.417 |
| Navigation (MEO) | 12 h | 347 | 5 | 6.81 | 92.2 % | 0.364 |
| Navigation (MEO) | 24 h | 347 | 5 | 6.40 | 93.9 % | 0.318 |
| Navigation (MEO) | 48 h | 347 | 5 | 5.14 | 94.8 % | 0.351 |
| Navigation (MEO) | 72 h | 347 | 5 | 7.14 | 94.2 % | 0.425 |
| Navigation (MEO) | 96 h | 347 | 5 | 12.6 | 93.1 % | 0.565 |
| Navigation (MEO) | 120 h | 347 | 5 | 15.5 | 92.5 % | 0.656 |
| Navigation (MEO) | 144 h | 347 | 5 | 16.4 | 91.9 % | 0.811 |
| Navigation (MEO) | 168 h | 347 | 5 | 20.4 | 90.8 % | 1.01 |
| Navigation (MEO) | 192 h | 346 | 5 | 24.8 | 91.3 % | 1.23 |
| Inclined geosynchronous | 1 h | 33 | 12 | 1.12 | 90.9 % | 1.03 |
| Inclined geosynchronous | 3 h | 33 | 12 | 0.837 | 87.9 % | 0.526 |
| Inclined geosynchronous | 6 h | 33 | 12 | 1.47 | 84.8 % | 0.827 |
| Inclined geosynchronous | 12 h | 33 | 12 | 0.653 | 93.9 % | 0.939 |
| Inclined geosynchronous | 24 h | 33 | 12 | 0.762 | 97.0 % | 0.449 |
| Inclined geosynchronous | 48 h | 33 | 12 | 1.38 | 90.9 % | 0.555 |
| Inclined geosynchronous | 72 h | 33 | 12 | 1.31 | 93.9 % | 1.01 |
| Inclined geosynchronous | 96 h | 33 | 12 | 1.18 | 93.9 % | 0.916 |
| Inclined geosynchronous | 120 h | 33 | 12 | 20.7 | 90.9 % | 0.981 |
| Inclined geosynchronous | 144 h | 33 | 12 | 26.1 | 87.9 % | 1.20 |
| Inclined geosynchronous | 168 h | 33 | 12 | 51.8 | 84.8 % | 1.64 |
| Inclined geosynchronous | 192 h | 33 | 12 | 57.3 | 84.8 % | 1.83 |
| Geostationary | 1 h | 20 | 9 | 0.432 | 100.0 % | 0.996 |
| Geostationary | 3 h | 20 | 9 | 0.360 | 100.0 % | 1.02 |
| Geostationary | 6 h | 20 | 9 | 0.400 | 100.0 % | 1.12 |
| Geostationary | 12 h | 20 | 9 | 0.318 | 100.0 % | 0.830 |
| Geostationary | 24 h | 22 | 9 | 18.5 | 95.5 % | 0.657 |
| Geostationary | 48 h | 22 | 9 | 1.96 | 95.5 % | 0.425 |
| Geostationary | 72 h | 21 | 9 | 18.4 | 81.0 % | 1.44 |
| Geostationary | 96 h | 22 | 9 | 24.0 | 81.8 % | 1.39 |
| Geostationary | 120 h | 21 | 9 | 19.5 | 81.0 % | 1.65 |
| Geostationary | 144 h | 21 | 9 | 10.2 | 76.2 % | 1.11 |
| Geostationary | 168 h | 21 | 9 | 6.69e+3 | 66.7 % | 3.10 |
| Geostationary | 192 h | 21 | 9 | 6.79e+3 | 66.7 % | 3.27 |
| High eccentricity (THEMIS A/D/E) | 1 h | 108 | 3 | 0.732 | 96.3 % | 1.03 |
| High eccentricity (THEMIS A/D/E) | 3 h | 108 | 3 | 0.602 | 96.3 % | 0.952 |
| High eccentricity (THEMIS A/D/E) | 6 h | 108 | 3 | 0.565 | 97.2 % | 0.783 |
| High eccentricity (THEMIS A/D/E) | 12 h | 108 | 3 | 0.687 | 95.4 % | 0.848 |
| High eccentricity (THEMIS A/D/E) | 24 h | 108 | 3 | 0.788 | 93.5 % | 1.16 |
| High eccentricity (THEMIS A/D/E) | 48 h | 108 | 3 | 0.973 | 91.7 % | 1.57 |
| High eccentricity (THEMIS A/D/E) | 72 h | 105 | 3 | 0.861 | 93.3 % | 1.38 |
| High eccentricity (THEMIS A/D/E) | 96 h | 102 | 3 | 0.614 | 96.1 % | 0.872 |
| High eccentricity (THEMIS A/D/E) | 120 h | 99 | 3 | 0.589 | 94.9 % | 0.786 |
| High eccentricity (THEMIS A/D/E) | 144 h | 96 | 3 | 0.565 | 95.8 % | 0.756 |
| High eccentricity (THEMIS A/D/E) | 168 h | 93 | 3 | 0.600 | 96.8 % | 0.894 |
| High eccentricity (THEMIS A/D/E) | 192 h | 90 | 3 | 0.732 | 93.3 % | 1.04 |

## Provenance

```json
{
  "experimentCommit": "5338e9f93150c7d81f0b78ea7887ac72ba7407e8",
  "scriptsSha256": {
    "measure.mjs": "019c758f6acca85d21c133f66efae19842e697d53985c38723541e54a3b3117b",
    "measure-heo.mjs": "a83b3037ed4276296ce988ea35bdbbeeaca2c038d18b0dcebefd066ac652b7a6",
    "fit.mjs": "b36a639bf442f97efb3abe3839d63df021a7318a14322285f75e178cd1a5ef8b",
    "report.mjs": "cd7df8c13c0a811cde4c842af350068d0610b5d4d60c701ea3a9806b06b12f6d",
    "PLAN.md": "d42dcf145505c4439e292502068ca36321f3b6b2752badd71a3e8fa526e6fc1a"
  },
  "modelSha256": "9bb6ae6e52395e3eb3c51d8a5b470cb107d04be12dd1a5d1316c02c63b8d0985",
  "fitReportSha256": "781530c808d38130291a23e6a3af30a74e2c5a107cc9f2f81133ba4c116270e8",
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
  "heoErrorRowsSha256": {
    "rows-heo-0.jsonl": "638d1955d29bfc518e642441d532af8277aa4fddaaa01ce8613701c9ec934039",
    "rows-heo-1.jsonl": "aefc0c667dcc5ceb5fb4c44ab8f39df5d4b00aef2da03aa184eabf5cac53390d",
    "rows-heo-2.jsonl": "fd86c695e8e15ca6b61187f5201efca1994ce2bba28dd0610a4aa985f10b404d",
    "rows-heo-3.jsonl": "70efd324fb252ab227a676cae7961acd8a89233634e790f4f978d697b8fd8586",
    "rows-heo-4.jsonl": "0040ef153bb40c98528eafbb3352325af2df0317fda0741a462443d6bea19f9a",
    "rows-heo-5.jsonl": "908aed755ac755588bfb0f4c1b585dd1ccb1f56d4f97af09b67454d7a6cf1679",
    "rows-heo-6.jsonl": "a392ddbbfe0f8af50febb755f473faf87f5318c12ec88bb4c0d0d2d52d337578",
    "rows-heo-7.jsonl": "000019a37e992de402841a8553175b6cfd81f7a5425e9d65e00cd81f991230da",
    "rows-heo-8.jsonl": "7c84cc3a2958aec13dbc730f7e26396bfa980e12dd8839fbb69d43f65297731a",
    "rows-heo-9.jsonl": "80bab15240b8202de049f9cb447f510a72d45189dee895c6e3e2e7798c9206ec"
  },
  "records": "SDN-AP 0.7.26 + catalog-builder 0.2.25; 2043 LEO/MEO/GEO tests (2025-10-04..2026-05-31) + 214 HEO THEMIS A/D/E tests (2026-09-06..2026-12-03, NASA SPDF SSCWeb GEI J2000 1-min truth, archived 2026-10-25..2026-12-17)",
  "forecastStatus": "Retrospective forecasts: every test builds its SDN-AP record strictly from public GP sets with creationMs <= cutoffMs && epochMs < cutoffMs and archived space-weather cutoffs <= cutoffDate; truth orbits were never used by any program.",
  "devSelectionNote": "Estimator (unclipped diagonal 6x6 RTN second moment + unclipped 95% coverage scale k^2) chosen strictly on 5-fold time-blocked CV inside the development half across 14 candidate variants; confirmation half scored once after freezing.",
  "module": "analysis/gp-error-model 0.22.0 embeds this model as data/sdn-ap-0726-public.erm"
}
```
