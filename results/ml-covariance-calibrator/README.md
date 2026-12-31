# A small learned covariance for SDN-AP: better scores, no strict cell, and no proven gain in collision probability

Plan: [`PLAN.md`](../../experiments/ml-covariance-calibrator/PLAN.md). spacedatanetwork-stack #4653; refs #2884, #4641, #3715, #4143. Model `export/model.json`, SHA-256 `3f1104c0…5972432`, committed before either test was scored. Everything is a **retrospective forecast**, computed 2026-12-31 from inputs received before each cutoff.

## Verdict

| Question | Answer |
| --- | --- |
| Does it describe the errors better than 0.7.27, by the log score? | From day 1 on, the mixture has the lower mean score in all 20 cells (Starlink raw, public sets reference-aware). The interval over catalog days excludes zero in 7 of the 16 that have two days or more. **On day 0 it is not better for Starlink**: the mean is worse where the height is not held, and 95 % coverage falls for both kinds. **Raw, it is worse from 600 to 2,000 km on every day**; the gain there appears only once the reference's error is counted. |
| #2884 strict cells | **0 of 24, as before**, raw and reference-aware. Wide: 2 of 24 against 0. (The version without trees, tried after the test was read, passes one strict cell: held, day 2.) |
| By the plan's rule (lower score and more cells) | Met by no kind on strict cells. Held Starlinks meet it on wide cells only (days 1 and 3). |
| Climbing Starlinks, where 0.7.37 refuses a size | Yes: 95 % coverage 100 % on days 3 to 5 against 19, 16 and 12 % for 0.7.37 and 75, 56 and 19 % for 0.7.27, with a lower score than both. It is too wide there, not calibrated. |
| Collision probability on the 60 unseen rows | **Not shown.** 7 of 60 at 1e-4, as before. With the factor from the development events 12 of 60, but the likelihood of our own miss does not rise beyond its interval. |
| False alerts | On wide misses none: 0 of 944 at 1e-4 in every arm. Among all moved pairs, near ones included, 6 of 1,320 with the mixture and 5 with the factor, against 3. |

It is not ready to replace the sizes in use. The part worth taking further is the size for Starlinks that change height.

## Test 1: published catalogs of 2026-12-26 to 12-31, cutoffs 06:00Z (planned, run once)

References are files and sets received up to 2026-12-31. Starlink against SpaceX's file nearest the mark, whose own error is not measured; **on day 0 it is the file the fit read, so day 0 is not independent**. Public sets against an AP fit through the sets within a day of the mark. Satellites are a fixed draw; day 5 rests on one catalog, day 4 on two. Lower score is better. Intervals are Student's over catalog days, one cell at a time, without correction for the number of cells.

The 0.7.27 column repeats #4641 for held heights: 61/78/82/87/89/88 % here, 62/77/82/87/89/87 % there. For heights not held it gives 78/82/84/83/74/69 % against 78/81/85/86/85/85 %: close to day 3, lower on days 4 and 5. The draws and dates differ; the cause was not looked into.

**Raw**

