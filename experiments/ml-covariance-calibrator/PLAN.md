# A small learned covariance for SDN-AP: plan

Written 2026-12-31, before any forecast of the catalogs of 2026-12-26 to 12-31 and before any close approach of 2026-12-21 to 12-28 was scored here.
spacedatanetwork-stack #4653; refs #2884, #4641, #3715, #4143.

**Question.** Do sizes learned from what is known at the cutoff, with a two-part mixture and a conformal last step, describe the errors of SDN-AP records
better than the sizes stated today, on catalogs and approaches that had no part in them?

## What was known before this plan

The scorecard of 2026-12-31 (#4641) had already scored the same catalogs with 0.7.27 and 0.7.37, and the close-approach run (#3715) the same 60 rows. Their
summary tables were read; they are why this work exists. So the test windows are **unseen by the model** (nothing is fitted, selected or calibrated on them)
but not unknown to the authors. Everything below is a retrospective forecast: computed on 2026-12-31 from inputs received before each cutoff.

## Splits

| Part | Cutoffs | Used for |
| --- | --- | --- |
| Starlink, training | 2026-11-20 20:00Z, 2026-11-23 20:00Z, and half of the satellites of 2026-12-24 12:00Z | trees |
| Starlink, conformal | 2026-12-19 04:00Z and the other half of 2026-12-24 12:00Z | last step only |
| Public sets under 600 km | 200 dates, 2024-11 to 2026-12-10 (the stored back-tests of the 0.7.27 recipe): the first 75 % of dates train, the last 25 % conformal | trees / last step |
| Public sets 600 to 2,000 km | the same 200 dates, own back-test, same division | trees / last step |
| Close approaches, development | final approach 2026-11-30 to 12-19, messages created before 12-21 | choices for the probability |
| **Test 1** | published catalogs of 2026-12-26 to 12-31, 06:00Z | once |
| **Test 2** | final approach 2026-12-21 to 12-28, the 78 primary rows of #3715 (60 with a provider probability) | once |

No reference received on or after 2026-12-26T00:00Z enters training or calibration. No satellite is in both halves of 2026-12-24.
The daily runs of 2026-12-18 to 12-23 hold no Starlink trajectory record (the first is 12-24), so the brief's division "train 12-18 to 12-23, calibrate
12-24 to 12-25" is not possible for Starlink. The two November rounds and the round of 2026-12-18 in the archive take their place.

**Base sizes are those of 0.7.27.** The sizes for held Starlinks, the density constant and the mixture candidates of 0.7.37 were measured on 2026-12-24 to
12-29. They would carry the test into the model, so they are neither a base nor a feature. 0.7.37 appears only as a baseline, whose advantage on held
Starlinks is partly in-sample.

## Error, reference, axes

Day d is the cutoff plus d times 24 hours. The error is the record minus the reference at that instant, along the velocity, normal to the orbit and outward.
Main score: straight axes, as in #4641. Diagnostic: along the curve of the orbit (outward error + s²/2a for an along error s).

| Objects | Reference | Its own error, rms along / normal / radial, m |
| --- | --- | --- |
| Starlink | SpaceX's file received nearest the mark; on day 0 it is the file the fit read, so day 0 is not independent | not measured |
| Starlink, training days without a file | CelesTrak SupGP set nearest the mark | 400 / 145 / 120 |
| Under 600 km, training | later public sets on SGP4 | 605 / 159 / 114 |
| Public sets, own back-test and test 1 | an AP fit through the public sets within a day of the mark | under 600 km 350 / 81 / 81; above: not measured / 49 / 35 |

A size is learned on an axis only where the reference is better than the size: rows with a base size under the reference's error on that axis are left out.

## Models

All read one row per object and day: lead, the three base sizes, kind of orbit, mean height, perigee, eccentricity, inclination, drag term, age of the input, fit residual,
height change within the file, its slope at the end, spread and offset of the usual height, number of earlier sets, the tools' own facts (decay, spread, drift,
normal, radial), and for public objects the space weather (recent Ap, largest forecast Ap, their difference, F10.7). For Starlink the weather is withheld from the
trees: there are three training dates, and it would only name the date.

- **A, leaves its path.** Starlink only. Label: the along error on a day from 1 on is over three times the 0.7.27 size for a held height
  (290 m, 1,700 m a day, 150 m a day², in quadrature). LightGBM, binary, under 20 KB.
