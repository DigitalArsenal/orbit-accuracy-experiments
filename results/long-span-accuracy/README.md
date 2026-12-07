# Long-Span Accuracy Study (`sdn-ap 0.7.14`, Stack `#813` Piece 2)

**Classification: Observed-Weather Hindcast** over archived `2026-04-15` through `2026-08-13` (120 evaluation days, 600 s GCRF grid, 29 pre-registered satellites across 4 orbital classes).

## Input Availability & Provenance

- **Propagator**: `com.spacedatanetwork.sdn-ap-propagator` `0.7.14` (`modules` commit `f1060c7fdb4f61b62c7e9ab9084eb19020a37c45`, WASM SHA-256 `9bb8d4016e89f9922d8769576d569d2c9237607fda13b458ab97b18cd41edc61`).
- **Space weather**: GFZ Potsdam historical `Kp_ap_Ap_SN_F107_since_1932.txt` (CC BY 4.0 Kp/ap/Ap/F10.7 columns only; observed values archived 2026-12-06, SHA-256 `339ec9a905f08472e13c001baf972471e88a6d8907a881fa992f3a3879956574`). Marked strictly as an **observed-weather hindcast**.
- **Element sets**: Public Space-Track GP history (`gp_history/by-creation/2026/*.json.gz`, cited under USSPACECOM redistribution terms; never committed). Causal D5/B3 pseudo-ephemeris built strictly from sets with `CREATION_DATE <= t_fit` and `EPOCH <= t_fit`.
- **Reference truth**: Independent GCRF precise orbits from ESA Swarm POD, GFZ GRACE-FO RSO, Copernicus Sentinel-1 POEORB, NERC NSGF LEO SLR, ILRS MEO SLR, and ESA Final GNSS (published post-hoc; zero objects excluded).
- **Uncertainty**: 95% confidence intervals from 1,000 block-cluster bootstrap draws (seed `20260813`; Part A uses 2-way object × 10-day blocks; Part B uses object clusters across the 2 start epochs).

## Part A — Chained Records over 120 Days (`load_epochs` + `propagate_epochs`)

Headline measure (pre-registered): median 3D error (m), p95 3D error (m), 3D RMS (m), handover continuity (`3600 s` Hermite blend vs `0 s` unblended), and formal Mahalanobis covariance coverage (`68.3%`, `95.0%`, `99.7%`, mean `d²/3`).