| Orbit | Day | Rows | 0.7.27: 68/95/99 % | mean d²/3 | median d | score | One Gaussian: 68/95/99 % | mean | median | score | Mixture: 68/95/99 % | mean | median | score | Mixture less 0.7.27, nats |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Starlink, height held | 0 | 6,265 | 35 / 61 / 73 | 4.03 | 2.37 | 20.65 | 24 / 51 / 64 | 4.79 | 2.77 | 21.43 | 17 / 50 / 76 | 5.58 | 2.81 | 19.90 | -0.75 [-1.60, +0.10] |
| Starlink, height held | 1 | 5,218 | 48 / 78 / 87 | 2.21 | 1.92 | 20.68 | 90 / 97 / 98 | 0.67 | 1.05 | 20.14 | 71 / 98 / 99 | 0.81 | 1.50 | 19.80 | -0.87 [-1.57, -0.18] |
| Starlink, height held | 2 | 4,167 | 58 / 82 / 89 | 1.68 | 1.69 | 21.21 | 90 / 98 / 99 | 0.53 | 0.95 | 21.11 | 75 / 98 / 100 | 0.68 | 1.37 | 20.75 | -0.45 [-0.86, -0.04] |
| Starlink, height held | 3 | 3,118 | 65 / 87 / 94 | 1.31 | 1.50 | 21.48 | 84 / 96 / 98 | 0.72 | 1.13 | 21.25 | 49 / 99 / 100 | 0.85 | 1.88 | 21.26 | -0.22 [-0.51, +0.07] |
| Starlink, height held | 4 | 2,075 | 67 / 89 / 94 | 1.24 | 1.45 | 21.99 | 90 / 97 / 99 | 0.55 | 1.00 | 21.92 | 60 / 100 / 100 | 0.66 | 1.71 | 21.70 | -0.29 [-0.87, +0.29] |
| Starlink, height held | 5 | 1,033 | 64 / 88 / 94 | 1.36 | 1.53 | 22.60 | 91 / 99 / 100 | 0.44 | 0.88 | 22.79 | 68 / 100 / 100 | 0.53 | 1.53 | 22.38 | -0.22 (one day) |
| Starlink, height not held | 0 | 5,803 | 56 / 78 / 86 | 1.94 | 1.67 | 17.59 | 28 / 51 / 65 | 4.45 | 2.73 | 19.77 | 22 / 60 / 93 | 4.10 | 2.63 | 17.89 | +0.29 [-0.09, +0.67] |
| Starlink, height not held | 1 | 4,849 | 69 / 82 / 86 | 4.84 | 1.26 | 22.00 | 78 / 88 / 92 | 3.30 | 0.96 | 21.38 | 54 / 94 / 97 | 3.65 | 1.80 | 20.57 | -1.45 [-3.07, +0.18] |
| Starlink, height not held | 2 | 3,914 | 68 / 84 / 88 | 12.80 | 1.28 | 23.65 | 81 / 90 / 93 | 11.78 | 0.95 | 23.06 | 53 / 96 / 99 | 8.85 | 1.81 | 22.55 | -1.11 [-2.10, -0.12] |
| Starlink, height not held | 3 | 2,970 | 65 / 83 / 89 | 474 | 1.35 | 24.96 | 98 / 99 / 99 | 26.16 | 0.32 | 26.62 | 65 / 99 / 99 | 30.08 | 1.49 | 24.12 | -0.84 [-1.54, -0.13] |
| Starlink, height not held | 4 | 1,996 | 58 / 74 / 80 | 714 | 1.51 | 27.79 | 97 / 98 / 98 | 21.81 | 0.29 | 28.56 | 71 / 98 / 98 | 53.94 | 1.34 | 25.82 | -1.97 [-4.38, +0.44] |
| Starlink, height not held | 5 | 1,009 | 52 / 69 / 74 | 1.7e+05 | 1.82 | 31.15 | 97 / 97 / 97 | 3,406 | 0.26 | 30.34 | 80 / 98 / 98 | 9,107 | 1.21 | 27.11 | -4.04 (one day) |
| Under 600 km | 0 | 1,819 | 43 / 68 / 78 | 90.87 | 2.08 | 20.80 | 43 / 68 / 78 | 110 | 2.09 | 20.69 | 26 / 82 / 97 | 98.74 | 2.55 | 19.86 | -0.93 [-1.67, -0.18] |
| Under 600 km | 1 | 1,517 | 36 / 60 / 69 | 163 | 2.38 | 23.64 | 39 / 63 / 73 | 199 | 2.27 | 23.04 | 24 / 85 / 97 | 141 | 2.61 | 21.83 | -1.79 [-2.94, -0.63] |
| Under 600 km | 2 | 1,225 | 43 / 63 / 71 | 1.2e+06 | 2.15 | 25.31 | 45 / 66 / 72 | 3.5e+06 | 2.06 | 24.68 | 30 / 83 / 95 | 2.5e+06 | 2.54 | 22.98 | -2.28 [-4.08, -0.48] |
| Under 600 km | 3 | 915 | 48 / 63 / 69 | 3.4e+06 | 2.04 | 26.75 | 63 / 75 / 82 | 5.2e+06 | 1.38 | 24.50 | 38 / 84 / 93 | 6.5e+06 | 2.28 | 23.69 | -3.02 [-5.37, -0.66] |
| Under 600 km | 4 | 602 | 47 / 62 / 68 | 8.0e+06 | 2.04 | 27.49 | 64 / 78 / 84 | 8.2e+06 | 1.31 | 25.14 | 38 / 86 / 94 | 1.0e+07 | 2.21 | 24.58 | -2.88 [-7.42, +1.66] |
| Under 600 km | 5 | 282 | 43 / 59 / 66 | 2.3e+07 | 2.24 | 28.80 | 63 / 77 / 84 | 1.8e+07 | 1.36 | 26.14 | 39 / 86 / 93 | 2.2e+07 | 2.26 | 25.71 | -3.10 (one day) |
| 600 to 2,000 km | 0 | 1,229 | 55 / 80 / 88 | 122 | 1.74 | 18.50 | 43 / 67 / 76 | 69.28 | 2.09 | 19.75 | 23 / 72 / 88 | 90.88 | 2.47 | 18.89 | +0.38 [+0.05, +0.71] |
| 600 to 2,000 km | 1 | 1,019 | 46 / 76 / 87 | 171 | 1.96 | 19.14 | 56 / 78 / 88 | 31.61 | 1.70 | 19.29 | 23 / 84 / 95 | 46.76 | 2.39 | 19.35 | +0.20 [-0.34, +0.75] |
| 600 to 2,000 km | 2 | 810 | 44 / 76 / 86 | 155 | 2.03 | 19.88 | 54 / 77 / 84 | 36.82 | 1.73 | 20.17 | 24 / 81 / 95 | 54.48 | 2.40 | 20.08 | +0.19 [-0.45, +0.83] |
| 600 to 2,000 km | 3 | 603 | 44 / 73 / 87 | 44,690 | 2.07 | 20.65 | 42 / 65 / 75 | 2.0e+05 | 2.09 | 21.78 | 17 / 66 / 94 | 2.5e+05 | 2.67 | 21.23 | +0.57 [-0.09, +1.23] |
| 600 to 2,000 km | 4 | 395 | 46 / 72 / 81 | 1.9e+05 | 2.00 | 21.49 | 52 / 74 / 82 | 5.4e+05 | 1.78 | 21.78 | 28 / 76 / 96 | 7.0e+05 | 2.51 | 21.67 | +0.18 [-1.23, +1.58] |
| 600 to 2,000 km | 5 | 187 | 49 / 73 / 81 | 46.43 | 1.90 | 22.04 | 57 / 76 / 84 | 22.50 | 1.70 | 22.02 | 29 / 76 / 97 | 28.85 | 2.44 | 22.06 | +0.02 (one day) |

