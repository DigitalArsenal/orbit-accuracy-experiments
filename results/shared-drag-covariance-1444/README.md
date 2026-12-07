# Condition-Dependent Shared-Drag Covariance Realism (#1444 / #1423)

- **Preregistration:** [`experiments/shared-drag-covariance-1444/MEASURE-NAMED-FIRST-CONDITIONAL.txt`](../../experiments/shared-drag-covariance-1444/MEASURE-NAMED-FIRST-CONDITIONAL.txt) (committed `2026-12-07T16:47:51Z`, parent SHA `808117b2`, preregistration commit `6a4b9532`)
- **Headline measure:** Fraction of squared Mahalanobis distances $m^2$ under NASA Appendix I $\chi^2(3)$ quantiles ($50\% = 2.365974$, $90\% = 6.251389$, $99.7\% = 14.156413$), with 95% CIs from 10-day calendar-block cluster bootstrap (2,000 draws, seed `1444`). `*` denotes 95% CI missing the nominal level.
- **Data availability and mode:** All orbit flights are **forecasts** issued at cutoff `00:00 UTC` (24 h and 72 h FFM fits to precise orbits up to cutoff; evaluated against post-cutoff precise-orbit truth). Conditioning inputs use only data strictly prior to or issued at `00:00 UTC` on cutoff day $c$: GFZ observed daily `Ap` on $[c-2, c-1]$, NOAA predicted `AP_AVG` issued at $c$ for $[c, c+L-1]$, and causal Space-Track `gp_history` debris drag residuals (`OURWAY_CAUSAL=1`) from prior cutoffs $x \in [c-4, c-2]$ at lead 1 day (sets created $\le c - 0.75$ d). Rolling models train only on cutoffs whose truth ended $\ge 8$ days earlier (`GAP_DAYS = 8`, `MIN_TRAIN = 20`).

## Verdict Summary (2025 24 h rolling gate: `n=863` single-object, `n=1,258` pairs, `b=25` ten-day blocks)

| Variant | Conditioning Inputs (strictly $\le t_{\text{cutoff}}$) | 2025 One Object (d1–d7 range) | 2025 Pairs Shared (d1–d7 range) | Gate Verdict |
| --- | --- | --- | --- | --- |
| `V0_fixed` | None (fixed `correlation/realism.py` baseline) | 50%: 0.621–0.699; 99.7%: 0.961–0.973 | 50%: 0.652–0.738; 99.7%: 0.953–0.974 | **FAIL** |
| `V1_geomag_regime` | GFZ `Ap_trail2` (< 15 vs >= 15) + shrinkage | 50%: 0.620–0.698; 99.7%: 0.961–0.973 | 50%: 0.649–0.736; 99.7%: 0.958–0.968 | **FAIL** |
| `V2_geomag_kernel` | Kernel on `Ap_eff(c, L)` (GFZ `Ap_trail2` + NOAA `Ap_fcst`) | 50%: 0.618–0.699; 99.7%: 0.959–0.977 | 50%: 0.653–0.734; 99.7%: 0.952–0.967 | **FAIL** |
| `V3_debris_kernel` | Kernel on trailing causal debris `u_deb(c)` | 50%: 0.610–0.674; 99.7%: 0.959–0.971 | 50%: 0.647–0.718; 99.7%: 0.949–0.967 | **FAIL** |
| `V4_geomag_debris_varscale` | Log-linear ridge variance scale on `Ap_eff` + `u_deb` | 50%: 0.630–0.705; 99.7%: 0.958–0.982 | 50%: 0.657–0.733; 99.7%: 0.955–0.975 | **FAIL** |

All five preregistered variants **FAIL** the strict NASA Appendix I $\chi^2(3)$ gate in 2025 rolling evaluation (`n=863` single-object, `n=1,258` pairs, `b=25` blocks): every variant remains simultaneously over-wide at the 50% quantile ($0.610$–$0.738$) and under-covered at the 99.7% tail ($0.949$–$0.982$).

At the same time, the `#1444` relative-covariance finding holds across every variant: treating pairs as independent (`pairsIndependent`) yields $0.791$–$0.841$ inside the 50% region and $0.936$–$0.971$ inside 90%, whereas subtracting the shared drag term (`pairsShared`) reduces the 50% fraction to $0.647$–$0.738$ and brings the 90% region ($0.861$–$0.900$) into calibration at every lead.

