# Long-Span Accuracy Study (`long-span-accuracy`, Stack `#813` Piece 2)

Pre-registered protocol committed before running experiments or generating `results/long-span-accuracy/`.

## 1. Classification & Data Availability

- **Classification**: Strictly a **hindcast** study over historical archived orbits (`2026-04-01` through `2026-08-13`).
- **Weather inputs**: GFZ Potsdam historical geomagnetic and solar indices (`Kp_ap_Ap_SN_F107_since_1932.txt`, CC BY 4.0 Kp/ap/Ap/F10.7 columns only; observed values used across the historical span and labeled as observed-weather hindcast).
- **Element-set inputs**: Public Space-Track GP history (`gp_history/by-creation/2026/*.json.gz`, cited under USSPACECOM redistribution terms; never committed to this repository). For each fit epoch `t_fit`, only GP records with `CREATION_DATE <= t_fit` and `EPOCH <= t_fit` are admitted (causal D5 piecewise SGP4 pseudo-ephemeris over `[t0 - 5d, t0 + 3d]` at 300 s, or `[t0, t0 + 3d]` B3 fallback when coverage `< 80%` or `< 3` sets exist in `[t0 - 21d, t0]`).
- **Independent truth**: Converted GCRF precise orbits in `/opt/data/sdn-archive/reference-states/reference` and `/opt/data/sdn-archive/e14-covariance-realism/reference` (ESA Swarm POD, GFZ GRACE-FO RSO, Copernicus Sentinel-1 POEORB, NERC NSGF LEO SLR, ILRS MEO SLR, and ESA Final GNSS), screened by the repository's reference quality checks with zero held-object exclusions.

## 2. Satellite Sample (29 Objects, 4 Classes, Deterministic Pre-Registration)

Selected strictly by continuous span availability across `2026-04-01` .. `2026-08-15` and GP history presence prior to running any propagation:

1. **`LOW_LEO`** (5 objects): `39451` (Swarm B), `39452` (Swarm A), `39453` (Swarm C), `43476` (GRACE-FO 1), `43477` (GRACE-FO 2).
2. **`MID_HIGH_LEO`** (7 objects): `62261` (Sentinel-1C), `66315` (Sentinel-1D), `7646` (Starlette), `16908` (Ajisai), `22824` (Stella), `25398` (Westpac), `27944` (Larets).
3. **`MEO_SLR`** (4 objects): `8820` (LAGEOS-1), `19751` (Etalon-1), `20026` (Etalon-2), `22195` (LAGEOS-2).
4. **`MEO_GNSS`** (13 objects, lowest-NORAD deterministic subset with full span + GP): GPS (`26407, 28474, 29486, 29601, 32260, 35752`), GLONASS (`39155, 40001, 41330, 45358`), Galileo (`40890, 41862, 43565`).

## 3. Headline Measures (Named Before Results)

### Part A — Chained Records over 120 Days (`2026-04-15T00:00:00Z` .. `2026-08-13T00:00:00Z`, 600 s GCRF grid)

- **Primary headline**: Median 3D position error (m), p95 3D position error (m), and 3D RMS (m) across all 29 satellites and per orbital class for chained **daily (1 d)** and **3-day (3 d)** causal-GP-fitted `sdn-ap 0.7.14` (`THEORY=AP`) `$OCM` records flown through `load_epochs` + `propagate_epochs` (`SELECTION=LATEST_BEFORE`, `BLEND_SHAPE=HERMITE`, `BLEND_WINDOW_SECONDS=3600`, `CACHE_DAYS=0`, `FRAME=GCRF`, `COVARIANCE=true`).
- **Handover continuity**: Median and p95 step-to-step 3D velocity/position jump across record handover epochs comparing blended (`3600 s` Hermite) vs unblended (`0 s`) `propagate_epochs`.
- **Covariance coverage**: Empirical 68.3% (`d^2 <= 3.5059`), 95.0% (`d^2 <= 7.8147`), and 99.7% (`d^2 <= 14.1564`) Mahalanobis coverage and mean `d^2/3` (`P_AP_GCRF + P_truth_GCRF`).
- **Precise-seeded 3-day chain baseline**: Chained 3-day `sdn-ap 0.7.14` (`THEORY=AP`) `$OCM` records seeded from 48 h causal precise-orbit windows (`[t_fit - 48h, t_fit]`), isolating dynamical and handover behavior from GP fit error.

### Part B — Single Record Flown 7, 14, 30, 60, and 90 Days (`2026-04-15` and `2026-05-15` start epochs)

- **Primary headline**: Median 3D position error (m), p95 3D position error (m), and 3D RMS (m) in `[lead - 12h, lead + 12h]` (600 s GCRF grid) at leads **7, 14, 30, 60, and 90 days** comparing three theories from identical causal public GP inputs at each start epoch `t0`:
  1. **SGP4** (newest public Space-Track GP `$OMM` at or before `t0`, flown via `sdn-ap 0.7.14` `ingest_omm` + `propagate` in GCRF),
  2. **SGP4-XP** (`sdn-ap 0.7.14` `THEORY=SGP4XP` fitted to the causal D5/B3 GP pseudo-ephemeris at `t0`, flown via `propagate` in GCRF),
  3. **SDN-AP** (`sdn-ap 0.7.14` `THEORY=AP` fitted to the identical causal D5/B3 GP pseudo-ephemeris at `t0` with observed GFZ weather hindcast, flown via `propagate` with covariance in GCRF).
- **Precise-seeded single-record baseline**: Same 7, 14, 30, 60, 90 day comparison between **SGP4-XP** and **SDN-AP** when both are fitted to the identical causal 48 h precise-orbit window (`[t0 - 48h, t0]`), plus **SGP4** from `t0`.

## 4. Statistical Uncertainty

- All 95% confidence intervals use deterministic block-cluster bootstrap (`1,000` resamples, seed `20260813`): two-way satellite × 10-day time block bootstrap for Part A (`10 d >= 8 d` D5 span + `3 d` cadence), and satellite-cluster bootstrap across the two 30-day-spaced 90 d trajectories for Part B, reporting effective sample sizes (`n_objects`, `n_blocks`, `n_samples`).