**Reference-aware** (reference error added; none is known for Starlink, so those rows do not change)

| Orbit | Day | Rows | 0.7.27: 68/95/99 % | mean d²/3 | median d | score | One Gaussian: 68/95/99 % | mean | median | score | Mixture: 68/95/99 % | mean | median | score | Mixture less 0.7.27, nats |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Under 600 km | 0 | 1,819 | 83 / 93 / 95 | 53.93 | 0.97 | 20.21 | 85 / 93 / 95 | 47.22 | 0.93 | 20.12 | 85 / 97 / 98 | 43.42 | 1.01 | 19.81 | -0.40 [-0.60, -0.21] |
| Under 600 km | 1 | 1,517 | 71 / 89 / 93 | 108 | 1.31 | 21.80 | 76 / 90 / 94 | 91.83 | 1.20 | 21.62 | 80 / 96 / 98 | 69.21 | 1.37 | 21.40 | -0.39 [-0.74, -0.04] |
| Under 600 km | 2 | 1,225 | 75 / 92 / 94 | 3.8e+05 | 1.22 | 22.86 | 79 / 92 / 94 | 4.7e+05 | 1.11 | 22.78 | 75 / 93 / 97 | 4.5e+05 | 1.31 | 22.44 | -0.41 [-0.88, +0.06] |
| Under 600 km | 3 | 915 | 76 / 90 / 93 | 1.3e+06 | 1.10 | 23.87 | 84 / 92 / 94 | 1.4e+06 | 0.88 | 23.76 | 76 / 93 / 96 | 1.5e+06 | 1.18 | 23.30 | -0.56 [-1.11, -0.01] |
| Under 600 km | 4 | 602 | 75 / 89 / 91 | 3.4e+06 | 1.18 | 24.68 | 83 / 93 / 94 | 3.3e+06 | 0.90 | 24.64 | 75 / 93 / 95 | 3.6e+06 | 1.26 | 24.19 | -0.48 [-3.08, +2.12] |
| Under 600 km | 5 | 282 | 76 / 86 / 88 | 1.1e+07 | 1.27 | 26.12 | 82 / 90 / 93 | 9.2e+06 | 0.93 | 25.74 | 74 / 91 / 94 | 1.0e+07 | 1.33 | 25.09 | -1.03 (one day) |
| 600 to 2,000 km | 0 | 1,229 | 70 / 89 / 93 | 121 | 1.35 | 18.58 | 82 / 96 / 97 | 57.98 | 1.24 | 17.90 | 73 / 97 / 99 | 74.03 | 1.46 | 17.78 | -0.81 [-1.04, -0.57] |
| 600 to 2,000 km | 1 | 1,019 | 62 / 86 / 91 | 170 | 1.57 | 19.15 | 85 / 97 / 98 | 30.44 | 1.18 | 18.65 | 66 / 97 / 99 | 44.92 | 1.55 | 18.53 | -0.63 [-1.08, -0.18] |
| 600 to 2,000 km | 2 | 810 | 60 / 87 / 91 | 155 | 1.66 | 19.78 | 81 / 94 / 97 | 35.67 | 1.24 | 19.45 | 61 / 96 / 98 | 52.63 | 1.66 | 19.30 | -0.49 [-1.03, +0.06] |
| 600 to 2,000 km | 3 | 603 | 60 / 87 / 94 | 41,877 | 1.69 | 20.45 | 66 / 90 / 94 | 1.5e+05 | 1.47 | 20.40 | 49 / 90 / 97 | 1.8e+05 | 1.90 | 20.24 | -0.22 [-0.68, +0.24] |
| 600 to 2,000 km | 4 | 395 | 59 / 87 / 93 | 1.8e+05 | 1.68 | 21.09 | 69 / 89 / 94 | 4.6e+05 | 1.45 | 21.05 | 50 / 89 / 97 | 5.7e+05 | 1.87 | 20.99 | -0.10 [-1.38, +1.17] |
| 600 to 2,000 km | 5 | 187 | 63 / 87 / 93 | 45.70 | 1.53 | 21.57 | 74 / 89 / 94 | 21.71 | 1.36 | 21.53 | 53 / 88 / 97 | 27.75 | 1.80 | 21.40 | -0.16 (one day) |