## Full 2025 24 h Rolling Realism Table (`n=863` / `1,258`, `b=25`)

| Variant | Lead | Arm | 50% (nom 0.500) | 90% (nom 0.900) | 99.7% (nom 0.997) |
| --- | --- | --- | --- | --- | --- |
| `V0_fixed` | d1 | `oneObject` | 0.667 [0.613, 0.723]* | 0.896 [0.855, 0.933] | 0.968 [0.942, 0.989]* |
| `V0_fixed` | d1 | `pairsIndependent` | 0.823 [0.763, 0.879]* | 0.966 [0.937, 0.988]* | 0.991 [0.983, 0.997] |
| `V0_fixed` | d1 | `pairsShared` | 0.706 [0.655, 0.759]* | 0.890 [0.844, 0.935] | 0.961 [0.933, 0.987]* |
| `V0_fixed` | d2 | `oneObject` | 0.642 [0.582, 0.701]* | 0.879 [0.835, 0.922] | 0.972 [0.953, 0.989]* |
| `V0_fixed` | d2 | `pairsIndependent` | 0.820 [0.772, 0.867]* | 0.971 [0.942, 0.993]* | 0.998 [0.993, 1.000] |
| `V0_fixed` | d2 | `pairsShared` | 0.669 [0.628, 0.717]* | 0.887 [0.845, 0.925] | 0.970 [0.950, 0.989]* |
| `V0_fixed` | d3 | `oneObject` | 0.621 [0.556, 0.684]* | 0.874 [0.824, 0.921] | 0.973 [0.946, 0.994]* |
| `V0_fixed` | d3 | `pairsIndependent` | 0.800 [0.743, 0.860]* | 0.965 [0.936, 0.992]* | 0.992 [0.974, 1.000] |
| `V0_fixed` | d3 | `pairsShared` | 0.652 [0.603, 0.702]* | 0.869 [0.822, 0.918] | 0.974 [0.947, 0.993]* |
| `V0_fixed` | d5 | `oneObject` | 0.676 [0.617, 0.735]* | 0.881 [0.834, 0.923] | 0.961 [0.933, 0.986]* |
| `V0_fixed` | d5 | `pairsIndependent` | 0.827 [0.771, 0.880]* | 0.938 [0.901, 0.975]* | 0.980 [0.951, 1.000] |
| `V0_fixed` | d5 | `pairsShared` | 0.692 [0.638, 0.750]* | 0.876 [0.820, 0.926] | 0.953 [0.915, 0.988]* |
| `V0_fixed` | d7 | `oneObject` | 0.699 [0.647, 0.754]* | 0.892 [0.847, 0.931] | 0.964 [0.939, 0.987]* |
| `V0_fixed` | d7 | `pairsIndependent` | 0.834 [0.777, 0.888]* | 0.944 [0.916, 0.974]* | 0.982 [0.961, 0.997] |
| `V0_fixed` | d7 | `pairsShared` | 0.738 [0.680, 0.802]* | 0.873 [0.825, 0.923] | 0.958 [0.928, 0.984]* |
| `V1_geomag_regime` | d1 | `oneObject` | 0.671 [0.614, 0.728]* | 0.900 [0.858, 0.938] | 0.971 [0.947, 0.990]* |
| `V1_geomag_regime` | d1 | `pairsIndependent` | 0.819 [0.757, 0.880]* | 0.962 [0.929, 0.987]* | 0.988 [0.978, 0.996]* |
| `V1_geomag_regime` | d1 | `pairsShared` | 0.688 [0.636, 0.744]* | 0.885 [0.838, 0.930] | 0.959 [0.930, 0.985]* |
| `V1_geomag_regime` | d2 | `oneObject` | 0.633 [0.576, 0.690]* | 0.878 [0.836, 0.919] | 0.966 [0.943, 0.987]* |
| `V1_geomag_regime` | d2 | `pairsIndependent` | 0.812 [0.763, 0.860]* | 0.962 [0.934, 0.986]* | 0.997 [0.992, 1.000] |
| `V1_geomag_regime` | d2 | `pairsShared` | 0.654 [0.605, 0.712]* | 0.882 [0.839, 0.920] | 0.968 [0.945, 0.989]* |
| `V1_geomag_regime` | d3 | `oneObject` | 0.620 [0.555, 0.685]* | 0.869 [0.819, 0.918] | 0.973 [0.945, 0.996]* |
| `V1_geomag_regime` | d3 | `pairsIndependent` | 0.797 [0.745, 0.854]* | 0.956 [0.921, 0.988]* | 0.990 [0.969, 1.000] |
| `V1_geomag_regime` | d3 | `pairsShared` | 0.649 [0.598, 0.704]* | 0.872 [0.827, 0.920] | 0.967 [0.942, 0.989]* |
| `V1_geomag_regime` | d5 | `oneObject` | 0.653 [0.594, 0.715]* | 0.874 [0.826, 0.918] | 0.961 [0.933, 0.985]* |
| `V1_geomag_regime` | d5 | `pairsIndependent` | 0.820 [0.767, 0.870]* | 0.943 [0.910, 0.975]* | 0.983 [0.954, 0.999] |
| `V1_geomag_regime` | d5 | `pairsShared` | 0.692 [0.636, 0.748]* | 0.878 [0.826, 0.928] | 0.958 [0.927, 0.988]* |
| `V1_geomag_regime` | d7 | `oneObject` | 0.698 [0.646, 0.753]* | 0.893 [0.857, 0.926] | 0.961 [0.938, 0.982]* |
| `V1_geomag_regime` | d7 | `pairsIndependent` | 0.841 [0.784, 0.895]* | 0.943 [0.915, 0.972]* | 0.983 [0.963, 0.997]* |
| `V1_geomag_regime` | d7 | `pairsShared` | 0.736 [0.677, 0.801]* | 0.875 [0.830, 0.921] | 0.959 [0.929, 0.984]* |
| `V2_geomag_kernel` | d1 | `oneObject` | 0.650 [0.596, 0.705]* | 0.893 [0.850, 0.932] | 0.977 [0.959, 0.992]* |
| `V2_geomag_kernel` | d1 | `pairsIndependent` | 0.821 [0.763, 0.876]* | 0.965 [0.932, 0.990]* | 0.990 [0.979, 0.998] |
| `V2_geomag_kernel` | d1 | `pairsShared` | 0.696 [0.649, 0.751]* | 0.894 [0.843, 0.942] | 0.961 [0.934, 0.986]* |
| `V2_geomag_kernel` | d2 | `oneObject` | 0.631 [0.572, 0.691]* | 0.881 [0.839, 0.921] | 0.977 [0.961, 0.991]* |
| `V2_geomag_kernel` | d2 | `pairsIndependent` | 0.823 [0.768, 0.868]* | 0.965 [0.937, 0.990]* | 0.997 [0.992, 1.000] |
| `V2_geomag_kernel` | d2 | `pairsShared` | 0.668 [0.627, 0.716]* | 0.888 [0.847, 0.924] | 0.967 [0.946, 0.988]* |
| `V2_geomag_kernel` | d3 | `oneObject` | 0.618 [0.557, 0.679]* | 0.873 [0.825, 0.919] | 0.975 [0.947, 0.999] |
| `V2_geomag_kernel` | d3 | `pairsIndependent` | 0.795 [0.739, 0.855]* | 0.952 [0.914, 0.988]* | 0.992 [0.974, 1.000] |
| `V2_geomag_kernel` | d3 | `pairsShared` | 0.653 [0.606, 0.701]* | 0.863 [0.812, 0.917] | 0.967 [0.942, 0.990]* |
| `V2_geomag_kernel` | d5 | `oneObject` | 0.674 [0.612, 0.735]* | 0.885 [0.842, 0.926] | 0.959 [0.932, 0.985]* |
| `V2_geomag_kernel` | d5 | `pairsIndependent` | 0.825 [0.769, 0.877]* | 0.936 [0.893, 0.976] | 0.981 [0.955, 1.000] |
| `V2_geomag_kernel` | d5 | `pairsShared` | 0.684 [0.624, 0.747]* | 0.874 [0.822, 0.926] | 0.952 [0.916, 0.988]* |
| `V2_geomag_kernel` | d7 | `oneObject` | 0.699 [0.650, 0.751]* | 0.891 [0.846, 0.931] | 0.961 [0.935, 0.983]* |
| `V2_geomag_kernel` | d7 | `pairsIndependent` | 0.839 [0.783, 0.893]* | 0.944 [0.913, 0.977]* | 0.980 [0.959, 0.996]* |
| `V2_geomag_kernel` | d7 | `pairsShared` | 0.734 [0.676, 0.798]* | 0.872 [0.824, 0.923] | 0.956 [0.926, 0.984]* |
| `V3_debris_kernel` | d1 | `oneObject` | 0.662 [0.607, 0.717]* | 0.893 [0.854, 0.928] | 0.962 [0.936, 0.984]* |
| `V3_debris_kernel` | d1 | `pairsIndependent` | 0.816 [0.756, 0.874]* | 0.967 [0.938, 0.990]* | 0.991 [0.983, 0.997] |
| `V3_debris_kernel` | d1 | `pairsShared` | 0.702 [0.651, 0.757]* | 0.888 [0.846, 0.929] | 0.961 [0.934, 0.986]* |
| `V3_debris_kernel` | d2 | `oneObject` | 0.634 [0.574, 0.692]* | 0.877 [0.832, 0.920] | 0.971 [0.952, 0.988]* |
| `V3_debris_kernel` | d2 | `pairsIndependent` | 0.819 [0.768, 0.866]* | 0.967 [0.938, 0.990]* | 0.997 [0.992, 1.000] |
| `V3_debris_kernel` | d2 | `pairsShared` | 0.668 [0.624, 0.717]* | 0.889 [0.848, 0.927] | 0.965 [0.944, 0.987]* |
| `V3_debris_kernel` | d3 | `oneObject` | 0.610 [0.545, 0.671]* | 0.875 [0.823, 0.924] | 0.969 [0.940, 0.993]* |
| `V3_debris_kernel` | d3 | `pairsIndependent` | 0.795 [0.739, 0.855]* | 0.959 [0.918, 0.992]* | 0.991 [0.971, 1.000] |
| `V3_debris_kernel` | d3 | `pairsShared` | 0.647 [0.598, 0.696]* | 0.867 [0.815, 0.920] | 0.967 [0.942, 0.989]* |
| `V3_debris_kernel` | d5 | `oneObject` | 0.660 [0.598, 0.722]* | 0.873 [0.826, 0.917] | 0.959 [0.930, 0.986]* |
| `V3_debris_kernel` | d5 | `pairsIndependent` | 0.824 [0.769, 0.876]* | 0.936 [0.898, 0.974] | 0.980 [0.952, 1.000] |
| `V3_debris_kernel` | d5 | `pairsShared` | 0.688 [0.631, 0.748]* | 0.874 [0.820, 0.925] | 0.949 [0.909, 0.987]* |
| `V3_debris_kernel` | d7 | `oneObject` | 0.674 [0.623, 0.730]* | 0.881 [0.836, 0.922] | 0.961 [0.934, 0.985]* |
| `V3_debris_kernel` | d7 | `pairsIndependent` | 0.829 [0.772, 0.883]* | 0.937 [0.905, 0.972]* | 0.981 [0.960, 0.997] |
| `V3_debris_kernel` | d7 | `pairsShared` | 0.718 [0.661, 0.783]* | 0.861 [0.811, 0.913] | 0.954 [0.922, 0.983]* |
| `V4_geomag_debris_varscale` | d1 | `oneObject` | 0.657 [0.607, 0.708]* | 0.903 [0.863, 0.937] | 0.978 [0.960, 0.993]* |
| `V4_geomag_debris_varscale` | d1 | `pairsIndependent` | 0.828 [0.769, 0.879]* | 0.964 [0.936, 0.987]* | 0.990 [0.979, 0.998] |
| `V4_geomag_debris_varscale` | d1 | `pairsShared` | 0.698 [0.650, 0.749]* | 0.900 [0.856, 0.940] | 0.971 [0.955, 0.988]* |
| `V4_geomag_debris_varscale` | d2 | `oneObject` | 0.642 [0.596, 0.690]* | 0.891 [0.854, 0.927] | 0.982 [0.969, 0.993]* |
| `V4_geomag_debris_varscale` | d2 | `pairsIndependent` | 0.825 [0.767, 0.875]* | 0.967 [0.941, 0.988]* | 0.997 [0.992, 1.000] |
| `V4_geomag_debris_varscale` | d2 | `pairsShared` | 0.658 [0.618, 0.706]* | 0.894 [0.857, 0.930] | 0.975 [0.959, 0.989]* |
| `V4_geomag_debris_varscale` | d3 | `oneObject` | 0.630 [0.576, 0.685]* | 0.878 [0.837, 0.923] | 0.976 [0.959, 0.991]* |
| `V4_geomag_debris_varscale` | d3 | `pairsIndependent` | 0.791 [0.731, 0.853]* | 0.957 [0.931, 0.984]* | 1.000 [1.000, 1.000]* |
| `V4_geomag_debris_varscale` | d3 | `pairsShared` | 0.657 [0.610, 0.706]* | 0.868 [0.817, 0.924] | 0.974 [0.951, 0.993]* |
| `V4_geomag_debris_varscale` | d5 | `oneObject` | 0.674 [0.627, 0.722]* | 0.888 [0.849, 0.924] | 0.958 [0.932, 0.984]* |
| `V4_geomag_debris_varscale` | d5 | `pairsIndependent` | 0.820 [0.769, 0.870]* | 0.940 [0.903, 0.980]* | 0.983 [0.964, 1.000] |
| `V4_geomag_debris_varscale` | d5 | `pairsShared` | 0.693 [0.634, 0.753]* | 0.879 [0.828, 0.929] | 0.960 [0.930, 0.988]* |
| `V4_geomag_debris_varscale` | d7 | `oneObject` | 0.705 [0.654, 0.759]* | 0.885 [0.843, 0.925] | 0.963 [0.940, 0.984]* |
| `V4_geomag_debris_varscale` | d7 | `pairsIndependent` | 0.835 [0.781, 0.889]* | 0.943 [0.915, 0.973]* | 0.982 [0.961, 0.998] |
| `V4_geomag_debris_varscale` | d7 | `pairsShared` | 0.733 [0.678, 0.799]* | 0.870 [0.822, 0.920] | 0.955 [0.924, 0.984]* |

