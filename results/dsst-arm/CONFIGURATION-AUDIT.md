# DSST Arm Configuration Audit and Fairness Verdict

**Verdict: NOT a fair comparison of Orekit DSST against AP, SGP4-XP, or FFM.** The registered results in `table.json` and `README.md` are committed in full as measured (zero rows dropped or hidden), together with this audit explaining why the DSST column in both the superseded 2026-11-05 run (390 accuracy rows, `DsstArm.java` `524cd018ac11`) and the amended 2026-11-06 run (4,374 accuracy rows + 81 cost rows, `DsstArm.java` `e4b12e1807a6`) is dominated by a driver configuration defect and must not be cited on the site or paper as DSST's true accuracy without re-running under a corrected driver.

---

## 1. Data Availability and Forecast/Nowcast Classification

All figures below and in `table.json` / `README.md` follow the registered window set (`experiments/dsst-arm/windows.json`, digest `95f03c46232251ae0029f57fb5fd8c30c927d7208f2224b79dbff31ff79a2553`, cutoffs `2025-04-01` through `2026-10-31`, runs executed `2026-11-05T21:28Z` to `2026-11-07T03:03Z`):

- **Headline measures (named prior to results):**
  1. Forward 3D RMS position error (km) over each scored lead day (`24, 48, 72, 168 h` for `precise-orbit` truth windows; `12–168 h` lead bins for `operator-file` pairs), decomposed into radial (`R`), along-track (`T`), and cross-track (`N`) RMS in meters.
  2. Fit convergence count and fit-arc 3D position residual RMS (m).
  3. Controlled diagnostic A/B comparison of `new DSSTZonal(provider)` vs `new DSSTZonal(itrf, provider)` on 3 registered windows using identical inputs.