- **B, sizes.** Per axis, the 68.27 % quantile of ln(|error| / base size), LightGBM quantile regression, under 60 KB. The base covariance is stretched axis by
  axis, P' = D P D, so its correlations stay. Then two components: w2 = clamp(a + b p) with p from A (public objects: a constant), SCALE1 < SCALE2, fitted by likelihood
  per kind of orbit on out-of-fold predictions.
- **C, conformal.** Per kind of orbit and lead group (0; 1-2; 3-5), on the conformal split only: SCALE1 and SCALE2 are set so that 68 % and 95 % of the calibration errors, at the
  finite-sample rank ceil((n+1)q), are inside, reference error added. The single Gaussian gets one factor, for 95 %.
- Tree counts by cross-validation over whole dates in the training part. Seeds fixed. No setting is changed after test 1 or 2 has been read; if one had to be,
  the report says so and calls the result diagnostic.

**Settings added before any test score, from a dry run on part of the training rows:** SCALE2 is at most 100 times SCALE1 (a satellite that burned can be hundreds of km off, and the likelihood
would let the second component grow without end). An axis on which the reference's own error is larger than the base size is integrated out of the region in training and calibration, as it says
nothing about the size; a lead group left without such rows takes the factors of the nearest one. For public sets an axis is learned only if at least 40 % of the group's rows can judge it.
The records of the close-approach run come from one fit and those of the catalog from two, so the public back-tests are run both ways and `two_fits` tells them apart. Each of the two has to meet the 40 % on its own.

The conformal step may also multiply w2 by 1, 1.5, 2, 3 or 4: with a fixed small weight no pair of scales gives 68 % and 95 % at once. Among settings within a hundredth of 68 % the likelihood of the
calibration errors decides. For a mixture the median is that of the chi-square value with the same containment, which is d² itself for one Gaussian; mean d²/3 is taken from its total covariance, as said below.

## Scores

Per kind of orbit (Starlink held, Starlink not held, under 600 km, 600 to 2,000 km) and day 0 to 5: 68, 95 and 99 % coverage, raw and with the reference's error; mean d²/3; median d;
log score in nats (lower is better) and its paired difference to 0.7.27, by catalog day. A cell meets **#2884 strict** if mean d²/3 is 0.8 to 1.25 and the 95 % region holds 93 to 97 %;
**wide** if it holds 90 to 99 %. For a mixture, d²/3 is that of its total covariance. Satellites of one catalog are not independent: intervals are over catalog days.

Test 1 is a success for a kind of orbit only if the log score is lower than that of 0.7.27 **and** more cells pass than before. More coverage alone is not a success: wider sizes buy it.

Kinds of orbit without enough past dates here (operators' sets, above 2,000 km, geosynchronous, eccentric) are **not modelled**: the 0.7.27 covariance passes unchanged.

## Test 2 and why 7 of 60

The 60 rows are those whose last public message has a probability; the public feed lists approaches at 1e-4 or more, so they are **selected on the provider's number**. Even a perfect
covariance, days earlier and with another orbit, would give lower values on such rows. The diagnosis therefore separates, for each row, by exchanging one input at a time in the same call to
conjunction-assessment 0.23.0: size (the factor on both covariances that gives the largest probability, and on which side of it we are), miss distance (the provider's in place of ours),
shape and direction in the encounter plane, and radius. The likelihood of the later reference miss under each covariance tells whether the covariance is right, which the probability alone cannot.

Control for false alerts: the same pairs with the second object moved along its orbit by random amounts, uniform to ±50 km (wide misses, the bulk of any screening), and the share of those at 1e-4 or more.

Reported with test 2: rows at 1e-4 or more, median ratio to the provider, share within a factor of 10, likelihood of the reference miss, and the control. More rows over 1e-4 are an improvement only if the likelihood does not get worse.

**Added after the development events were scored and before the unseen rows were:** the likelihood of the provider's miss, named above, is useless here: the rows were chosen for a small one, so every one lies
inside our 68 % region whatever its size. The provider's last miss is far better than ours, and our error had no part in the choice of the rows. So the question is turned round: how likely is **our** miss if the provider's
last one is true, with the direction between them unknown. That likelihood replaces the other in the rule of the last sentence. The factor on the pair's covariance that makes it largest on the development events is applied,
unchanged, to the unseen rows as a sixth arm.

## Data that stays out of git

Element sets, messages, SpaceX files, object numbers and per-row tables. Committed are code, the model's weights and summary tables.