## Regime Transfer (`2026 -> 2025`, `n=944` / `1,339`, `b=28`) and 2026 Rolling (Non-Gating, `b=3`)

Conditioning materially improves cross-regime transfer from the stronger-drag 2026 window to 2025 (`2026 -> 2025`): `V4_geomag_debris_varscale` reduces single-object 50% fraction from `0.709–0.789` (`V0_fixed`) to `0.655–0.717` and brings 90% into nominal calibration (`0.881–0.906`, passing at all 5 leads vs 0/5 for `V0_fixed`), and on 2026 rolling (`24h`/`72h`, `b=3`) lowers `pairsShared` 50% from `0.783–0.900` to `0.608–0.758`. However, neither regime conditioning nor `V4` removes the heavy tail at 99.7%.

| Variant | `2026 -> 2025` d3 `oneObject` (50% / 90% / 99.7%) | `2026 -> 2025` d3 `pairsShared` (50% / 90% / 99.7%) | 2026 24h d3 `pairsShared` (`b=3`) |
| --- | --- | --- | --- |
| `V0_fixed` | 0.720 [0.673, 0.768]* / 0.946 [0.917, 0.973]* / 0.994 [0.983, 1.000] | 0.759 [0.706, 0.812]* / 0.940 [0.904, 0.973]* / 0.991 [0.982, 0.999] | 0.879 [0.840, 0.912]* / 0.958 [0.933, 1.000]* / 1.000 [1.000, 1.000]* |
| `V1_geomag_regime` | 0.723 [0.676, 0.771]* / 0.923 [0.888, 0.956] / 0.987 [0.974, 0.999] | 0.747 [0.694, 0.798]* / 0.922 [0.882, 0.959] / 0.992 [0.981, 1.000] | 0.846 [0.800, 0.912]* / 0.958 [0.933, 1.000]* / 1.000 [1.000, 1.000]* |
| `V2_geomag_kernel` | 0.674 [0.627, 0.720]* / 0.919 [0.883, 0.952] / 0.991 [0.980, 0.999] | 0.735 [0.685, 0.784]* / 0.919 [0.876, 0.961] / 0.989 [0.979, 0.998] | 0.792 [0.730, 0.850]* / 0.958 [0.933, 1.000]* / 0.992 [0.980, 1.000] |
| `V3_debris_kernel` | 0.690 [0.638, 0.740]* / 0.925 [0.894, 0.955] / 0.984 [0.969, 0.999] | 0.732 [0.674, 0.787]* / 0.916 [0.879, 0.955] / 0.990 [0.980, 0.998] | 0.779 [0.680, 0.863]* / 0.946 [0.900, 1.000] / 0.992 [0.980, 1.000] |
| `V4_geomag_debris_varscale` | 0.655 [0.608, 0.701]* / 0.901 [0.864, 0.934] / 0.986 [0.974, 0.998] | 0.717 [0.667, 0.769]* / 0.906 [0.869, 0.946] / 0.981 [0.966, 0.995]* | 0.646 [0.580, 0.700]* / 0.904 [0.830, 0.975] / 0.975 [0.940, 1.000] |