**Starlinks whose height changes by 2.3 to 13 km within the file, raw**

| Orbit | Day | Rows | 0.7.27: 68/95/99 % | mean d²/3 | median d | score | One Gaussian: 68/95/99 % | mean | median | score | Mixture: 68/95/99 % | mean | median | score | Mixture less 0.7.27, nats |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Starlink, height changing 2.3 to 13 km | 0 | 1,281 | 48 / 76 / 86 | 1.94 | 1.91 | 21.43 | 26 / 48 / 63 | 4.39 | 2.88 | 23.69 | 21 / 74 / 95 | 3.46 | 2.48 | 21.73 | +0.30 [+0.20, +0.39] |
| Starlink, height changing 2.3 to 13 km | 1 | 1,064 | 85 / 95 / 97 | 7.37 | 1.17 | 24.75 | 94 / 98 / 98 | 5.75 | 0.82 | 24.66 | 83 / 99 / 99 | 6.03 | 1.51 | 24.00 | -0.75 [-0.97, -0.53] |
| Starlink, height changing 2.3 to 13 km | 2 | 848 | 70 / 91 / 94 | 15.68 | 1.26 | 27.55 | 92 / 96 / 96 | 13.72 | 0.79 | 27.52 | 76 / 97 / 98 | 9.76 | 1.45 | 26.77 | -0.77 [-1.18, -0.36] |
| Starlink, height changing 2.3 to 13 km | 3 | 635 | 55 / 78 / 87 | 2,155 | 1.72 | 30.57 | 96 / 97 / 98 | 118 | 0.33 | 32.30 | 74 / 98 / 98 | 133 | 1.41 | 29.75 | -0.83 [-2.69, +1.04] |
| Starlink, height changing 2.3 to 13 km | 4 | 414 | 30 / 47 / 57 | 94.45 | 2.93 | 37.81 | 97 / 98 / 98 | 0.63 | 0.34 | 34.79 | 74 / 99 / 99 | 0.67 | 1.46 | 32.31 | -5.50 [-7.18, -3.81] |
| Starlink, height changing 2.3 to 13 km | 5 | 206 | 12 / 18 / 22 | 2,113 | 7.89 | 48.99 | 98 / 98 / 98 | 1.66 | 0.30 | 37.03 | 75 / 99 / 99 | 1.74 | 1.32 | 34.68 | -14.31 (one day) |

