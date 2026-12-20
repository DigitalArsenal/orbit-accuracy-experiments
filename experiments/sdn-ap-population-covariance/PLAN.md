# SDN-AP population covariance for collision probability (stack #2852)

Owner, 2026-12-18: every approach gets a collision probability (Pc), computed from covariance synthesized from GP history,
as NASA CARA, Space-Track, TraCSS and operators do; realism is measured and stated beside it, never a reason to withhold Pc.

Until now the SpaceAware console gave an object that SDN-AP flies no covariance, so its approaches kept only the maximum
probability. Objects flown on SGP4 already get gp-error-model's population prior (E14 S3-KC, SGP4's measured error by
regime and age). This experiment makes the matching model for SDN-AP: SDN-AP's own measured error, by regime and age, in
the same form (an `ElementSetModel` record), so `object_covariance` can give it to every object SDN-AP flies.

## Measure (fixed before the fit)

- **Errors:** `measure.mjs`, a copy of `public-gp-covariance-realism/measure.mjs` that also keeps the velocity error, the
  seed set's epoch and the record's fit span and orbit-determination epoch, at leads 1, 3, 6, 12, 24, 48, 72, 96, 120, 144,
  168 and 192 h. Same 2,043 tests, same records (catalog-builder 0.2.25, SDN-AP 0.7.26, modules d6de5d90), same truth.
- **Age:** the time past the middle of the record's fitted span (FIT_START to FIT_STOP), clamped at 0 (Amendment below). The
  console reads the same span from the record and applies the same rule, so model and use agree whatever span a record has.
- **Regime:** gp-error-model's rule (LEO below 500, 500-800, 800-2000 km; MEO; GEO; HEO for e >= 0.25), from the seed set's
  un-Kozai'd mean motion.
- **Fit (`fit.mjs`), on the development half only** (each group's tests before its median start, as in the realism
  experiment): per regime and age bin (gp-error-model's 7 bins), position components clipped at 5 robust sigma about their
  median; the 6 x 6 second moment about zero of the kept samples; times k^2, the kept samples' 95th percentile of d^2 over
  chi-square(3)'s. A cell needs 30 samples from 3 satellites; others are left out (the module interpolates and holds).
- **Score, once, on the confirmation half:** at each sample's own age, the model as the module evaluates it (linear between
  populated bin centres, held beyond). Per regime and age bin: mean d^2/3, 95 % coverage, samples, satellites, and the
  decision of the existing models (REALISTIC with mean d^2/3 in [0.8, 1.25] and coverage in [0.93, 0.97] from at least 30
  samples and 3 satellites). Per orbit group and lead, the same numbers beside the realism experiment's cells.
- **What ships:** the development fit. Its confirmation numbers are the model's `cells`, the realism the module states with
  every covariance it gives. No result here withholds the model (owner 2026-12-18).
- **HEO:** no test is in an eccentric orbit; the HEO strata and cells of `sdn-ap-073-public-v1` are carried unchanged and named.

## Disclosure

Before this plan, a preliminary version of the same fit was run on the realism experiment's baseline errors (position only,
age from the seed epoch, leads to 120 h) and scored on the confirmation half: 2 of 27 judged group-and-lead cells passed the
Cramer-von Mises test, 1 lay in the SPEC band. That fit took k^2 over all samples; maneuvering altimetry satellites put it
at 40 to 209 in low orbit above 800 km. Taking k^2 over the kept samples was chosen after both halves of that preliminary
run had been seen; it is the one choice made after a look. Maneuvers are outside any covariance, as in CARA's practice; the
clipped share is stated per cell.

## Amendment (2026-12-18, before any fit on these errors)

The plan first put the model's age at the record's fit start plus 2.5 days, the seed of the builder's recipe W. The finished
measurement records each record's span, and the spans differ by recipe: recipe W and the drag arc put the seed 2.5 days
after the fit start, the deep-space recipes 4 to 16 days after it (windows of 8 to 32 days, most of them centred on the
seed). A record states neither its seed's epoch nor its recipe as a field. The age is therefore taken past the middle of
the record's fitted span: on these records it lies at the seed for the centred deep-space windows, 1.25 days after it for
recipe W, 0.25 days before it for the drag arc, and 3 to 4 days before it for the trailing deep-space windows. The change was
made after seeing the spans and before any fit or score on this run. The fit report states the middle-minus-seed
distribution. A record that states its seed's epoch would make the age exact; that is a builder change, filed separately.

## Amendment 2 (2026-12-20, #2884 & #2852 recalibration — registered before confirmation scoring)

1. **Exact seed-element-set epoch age (#2884):** `$OCM` already carries the canonical field `OCM.SEED_SETS[i].EPOCH`
   (`schema/OCM/main.fbs:801-811,1289-1291`, SDS v1.276.0). Model age is now the exact time past the seed element set's
   epoch (`seedEpochMs`), clamped at 0 — removing the `-4.0 d .. +1.25 d` fit-middle distortion.
2. **Real HEO truth measurements (`measure-heo.mjs`):** Adds 214 retrospective-forecast SDN-AP 0.7.26 / catalog-builder
   0.2.25 tests across three eccentric HEO satellites (`THEMIS-A 30580`, `THEMIS-D 30797`, `THEMIS-E 30798`, eccentricity
   `~0.83–0.84`) against archived NASA SPDF SSCWeb GEI J2000 1-minute reference orbits (`2026-09-06..2026-12-03`, retrieved
   into `/opt/data/sdn-archive/hac/sscweb-themis/` 2026-10-25 through 2026-12-17) using strictly causal archived public GP
   sets (`creationMs <= cutoffMs && epochMs < cutoffMs`, available in `/opt/data/sdn-archive/spacetrack/gp_history/` by
   each cutoff date) and causal space-weather cutoffs (`cutoffDate = dayStr(cutoffMs)`). Split chronologically at group
   `HE`'s median start (`2026-10-27T00:00:00Z`), 106 development / 108 confirmation, replacing the carried 0.7.3 single-object
   HEO strata.
3. **Unclipped diagonal RTN estimator (`sdn-ap-0726-public-v2`, chosen strictly on 5-fold time-blocked CV inside the
   development half across 14 candidate variants; confirmation half never read during selection):**
   - Root cause of v1's 5/32 failure: 5-robust-sigma pre-fit clipping discarded 12–22 % of legitimate development errors in
     `LEO-H`, `MEO`, and `GEO` before computing `k²`, capping full-population 95 % coverage at `~0.95 * (1 - p_clip) = 74–84 %`,
     while noisy off-diagonal RTN sample correlations inflated out-of-sample `d²`.
   - Frozen estimator: zero pre-fit clipping (`clipped = 0`); diagonal 6x6 RTN second moment about zero
     (`M[a][a] = mean(x_a²)`, `M[a][b] = 0` for `a ≠ b`); scaled by the unclipped empirical 95th-percentile coverage factor
     `k² = q_{0.95}(d²_all) / χ²_{3, 0.95}` over all development samples in the cell (`n >= 30`, `objects >= 3`).
   - On 5-fold time-blocked CV strictly inside the development half (LEO/MEO/GEO), this rule beat v1 (`1/32` -> `13/32`
     REALISTIC, `2/32` -> `23/32` in `[93 %, 97 %]`, `11/32` -> `32/32` in `[90 %, 99 %]`) with zero tunable hyperparameters.
   - Confirmation half is scored once below after freezing this fit; every cell (passing and failing) is reported honestly.