## Post-Hoc Diagnostic: Why Gaussian Condition-Dependent Covariances Fail $\chi^2(3)$

Computing aggregate robust dispersion (`1.4826 * MAD`) versus standard deviation (`SD`) and excess kurtosis on the 2025 24 h errors explains why no causal Gaussian covariance scaling can pass 50% and 99.7% simultaneously:

| Lead | Series | $n$ | `MAD sigma` | `SD` | `SD / MAD` | Excess Kurtosis |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| d1 | s_T (Ap_trail2 < 15) | 129 | 58.477 | 81.9 | 1.401 | 7.268 |
| d1 | s_T (Ap_trail2 >= 15) | 133 | 72.162 | 96.088 | 1.332 | 0.657 |
| d1 | r_T (leave-one-out residual, km) | 944 | 0.162 | 0.266 | 1.647 | 9.382 |
| d3 | s_T (Ap_trail2 < 15) | 129 | 443.581 | 708.588 | 1.597 | 2.522 |
| d3 | s_T (Ap_trail2 >= 15) | 133 | 605.197 | 727.449 | 1.202 | 0.649 |
| d3 | r_T (leave-one-out residual, km) | 944 | 1.317 | 2.17 | 1.648 | 13.445 |
| d5 | s_T (Ap_trail2 < 15) | 129 | 1387.027 | 1820.947 | 1.313 | 1.535 |
| d5 | s_T (Ap_trail2 >= 15) | 133 | 1610.543 | 2010.7 | 1.248 | 0.779 |
| d5 | r_T (leave-one-out residual, km) | 944 | 3.644 | 5.903 | 1.62 | 14.029 |
| d7 | s_T (Ap_trail2 < 15) | 129 | 2830.243 | 3417.087 | 1.207 | 0.921 |
| d7 | s_T (Ap_trail2 >= 15) | 133 | 3989.244 | 4083.646 | 1.024 | 0.54 |
| d7 | r_T (leave-one-out residual, km) | 944 | 8.001 | 11.755 | 1.469 | 12.917 |