| 24 cells (four kinds, six days) | Strict | Strict, median in place of the mean | Wide |
| --- | --- | --- | --- |
| 0.7.27, raw | 0 | 0 | 0 |
| learned, one Gaussian, raw | 0 | 0 | 0 |
| learned, mixture, raw | 0 | 0 | 2 |
| mixture without trees (diagnostic), raw | 1 | 3 | 1 |
| 0.7.27, reference-aware | 0 | 0 | 0 |
| learned, one Gaussian, reference-aware | 0 | 0 | 0 |
| learned, mixture, reference-aware | 0 | 3 | 2 |
| mixture without trees (diagnostic), reference-aware | 1 | 5 | 1 |

Strict: mean d²/3 from 0.8 to 1.25 and 93 to 97 % inside the 95 % region. Wide: 90 to 99 %. For a mixture, d² is that of its total covariance.

### 0.7.27, 0.7.37 and the mixture on the same 280 Starlinks

120 with held height, 160 without, cutoff 2026-12-26 06:00Z. 0.7.37 is scored on its own orbit. Its held sizes were measured on 24 to 29 December, so its lead there is partly in-sample. It refused a size for 33 of the 160, height changes of 2.1 to 17.2 km; those fall to the fit's own covariance, and days 3 to 5 collapse as #4641 found. It called 1 of the 160 held where 0.7.27 did not; #4641's 10 of 115 is not repeated in this draw.

| 2026-12-26 only | Day | Rows | 0.7.27: 68/95/99 % | score | 0.7.37: 68/95/99 % | score | Mixture: 68/95/99 % | score |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Held | 0 | 120 | 33 / 58 / 68 | 20.53 | 75 / 95 / 99 | 18.12 | 17 / 44 / 72 | 19.92 |
| Held | 1 | 120 | 52 / 81 / 90 | 20.95 | 82 / 91 / 94 | 20.47 | 76 / 97 / 98 | 19.86 |
| Held | 2 | 120 | 65 / 86 / 92 | 20.63 | 82 / 92 / 96 | 20.52 | 81 / 99 / 100 | 20.58 |
| Held | 3 | 120 | 58 / 86 / 93 | 21.56 | 75 / 92 / 95 | 21.19 | 49 / 100 / 100 | 21.49 |
| Held | 4 | 120 | 68 / 88 / 94 | 22.12 | 71 / 92 / 93 | 21.74 | 61 / 98 / 100 | 21.77 |
| Held | 5 | 120 | 66 / 88 / 94 | 22.45 | 66 / 88 / 92 | 22.12 | 68 / 100 / 100 | 22.33 |
| Not held | 0 | 160 | 58 / 82 / 89 | 16.68 | 71 / 87 / 92 | 16.94 | 21 / 59 / 93 | 17.60 |
| Not held | 1 | 160 | 86 / 95 / 98 | 19.89 | 76 / 84 / 88 | 22.25 | 66 / 99 / 99 | 19.28 |
| Not held | 2 | 159 | 82 / 92 / 94 | 22.18 | 74 / 82 / 88 | 23.24 | 68 / 99 / 99 | 21.34 |
| Not held | 3 | 159 | 83 / 92 / 95 | 23.68 | 73 / 81 / 84 | 26.32 | 81 / 99 / 99 | 23.04 |
| Not held | 4 | 159 | 70 / 85 / 87 | 26.74 | 66 / 77 / 80 | 29.20 | 79 / 99 / 99 | 24.98 |
| Not held | 5 | 159 | 54 / 74 / 79 | 30.56 | 55 / 71 / 77 | 31.92 | 82 / 98 / 99 | 26.81 |
| Not held, 2.3 to 13 km | 0 | 36 | 47 / 75 / 83 | 21.05 | 92 / 100 / 100 | 22.46 | 22 / 81 / 97 | 21.29 |
| Not held, 2.3 to 13 km | 1 | 36 | 86 / 94 / 100 | 24.36 | 44 / 53 / 61 | 33.41 | 81 / 100 / 100 | 23.90 |
| Not held, 2.3 to 13 km | 2 | 35 | 71 / 89 / 89 | 27.10 | 34 / 49 / 66 | 30.70 | 77 / 100 / 100 | 26.02 |
| Not held, 2.3 to 13 km | 3 | 35 | 63 / 74 / 86 | 28.91 | 26 / 29 / 40 | 39.55 | 77 / 100 / 100 | 28.76 |
| Not held, 2.3 to 13 km | 4 | 35 | 31 / 54 / 54 | 37.29 | 17 / 23 / 29 | 47.31 | 69 / 100 / 100 | 32.13 |
| Not held, 2.3 to 13 km | 5 | 35 | 17 / 26 / 31 | 47.63 | 14 / 20 / 20 | 53.10 | 77 / 100 / 100 | 34.14 |
| Not held, size refused by 0.7.37 | 0 | 33 | 45 / 73 / 82 | 21.24 | 100 / 100 / 100 | 22.85 | 21 / 76 / 97 | 21.46 |
| Not held, size refused by 0.7.37 | 1 | 33 | 85 / 94 / 100 | 24.60 | 33 / 42 / 52 | 36.06 | 82 / 100 / 100 | 24.08 |
| Not held, size refused by 0.7.37 | 2 | 32 | 66 / 88 / 88 | 27.50 | 19 / 34 / 56 | 32.77 | 72 / 100 / 100 | 26.30 |
| Not held, size refused by 0.7.37 | 3 | 32 | 62 / 75 / 88 | 28.97 | 16 / 19 / 31 | 42.15 | 75 / 100 / 100 | 28.89 |
| Not held, size refused by 0.7.37 | 4 | 32 | 28 / 56 / 56 | 37.18 | 9 / 16 / 22 | 49.41 | 62 / 100 / 100 | 32.50 |
| Not held, size refused by 0.7.37 | 5 | 32 | 12 / 19 / 25 | 48.75 | 9 / 12 / 12 | 55.43 | 75 / 100 / 100 | 34.46 |