| Arm & Class | Objects | Samples | Median 3D (m) [95% CI] | p95 3D (m) | 3D RMS (m) [95% CI] | Cov 68% / 95% / 99.7% | Mean d²/3 |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| **GP-fitted Daily (1 d) — All** | 29 | 492326 | 526.05 [218.32, 1,243.3] | 3,712.5 | 9,057.8 [1,668.1, 16,982.5] | 93.32% / 96.91% / 98.24% | 1.7 |
| GP-fitted Daily (1 d) — LOW_LEO | 5 | 86405 | 137.73 [105.32, 248.45] | 2,744.6 | 12,213.3 [249.05, 24,599.6] | 99.74% / 99.81% / 99.84% | 0.349 |
| GP-fitted Daily (1 d) — MID_HIGH_LEO | 7 | 114441 | 105.56 [81.71, 193.1] | 616.32 | 6,745.6 [115.5, 14,552.9] | 99.94% / 99.94% / 99.94% | 0.073 |
| GP-fitted Daily (1 d) — MEO_SLR | 4 | 67102 | 667.58 [194.56, 1,281.9] | 1,931.7 | 1,136.1 [649.43, 1,468.6] | 85.9% / 97.17% / 100% | 0.491 |
| GP-fitted Daily (1 d) — MEO_GNSS | 13 | 224378 | 1,505.2 [1,194.8, 2,148] | 4,099.4 | 9,949.1 [1,963.7, 23,843.9] | 88.47% / 93.77% / 96.07% | 3.572 |
| **GP-fitted 3-Day (3 d) — All** | 29 | 492326 | 514.8 [177.38, 1,238.5] | 3,761.2 | 10,576.2 [1,665.7, 19,348.6] | 92.96% / 96.75% / 98.07% | 1.693 |
| GP-fitted 3-Day (3 d) — LOW_LEO | 5 | 86405 | 121.65 [98.18, 176.24] | 3,150.5 | 18,064.4 [213.43, 36,896] | 99.81% / 99.83% / 99.85% | 0.341 |
| GP-fitted 3-Day (3 d) — MID_HIGH_LEO | 7 | 114441 | 93.95 [74.51, 174.68] | 569.58 | 6,314.1 [102.81, 12,882.6] | 99.94% / 99.94% / 99.94% | 0.073 |
| GP-fitted 3-Day (3 d) — MEO_SLR | 4 | 67102 | 640.87 [183.24, 1,243.3] | 1,865.7 | 1,096.8 [627.54, 1,429.9] | 89.25% / 98.81% / 100% | 0.402 |
| GP-fitted 3-Day (3 d) — MEO_GNSS | 13 | 224378 | 1,498.7 [1,129.7, 2,138.8] | 4,169 | 9,953.8 [1,979.7, 23,841.8] | 86.9% / 92.88% / 95.59% | 3.639 |
| **Precise-48h-seeded 3-Day (3 d) — All** | 29 | 492326 | 7.16 [2.55, 19.41] | 297.22 | 12,239.6 [559.27, 22,453.2] | 67.05% / 86.45% / 93.96% | 4617.544 |
| Precise-48h-seeded 3-Day (3 d) — LOW_LEO | 5 | 86405 | 27.83 [18.69, 43.68] | 13,023.9 | 15,638.5 [214.2, 28,432.2] | 46.22% / 72.15% / 85.77% | 16.017 |
| Precise-48h-seeded 3-Day (3 d) — MID_HIGH_LEO | 7 | 114441 | 19.49 [16.82, 25.33] | 478.5 | 16,834.6 [53.87, 41,325.6] | 71.53% / 89.47% / 94.44% | 17136.572 |
| Precise-48h-seeded 3-Day (3 d) — MEO_SLR | 4 | 67102 | 3.93 [2.54, 19.36] | 21.35 | 12.62 [3.62, 17.08] | 84.84% / 97.91% / 99.92% | 0.692 |
| Precise-48h-seeded 3-Day (3 d) — MEO_GNSS | 13 | 224378 | 2.15 [1.74, 3.03] | 64.2 | 9,485.9 [6.04, 23,238.2] | 67.47% / 86.99% / 95.08% | 1385.074 |

### Handover Continuity (3600 s Hermite Blend vs 0 s Unblended)