1. **Un-forecasted storms after cutoff:** Even for cutoffs that are geomagnetically quiet up to cutoff (`Ap_trail2 < 15`), post-cutoff geomagnetic storms yield `SD / MAD = 1.21–1.60` and excess kurtosis `+0.92` to `+7.27` on $s_T$.
2. **Heavy-tailed per-satellite residuals:** Even after subtracting the shared mode $B_i s_{\text{others}}$, the residual $r_T$ exhibits `SD / MAD = 1.47–1.65` and excess kurtosis `+9.38` to `+14.03`.
3. **Consequence for Gaussian $\chi^2(3)$:** An unbiased second-moment covariance scales to `SD^2` ($\approx 2.5\times \text{MAD}^2$), placing 62–74% of core errors inside the 50% quantile while still under-covering the leptokurtic storm/residual tails at 99.7% (95–98%).

## Data Sources and Attribution

- **GFZ Kp / ap / Ap (`data/e7/Kp_ap_Ap_SN_F107_since_1932.txt.gz`):** GFZ Helmholtz Centre for Geosciences, CC BY 4.0 (Matzka et al. 2021, doi:10.5880/Kp.0001).
- **NOAA SWPC predicted Ap / F10.7:** U.S. Government / NOAA Space Weather Prediction Center (public domain).
- **Space-Track GP history (debris drag signal):** USSPACECOM / 18th Space Defense Squadron via Space-Track.org (aggregates only; zero raw GP rows committed).
- **ESA Swarm and GRACE-FO precise orbits (FFM error truth):** © ESA 2026 (aggregates only; zero raw orbit rows committed).