This comparison was run twice. The first run lost 214 satellites because a released 0.7.27 reader refuses records of a later build; their fits were redone with 0.7.37's own evaluator. Nothing else in test 1 changed.

### What did not work, and why

- **Day 0, Starlink.** The training files were 7 to 10 hours old at the cutoff, those of the daily catalog 1 to 4 hours (medians 8.2 and 2.6 h held, 7.2 and 1.5 h not held). The model shrinks sizes it had seen as too large at that age. Fresh files were outside its training range. This was found after the test and is not repaired here.
- **Days 3 to 5, Starlink.** 98 to 100 % lie inside the 95 % region. Three training dates and two calibration dates cannot set a 95 % rank for the rare large burn, so the second component is wide.
- **Public sets, along the orbit.** The trees' quantile loss is within 2 % of a constant's: there is no skill along track, only in the other two axes.
- **Mean d²/3** is ruled by a few satellites tens to hundreds of kilometers off. The model does not foresee them:

| Rows beyond ten sigma of 0.7.27 (mean d²/3 of the others) | Day 0 | Day 1 | Day 2 | Day 3 | Day 4 | Day 5 |
| --- | --- | --- | --- | --- | --- | --- |
| Starlink, height held, raw | 69 of 6,265 (3.42) | 14 of 5,218 (2.09) | 2 of 4,167 (1.66) | 2 of 3,118 (1.28) | 1 of 2,075 (1.21) | 1 of 1,033 (1.27) |
| Starlink, height not held, raw | 8 of 5,803 (1.89) | 66 of 4,849 (1.80) | 37 of 3,914 (1.64) | 46 of 2,970 (1.53) | 93 of 1,996 (2.20) | 128 of 1,009 (2.61) |
| Under 600 km, aware | 26 of 1,819 (0.86) | 29 of 1,517 (1.17) | 38 of 1,225 (1.01) | 35 of 915 (1.07) | 32 of 602 (0.90) | 20 of 282 (1.15) |
| 600 to 2,000 km, aware | 8 of 1,229 (1.27) | 5 of 1,019 (1.48) | 7 of 810 (1.45) | 8 of 603 (1.42) | 7 of 395 (1.36) | 4 of 187 (1.24) |

### What the trees add (diagnostic, decided after the test was read)

The same mixture and conformal step, trained on the same rows without a tree:

| Mean log score, nats | Day 0 | Day 1 | Day 2 | Day 3 | Day 4 | Day 5 |
| --- | --- | --- | --- | --- | --- | --- |
| Starlink, height held: 0.7.27 | 20.65 | 20.68 | 21.21 | 21.48 | 21.99 | 22.60 |
| Starlink, height held: mixture, no trees | 19.52 | 20.02 | 20.87 | 21.81 | 22.29 | 22.94 |
| Starlink, height held: mixture, trees | 19.90 | 19.80 | 20.75 | 21.26 | 21.70 | 22.38 |
| Starlink, height not held: 0.7.27 | 17.59 | 22.00 | 23.65 | 24.96 | 27.79 | 31.15 |
| Starlink, height not held: mixture, no trees | 17.23 | 20.81 | 22.85 | 25.93 | 27.41 | 29.09 |
| Starlink, height not held: mixture, trees | 17.89 | 20.57 | 22.55 | 24.12 | 25.82 | 27.11 |
| Under 600 km: 0.7.27 | 20.21 | 21.80 | 22.86 | 23.87 | 24.68 | 26.12 |
| Under 600 km: mixture, no trees | 20.12 | 21.55 | 22.57 | 23.54 | 24.43 | 25.39 |
| Under 600 km: mixture, trees | 19.81 | 21.40 | 22.44 | 23.30 | 24.19 | 25.09 |
| 600 to 2,000 km: 0.7.27 | 18.58 | 19.15 | 19.78 | 20.45 | 21.09 | 21.57 |
| 600 to 2,000 km: mixture, no trees | 18.45 | 18.95 | 19.64 | 20.39 | 21.06 | 21.43 |
| 600 to 2,000 km: mixture, trees | 17.78 | 18.53 | 19.30 | 20.24 | 20.99 | 21.40 |

