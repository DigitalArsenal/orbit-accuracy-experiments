# Public-set covariance realism (stack #2852)

Question: is the position uncertainty an SDN-AP record states realistic when the catalog builder made the record from public
element sets only? If not, can a covariance be built for such records that is?

This plan was written into DigitalArsenal/spacedatanetwork-stack#2852 before any result, and is copied here with the amendments
made since, in order. Results: [results/public-gp-covariance-realism](../../results/public-gp-covariance-realism/README.md).

## Measure (fixed before any result)

Records: flows/catalog-builder 0.2.25 with SDN-AP 0.7.26 (modules d6de5d90), the 2,043 tests of the public-sets-only benchmark
(`runs/public-gp-covariance-realism/tests.json`, copied from the ca-rollup-075 public-vectors run), each record made only from
Space-Track gp_history sets created before the test's start, flown in GCRF to leads 1, 3, 6, 12, 24, 48, 72, 96 and 120 h and
compared with the reference orbit's nearest sample within 150 s.

For each lead, d^2 = e^T P^-1 e with e the position error and P the position covariance the record states at that time. Per orbit
group and lead, d^2 must follow chi-square with 3 degrees of freedom: Cramer-von Mises W^2 of F(d^2) against the uniform, failing at a
2 % false-fail rate with the critical value simulated for each sample size. A cell is judged with at least 50 tests from at least 5
satellites; a test whose record states no covariance counts against its cell. SDN-AP SPEC 12.7's band (mean d^2/3 in [0.8, 1.25],
95 % ellipsoid share in [0.93, 0.97]) is reported beside it.

Split: any change is chosen on the development tests only, then run once on the confirmation tests.

## Steps

1. `measure.mjs`: the records as published, all tests (baseline; no choice depends on it).
2. `consistency.mjs`: each test's public sets flown by SDN-AP's SGP4 to the epochs of newer sets created before the start.
3. `trackrecord.mjs`: the record the builder would have made 2, 4 and 6 days before the start, flown to the newer sets created by the start.
4. `calibrate.mjs`: a covariance per test from steps 2 and 3, with factors fitted on the development half.
5. `score.mjs`: step 5's test on a split. `containment.mjs`: Amendment 3. `report.mjs`: the results page.

## Amendment 1 (2026-12-18): the split is within each group

The split in the issue (development = starts in 2025, confirmation = starts in 2026) put whole groups on one side: laser spheres,
altimetry, laser geodetic and geosynchronous satellites were measured in Oct-Dec 2025, the others in Jan-May 2026. Development is now
each group's tests starting before that group's median start; confirmation the rest. Recorded on #2852 (comment 7840764616).

Disclosed there: a first model (v1: sigma^2(D) = alpha + beta D^2 from each object's set disagreement, one mean factor per regime and
axis) had been scored on all tests under the old split before this amendment, and failed in all 45 cells. No value from it is kept.

## Amendment 2 (2026-12-18): four models tried on the development half; none carried to confirmation

v2 to v5 are in the results. The best
passes the test in 7 of 27 judged development cells. Because none passes on development, none was run on the confirmation half for the
Gaussian test, and the confirmation half was not read for it.

## Amendment 3 (2026-12-18): calibrated containment, a weaker question

Since no Gaussian covariance passes, a weaker property an operator can still use was asked: does the region a record states as 95 %
(and 99 %) hold that share of true positions? Rule, fixed on the development half: per orbit class (low orbit below 600 km perigee,
other low orbit, medium, geosynchronous) and lead, k_p = the development half's p-quantile of d^2 under model v3, divided by the
chi-square(3) p-quantile; the stated region is d^2 <= k_p chi2_3(p). Scored once on the confirmation half. A cell holds when p lies inside
the Wilson 95 % interval of the observed share.

This question was not in the plan before the confirmation half was read for it; it was chosen after the Gaussian test failed on
development, and model v3 was chosen as its base on development results only. It was scored on the confirmation half once, first as
an inline calculation and then by `containment.mjs` with the plan's 5-satellite rule; no rule or factor was changed after either.

## Deviations

- D1: the runs did not write `manifest.json` (README rule 3). `report.mjs` records the provenance afterwards from the same inputs
  and checkouts: module commit and WASM SHA-256, input SHA-256, and the SHA-256 of each script here.
- D2: the plan was frozen in the issue, not by a commit here, and there is no `config.json`; the constants live in the scripts.