- **Input availability and forecast/nowcast status:**
  - **`precise-orbit` windows (`truth` reference, e.g. laser spheres `LS`, altimetry `DO`, laser geodetic `GD`, strong drag `P` 2025/2026, `IG`, `GE`, `HE`):** Retrospective forecast evaluation from precise-orbit fits ending at each window's cutoff (`D0`), scored forward on `[D0, D0 + 7 d]`. Space weather (`$SPW` / CSSI) uses observed GFZ + NOAA RSGA forecasts issued before each cutoff `D0`. However, the precise-orbit ephemerides (ILRS/CDDIS/POD products) are post-processed products published days to weeks after the epoch, and Earth orientation uses the archive's `finals2000A` table retrieved `2026-10-09` (final values across most 2025–2026 cutoffs, matching FFM's input; `DSST.md` Amendment 2026-11-05 #6). Thus these are **hindcasts / retrospective precise-orbit comparisons**, not real-time operational forecasts.
  - **`operator-file` pairs (`next` reference: laser prediction CPFs and provider ephemerides):** Forward prediction from an earlier operator ephemeris fit arc scored against a later operator ephemeris file (`olderStart` to `newerStart`), with space weather as released on `older.weatherDay` and EOP from the `2026-10-09` finals table. Reference is a center's subsequent operational prediction, not absolute truth.

---

## 2. DSST Configuration Audit vs Orekit 13.1 Recommendations

Audited against `experiments/dsst-arm/DsstArm.java` (`e4b12e1807a6`), `experiments/dsst-arm/DSST.md` (at `ae78cceb16e4`), and disassembled bytecode of `orekit-13.1.jar` (`bbda7dae7dda`).

| Component | Registered `DsstArm.java` setting | Status | Assessment vs Orekit 13.1 recommended DSST usage |
|---|---|---|---|
| **Propagation & state types** | `PropagationType.OSCULATING` propagation, `PropagationType.MEAN` state | ON | Standard Orekit DSST batch-LS usage; short-periodic terms ARE active in both fit and flight. |
| **Short-periodic terms (gravity)** | Default `DSSTZonal` & `DSSTTesseral` short-periodic truncations for 20×20 | ON | Recommended for 20×20. |
| **Short-periodic interpolation grid** | `setInterpolationGridToMaxTimeGap(300.0)` (amended 2026-11-05 grid check; default grid in superseded Nov 5 run) | ON (300 s) | Grid check showed Orekit's default grid differed by `18–25 m` on LEO (`DO 24 h: 18.4 m`, `P 24 h: 24.9 m`, `S1 24 h: 10.4 m`). The 300 s grid fixes that discretization error at `1.7–9.5×` higher fit CPU. |
| **Zonal gravity (`DSSTZonal`)** | `new DSSTZonal(provider)` (`DsstArm.java:183`, EGM2008 20×20) | **DEFECTIVE (missing `itrf`)** | **PRIMARY SETUP FAULT.** Orekit 13.1's 1-arg constructor `DSSTZonal(provider)` passes `bodyFixedFrame = null`. `DSSTGravityContext` falls back to `aux.getFrame()` = **`GCRF` (J2000 equator)** instead of `ITRF` (see §3). Must be `new DSSTZonal(itrf, provider)`. |
| **Tesseral gravity (`DSSTTesseral`)** | `new DSSTTesseral(itrf, WGS84_EARTH_ANGULAR_VELOCITY, provider)` (20×20) | ON (uses `itrf`) | Correct body-fixed frame; creates a **frame split** with `DSSTZonal` (zonals around J2000 pole, tesserals around true-of-date ITRF pole). |
| **J2-squared (`DSSTJ2SquaredClosedForm`)** | `new DSSTJ2SquaredClosedForm(new ZeisModel(), provider)` | ON (GCRF frame) | Evaluates closed-form $J_2^2$ in propagation frame (`GCRF`), leaving a minor $O(J_2^2 \cdot \Delta\theta)$ frame effect (meters) compared to a true-of-date equator. |
| **Third bodies (`DSSTThirdBody`)** | Sun + Moon from JPL DE440, default truncation | ON | Matches Orekit recommended DSST usage. |
| **Solar radiation pressure (`DSSTSolarRadiationPressure`)** | Cannonball, 1361 W/m² at 1 au, spherical shadow `6378137 m`; `C_R A/m` fitted when `drag = false`, **frozen at `0.01 m²/kg`** when `drag = true` | ON (fixed under drag) | Freezing `C_R A/m = 0.01 m²/kg` under drag is `10×` too large for dense laser spheres (`Starlette/Stella/Ajisai/LARES`, true `A/m ≈ 0.001 m²/kg`), forcing unregularized `C_D` to absorb SRP error or clip at `0` (see §4). |
| **Atmospheric drag (`DSSTAtmosphericDrag`)** | NRLMSISE-00 on window `$SPW`/CSSI + window UT1; on for `hp < 2,500 km`; `setRbar(R_E + 2500 km)` in amended run (default `1,000 km` ceiling in superseded Nov 5 run) | ON (`hp < 2500 km`) | Superseded Nov 5 run missed `setRbar` (`DEFAULT_MAX_ATMOSPHERE_ALTITUDE = 1,000 km`), leaving `∂r/∂C_D ≡ 0` between 1,000 and 2,500 km. Amended Nov 6 run fixed `setRbar`, but kept no a priori regularization on `C_D` (bounds `[0, 10]` m²/kg). |
| **Solid Earth tides** | None (Orekit 13.1 has no `DSSTSolidTides` force model) | OFF | Present in AP (`SOLID_TIDES: 1`) and FFM; omitted in DSST (meter-level over 1–7 days). |
| **General relativity** | None (Orekit 13.1 has no `DSSTRelativity` force model) | OFF | Present in FFM (`IERS_2010`); omitted in DSST. |
| **Gravity degree/order** | 20×20 EGM2008 across all regimes | ON (20×20) | Lower than AP (31×20 / 31×70 for low near-circular) and FFM (40×40 / 70×70), contributing tens of meters on low orbits even after fixing `DSSTZonal`. |
| **Mean-element integrator** | `DormandPrince853IntegratorBuilder(minStep, maxStep, 1.0)` with `minStep = min(T, 43200 s)`, `maxStep = max(86400 s, T)` | ON | Standard Orekit DSST integrator setup; `maxStep = T` for HEO (`TESS`, 336 h) caused `5/5` `OutOfMemoryError` on 12 GiB cost heap during 300 s SP grid allocation. |
| **Batch LS optimizer** | `LevenbergMarquardtOptimizer`, `paramConv = 1e-3`, `50` iterations / `100` evaluations (superseded Nov 5 run: `20` / `25`), Position measurements `σ = 1 m`, no parameter priors | ON (unregularized) | Nov 5 limits (`20 / 25`) caused all `90/390` failures; Nov 6 (`50 / 100`) still hit `50` iterations on `141` LEO rows due to the 200–750 m tilted-J2 residual plus unregularized `C_D`. |

---

## 3. Primary Root Cause: `DSSTZonal(provider)` Evaluates Zonal Gravity Around the J2000 Pole

### 3.1 Bytecode Proof (`orekit-13.1.jar`)

In `DsstArm.java`:
```java
forces.add(new DSSTZonal(provider));                                           // line 183 — omits itrf!
forces.add(new DSSTTesseral(itrf, Constants.WGS84_EARTH_ANGULAR_VELOCITY, provider)); // line 184 — passes itrf
```

Disassembly of `orekit-13.1.jar` (`javap -c`) confirms:
- `DSSTZonal(UnnormalizedSphericalHarmonicsProvider)` delegates directly to `DSSTZonal(null, provider)` (`aconst_null` at bytecode offset 1), storing `this.bodyFixedFrame = null`.
- `DSSTGravityContext.<init>` (called by `DSSTZonalContext.<init>`) checks `bodyFixedFrame` at bytecode offsets 169–197:
  - When `bodyFixedFrame == null`, it substitutes `aux.getFrame()` — here **`GCRF` (J2000 equatorial frame)** — and projects `Vector3D.PLUS_K` into the orbital `(F, G, W)` frame as `(alpha, beta, gamma)`.
- Consequently, `DSSTZonal` (`J2`–`J20`) evaluates Earth's equatorial bulge around the **J2000 pole**, tilted by **~21.5 arcmin (~0.36° / ~0.0025 rad)** from Earth's actual 2025–2026 rotational axis (`ITRF` Z-axis, shifted by ~26 years of lunisolar precession at ~50.3″/yr), while `DSSTTesseral` rotates around `ITRF`.

### 3.2 Signature Across the 4,374 Registered Accuracy Rows and 81 Cost Rows

An equatorial-bulge pole tilt produces a secular out-of-plane torque proportional to $J_2 (R_E / a)^2$, manifesting as **pure cross-track (`N`) drift** while radial (`R`) and along-track (`T`) errors remain small. The stored rows exhibit this exact signature across every orbital altitude:

| Input | Regime | Fit (h) | Rows (Ok / Fail / Unsc) | Median fit RMS (m) | Median 24 h 3D E (m) | Median 24 h R (m) | Median 24 h T (m) | Median 24 h N (m) | Share of 24 h E in N |
|---|---|---:|---|---:|---:|---:|---:|---:|---:|
| `precise-orbit` | Strong drag, 2026 (`~450–500 km`) | 24 | 546 (541 / 1 / 4) | 452.9 | 1,649.2 | 13.8 | 211.1 | **1,593.6** | **96.6%** |
| `precise-orbit` | Strong drag, 2025 (`~450–500 km`) | 24 | 46 (46 / 0 / 0) | 272.7 | 1,120.3 | 12.9 | 340.8 | **974.1** | **87.0%** |
| `precise-orbit` | Low orbit, laser spheres (`800–1,488 km`) | 24 | 61 (25 / 25 / 11) | 219.2 | 802.1 | 11.7 | 37.9 | **787.2** | **98.1%** |
| `precise-orbit` | Low orbit, laser spheres (`800–1,488 km`) | 72 | 60 (41 / 10 / 9) | 731.3 | 1,497.6 | 13.1 | 95.6 | **1,204.9** | **80.5%** |
| `precise-orbit` (cost) | Low orbit, altimetry (`800–1,336 km`) | 24 | 10 (6 / 3 / 1) | 234.5 | 856.7 | 7.3 | 66.7 | **849.7** | **99.2%** |
| `precise-orbit` (cost) | Low orbit, altimetry (`800–1,336 km`) | 72 | 10 (6 / 3 / 1) | 709.2 | 1,672.8 | 7.7 | 78.8 | **1,650.9** | **98.7%** |
| `precise-orbit` (cost) | Laser geodetic (`LAGEOS, 5,900 km`, no drag) | 72 | 10 (9 / 0 / 1) | 149.6 | 350.0 | 4.6 | 6.2 | **348.7** | **99.6%** |
| `operator-file` | Navigation, ultra-rapid (`~20,000 km`) | 24 | 726 (658 / 0 / 68) | 11.6 | 117.4 | 80.9 | 28.5 | **65.2** | 55.5% |
| `precise-orbit` (cost) | Geostationary (`35,786 km`) | 72 | 10 (5 / 0 / 5) | 137.3 | 157.4 | 81.9 | 130.0 | **35.1** | 22.3% |
| `precise-orbit` (cost) | Inclined geosynchronous (`35,786 km`) | 72 | 10 (10 / 0 / 0) | 101.2 | 127.1 | 65.8 | 107.7 | **17.3** | 13.6% |

Even on drag-free LAGEOS (`5,900 km`), `R = 4.6 m` and `T = 6.2 m` while **`N = 348.7 m` (99.6% of total error)**.

### 3.3 Controlled A/B Verification (`DSSTZonal(provider)` vs `DSSTZonal(itrf, provider)`)

Running the exact registered `DsstArm.java` (`e4b12e1807a6`) side-by-side against a 1-argument change (`new DSSTZonal(provider)` → `new DSSTZonal(itrf, provider)`) on identical registered requests, inputs, Orekit 13.1 jars, and truth epochs (scored in GCRF RTN; retrospective precise-orbit hindcast):

| Window (fit) | Driver variant | Status (iters) | Fit RMS (m) | `cdAm` | Day 1 (24 h) 3D E [R / T / N] (m) | Day 3 (72 h) 3D E [R / T / N] (m) | Day 7 (168 h) 3D E [R / T / N] (m) |
|---|---|---|---:|---:|---|---|---|
| `LS\|STARLETTE\|2025-11-24` (24 h) | `as-is` (`DSSTZonal(provider)`) | **FAIL** (50 iters) | — | — | — | — | — |
| `LS\|STARLETTE\|2025-11-24` (24 h) | **`with-itrf`** (`DSSTZonal(itrf, provider)`) | **OK** (19 iters) | **9.79** | 0.10140 | **122.0** [12.6 / 121.3 / **3.4**] | *(no bin)* | 9,800.3 [202.5 / 9,798.2 / **5.9**] |
| `LS\|STARLETTE\|2025-11-24` (24 h) | Reference `AP24` (stored) | OK | 16.9 | — | 24.4 [8.3 / 21.7 / 7.3] | *(no bin)* | 327.7 [27.9 / 326.4 / 11.0] |
| `LS\|STARLETTE\|2025-11-24` (72 h) | `as-is` (`DSSTZonal(provider)`) | OK (32 iters) | 752.81 | 0.00000 | 1,735.2 [13.1 / 69.7 / **1,733.8**] | *(no bin)* | 7,458.1 [62.5 / 1,395.8 / **7,326.1**] |
| `LS\|STARLETTE\|2025-11-24` (72 h) | **`with-itrf`** (`DSSTZonal(itrf, provider)`) | OK (28 iters) | **54.43** | 0.00000 | **168.2** [16.3 / 167.3 / **3.8**] | *(no bin)* | **661.4** [53.2 / 659.2 / **9.2**] |
| `LS\|STARLETTE\|2025-11-24` (72 h) | Reference `AP72` (stored) | OK | 18.7 | — | 28.7 [10.5 / 25.4 / 8.3] | *(no bin)* | 309.4 [30.0 / 307.7 / 11.1] |
| `P\|43476\|2025-10-15` (24 h, GRACE-FO 1) | `as-is` (`DSSTZonal(provider)`) | OK (12 iters) | 369.54 | 0.00397 | 1,337.7 [9.7 / 207.6 / **1,321.5**] | 3,935.7 [11.6 / 842.9 / **3,844.3**] | 18,673.6 [23.8 / 16,398.6 / **8,932.3**] |
| `P\|43476\|2025-10-15` (24 h, GRACE-FO 1) | **`with-itrf`** (`DSSTZonal(itrf, provider)`) | OK (13 iters) | **19.50** | 0.00397 | **206.7** [9.0 / 206.3 / **8.5**] | **810.1** [12.2 / 809.9 / **17.7**] | 16,150.4 [26.8 / 16,150.3 / **43.9**] |
| `P\|43476\|2025-10-15` (24 h, GRACE-FO 1) | Reference `AP24` (stored) | OK | 27.1 | 0.00458 | 37.2 [14.5 / 33.0 / 9.4] | 884.9 [12.1 / 884.7 / 14.5] | 6,970.5 [38.7 / 6,970.3 / 39.2] |

Adding `itrf` to `DSSTZonal` alone:
- Made `LS|STARLETTE|2025-11-24 @24h` (which previously failed at 50 iterations under every grid and every heap in `DSST.md`) converge in **19 iterations** with **9.79 m** fit RMS.
- Cut cross-track (`N`) error by **155×–796×** across all three windows (`1,733.8 m → 3.8 m` and `7,326.1 m → 9.2 m` on Starlette 72 h; `1,321.5 m → 8.5 m`, `3,844.3 m → 17.7 m`, and `8,932.3 m → 43.9 m` on GRACE-FO 1).
- Cut GRACE-FO 1 Day-3 3D RMS **4.9×** (`3,935.7 m → 810.1 m`, slightly closer than `AP24`'s `884.9 m` on that window) and fit RMS **19.0×** (`369.5 m → 19.5 m`).

---

## 4. Secondary Root Causes: Failed Fits (Nov 5 Superseded Run vs Nov 6 Amended Run)

### 4.1 Superseded 2026-11-05 Run (`DsstArm.java` `524cd018ac11`: 390 Accuracy Rows, 90 Failed Fits)

The initial 11:38Z run (kept apart in archive `superseded-20261105T1343/`, superseded by `DSST.md` Amendment 2026-11-05 review 2) failed **90 of 390** accuracy rows (`23.1%`) and **87 of 326** cost rows:
- All **90/90** accuracy failures hit `LevenbergMarquardtOptimizer` limits (`maxIterations = 20`: 39; `maxEvaluations = 25`: 51).
- Two compounding driver bugs drove the optimizer into those limits:
  1. `DSSTZonal(provider)` omitted `itrf`, creating a 200–750 m unmodeled out-of-plane fit residual on every LEO orbit.
  2. `DSSTAtmosphericDrag` was left at Orekit's `DEFAULT_MAX_ATMOSPHERE_ALTITUDE = 1,000 km`, leaving atmospheric density identically zero for satellites with perigee 1,000–2,500 km (`Ajisai`, `LARES`, `Jason-3`, `Sentinel-6`), making `∂r/∂C_D ≡ 0` (singular Jacobian column) while `C_D` was still selected as a free parameter.

### 4.2 Committed 2026-11-06 Amended Run (`DsstArm.java` `e4b12e1807a6`: 4,374 Accuracy Rows, 157 Failed Fits; 81 Cost Rows, 20 Failed Fits)

Raising optimizer caps to `50 / 100` and setting `setRbar(R_E + 2500 km)` eliminated almost all failures on Strong Drag 2025 (`0/46`), Strong Drag 2026 24 h (`1/546`), Providers (`0/1,453`), and Providers-ISS (`0/74`). Remaining failures in the committed tables are:
- **157 accuracy failures (of 4,374 rows):**
  - `106` `operator-file` Low orbit laser pairs (`58` at 48 h, `48` at 72 h): `maximal count (50) exceeded`.
  - `35` `precise-orbit` Low orbit, laser spheres (`25` at 24 h, `10` at 72 h): `maximal count (50) exceeded`.
  - `13` `precise-orbit` Strong drag 2026 (`1` at 24 h, `12` at 72 h): `maximal count (100) exceeded`.
  - `3` `precise-orbit` Strong drag 2026 (`72 h`): `OrekitException: out of range date for ephemerides: 2026-05-09/10` (step excursion past ephemeris span during line search).
- **20 cost failures (of 81 rows):**
  - `5` Highly elliptical (`336 h`, TESS): `OutOfMemoryError: Java heap space` on 12 GiB heap (300 s SP grid allocation over 14-day fit + 7-day flight).
  - `15` `maximal count (50) exceeded` (`6` altimetry, `5` laser spheres, `4` HEO 72 h).
- **Unregularized `C_D` + frozen `C_R = 0.01 m²/kg` on laser spheres:** Even among the 66 converged `LS` accuracy rows, `17/66` (`25.8%`) clipped `cdAm = 0.0`. As confirmed in the `with-itrf` A/B on `LS|STARLETTE|2025-11-24`, freezing `C_R = 0.01 m²/kg` (`10×` Starlette's true `~0.001 m²/kg`) with no prior on `C_D` causes `C_D` to jump to `0.1014` (`45×` true) on the 24 h fit (producing `9.8 km` Day-7 along-track drift even with `N = 5.9 m`) and clip at `0.0` on the 72 h fit.

---

## 5. Required Changes Before Any Fair DSST Comparison Run

If a future registered rerun of the DSST arm is authorized to publish a fair comparison against AP and FFM, `DsstArm.java` requires:
1. Pass Earth's body-fixed frame to zonal gravity: `new DSSTZonal(itrf, provider)` (mandatory fix; removes the 155×–796× cross-track error defect).
2. Either fit `C_R` jointly with weak a priori regularization on `(C_D, C_R)` (or match each spacecraft's class / solve `C_R` when drag is weak above ~750 km) instead of freezing `C_R = 0.01 m²/kg` with unregularized `C_D`.
3. Note explicitly alongside any future comparison that Orekit 13.1 DSST lacks solid Earth tides and general relativity and runs at the declared gravity degree/order (20×20 vs 31×70 / 70×70).
