# Factorized Separate-Tail Shared-Drag Covariance Realism (`#1444` / `#1423`)

- **Preregistration:** [`experiments/shared-drag-covariance-1444/MEASURE-NAMED-FIRST-FACTORIZED.txt`](../../experiments/shared-drag-covariance-1444/MEASURE-NAMED-FIRST-FACTORIZED.txt) (committed `2026-12-08T07:18:03Z` at `c5b79cd0` before running any factorized evaluation)
- **Headline measure:** Exact predictive 50%, 90%, and 99.7% 3D highest-density credible region (`u_HDR < p`) calibration evaluated on the `3x3 = 9`-component Gauss-Laguerre GMM via antipodal-symmetric whitened Gauss-Legendre x trapezoidal spherical quadrature (`200` upper-hemisphere directions), with 95% CIs from 10-day calendar-block cluster bootstrap (`2,000` draws, seed `1444`). `*` denotes 95% CI missing the nominal level.
- **Data availability, mode, and attribution:** All FFM orbit flights are **forecasts** issued at cutoff `00:00 UTC` (24 h and 72 h fits to precise orbits up to cutoff; evaluated post-cutoff against Swarm A/B/C & GRACE-FO 1/2 precise-orbit truth). Conditioning inputs (`GFZ` observed daily `Ap` on `[c-2, c-1]`, NOAA predicted `AP_AVG` issued at `c`, and causal Space-Track debris drag residuals `OURWAY_CAUSAL=1` from sets created `<= c - 0.75 d`, Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org) are strictly available `<= t_cutoff = 00:00 UTC`. Rolling models train strictly on cutoffs whose truth ended `>= 8` days earlier (`GAP_DAYS = 8`, `MIN_TRAIN = 20`).

## Verdict Summary (2025 24 h rolling gate: `n=863` single-object, `n=1,258` pairs, `b=25` ten-day blocks)

| Variant | Formulation | 2025 `oneObject` (50% / 90% / 99.7%, pass count) | 2025 `pairsShared` (50% / 90% / 99.7%, pass count) | Gate Verdict |
| --- | --- | --- | --- | --- |
| `M2_student_t_shared` | Tied-tail 5-DOF Student-t `t_nu(0, Sigma)` reference (`#117`, `nu_med=2.75–3.97`) | 50%: 0.534–0.605 (4/5); 90%: 0.900–0.926 (5/5); 99.7%: 0.994–1.000 (4/5) | 50%: 0.559–0.613 (0/5); 90%: 0.879–0.910 (5/5); 99.7%: 0.990–0.998 (5/5) | **FAIL** |
| `M4_factorized_t_shared` | Independent Student-t scales `s ~ t_{nu_s}(0, Sigma_s)` (`nu_s=2.97–4.17`) + `r ~ t_{nu_r}(0, Sigma_r)` (`nu_r=2.20–4.31`), `3x3 = 9`-comp GMM | 50%: 0.564–0.623 (1/5); 90%: 0.860–0.885 (5/5); 99.7%: 0.947–0.970 (0/5) | 50%: 0.549–0.589 (0/5); 90%: 0.789–0.874 (3/5); 99.7%: 0.909–0.962 (0/5) | **FAIL** |
| `M5_factorized_gmm_cond` | Factorized `(s, r)` + causal `V4` variance scale `sc_s(x_c)` on `Sigma_s` (`nu_s=3.76–8.94`, `nu_r=2.20–4.31`) | 50%: 0.581–0.610 (0/5); 90%: 0.861–0.904 (5/5); 99.7%: 0.953–0.982 (0/5) | 50%: 0.551–0.590 (0/5); 90%: 0.789–0.881 (3/5); 99.7%: 0.909–0.969 (0/5) | **FAIL** |

### Honest Gate Summary