From day 1 on the mean score is lower with trees for every kind and day; on Starlink's day 0 it is higher.

## Test 2: 78 primary rows with final approach 2026-12-21 to 12-28 (planned, run once)

USSPACECOM / 18th Space Defense Squadron, via Space-Track.org; aggregates only. Each forecast uses sets and weather received before the message it is compared at. 60 rows have a provider probability and an answer from us. conjunction-assessment 0.23.0, records of the 0.7.37 job. It repeats #3715: 7 of 60, median 2.4e-5.

The public feed lists approaches at 1e-4 or more. **The rows are therefore chosen by the provider's number, and even a perfect covariance would score below it on them.** So a second measure is given that this choice does not touch: how likely our own miss is, if the provider's last miss is true. Moved pairs are the same pairs with one object shifted along its orbit by up to 50 km.

| 60 rows, 27 events | Rows (events) at 1e-4 | At 1e-5 | Median | Median ratio to the provider | Within ×10 | Our miss: gain in likelihood, nats an event | Moved pairs at 1e-4 | Of them wide (> 5 km) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0.7.37, one Gaussian | 7 (3) | 39 | 2.4e-05 | 0.074 | 42 % | – | 3 of 1,320 | 0 of 944 |
| 0.7.37, its candidate mixture | 7 (3) | 39 | 2.4e-05 | 0.077 | 40 % | not computed | 2 of 1,320 | 0 of 944 |
| 0.7.27 sizes, one Gaussian | 7 (3) | 43 | 2.4e-05 | 0.075 | 47 % | +0.05 [-0.09, +0.16] | 2 of 1,320 | 0 of 944 |
| learned, one Gaussian | 4 (1) | 43 | 1.9e-05 | 0.055 | 47 % | -0.12 [-0.24, -0.01] | 6 of 1,320 | 0 of 944 |
| learned, mixture | 7 (3) | 47 | 2.7e-05 | 0.077 | 37 % | +0.12 [-0.02, +0.28] | 6 of 1,320 | 0 of 944 |
| learned, mixture × development factor | 12 (6) | 43 | 3.0e-05 | 0.085 | 43 % | +0.14 [-0.18, +0.44] | 5 of 1,320 | 0 of 944 |

The factor, 0.40 on both covariances, was found on the development events and applied unchanged. There the same arm gained +0.36 [+0.21, +0.50]. On the unseen events the gain is +0.14 with an interval across zero, from 27 events.

Development events, final approach 2026-11-30 to 12-19 (**in-sample for the factor**):

| 237 rows, 100 events | Rows (events) at 1e-4 | At 1e-5 | Median | Median ratio to the provider | Within ×10 | Our miss: gain in likelihood, nats an event | Moved pairs at 1e-4 | Of them wide (> 5 km) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0.7.37, one Gaussian | 50 (19) | 172 | 2.6e-05 | 0.063 | 40 % | – | 23 of 2,720 | 0 of 1,735 |
| 0.7.37, its candidate mixture | 51 (20) | 175 | 2.8e-05 | 0.066 | 41 % | not computed | 23 of 2,720 | 0 of 1,735 |
| 0.7.27 sizes, one Gaussian | 57 (22) | 177 | 2.9e-05 | 0.075 | 43 % | +0.08 [+0.06, +0.11] | 25 of 2,720 | 0 of 1,735 |
| learned, one Gaussian | 53 (25) | 176 | 2.8e-05 | 0.077 | 39 % | -0.02 [-0.09, +0.06] | 26 of 2,720 | 0 of 1,735 |
| learned, mixture | 58 (27) | 198 | 3.4e-05 | 0.097 | 49 % | +0.24 [+0.15, +0.34] | 20 of 2,720 | 0 of 1,735 |
| learned, mixture × development factor | 57 (26) | 179 | 3.4e-05 | 0.109 | 52 % | +0.36 [+0.21, +0.50] | 20 of 2,720 | 0 of 1,735 |