| Arm | Handovers | Blended Pos Jump Med / p95 (m) | Unblended Pos Jump Med / p95 (m) | Blended Vel Jump Med / p95 (mm/s) | Unblended Vel Jump Med / p95 (mm/s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| GP-fitted Daily (1 d) | 2491 | 0.91 / 864.96 | 29.31 / 1,065.7 | 1,018.7 / 15,035.3 | 1,045.8 / 15,560.9 |
| GP-fitted 3-Day (3 d) | 1008 | 0.96 / 856.47 | 32.72 / 1,248.1 | 764.38 / 14,937.9 | 831.89 / 15,330.3 |
| Precise-48h-seeded 3-Day (3 d) | 1035 | 0.03 / 832.13 | 0 / 963.92 | 677.27 / 14,827.8 | 677.56 / 16,212.8 |

## Part B — Single Record Flown 7, 14, 30, 60, and 90 Days

Headline measure (pre-registered): median 3D error (m), p95 3D error (m), and 3D RMS (m) inside `[lead - 12h, lead + 12h]` across the two start epochs (`2026-04-15` and `2026-05-15`), comparing **SGP4**, **SGP4-XP**, and **SDN-AP** from identical causal public GP inputs (plus precise-48h-seeded SGP4-XP vs SDN-AP).

| Lead (days) | Theory / Input | Objects | Median 3D (m) [95% CI] | p95 3D (m) | 3D RMS (m) | AP Cov 95% / d²/3 |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 7 d | SGP4 (Public GP) | 29 | 1,323.7 [791.71, 1,709.1] | 10,411.2 | 4,967.7 | — |
| 7 d | SGP4-XP (Causal GP fit) | 29 | 2,849.3 [1,345.2, 3,687.6] | 33,668 | 11,671.2 | — |
| 7 d | SDN-AP (Causal GP fit) | 28 | 2,681.4 [1,715.8, 3,560.8] | 8,864.8 | 9,135.1 | 99.98% / 0.152 |
| 7 d | SGP4-XP (Precise-48h fit) | 29 | 417.01 [197.39, 2,648.1] | 33,083.6 | 10,545.7 | — |
| 7 d | SDN-AP (Precise-48h fit) | 29 | 148.51 [76.42, 386.24] | 9,501.1 | 3,925.6 | 60.24% / 43.869 |
| 14 d | SGP4 (Public GP) | 29 | 4,647.2 [2,038.6, 7,943.8] | 81,369 | 37,308.7 | — |
| 14 d | SGP4-XP (Causal GP fit) | 29 | 3,696 [1,926.2, 5,470.7] | 82,350.6 | 33,388.7 | — |
| 14 d | SDN-AP (Causal GP fit) | 28 | 3,459.1 [2,017.8, 5,710.2] | 84,296.7 | 28,973.5 | 95.91% / 1.713 |
| 14 d | SGP4-XP (Precise-48h fit) | 29 | 1,267.1 [434.01, 7,015.1] | 207,077 | 64,049.7 | — |
| 14 d | SDN-AP (Precise-48h fit) | 29 | 547.78 [286.14, 1,771.2] | 91,109.7 | 29,239.4 | 49.1% / 722.387 |
| 30 d | SGP4 (Public GP) | 29 | 12,483.6 [5,966.7, 39,608.6] | 906,174.7 | 319,699.7 | — |
| 30 d | SGP4-XP (Causal GP fit) | 29 | 8,070.2 [4,851.5, 17,000.3] | 656,046.3 | 328,552.1 | — |
| 30 d | SDN-AP (Causal GP fit) | 26 | 6,417.8 [4,216.7, 10,154.2] | 832,256.8 | 236,628.2 | 86.9% / 232.576 |
| 30 d | SGP4-XP (Precise-48h fit) | 28 | 5,193.7 [1,531.9, 19,309.1] | 1,592,087.5 | 471,571 | — |
| 30 d | SDN-AP (Precise-48h fit) | 28 | 2,936.4 [956.13, 7,431.8] | 424,074.5 | 223,892.3 | 34.35% / 80842.066 |
| 60 d | SGP4 (Public GP) | 29 | 32,914.5 [14,940.1, 152,807.3] | 3,761,763.3 | 1,342,004.7 | — |
| 60 d | SGP4-XP (Causal GP fit) | 29 | 20,159 [12,656.2, 52,786.8] | 3,643,480.4 | 1,591,431.3 | — |
| 60 d | SDN-AP (Causal GP fit) | 28 | 14,912.9 [8,557.5, 22,987.3] | 3,769,085.9 | 1,162,788.1 | 78.97% / 121789.516 |
| 60 d | SGP4-XP (Precise-48h fit) | 29 | 18,513.7 [5,339, 40,544.3] | 6,592,706.9 | 2,035,378.5 | — |
| 60 d | SDN-AP (Precise-48h fit) | 29 | 10,720 [4,866.3, 29,099] | 3,925,013.8 | 1,066,214.2 | 16.79% / 50443589.849 |
| 90 d | SGP4 (Public GP) | 29 | 57,401.9 [26,157.2, 327,943.8] | 7,426,084.8 | 2,610,120.4 | — |
| 90 d | SGP4-XP (Causal GP fit) | 29 | 42,611.8 [25,971.6, 190,222.8] | 5,227,863.5 | 2,315,564.4 | — |
| 90 d | SDN-AP (Causal GP fit) | 28 | 29,257.7 [16,228.5, 94,767.3] | 5,839,291.9 | 1,756,228.9 | 73.53% / 861866.131 |
| 90 d | SGP4-XP (Precise-48h fit) | 29 | 47,565.7 [10,584.4, 303,896.1] | 5,866,790.1 | 3,025,983.9 | — |
| 90 d | SDN-AP (Precise-48h fit) | 29 | 29,584 [8,590.4, 64,740.7] | 4,477,053 | 1,825,608.1 | 8.17% / 202059820.596 |

### Part B Breakdown by Orbital Class (Causal Public GP Input, 7–90 Days)

| Class | Lead | SGP4 Med (m) | SGP4-XP Med (m) | SDN-AP Med (m) | SGP4 p95 (m) | SGP4-XP p95 (m) | SDN-AP p95 (m) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| LOW_LEO | 7 d | 3,787.9 | 9,693.6 | 7,135.5 | 23,001.2 | 35,393 | 9,735.3 |
| LOW_LEO | 14 d | 36,267.2 | 24,480.2 | 31,023.6 | 186,852 | 148,246.5 | 94,622.2 |
| LOW_LEO | 30 d | 338,454.1 | 493,648.6 | 286,728.7 | 1,353,167.7 | 1,441,295.2 | 881,168.5 |
| LOW_LEO | 60 d | 1,335,687.5 | 2,324,333.7 | 1,294,786.5 | 5,176,533.6 | 6,428,802.7 | 3,871,223.2 |
| LOW_LEO | 90 d | 3,003,964.9 | 4,344,826.6 | 2,922,669.7 | 10,459,434.8 | 8,992,714.3 | 6,218,337.3 |
| MID_HIGH_LEO | 7 d | 836.58 | 1,112.1 | 621.18 | 6,700.9 | 6,512.7 | 6,143 |
| MID_HIGH_LEO | 14 d | 1,401.1 | 2,044.5 | 1,264.1 | 15,704.8 | 14,022.4 | 16,387.6 |
| MID_HIGH_LEO | 30 d | 4,163.2 | 5,978.2 | 4,152.8 | 63,586.5 | 53,584.7 | 71,469.1 |
| MID_HIGH_LEO | 60 d | 12,935.6 | 28,615.8 | 31,162.7 | 3,560,540.7 | 3,647,108.4 | 3,650,046.5 |
| MID_HIGH_LEO | 90 d | 33,081.2 | 81,394.3 | 68,173.8 | 4,103,665.3 | 3,654,384.2 | 3,654,435 |
| MEO_SLR | 7 d | 490.06 | 1,226.4 | 1,216 | 1,291.7 | 3,602.8 | 3,745.7 |
| MEO_SLR | 14 d | 879.12 | 2,045.4 | 2,033.1 | 2,072.8 | 5,674.5 | 5,573.2 |
| MEO_SLR | 30 d | 2,272.3 | 3,795.7 | 4,003.1 | 4,328.6 | 9,550.3 | 9,826.4 |
| MEO_SLR | 60 d | 4,488.3 | 4,950 | 4,677 | 7,086 | 17,169.5 | 17,287.4 |
| MEO_SLR | 90 d | 6,953.8 | 7,032.8 | 6,764.3 | 20,818.8 | 25,369.9 | 25,956.7 |
| MEO_GNSS | 7 d | 1,616.4 | 3,226.5 | 3,134.5 | 8,778.5 | 46,565.4 | 46,968.1 |
| MEO_GNSS | 14 d | 6,012.1 | 4,483.6 | 4,305.7 | 18,603.7 | 76,561.8 | 78,130.8 |
| MEO_GNSS | 30 d | 15,254.5 | 7,427.7 | 6,488.8 | 49,213.8 | 160,743.4 | 399,772.2 |
| MEO_GNSS | 60 d | 39,225.8 | 16,355.2 | 14,923.2 | 186,726.4 | 302,131.9 | 1,010,113 |
| MEO_GNSS | 90 d | 70,475.7 | 34,910.6 | 31,256.8 | 409,284.6 | 425,763.2 | 1,614,296.1 |

Result artifacts contain aggregate statistics only; zero raw Space-Track GP rows or per-satellite tables are committed.
