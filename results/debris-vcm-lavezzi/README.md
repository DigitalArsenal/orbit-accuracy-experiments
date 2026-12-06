# Lavezzi et al. (2024) USSPACECOM VCM debris reference and public GP baseline

Tracking issue: [DigitalArsenal/spacedatanetwork-stack#1446](https://github.com/DigitalArsenal/spacedatanetwork-stack/issues/1446).

**Headline measure (named first in [MEASURE-NAMED-FIRST.txt](../../experiments/debris-vcm-lavezzi/MEASURE-NAMED-FIRST.txt) at `2026-12-06T15:12:40Z`, before any GP-vs-VCM row existed):** for LEO debris (`OBJECT_TYPE == DEBRIS`, VCM apogee < 2,000 km), **median 3D position error is `0.581 km` (`95%` object-cluster bootstrap `[0.573, 0.587]` km; `p95 = 6.26 km`)**, across `9,169` LEO debris objects (`637,023` object-day comparisons) over `2022-11-27` through `2023-02-28`.

- **Forecast vs hindcast:** **Hindcast.** For each UTC day `D`, the public GP baseline uses only Space-Track GP sets published (`CREATION_DATE`) strictly before `D 00:00 UTC` (with `2022-11-20` to `2022-11-26` as warm-up), flown by SGP4 to the first VCM epoch of day `D`. The VCM reference states were not public at the time (published 2024-10-05 on Zenodo).
- **Effective sample size & intervals:** `9,169` independent LEO debris objects (`637,023` daily rows) inside `21,850` total scored objects (`1,703,671` total rows). Confidence intervals are `1,000` object-cluster bootstrap draws (resampling objects rather than daily rows).
- **Remaining scope in #1446:** SGP4-XP and SDN-AP arms (Step 2) and the learned correction check against Moody, Axelrad & Russell (2026, arXiv 2602.16764) (Step 3) are not run here.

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

## Credits and licenses

- Lavezzi, G., Siew, P. M., Wu, D., Folcik, Z., Rodríguez-Fernández, V., Price, J., Linares, R. (2024). *VCM Dataset for the Classification of Resident Space Objects*. Zenodo, [doi:10.5281/zenodo.13892132](https://doi.org/10.5281/zenodo.13892132). CC BY 4.0. The derived aggregates here were computed from the unmodified archive (no covariance matrix block; U/V/W sigmas only).
- Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org (<https://www.space-track.org>).

Every source and its terms: [docs/data-licenses.md](../../docs/data-licenses.md).
