# Stage 1 (#1428 / #1423): Thermosphere Model Ranking Against Measured Density and Strong-Drag Orbits

**Winner for Stage 1 porting:** **DTM2020 operational** (ported into `space-data-network-closed-modules`).
**Critical driver finding:** DTM2020 needs **3-hour Kp** in the fit span and Day 1 (`-21%` to `-34%` vs stored NRLMSISE-00 across 2025 and 2026), **not** daily inputs (`1.05`–`1.22` in 2026; `1.05` in 2025) and **not** flat Kp persistence beyond Day 1 (`+25%` Day 5 degradation in 2025 vs NOAA's predicted daily Ap).

Generated from `stage1-summary.json` (`python3 -I experiments/thermosphere-ranking-1428/aggregate.py`).
Preregistration for the 2025 `dtm2020-T` orbit verification: [`MEASURE-NAMED-FIRST.txt`](../../experiments/thermosphere-ranking-1428/MEASURE-NAMED-FIRST.txt) (committed before any 2025 DTM2020 orbit row existed).
Licensed model code/coefficients and raw GP/orbit rows stay in private storage only; this folder holds aggregate statistics and verification manifests only.

---

## Input Availability, Hindcast vs Forecast, and Uncertainty Method

| Benchmark leg | Drivers & availability | Classification | Effective sample / blocks |
|---|---|---|---|
| **2026 Measured Density (observed drivers)** | GFZ definitive Kp/ap/Ap/F10.7, GFZ Hp60/ap60, Nobeyama F30 (rescaled), SET `SOLFSMY`/`DTCFILE` (to 2026-08-25). All final/definitive values observed after epoch. | **Hindcast** (model attribution alone) | 1,348,668 orbit-mean samples (4 satellites, 1-min cadence) |
| **2026 Density Forecasts (frozen / CLS issued)** | Frozen: drivers known before each `00:00 UTC` cutoff held constant after cutoff (`815`–`923` forecasts/lead). Issued: CLS daily F30/F10.7 forecasts issued day before cutoff; geomagnetic drivers remain frozen. | **Forecast** (solar/frozen geo; no issued Kp forecasts before Oct 2026) | `8`-day calendar blocks (`3`d drag arc + `5`d lead): `34`–`35` blocks (`30` for JB2008) |
| **2026 & 2025 Stored Orbits (`stored`, NRLMSISE-00)** | Public FFM 2.2.0 (`d635a3d5`), NOAA SWPC RSGA observed daily Ap/F10.7 before cutoff and NOAA predicted daily Ap/F10.7 after cutoff. | **Forecast** (strictly causal) | `24h` fits: `8`-day blocks (`1d+7d`); `72h` fits: `10`-day blocks (`3d+7d`) |
| **2026 & 2025 `dtm2020-P` / `dtm2020-T-daily`** | Server-side FFM 2.2.0 (`eef2c6d2`, DTM2020 operational), exact stored `$SPW` daily NOAA rows (Ap converted via `kpFromAp`). | **Forecast** (strictly causal) | `P`: `7` (`24h`) / `6` (`72h`) blocks; `T`: `34` (`24h`) blocks |
| **2026 & 2025 `dtm2020-P-kp` / `dtm2020-T`** | Server-side FFM 2.2.0 (`eef2c6d2`, DTM2020 operational), GFZ 3-hour Kp (final values) before cutoff and `21–24 UTC` Kp held after cutoff (`HL_VARIANT_KP=1`), stored F10.7. (`21–24 UTC` ends at `00:00 UTC` and arrives operationally as a nowcast shortly after cutoff.) | **Hindcast** (final GFZ Kp; `21–24 UTC` near-causal) | `P` all (`1,227`): `19` (`24h`) / `16` (`72h`) blocks; `T` (`944`): `34` (`24h`) blocks |
| **2026 & 2025 `msis-aphold3`** | Public FFM 2.2.0 (`d635a3d5`), holding strictly causal `18–21 UTC` GFZ ap after cutoff (`HL_VARIANT_AP_HOLD_LAG_H=3`). | **Hindcast** (final GFZ Kp at causal `18–21 UTC` lag) | `P` (`510`): `7` / `6` blocks; `T` (`944`): `34` blocks |

All overlapping-window confidence intervals below use calendar blocks of length $\ge \text{fit span} + \text{longest lead}$ (`8` days for 24 h fits and 3d+5d density forecasts; `10` days for 72 h fits), reporting exact `effectiveBlocks`, alongside 1-day cutoff-day intervals (`cutoff1d`) for continuity with earlier `#1428` reports.

---

## 1. Measured Density Ranking (2026: Swarm A/B/C Jan–Sep 2026, GRACE-FO 1 Jan–Apr 2026)

### 1a. Forecast Density Error Paired Against NRLMSISE-00 (Frozen Drivers)

Headline measure: relative cumulative orbit-mean density error $|\ln(\text{cum obs}/\text{cum mod}) - \ln(\text{arc obs}/\text{arc mod})|$ (the component a 3-day fitted drag term cannot absorb), ranked by Days 1 and 1–5 median error change vs `NRLMSISE-00 (frozen)`. Intervals are 95% 8-day-block bootstrap (`effectiveBlocks` = `35` at Day 1, `34` at Days 1–3/1–5; `30` for JB2008).

| Rank | Model & Drivers | Days 1 Med (p95) | Days 1 vs Base [8d-block CI] | Days 1–3 Med (p95) | Days 1–3 vs Base [8d-block CI] | Days 1–5 Med (p95) | Days 1–5 vs Base [8d-block CI] | Win % (D1 / D5) |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| **1** | **DTM2020 research** (CLS issued F30, frozen ap60) | 7.7% (28.9%) | **-28.8%** [-45.0, -7.4] | 12.2% (40.1%) | -15.1% [-34.5, +2.1] | **12.2%** (42.4%) | **-31.9%** [-43.4, -18.0] | 64.9% / 64.2% |
| **2** | **DTM2020 operational** (CLS issued F10.7, frozen Kp) | 7.7% (30.8%) | **-28.6%** [-42.6, -10.7] | 10.8% (38.2%) | **-24.5%** [-39.3, -9.7] | 13.4% (39.1%) | **-25.4%** [-37.9, -10.7] | 66.2% / 64.7% |
| **3** | **DTM2020 operational** (frozen F10.7, frozen Kp) | 7.9% (31.5%) | **-26.9%** [-41.2, -9.0] | **10.7%** (38.3%) | **-25.8%** [-39.3, -12.8] | 14.1% (41.8%) | **-21.7%** [-32.3, -9.7] | 66.1% / 67.9% |
| **4** | **DTM2020 research** (frozen F30, frozen ap60) | 7.7% (29.7%) | **-29.2%** [-45.1, -8.1] | 11.5% (42.2%) | **-20.2%** [-34.9, -3.8] | 13.5% (43.9%) | **-25.0%** [-39.6, -11.9] | 65.4% / 65.1% |
| **5** | **NRLMSIS 2.1** (frozen F10.7/ap) *(= 2.0 total mass)* | 10.7% (38.7%) | -1.5% [-6.2, +4.3] | 14.0% (45.2%) | -2.5% [-6.2, +3.0] | 17.8% (51.0%) | -1.1% [-5.6, +2.1] | 52.8% / 59.9% |
| **6** | **NRLMSISE-00** (CLS issued F10.7, frozen ap) | 10.3% (32.8%) | -4.9% [-22.0, +11.2] | 13.5% (41.5%) | -5.8% [-24.5, +14.1] | 16.1% (45.3%) | -10.4% [-25.1, +10.1] | 56.1% / 59.8% |
| **7** | **NRLMSISE-00** (frozen baseline) | 10.9% (38.1%) | *baseline* | 14.4% (46.1%) | *baseline* | 18.0% (52.4%) | *baseline* | — |
| **8** | **JB2008** (frozen SET indices, to 2026-08-25) | 12.0% (37.7%) | +6.4% [-17.0, +30.6] | 15.0% (45.1%) | +1.1% [-20.9, +23.4] | 14.9% (50.8%) | -17.6% [-35.8, +2.7] | 48.2% / 55.3% |

*Note on NRLMSIS 2.1 vs 2.0:* In `pymsis 0.13.0` at 417–511 km, NRLMSIS 2.1 updates nitric oxide (NO) only and produces identical total mass density to NRLMSIS 2.0.
*Note on JB2008 8d-block CI:* With 1-day cutoff clustering, JB2008 Days 1–5 was `[-32.1%, -0.9%]`; under the required 8-day block bootstrap (`30` blocks), it includes zero (`[-35.8%, +2.7%]`). Only DTM2020 operational excludes zero across every lead in both frozen and CLS-issued modes.

### 1b. Observed-Driver Model Fidelity & Pooled Stratifications (1.35M points, Hindcast)

Values are `mean(obs/model)` and `sd(ln(obs/model))`:

| Model | Swarm A (417–449 km) | Swarm B (482–511 km) | Swarm C (417–449 km) | GRACE-FO 1 (451–486 km) | Pooled Quiet (`Ap < 15`) | Pooled Active (`Ap >= 15`) |
|---|---:|---:|---:|---:|---:|---:|
| **DTM2020 operational** | 1.0435 (0.1490) | 1.0270 (0.1712) | 1.0477 (0.1491) | 1.0287 (0.1646) | 1.0341 (0.1509) | 1.0504 (0.1767) |
| **DTM2020 research** | 0.8427 (0.1419) | 0.7975 (0.1699) | 0.8462 (0.1422) | 0.8224 (0.1347) | 0.8213 (0.1558) | 0.8482 (0.1380) |
| **NRLMSIS 2.1 / 2.0** | 0.9494 (0.1492) | 0.9555 (0.1821) | 0.9534 (0.1496) | 0.9679 (0.1780) | 0.9547 (0.1537) | 0.9545 (0.1897) |
| **JB2008** *(to Aug 25)* | 0.9644 (0.1362) | 1.0011 (0.1533) | 0.9683 (0.1364) | 0.9609 (0.1528) | 0.9840 (0.1306) | 0.9529 (0.1731) |
| **NRLMSISE-00** | 0.8527 (0.1496) | 0.8636 (0.1891) | 0.8564 (0.1500) | 0.9024 (0.1868) | 0.8614 (0.1575) | 0.8693 (0.1955) |

Pooled altitude & local-time slices (`stage1-summary.json -> density.pooledSlices`):
- **Altitude (`<440`, `440–480`, `>=480 km`):** DTM2020 operational stays calibrated (`1.046`, `1.035`, `1.027`); DTM2020 research shifts downward with altitude (`0.845`, `0.833`, `0.799`).
- **Local Solar Time (`night/day` vs `dawn/dusk` orbital planes):** DTM2020 research shows tightest dawn/dusk spread (`sd_ln = 0.133` vs `0.167` day/night); DTM2020 operational is `0.151` dawn/dusk vs `0.165` day/night.
- **Latitude bands (`0–30°`, `30–60°`, `60–90°`):** Uniform across models (`±0.001`) because `density_orbitmean` averages over full 90-minute polar orbits.

---

## 2. 2025 Strong-Drag Orbit Verification (Preregistered Group T, 944 Window-Arcs, 24 h Fits)

**Preregistered headline comparison:** Group T (`Swarm A/B/C`, `GRACE-FO 1/2`, cutoffs `2025-04-01..2025-12-21`, `944` pairs in `34` 8-day blocks / `262` cutoff days). Values are `geometric mean(e_cand / e_base)` with 95% 8-day-block CI (`[cutoff1d CI]` in `stage1-summary.json`).

| Comparison | Day 1 Ratio [8d-block CI] | Day 1 Medians (km) | Day 2 Ratio [8d-block CI] | Day 3 Ratio [8d-block CI] | Day 5 Ratio [8d-block CI] | Day 5 Medians (km) | Day 7 Ratio [8d-block CI] |
|---|---:|---:|---:|---:|---:|---:|---:|
| **`dtm2020-T` (3h Kp, held) vs `stored` (NOAA Ap)** | **0.7885** [0.694, 0.896] | 0.141 → 0.106 | 0.9371 [0.835, 1.064] | 1.0718 [0.934, 1.237] | **1.2518** [1.087, 1.436] | 5.534 → 6.964 | 1.2728 [1.133, 1.421] |
| **`dtm2020-T-daily` (NOAA Ap→Kp) vs `stored` (NOAA Ap)** | 1.0474 [0.976, 1.131] | 0.141 → 0.138 | 1.0645 [0.996, 1.135] | 1.0352 [0.958, 1.120] | **0.9623** [0.889, 1.050] | 5.534 → 5.360 | 0.9815 [0.910, 1.068] |
| **`msis-aphold3-T` (18–21 UTC ap, held) vs `stored`** | 1.0442 [0.928, 1.180] | 0.141 → 0.137 | 1.2447 [1.090, 1.413] | 1.3596 [1.189, 1.566] | 1.4479 [1.272, 1.659] | 5.534 → 7.587 | 1.4537 [1.277, 1.634] |
| **`dtm2020-T` (3h Kp) vs `msis-aphold3-T`** *(both held)* | **0.7551** [0.696, 0.818] | 0.137 → 0.106 | **0.7529** [0.680, 0.845] | **0.7883** [0.709, 0.878] | **0.8646** [0.793, 0.943] | 7.587 → 6.964 | **0.8756** [0.813, 0.944] |
| **`dtm2020-T` (3h Kp) vs `dtm2020-T-daily`** *(driver effect)* | **0.7528** [0.687, 0.824] | 0.138 → 0.106 | **0.8804** [0.794, 0.982] | 1.0353 [0.931, 1.152] | 1.3009 [1.162, 1.450] | 5.360 → 6.964 | 1.2968 [1.159, 1.440] |

**Preregistered verdict on 2025 `dtm2020-T`:** **Mixed — Day 1 confirmed, Day 5 not confirmed under held-Kp persistence.**
- At **Day 1**, `dtm2020-T` cuts error by **21.1%** (`0.789 [0.694, 0.896]`, better in 58.7%) against `stored` and by **24.5%** (`0.755 [0.696, 0.818]`, better in 64.7%) against `msis-aphold3-T`. Unlike 2026, this Day 1 gain in 2025 is **not** from the held-Kp rule (`msis-aphold3-T` was `1.044`, and `dtm2020-T` beat `dtm2020-T-daily` by `0.753`).
- At **Day 5**, `dtm2020-T` is **+25.2% worse** (`1.252 [1.087, 1.436]`) than `stored`, **solely because `HL_VARIANT_KP=1` held the last pre-cutoff Kp constant across days 2–7** instead of using NOAA's predicted daily Ap (`dtm2020-T-daily` scored `0.962 [0.889, 1.050]` at Day 5, and `dtm2020-T` beat `msis-aphold3-T` at Day 5 with `0.865 [0.793, 0.943]`).

---

## 3. 2026 Strong-Drag Orbit Verification (Group P: 510 First-Pass + 717 Second-Pass = 1,227 Window-Arcs)

| Comparison & Subset | Arc | Pairs (Blocks) | Day 1 Ratio [Block CI] | Day 2 Ratio [Block CI] | Day 3 Ratio [Block CI] | Day 5 Ratio [Block CI] | Day 7 Ratio [Block CI] |
|---|---|---:|---:|---:|---:|---:|---:|
| **`dtm2020-P` (daily NOAA) vs `stored` (1st pass)** | 24 h | 255 (7 × 8d) | 0.906 [0.791, 1.016] | 1.047 [0.927, 1.180] | 1.093 [0.883, 1.353] | 1.102 [0.908, 1.323] | 1.053 [0.854, 1.334] |
| **`dtm2020-P` (daily NOAA) vs `stored` (1st pass)** | 72 h | 255 (6 × 10d) | 1.112 [0.897, 1.334] | 1.060 [0.928, 1.173] | 1.059 [0.877, 1.303] | 1.219 [0.989, 1.555] | 1.246 [0.966, 1.712] |
| **`dtm2020-P-kp` (3h Kp) vs `stored` (1st pass)** | 24 h | 255 (7 × 8d) | **0.655** [0.585, 0.725] | **0.793** [0.708, 0.884] | 0.943 [0.765, 1.156] | 0.963 [0.738, 1.249] | 0.951 [0.662, 1.445] |
| **`dtm2020-P-kp` (3h Kp) vs `stored` (2nd pass)** | 24 h | 361 (13 × 8d) | **0.707** [0.586, 0.838] | 0.920 [0.772, 1.096] | 1.037 [0.910, 1.183] | 1.188 [0.982, 1.466] | 1.228 [0.914, 1.727] |
| **`dtm2020-P-kp` (3h Kp) vs `stored` (all 2026)** | 24 h | 616 (19 × 8d) | **0.685** [0.611, 0.763] | **0.865** [0.774, 0.968] | 0.997 [0.895, 1.110] | 1.089 [0.940, 1.248] | 1.105 [0.876, 1.383] |
| **`dtm2020-P-kp` (3h Kp) vs `stored` (all 2026)** | 72 h | 611 (16 × 10d) | **0.801** [0.715, 0.889] | **0.828** [0.747, 0.927] | 0.886 [0.780, 1.004] | 1.036 [0.876, 1.208] | 1.051 [0.858, 1.238] |
| **`dtm2020-P-kp` vs `msis-aphold3-P` (1st pass)** | 24 h | 255 (7 × 8d) | **0.815** [0.679, 0.971] | 0.813 [0.633, 1.031] | 0.900 [0.688, 1.187] | 0.958 [0.771, 1.133] | 1.013 [0.782, 1.320] |

---

## 4. Orbit Coverage Notes (NRLMSIS 2.1 and JB2008)

- **NRLMSIS 2.1:** Not flown in FFM orbits in Stage 1 because no NRLMSIS 2.1 C++ port exists in `space-data-network-modules` or `space-data-network-closed-modules`, and in the 2026 density benchmark (`pymsis 0.13.0`) its total mass density at 417–511 km matches NRLMSIS 2.0 and gains only `-1.1%` to `-2.5%` (NS) over NRLMSISE-00.
- **JB2008:** Not flown in FFM orbits in Stage 1 because no archived daily causal SET `SOLFSMY`/`DTCFILE` forecast stream exists for the 2025–2026 headline-loop cutoffs, and JB2008 showed no Day 1–3 forecast gain (`+6.4%` Day 1, `+1.1%` Days 1–3) over NRLMSISE-00 in the measured-density benchmark.

## Citations & Verification

- **Data sources:** ESA Swarm POD-derived thermosphere densities (`SW_OPER_DNSxPOD_2`), GFZ GRACE-FO accelerometer densities (`GF_OPER_DNS1ACC_2`), GFZ Potsdam geomagnetic Kp/ap/Hp60/F10.7 indices, Nobeyama Radio Polarimeters (`NoRP` 1 GHz F30 flux, local-use only), Space Environment Technologies (`SET` `SOLFSMY`/`DTCFILE`), CLS absolute radio flux forecasts, and NOAA SWPC RSGA daily space-weather reports.
- **Verification:** `node experiments/thermosphere-ranking-1428/check.mjs` checks license compliance, zero home paths, zero raw TLE/VCM rows or licensed model tables, manifest SHA-256 hashes, summary invariants, and exact recomputation when `DENSITY_BENCH_DIR` is present.
