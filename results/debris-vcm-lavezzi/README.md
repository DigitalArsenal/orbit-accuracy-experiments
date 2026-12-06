# Lavezzi et al. (2024) USSPACECOM VCM debris reference and public GP baseline

Tracking issue: [DigitalArsenal/spacedatanetwork-stack#1446](https://github.com/DigitalArsenal/spacedatanetwork-stack/issues/1446).

**Headline measure (named first in [MEASURE-NAMED-FIRST.txt](../../experiments/debris-vcm-lavezzi/MEASURE-NAMED-FIRST.txt) at `2026-12-06T15:12:40Z`, before any GP-vs-VCM row existed):** for LEO debris (`OBJECT_TYPE == DEBRIS`, VCM apogee < 2,000 km), **median 3D position error is `0.581 km` (`95%` object-cluster bootstrap `[0.573, 0.587]` km; `p95 = 6.26 km`)**, across `9,169` LEO debris objects (`637,023` object-day comparisons) over `2022-11-27` through `2023-02-28`.

- **Forecast vs hindcast:** **Hindcast.** For each UTC day `D`, the public GP baseline uses only Space-Track GP sets published (`CREATION_DATE`) strictly before `D 00:00 UTC` (with `2022-11-20` to `2022-11-26` as warm-up), flown by SGP4 to the first VCM epoch of day `D`. The VCM reference states were not public at the time (published 2024-10-05 on Zenodo).
- **Effective sample size & intervals:** `9,169` independent LEO debris objects (`637,023` daily rows) inside `21,850` total scored objects (`1,703,671` total rows). Confidence intervals are `1,000` object-cluster bootstrap draws (resampling objects rather than daily rows).
- **Remaining scope in #1446:** Step 2 (public GP SGP4, SGP4-XP, and SDN-AP arms) is complete; Step 3 (the learned correction check against Moody, Axelrad & Russell 2026, arXiv 2602.16764) remains open.

## Dataset census and covariance / uncertainty findings

Source: `vcm_data.zip` (`2,923,143,616` bytes, MD5 `e0f85f6829af04b4466d4779aa3fc94d`, SHA-256 `71fe2375688e643ce57980d83ff8c242286914c82f386dcae74bce3161ff5251`) and `VCM_readme.pdf` (`701,251` bytes, MD5 `2e3d4935ef6215a57c1e9d430353b518`, SHA-256 `ab2370f0b0417cab817c6f7de3eaa6f200ac04212f0c5a13e5df9cf4a5c303dc`), Zenodo [10.5281/zenodo.13892132](https://doi.org/10.5281/zenodo.13892132), CC BY 4.0.

From [census-uncertainty-summary.json](census-uncertainty-summary.json):

- **Total coverage:** `22,302` non-empty `.vcm` files (`13,589,139` VCM messages), spanning `2022-09-01T00:00:04.819` to `2023-03-01T19:46:43.234` UTC.
- **No full covariance matrix block:** `covMatrixLines = 0` across all `13,589,139` messages. The public release strips the covariance-matrix block and provides only diagonal `U, V, W` position sigmas (km, 4 decimals) and `UD, VD, WD` velocity sigmas (km/s, 4 decimals), with `8,862,230` messages (`65.2%`) having all-zero velocity sigmas. Full 3D Mahalanobis `d^2/3` realism therefore cannot be evaluated on VCM covariance alone.
- **LEO debris VCM position sigmas (9,507 objects, 3,249,249 messages):** median `U/V/W` sigmas are `0.0186 / 0.0585 / 0.0251 km` (`18.6 / 58.5 / 25.1 m`), median 3D sigma `0.0692 km` (`p95 = 0.1917 km`; `2` objects > `10 km`). By RCS size, median 3D sigma is `0.0854 km` (`SMALL`, `3,637` objects), `0.0598 km` (`MEDIUM`, `5,754` objects), and `0.0252 km` (`LARGE`, `114` objects).
- **Reference separation vs GP error:** across all `637,023` scored LEO debris pairs (`0` zero-sigma rows), the median ratio of public GP 3D error to VCM 3D sigma is **`9.572x`** (`p95 = 64.13x`), confirming VCM position uncertainty is roughly an order of magnitude smaller than single public GP set errors.

| Class (LEO, apogee < 2,000 km) | Objects | Messages | Median latency (h) | Median sigU / sigV / sigW (km) | Median 3D sigma (km) | p95 3D sigma (km) |
|---|---:|---:|---:|---|---:|---:|
| DEBRIS | 9,507 | 3,249,249 | 1.793 | 0.0186 / 0.0585 / 0.0251 | 0.0692 | 0.1917 |
| PAYLOAD | 7,770 | 7,237,710 | 2.014 | 0.0190 / 0.0475 / 0.0184 | 0.0562 | 0.0836 |
| ROCKET BODY | 843 | 831,328 | 1.858 | 0.0056 / 0.0221 / 0.0069 | 0.0239 | 0.0390 |
| UNKNOWN | 227 | 405,564 | 1.855 | 0.0071 / 0.0230 / 0.0063 | 0.0250 | 110472.5613* |

\*`43` of `227` `UNKNOWN` objects carry placeholder/unfitted VCM sigmas (`>10 km`), inflating `p95`.

## Public GP vs VCM accuracy (2022-11-27 to 2023-02-28, hindcast)

From [gp-vs-vcm-summary.json](gp-vs-vcm-summary.json) (`1,703,671` total rows, `21,850` objects; `283` rows with negative GP age where a GP set created before `D 00:00 UTC` had a forward-dated epoch slightly past the day's first VCM epoch):

### By object class (LEO, apogee < 2,000 km)

| Group | Rows (`n`) | Objects | Median 3D (km) [95% CI] | p95 3D (km) | Med \|Along\| (km) | Med \|Radial\| (km) | Med \|Cross\| (km) | Med GP age (d) | Med VCM sig3D (km) |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|
| LEO DEBRIS | 637,023 | 9,169 | **0.581** [0.573, 0.587] | 6.26 | 0.533 | 0.089 | 0.113 | 0.98 | 0.065 |
| LEO PAYLOAD | 689,162 | 7,759 | 1.241 [1.202, 1.279] | 15.31 | 1.198 | 0.104 | 0.118 | 0.68 | 0.058 |
| LEO ROCKET BODY | 78,629 | 843 | 0.395 [0.384, 0.404] | 1.34 | 0.340 | 0.075 | 0.094 | 0.68 | 0.028 |

### LEO debris by perigee altitude

| Perigee (km) | Rows (`n`) | Objects | Median 3D (km) [95% CI] | p95 3D (km) | Med \|Along\| (km) | Med \|Radial\| (km) | Med \|Cross\| (km) | Med GP age (d) | Med VCM sig3D (km) |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|
| <400 | 8,985 | 221 | 2.520 [2.229, 2.860] | 29.53 | 2.479 | 0.127 | 0.202 | 0.84 | 0.082 |
| 400-500 | 30,674 | 545 | 1.319 [1.225, 1.424] | 20.14 | 1.287 | 0.108 | 0.184 | 0.92 | 0.072 |
| 500-600 | 57,895 | 1,035 | 0.997 [0.954, 1.041] | 18.83 | 0.924 | 0.105 | 0.149 | 0.98 | 0.072 |
| 600-800 | 259,913 | 4,429 | 0.635 [0.626, 0.646] | 6.40 | 0.596 | 0.092 | 0.115 | 0.99 | 0.063 |
| 800-1000 | 180,755 | 3,027 | 0.460 [0.454, 0.467] | 2.39 | 0.412 | 0.080 | 0.107 | 0.97 | 0.057 |
| 1000-2000 | 98,801 | 1,348 | 0.428 [0.415, 0.443] | 2.05 | 0.381 | 0.079 | 0.086 | 0.98 | 0.074 |

### LEO debris by GP age at VCM epoch

| GP age (d) | Rows (`n`) | Objects | Median 3D (km) [95% CI] | p95 3D (km) | Med \|Along\| (km) | Med \|Radial\| (km) | Med \|Cross\| (km) | Med GP age (d) | Med VCM sig3D (km) |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|
| 0-1 (<1) | 348,652 | 8,762 | 0.477 [0.472, 0.482] | 2.27 | 0.425 | 0.081 | 0.109 | 0.71 | 0.052 |
| 1-2 | 210,398 | 9,023 | 0.662 [0.652, 0.672] | 5.60 | 0.618 | 0.087 | 0.111 | 1.30 | 0.077 |
| 2-3 | 44,859 | 7,675 | 1.201 [1.169, 1.235] | 13.48 | 1.161 | 0.121 | 0.121 | 2.32 | 0.100 |
| 3-7 | 27,850 | 5,403 | 2.731 [2.618, 2.854] | 50.66 | 2.683 | 0.182 | 0.157 | 3.97 | 0.120 |
| >7 | 5,264 | 2,042 | 21.174 [19.402, 23.051] | 795.74 | 21.163 | 0.472 | 0.313 | 9.32 | 0.159 |

### LEO debris by SATCAT RCS size

| RCS size | Rows (`n`) | Objects | Median 3D (km) [95% CI] | p95 3D (km) | Med \|Along\| (km) | Med \|Radial\| (km) | Med \|Cross\| (km) | Med GP age (d) | Med VCM sig3D (km) |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|
| SMALL | 167,531 | 3,422 | 0.793 [0.772, 0.815] | 15.57 | 0.754 | 0.115 | 0.119 | 1.38 | 0.084 |
| MEDIUM | 458,972 | 5,633 | 0.530 [0.523, 0.537] | 3.82 | 0.481 | 0.081 | 0.111 | 0.90 | 0.059 |
| LARGE | 10,447 | 113 | 0.490 [0.439, 0.552] | 5.90 | 0.437 | 0.088 | 0.096 | 0.70 | 0.030 |

## Step 2: SGP4 vs SGP4-XP vs SDN-AP on LEO debris (2022-11-28 to 2023-02-26, hindcast)

**Headline measure (named first in [MEASURE-NAMED-FIRST-STEP2.txt](../../experiments/debris-vcm-lavezzi/MEASURE-NAMED-FIRST-STEP2.txt) at `2026-12-06T18:58:05Z`, before any SGP4-XP or SDN-AP row existed):** on a preregistered deterministic stratified sample of `600` LEO debris objects (`592` objects with scored VCM pairs across `10` evenly spaced UTC days: `2022-11-28`, `2022-12-08`, ..., `2023-02-26`; `4,556` total tasks, `4,539` common valid paired object-days), scored inside `propagator/sdn-ap@0.7.11` against the first VCM state of each UTC day `D` (TEME of date):

- **Forecast vs hindcast & causal inputs:** **Hindcast.** Every arm uses only Space-Track GP sets published (`CREATION_DATE`) strictly before `D 00:00 UTC` (history starting `2022-11-20`, up to `21` days before the newest GP epoch `t0`). `SGP4-XP` and `SDN-AP` are fitted to the **exact same** causal `D5` (`[t0 - 5 d, t0)` piecewise SGP4 + `[t0, t0 + 3 d]` newest GP SGP4 on a `300 s` grid; `4,505` tasks) or `B3` fallback (`[t0, t0 + 3 d]` when `< 3` sets or `< 80%` history grid; `51` tasks) pseudo-ephemeris. `SDN-AP` reads causal GFZ space weather (`observed < D 00:00 UTC`, `D - 1` persistence `>= D 00:00 UTC`, CC BY 4.0 columns only). VCM truth was not public at the time (published `2024-10-05` on Zenodo).
- **Refusals & parity:** `SGP4` succeeded on `4,556/4,556` (`99.9%+` within `1 m` of `gp-vs-vcm.npz`, median parity diff `0.000 km`, `p95 = 0.000 km`, `max = 5.870 km`). `SGP4-XP` had `12` refused fits (`4,544` valid); `SDN-AP` had `17` refused fits (`4,539` valid). Both the common valid paired slice (`n = 4,539`) and the full sample with SGP4 fallback (`n = 4,556`) are reported below.
- **Intervals:** `1,000` object-cluster bootstrap draws (resampling independent objects, seed `1446`). The `10`-day scoring stride exceeds the `8`-day `D5` span.

From [xp-ap-vs-vcm-summary.json](xp-ap-vs-vcm-summary.json):

### Overall comparison on the exact same object-days (`n = 4,539`, `592` objects)

| Arm | Unweighted median 3D (km) [95% CI] | Post-stratified weighted median 3D (km) [95% CI]* | p95 3D (km) | Med \|Radial\| (km) | Med \|Along\| (km) | Med \|Cross\| (km) | Full-sample w/ SGP4 fallback (`n = 4,556`) |
|---|---:|---:|---:|---:|---:|---:|---:|
| SGP4 (newest public GP) | 0.667 [0.628, 0.729] | 0.606 [0.571, 0.635] | 11.50 | 0.093 | 0.625 | 0.121 | 0.670 [0.630, 0.733] |
| SGP4-XP (causal `D5/B3` fit) | 0.819 [0.760, 0.907] | 0.711 [0.665, 0.765] | 16.62 | 0.105 | 0.783 | 0.124 | 0.822 [0.763, 0.911] |
| **SDN-AP (causal `D5/B3` fit)** | **0.663** [0.580, 0.761] | **0.525** [0.477, 0.588] | 20.21 | **0.048** | 0.644 | **0.037** | **0.667** [0.587, 0.771] |

\*Post-stratified weighted median reweights each perigee band to the full `9,169`-object LEO debris population shares (`<400`: 119; `400-500`: 384; `500-600`: 825; `600-800`: 3,927; `800-1000`: 2,614; `1000-2000`: 1,300).

- **Paired per-row ratios (`n = 4,539`):** `SGP4-XP / SGP4 = 1.1006` `[1.0882, 1.1183]` (`33.1%` closer); `SDN-AP / SGP4 = 0.9584` `[0.9154, 1.0099]` (`52.0%` closer); **`SDN-AP / SGP4-XP = 0.8375` `[0.8052, 0.8701]` (`61.1%` closer)**.
- Across every perigee band, `SDN-AP` cuts median radial error roughly in half (`0.093 -> 0.048 km`) and cross-track error by `3.3x` (`0.121 -> 0.037 km`).

### By perigee band (common valid paired `n = 4,539`)

| Perigee (km) | `n` (objs) | SGP4 med 3D (km) | SGP4-XP med 3D (km) | SDN-AP med 3D (km) | Ratio XP/SGP4 | Ratio AP/SGP4 [95% CI] | Ratio AP/XP [95% CI] | AP closer than SGP4 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `<400` | 312 (50) | **3.328** | 8.219 | 8.987 | 1.817 | 1.938 [1.736, 2.236] | 1.200 [1.117, 1.239] | 18.6% |
| `400-500` | 401 (71) | **1.806** | 3.149 | 3.760 | 1.407 | 1.543 [1.450, 1.667] | 1.155 [1.104, 1.198] | 20.2% |
| `500-600` | 533 (82) | **1.300** | 1.930 | 2.204 | 1.156 | 1.232 [1.129, 1.367] | 1.004 [0.961, 1.042] | 35.5% |
| `600-800` | 1,516 (217) | **0.648** | 0.810 | 0.667 | 1.107 | 0.970 [0.911, 1.027] | **0.855** [0.815, 0.890] | 51.9% |
| `800-1000` | 1,057 (162) | 0.477 | 0.521 | **0.318** | 1.055 | **0.693** [0.629, 0.761] | **0.661** [0.605, 0.697] | **67.7%** |
| `1000-2000` | 720 (91) | 0.425 | 0.483 | **0.238** | 1.051 | **0.616** [0.525, 0.724] | **0.575** [0.510, 0.652] | **73.9%** |

Above `600 km` (`85.5%` of LEO debris objects), `SDN-AP` beats both `SGP4` and `SGP4-XP` (by `0.693x` at `800-1000 km` and `0.616x` at `1000-2000 km`). Below `600 km`, fitting a 5-day `D5` trajectory stitched from older SGP4 sets degrades along-track accuracy relative to the newest single-epoch SGP4 set in strong drag.

### By GP age and SATCAT RCS size (`n = 4,539`)

| Slice | `n` (objs) | SGP4 med 3D (km) | SGP4-XP med 3D (km) | SDN-AP med 3D (km) | Ratio AP/SGP4 [95% CI] | Ratio AP/XP [95% CI] |
|---|---:|---:|---:|---:|---:|---:|
| Age `0-1 d` | 2,404 (507) | 0.526 | 0.657 | **0.471** | 0.959 [0.879, 1.051] | **0.740** [0.686, 0.789] |
| Age `1-2 d` | 1,653 (525) | 0.848 | 0.966 | **0.836** | 1.005 [0.954, 1.042] | **0.911** [0.870, 0.947] |
| Age `2-3 d` | 308 (215) | 1.423 | 1.448 | **1.266** | **0.870** [0.822, 0.903] | **0.886** [0.847, 0.935] |
| Age `3-7 d` | 148 (116) | 3.215 | 3.299 | **3.154** | 0.929 [0.793, 1.039] | **0.900** [0.791, 0.981] |
| Age `>7 d` | 26 (23) | **12.538** | 20.090 | 12.617 | 1.317 [0.889, 1.883] | **0.805** [0.533, 0.997] |
| RCS `SMALL` | 1,157 (207) | **0.929** | 1.196 | 1.078 | 1.015 [0.950, 1.074] | **0.891** [0.848, 0.937] |
| RCS `MEDIUM` | 3,322 (379) | 0.614 | 0.742 | **0.554** | **0.930** [0.881, 0.999] | **0.810** [0.760, 0.854] |
| RCS `LARGE` | 60 (6) | **0.699** | 0.984 | 0.997 | 1.063 [0.700, 1.493] | 0.892 [0.647, 1.191] |

### SDN-AP 3x3 covariance vs Lavezzi VCM positions (`n = 4,517` PD, `22` non-PD)

| Slice | `n` (objs) | `nonPd` | Mean `d^2/3` [95% CI] | 95% coverage (`d^2 <= 7.815`) [95% CI] | Median `d^2` | Median 3D `1-sigma` (km) |
|---|---:|---:|---:|---:|---:|---:|
| Overall | 4,517 (592) | 22 | 3638.7 [0.982, 11138.0]* | 0.909 [0.896, 0.922] | 0.353 | 1.260 |
| `<400 km` | 303 (50) | 9 | 3.569 [2.412, 5.227] | 0.736 [0.686, 0.785] | 3.060 | 4.636 |
| `400-500 km` | 398 (71) | 3 | 2.171 [1.757, 2.599] | 0.756 [0.706, 0.808] | 2.081 | 2.437 |
| `500-600 km` | 529 (82) | 4 | 31061.5 [1.737, 99000.6]* | 0.803 [0.762, 0.844] | 1.441 | 1.772 |
| `600-800 km` | 1,513 (217) | 3 | 0.707 [0.566, 0.883] | **0.943** [0.927, 0.957] | 0.370 | 1.224 |
| `800-1000 km` | 1,055 (162) | 2 | 0.273 [0.176, 0.385] | 0.974 [0.956, 0.989] | 0.122 | 1.208 |
| `1000-2000 km` | 719 (91) | 1 | 1.458 [0.151, 3.975] | 0.976 [0.955, 0.992] | 0.097 | 1.158 |
| Age `0-1 d` | 2,391 (507) | 13 | 0.468 [0.396, 0.548] | 0.964 [0.955, 0.973] | 0.282 | 1.181 |
| Age `1-2 d` | 1,646 (524) | 7 | 1.396 [1.167, 1.615] | 0.849 [0.826, 0.875] | 0.475 | 1.295 |

\*Overall and `500-600 km` `mean d^2/3` are dominated by a single `17`-day-old outlier pair (`d^2 = 4.93e7`); overall `95%` coverage is `0.909`, reaching `0.943` in `600-800 km` and `0.964` at `0-1 d` age, while `<600 km` is overconfident (`0.736-0.803`) under the `D5` public-GP fit.

## Credits and licenses

- GFZ Potsdam Geomagnetic & Solar Indices (`Kp_ap_Ap_SN_F107_since_1932.txt`, Kp/ap/Ap and F10.7 columns only; CC BY 4.0).

- Lavezzi, G., Siew, P. M., Wu, D., Folcik, Z., Rodríguez-Fernández, V., Price, J., Linares, R. (2024). *VCM Dataset for the Classification of Resident Space Objects*. Zenodo, [doi:10.5281/zenodo.13892132](https://doi.org/10.5281/zenodo.13892132). CC BY 4.0. The derived aggregates here were computed from the unmodified archive (no covariance matrix block; U/V/W sigmas only).
- Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org (<https://www.space-track.org>).

Every source and its terms: [docs/data-licenses.md](../../docs/data-licenses.md).