### Why only 7 of 60 (diagnostic)

| One input changed at a time, 0.7.37's single Gaussian | Development, of 237 | Unseen, of 60 |
| --- | --- | --- |
| as flown: rows at 1e-4 (median) | 50 (2.6e-05) | 7 (2.4e-05) |
| covariance × the factor that suits the row best: rows at 1e-4 (median) | 102 (6.7e-05) | 17 (5.4e-05) |
| our miss set to zero: rows at 1e-4 (median) | 65 (4.2e-05) | 20 (4.9e-05) |
| the provider's miss: rows at 1e-4 (median) | 51 (3.3e-05) | 13 (3.1e-05) |
| the provider's miss and the best factor: rows at 1e-4 (median) | 174 (2.5e-04) | 42 (2.1e-04) |
| radius × 3: rows at 1e-4 (median) | 167 (2.4e-04) | 39 (2.2e-04) |
| radius × 5: rows at 1e-4 (median) | 222 (6.6e-04) | 50 (6.0e-04) |
| diluted rows (squared normalized miss under 2) | 207 | 47 |
| median squared normalized miss | 0.44 | 0.58 |
| sigma in the encounter plane, long / short, m | 567 / 197 | 444 / 130 |
| long over short; angle of the miss to the long axis | 3.2; 21° | 3.2; 24° |
| our miss / the provider's then / the provider's last, median m | 223 / 113 / 114 | 228 / 110 / 87 |
| provider's value above the most a round covariance can give at its own miss and these radii | 125 of 237 | 35 of 60 |
| radius factor that gives the provider's value, median | × 4.0 | × 3.7 |
| factor on 0.7.37's covariance that explains our misses best | 0.27 [0.20, 0.37] | 0.60 [0.27, 1.10] |

1. **The radius is the largest single lever.** Ours come from the feed's exclusion volumes read as 1, 3 and 5 m. For 35 of 60 rows the provider's value exceeds the most any round covariance could give at the provider's own miss and these radii. Three times the radius gives 39 of 60. The feed does not state the provider's radius, so a larger one is the likely reading, not a proven one; a very long, thin covariance pointing along the miss could do the same.
2. **Dilution.** 47 of 60 rows are on the diluted side: the covariance is large next to the miss, so more width lowers the probability. The best factor for each row still gives only 17 of 60.
3. **Our miss is too large**, 228 m against the provider's 110 m. The provider's miss alone gives 13, a direct hit 20. With the best factor as well, 42.
4. **Selection**, as above. It cannot be measured from this feed.

Shape was not swapped by itself. The covariance is three times longer than wide and the miss lies 24° from the long axis, which is no gross mismatch. Too small a covariance is the case for 13 rows only.

Making the covariance larger or smaller cannot close the gap by itself: at these radii and misses the best factor, chosen row by row with hindsight, reaches 17 of 60. Other shapes were not tried.

## Export

| | Bytes |
| --- | --- |
| `calibrator_model.h` (C99, no allocation) | 89,639 source; 36,366 of tables |
| WebAssembly, `-Oz` | 40,686 |
| `calibrator.mjs` | 86,762 |

1,000 inputs, against Python: C 0, WebAssembly 4.4e-16, JavaScript 1.8e-15 at most (limit 1e-11). 2.9 µs a row in WebAssembly, 5.1 µs in JavaScript, on a busy Mac. 418 trees. Training again gives the same file, byte for byte. Leaving-the-path classifier: AUC 0.963 out of fold, 0.930 on the calibration satellites.

## Limits

- The authors had read the summary tables of #4641 and #3715 for the same windows. The model had not: no row, reference or choice from them entered it.
- Starlink training rests on 2026-11-20, 11-23 and half of the satellites of 12-24; calibration on 12-19 and the other half of 12-24. The daily runs of 12-18 to 12-23 hold no Starlink record. One November weather input used a GFZ file downloaded on 12-22, cut at 11-21; Starlink trees do not read the weather.
- Operators' sets, orbits above 2,000 km, geosynchronous and eccentric orbits are not modelled.
- Next: train on files of the daily catalog's age, and wait for dates after 2026-12-31 for a new test. These windows are spent.