1. **Factorizing `(s, r)` into independent Student-t scales fails the 99.7% tail and does not fix `pairsShared` 50%:** Decoupling `tau_s` and `tau_r` slightly reduces `pairsShared` 50% from `0.559–0.613` (`M2`) to `0.549–0.589` (`M4`) / `0.551–0.590` (`M5`), but still misses `0.500` (`0/5` leads). Worse, independent latent scales eliminate the simultaneous storm-day inflation of `s` and `r`, causing 99.7% coverage to drop back to `0.947–0.982` (`oneObject`, `0/5`) and `0.909–0.969` (`pairsShared`, `0/5`), and `pairsShared` 90% to dip below `0.900` at days 5 and 7 (`0.789–0.828`).
2. **Causal `V4` scaling on `Sigma_s` (`M5`) increases `nu_s` (`3.76–8.94` vs `2.97–4.17`)** as expected when geomagnetic/debris predictors explain part of the atmospheric tail, and slightly improves `oneObject` 99.7% over `M4` (`0.953–0.982` vs `0.947–0.970`), but still fails both 50% and 99.7% at `0/5` leads.
3. **Why `M2_student_t_shared` remains superior in 2025 rolling:** In the physical FFM forecasts, unmodeled geomagnetic/storm-day variance inflates both the shared mode `s` and the residual `r` concurrently; a single joint cutoff-level heavy-tail scale (`M2_student_t_shared`) captures that co-occurrence and passes `90%` (`5/5` both arms), `99.7%` (`4/5` `oneObject`, `5/5` `pairsShared`), and `oneObject` `50%` (`4/5`).
4. **`2026 -> 2025` transfer improves at 90% under `M4`/`M5`:** Separating `(nu_s, nu_r)` prevents the heavy-tailed 2026 storm variance from over-inflating 2025 90% regions (`M4`/`M5` pass `4/4` leads on both `oneObject` and `pairsShared` at 90%: `0.871–0.916`, vs `M2`'s `0/4` `oneObject` and `1/4` `pairsShared` at 90%), though `99.7%` still under-covers at days 1, 5, and 7 (`0.963–0.985`).

## Full 2025 24 h Rolling Realism Table (`n=863` / `1,258`, `b=25`)

| Variant | Lead | Arm | 50% (nom 0.500) | 90% (nom 0.900) | 99.7% (nom 0.997) |
| --- | --- | --- | --- | --- | --- |
| `M2_student_t_shared` | d1 | `oneObject` | 0.6049 [0.5439, 0.6670]* | 0.9258 [0.8901, 0.9551] | 0.9988 [0.9963, 1.0000] |
| `M2_student_t_shared` | d1 | `pairsIndependent` | 0.7886 [0.7374, 0.8429]* | 0.9762 [0.9545, 0.9939]* | 0.9992 [0.9971, 1.0000]* |
| `M2_student_t_shared` | d1 | `pairsShared` | 0.6129 [0.5638, 0.6712]* | 0.8983 [0.8619, 0.9389] | 0.9936 [0.9845, 1.0000] |
| `M2_student_t_shared` | d2 | `oneObject` | 0.5550 [0.4905, 0.6177] | 0.9108 [0.8727, 0.9461] | 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d2 | `pairsIndependent` | 0.7734 [0.7233, 0.8212]* | 0.9905 [0.9826, 0.9979]* | 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d2 | `pairsShared` | 0.5811 [0.5394, 0.6318]* | 0.9102 [0.8750, 0.9425] | 0.9984 [0.9943, 1.0000] |
| `M2_student_t_shared` | d3 | `oneObject` | 0.5527 [0.4771, 0.6269] | 0.9050 [0.8490, 0.9504] | 0.9954 [0.9849, 1.0000] |
| `M2_student_t_shared` | d3 | `pairsIndependent` | 0.7639 [0.7121, 0.8198]* | 0.9825 [0.9584, 0.9991]* | 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d3 | `pairsShared` | 0.5906 [0.5397, 0.6480]* | 0.8919 [0.8435, 0.9410] | 0.9921 [0.9749, 1.0000] |
| `M2_student_t_shared` | d5 | `oneObject` | 0.5342 [0.4693, 0.6008] | 0.9003 [0.8447, 0.9478] | 0.9942 [0.9822, 1.0000] |
| `M2_student_t_shared` | d5 | `pairsIndependent` | 0.7615 [0.7089, 0.8201]* | 0.9571 [0.9217, 0.9911]* | 0.9984 [0.9952, 1.0000] |
| `M2_student_t_shared` | d5 | `pairsShared` | 0.5588 [0.5163, 0.6056]* | 0.8919 [0.8411, 0.9408] | 0.9928 [0.9787, 1.0000] |
| `M2_student_t_shared` | d7 | `oneObject` | 0.5597 [0.4955, 0.6224] | 0.9131 [0.8733, 0.9519] | 0.9954 [0.9890, 1.0000] |
| `M2_student_t_shared` | d7 | `pairsIndependent` | 0.7750 [0.7176, 0.8382]* | 0.9618 [0.9314, 0.9908]* | 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d7 | `pairsShared` | 0.6065 [0.5496, 0.6716]* | 0.8792 [0.8313, 0.9274] | 0.9897 [0.9780, 1.0000] |
| `M4_factorized_t_shared` | d1 | `oneObject` | 0.6234 [0.5621, 0.6824]* | 0.8853 [0.8355, 0.9311] | 0.9664 [0.9388, 0.9887]* |
| `M4_factorized_t_shared` | d1 | `pairsIndependent` | 0.7862 [0.7351, 0.8423]* | 0.9626 [0.9379, 0.9873]* | 0.9913 [0.9838, 0.9978] |
| `M4_factorized_t_shared` | d1 | `pairsShared` | 0.5890 [0.5365, 0.6503]* | 0.8744 [0.8288, 0.9204] | 0.9523 [0.9239, 0.9796]* |
| `M4_factorized_t_shared` | d2 | `oneObject` | 0.5747 [0.5119, 0.6364]* | 0.8667 [0.8223, 0.9108] | 0.9687 [0.9435, 0.9888]* |
| `M4_factorized_t_shared` | d2 | `pairsIndependent` | 0.7766 [0.7235, 0.8275]* | 0.9539 [0.9212, 0.9850]* | 0.9976 [0.9928, 1.0000] |
| `M4_factorized_t_shared` | d2 | `pairsShared` | 0.5747 [0.5281, 0.6304]* | 0.8609 [0.8084, 0.9110] | 0.9618 [0.9415, 0.9818]* |
| `M4_factorized_t_shared` | d3 | `oneObject` | 0.5643 [0.4932, 0.6354] | 0.8737 [0.8152, 0.9241] | 0.9699 [0.9385, 0.9948]* |
| `M4_factorized_t_shared` | d3 | `pairsIndependent` | 0.7591 [0.7021, 0.8207]* | 0.9555 [0.9157, 0.9931]* | 0.9913 [0.9725, 1.0000] |
| `M4_factorized_t_shared` | d3 | `pairsShared` | 0.5715 [0.5210, 0.6297]* | 0.8545 [0.8049, 0.9061] | 0.9610 [0.9321, 0.9874]* |
| `M4_factorized_t_shared` | d5 | `oneObject` | 0.5655 [0.5032, 0.6283]* | 0.8656 [0.8074, 0.9201] | 0.9525 [0.9207, 0.9797]* |
| `M4_factorized_t_shared` | d5 | `pairsIndependent` | 0.7727 [0.7167, 0.8359]* | 0.9285 [0.8844, 0.9746] | 0.9714 [0.9416, 1.0000] |
| `M4_factorized_t_shared` | d5 | `pairsShared` | 0.5485 [0.5062, 0.5963]* | 0.8283 [0.7711, 0.8909]* | 0.9300 [0.8821, 0.9733]* |
| `M4_factorized_t_shared` | d7 | `oneObject` | 0.6014 [0.5348, 0.6686]* | 0.8598 [0.8143, 0.9056] | 0.9467 [0.9170, 0.9759]* |
| `M4_factorized_t_shared` | d7 | `pairsIndependent` | 0.7901 [0.7270, 0.8541]* | 0.9173 [0.8715, 0.9634] | 0.9698 [0.9419, 0.9928]* |
| `M4_factorized_t_shared` | d7 | `pairsShared` | 0.5890 [0.5325, 0.6534]* | 0.7886 [0.7291, 0.8512]* | 0.9094 [0.8685, 0.9509]* |
| `M5_factorized_gmm_cond` | d1 | `oneObject` | 0.6095 [0.5535, 0.6641]* | 0.9038 [0.8613, 0.9394] | 0.9791 [0.9633, 0.9929]* |
| `M5_factorized_gmm_cond` | d1 | `pairsIndependent` | 0.7933 [0.7378, 0.8474]* | 0.9634 [0.9367, 0.9893]* | 0.9905 [0.9809, 0.9984] |
| `M5_factorized_gmm_cond` | d1 | `pairsShared` | 0.5898 [0.5373, 0.6512]* | 0.8808 [0.8333, 0.9281] | 0.9539 [0.9280, 0.9796]* |
| `M5_factorized_gmm_cond` | d2 | `oneObject` | 0.5875 [0.5363, 0.6410]* | 0.8772 [0.8343, 0.9178] | 0.9791 [0.9657, 0.9916]* |
| `M5_factorized_gmm_cond` | d2 | `pairsIndependent` | 0.7814 [0.7205, 0.8361]* | 0.9603 [0.9288, 0.9860]* | 0.9968 [0.9920, 1.0000] |
| `M5_factorized_gmm_cond` | d2 | `pairsShared` | 0.5779 [0.5327, 0.6323]* | 0.8672 [0.8183, 0.9148] | 0.9690 [0.9513, 0.9851]* |
| `M5_factorized_gmm_cond` | d3 | `oneObject` | 0.5805 [0.5168, 0.6416]* | 0.8818 [0.8395, 0.9227] | 0.9815 [0.9627, 0.9966]* |
| `M5_factorized_gmm_cond` | d3 | `pairsIndependent` | 0.7687 [0.7121, 0.8231]* | 0.9595 [0.9214, 0.9940]* | 1.0000 [1.0000, 1.0000]* |
| `M5_factorized_gmm_cond` | d3 | `pairsShared` | 0.5747 [0.5263, 0.6307]* | 0.8521 [0.8022, 0.9049] | 0.9642 [0.9350, 0.9896]* |
| `M5_factorized_gmm_cond` | d5 | `oneObject` | 0.5805 [0.5288, 0.6352]* | 0.8679 [0.8197, 0.9153] | 0.9583 [0.9309, 0.9828]* |
| `M5_factorized_gmm_cond` | d5 | `pairsIndependent` | 0.7774 [0.7226, 0.8348]* | 0.9277 [0.8878, 0.9712] | 0.9754 [0.9473, 1.0000] |
| `M5_factorized_gmm_cond` | d5 | `pairsShared` | 0.5509 [0.5096, 0.5981]* | 0.8267 [0.7693, 0.8898]* | 0.9316 [0.8862, 0.9733]* |
| `M5_factorized_gmm_cond` | d7 | `oneObject` | 0.6060 [0.5494, 0.6682]* | 0.8610 [0.8188, 0.9043] | 0.9525 [0.9272, 0.9767]* |
| `M5_factorized_gmm_cond` | d7 | `pairsIndependent` | 0.7917 [0.7277, 0.8571]* | 0.9213 [0.8784, 0.9633] | 0.9738 [0.9517, 0.9934]* |
| `M5_factorized_gmm_cond` | d7 | `pairsShared` | 0.5898 [0.5328, 0.6547]* | 0.7886 [0.7291, 0.8512]* | 0.9094 [0.8685, 0.9509]* |

## Regime Transfer (`2026 -> 2025`, `n=944` / `1,339`, `b=28`)

| Variant | Lead | `oneObject` (50% / 90% / 99.7%) | `pairsShared` (50% / 90% / 99.7%) |
| --- | --- | --- | --- |
| `M2_student_t_shared` | d1 | 0.5784* / 0.9333* / 1.0000* | 0.6438* / 0.9350 / 1.0000* |
| `M2_student_t_shared` | d3 | 0.5487 / 0.9693* / 1.0000* | 0.6408* / 0.9671* / 1.0000* |
| `M2_student_t_shared` | d5 | 0.5794* / 0.9672* / 1.0000* | 0.6654* / 0.9597* / 1.0000* |
| `M2_student_t_shared` | d7 | 0.6165* / 0.9629* / 1.0000* | 0.6931* / 0.9701* / 1.0000* |
| `M4_factorized_t_shared` | d1 | 0.5763* / 0.8941 / 0.9809* | 0.5990* / 0.8925 / 0.9709* |
| `M4_factorized_t_shared` | d3 | 0.5498 / 0.8739 / 0.9788 | 0.6004* / 0.8835 / 0.9791* |
| `M4_factorized_t_shared` | d5 | 0.6155* / 0.8835 / 0.9714* | 0.6266* / 0.8954 / 0.9634* |
| `M4_factorized_t_shared` | d7 | 0.6218* / 0.8814 / 0.9672* | 0.6527* / 0.8783 / 0.9709* |
| `M5_factorized_gmm_cond` | d1 | 0.5763* / 0.9163 / 0.9852* | 0.5937* / 0.8969 / 0.9754* |
| `M5_factorized_gmm_cond` | d3 | 0.5699* / 0.8962 / 0.9873 | 0.6079* / 0.8827 / 0.9813* |
| `M5_factorized_gmm_cond` | d5 | 0.6292* / 0.8888 / 0.9778* | 0.6355* / 0.8969 / 0.9656* |
| `M5_factorized_gmm_cond` | d7 | 0.6303* / 0.8814 / 0.9735* | 0.6572* / 0.8790 / 0.9716* |

## Worked-Example 2D `Pc` Comparison (Day 3 `24 h`, 10 m HBR, 90 deg crossing, median 2025 conditions)

Comparing exact `16x16` Gauss-Laguerre 2-factor Student-t `Pc` against the `3x3 = 9`-component Gauss-Laguerre GMM `Pc`:

| Pair (`B2/B1`) | Miss (km) | `M2_student_t_shared` Ind -> Shared (`exact` / `3-GMM`) | `M4_factorized_t_shared` Ind -> Shared (`16x16` / `9-GMM`) | `M5_factorized_gmm_cond` Ind -> Shared (`16x16` / `9-GMM`) |
| --- | --- | --- | --- | --- |
| `GRACE-FO 1 ~ Swarm B` (`1.372x`) | 0.1 | `5.90e-4 -> 2.13e-3` (`2.13e-3`) | `4.92e-4 -> 2.14e-3` (`5.05e-4 -> 2.18e-3`) | `5.04e-4 -> 2.19e-3` (`5.18e-4 -> 2.21e-3`) |
| `GRACE-FO 1 ~ Swarm B` (`1.372x`) | 0.5 | `5.80e-4 -> 1.98e-3` (`1.98e-3`) | `4.86e-4 -> 2.00e-3` (`4.99e-4 -> 2.04e-3`) | `4.98e-4 -> 2.04e-3` (`5.12e-4 -> 2.07e-3`) |
| `GRACE-FO 1 ~ Swarm B` (`1.372x`) | 2.0 | `4.57e-4 -> 7.80e-4` (`7.83e-4`) | `4.02e-4 -> 8.07e-4` (`4.14e-4 -> 8.52e-4`) | `4.14e-4 -> 8.12e-4` (`4.27e-4 -> 8.49e-4`) |
| `GRACE-FO 1 ~ Swarm A` (`1.447x`) | 0.1 | `5.59e-4 -> 2.01e-3` (`2.01e-3`) | `4.67e-4 -> 1.94e-3` (`4.80e-4 -> 1.97e-3`) | `4.79e-4 -> 1.99e-3` (`4.92e-4 -> 2.01e-3`) |
| `GRACE-FO 1 ~ 2.5x_drag_object` (`2.500x`) | 0.1 | `2.76e-4 -> 7.07e-4` (`7.07e-4`) | `2.38e-4 -> 5.86e-4` (`2.45e-4 -> 6.02e-4`) | `2.43e-4 -> 6.02e-4` (`2.50e-4 -> 6.18e-4`) |
| `GRACE-FO 1 ~ 2.5x_drag_object` (`2.500x`) | 2.0 | `2.46e-4 -> 5.19e-4` (`5.19e-4`) | `2.16e-4 -> 4.61e-4` (`2.22e-4 -> 4.76e-4`) | `2.22e-4 -> 4.75e-4` (`2.28e-4 -> 4.90e-4`) |
