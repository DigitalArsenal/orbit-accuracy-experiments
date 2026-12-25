# SDN-AP against SGP4 on days 0 to 7

Someone holds the newest element set of the moment and predicts seven days ahead with SDN-AP and with SGP4. Which one is closer to where the object really is?

- **Against precise orbits** of 111 satellites, SDN-AP is closer in more than half of the cases on every day from 0 to 7, in all four orbit groups: 62 % of the cases under 600 km, 91 % from 600 to 2,000 km, 70 % over 2,000 km and 75 % at geosynchronous height.
- **For randomly drawn debris, rocket bodies and satellites** without precise orbits it is closer in 80 % of the cases from 600 to 2,000 km, 86 % on eccentric orbits and 52 % under 600 km. There the lead is small, and against later element sets it is behind on days 0 and 1.
- **The stated uncertainty** holds 96 to 97 % of the errors against precise orbits and 92 to 96 % for random objects, where it states 95 %.

It does not win every case. Section 5 lists where it falls short.

**Closer** means: the share of cases in which the SDN-AP position has the smaller error, root mean square within an hour of the day mark. In sections 1 to 3 both sides start from the same newest public set, in section 4 SDN-AP starts from the operator's own data. **Installed** is the version of the daily catalogs from 2026-12-24 on. **New** is `space-data-network-modules#661`, not merged when this was written. Plan and rules, with the time each was written: [PLAN.md](../../experiments/sdn-ap-seven-days/PLAN.md).

## 1. Satellites with precise orbits

Share of cases in which SDN-AP is closer than SGP4, in %:

| Orbits | Version | Satellites | Dates | Day 0 | Day 1 | Day 2 | Day 3 | Day 4 | Day 5 | Day 6 | Day 7 | Mean |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Under 600 km | installed | 5 | 145 | 93 | 68 | 58 | 54 | 57 | 56 | 54 | 58 | 62 |
| 600 to 2,000 km | installed | 15 | 171 | 97 | 96 | 95 | 93 | 89 | 89 | 87 | 84 | 91 |
| 600 to 2,000 km | new | 15 | 171 | 99 | 98 | 96 | 95 | 92 | 88 | 88 | 87 | 93 |
| Over 2,000 km | installed | 82 | 70 | 74 | 73 | 78 | 75 | 72 | 65 | 60 | 64 | 70 |
| Geosynchronous | installed | 9 | 66 | 78 | 79 | 82 | 76 | 72 | 72 | 73 | 72 | 75 |
| *Both versions on the same satellites, one date:* | | | | | | | | | | | | |
| Over 2,000 km, navigation and laser satellites | installed | 110 | 1 | 65 | 61 | 72 | 75 | 77 | 74 | 58 | 49 | 66 |
| Over 2,000 km, navigation and laser satellites | new | 110 | 1 | 71 | 68 | 73 | 71 | 71 | 66 | 59 | 59 | 67 |

Position error in km, median and 90 % limit:

| Orbits |  | Error | Day 0 | Day 1 | Day 2 | Day 3 | Day 4 | Day 5 | Day 6 | Day 7 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Under 600 km | SGP4 | median | 0.63 | 0.99 | 1.59 | 3.02 | 5.26 | 8.28 | 12.0 | 18.1 |
| Under 600 km | SGP4 | 90 % | 1.05 | 1.91 | 4.69 | 10.1 | 17.1 | 24.1 | 33.5 | 46.6 |
| Under 600 km | SDN-AP, installed | median | 0.23 | 0.62 | 1.48 | 2.93 | 4.77 | 7.70 | 10.6 | 14.9 |
| Under 600 km | SDN-AP, installed | 90 % | 0.53 | 2.09 | 5.14 | 9.75 | 15.5 | 23.4 | 32.7 | 45.4 |
| 600 to 2,000 km | SGP4 | median | 0.47 | 0.47 | 0.52 | 0.58 | 0.65 | 0.74 | 0.82 | 0.91 |
| 600 to 2,000 km | SGP4 | 90 % | 0.81 | 0.88 | 0.97 | 1.12 | 1.29 | 1.59 | 1.91 | 2.23 |
| 600 to 2,000 km | SDN-AP, installed | median | 0.14 | 0.15 | 0.18 | 0.19 | 0.23 | 0.27 | 0.34 | 0.43 |
| 600 to 2,000 km | SDN-AP, installed | 90 % | 0.27 | 0.38 | 0.50 | 0.71 | 0.97 | 1.31 | 1.63 | 1.91 |
| 600 to 2,000 km | SDN-AP, new | median | 0.074 | 0.097 | 0.12 | 0.15 | 0.19 | 0.24 | 0.29 | 0.37 |
| 600 to 2,000 km | SDN-AP, new | 90 % | 0.17 | 0.27 | 0.43 | 0.71 | 0.90 | 1.18 | 1.48 | 1.82 |
| Over 2,000 km | SGP4 | median | 0.98 | 0.97 | 0.90 | 0.97 | 0.97 | 0.92 | 1.01 | 1.15 |
| Over 2,000 km | SGP4 | 90 % | 2.85 | 2.62 | 2.89 | 2.78 | 2.60 | 2.76 | 2.93 | 4.00 |
| Over 2,000 km | SDN-AP, installed | median | 0.79 | 0.78 | 0.79 | 0.83 | 0.84 | 0.86 | 0.96 | 1.03 |
| Over 2,000 km | SDN-AP, installed | 90 % | 2.67 | 2.37 | 2.57 | 2.51 | 2.42 | 2.68 | 2.65 | 3.18 |
| Geosynchronous | SGP4 | median | 2.09 | 2.19 | 2.47 | 3.26 | 3.93 | 4.55 | 5.30 | 6.21 |
| Geosynchronous | SGP4 | 90 % | 6.54 | 7.10 | 6.87 | 7.74 | 8.32 | 10.1 | 12.5 | 15.0 |
| Geosynchronous | SDN-AP, installed | median | 1.36 | 1.46 | 1.72 | 1.89 | 2.15 | 2.55 | 2.93 | 3.27 |
| Geosynchronous | SDN-AP, installed | 90 % | 5.83 | 6.21 | 6.67 | 7.40 | 7.72 | 8.45 | 9.48 | 10.5 |
| Over 2,000 km, 2026-11-27 | SGP4 | median | 0.73 | 0.91 | 1.09 | 1.13 | 1.55 | 1.47 | 1.69 | 1.78 |
| Over 2,000 km, 2026-11-27 | SGP4 | 90 % | 2.95 | 2.98 | 3.17 | 3.29 | 3.24 | 3.39 | 3.99 | 5.20 |
| Over 2,000 km, 2026-11-27 | SDN-AP, installed | median | 0.57 | 0.73 | 0.89 | 1.00 | 1.29 | 1.26 | 1.34 | 1.60 |
| Over 2,000 km, 2026-11-27 | SDN-AP, installed | 90 % | 2.64 | 2.44 | 2.68 | 3.08 | 3.26 | 3.09 | 3.94 | 5.25 |
| Over 2,000 km, 2026-11-27 | SDN-AP, new | median | 0.58 | 0.62 | 0.74 | 0.85 | 0.95 | 1.11 | 1.33 | 1.40 |
| Over 2,000 km, 2026-11-27 | SDN-AP, new | 90 % | 2.35 | 2.75 | 2.74 | 3.28 | 3.34 | 3.35 | 3.80 | 5.12 |

## 2. The stated uncertainty

The rule: 93 to 97 % of the errors inside the stated 95 % region, mean d²/3 from 0.8 to 1.25 (1 is right, less is too wide), and at least 90 % inside on every day. Inside, in %:

| Orbits | Version | Samples | Day 0 | Day 1 | Day 2 | Day 3 | Day 4 | Day 5 | Day 6 | Day 7 | Days 0–7 | Mean d²/3 | Rule |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Under 600 km, precise orbits | installed | 1,624 | 98 | 96 | 97 | 98 | 97 | 95 | 93 | 91 | 95.6 | 0.82 | met |
| 600 to 2,000 km, precise orbits | installed | 2,874 | 95 | 97 | 97 | 96 | 96 | 96 | 95 | 95 | 95.9 | 0.87 | met |
| 600 to 2,000 km, precise orbits | new | 1,474 | 96 | 96 | 94 | 97 | 94 | 95 | 93 | 92 | 94.7 | 0.85 | met |
| Over 2,000 km, precise orbits | installed | 1,584 | 96 | 97 | 98 | 98 | 99 | 98 | 96 | 97 | 97.2 | 0.71 | not met |
| Geosynchronous, precise orbits | installed | 2,680 | 92 | 93 | 95 | 97 | 97 | 97 | 99 | 99 | 96.0 | 0.86 | met |
| Random objects under 600 km, debris and rocket bodies with two or more earlier sets | installed | 2,307 | 94 | 94 | 96 | 96 | 96 | 95 | 95 | 92 | 94.8 | 1.35 | not met |
| Random objects, 600 to 2,000 km | installed | 1,480 | 89 | 95 | 97 | 95 | 93 | 89 | 90 | 89 | 92.3 | 1.08 | not met |
| Random objects, eccentric, perigee under 1,000 km | installed | 9,672 | 94 | 97 | 98 | 99 | 97 | 96 | 96 | 93 | 96.5 | 0.97 | met |
| Random objects, eccentric, perigee over 1,000 km | installed | 3,336 | 88 | 96 | 96 | 95 | 95 | 94 | 91 | 92 | 93.5 | 0.77 | not met |

- Cutoffs count from June 2023 on, except under 600 km, where all count. Before that the public sets of some satellites were several times worse: from 600 to 2,000 km only 73 % of the errors lay inside.
- The new version's sizes were chosen on one half of the cases. The row shows the other half, 70 dates from 2023-07-03 to 2025-09-14. Their growth with time was raised after a look at random objects, as PLAN.md states.
- Under 600 km a few of the 529 random objects with a stated uncertainty ran off by far more than stated: 94.4 % of all errors lie inside, but the mean d²/3 of all is 10.8.
- For random objects under 600 km the reference's own error is added to the stated one, and height counts along the curve of the orbit. On eccentric orbits all 24 points of a turn count, on 403 and 139 days of an object.
- Records carry the label Calibrated only from 600 to 2,000 km and on eccentric orbits with a perigee under 1,000 km. Under 600 km the rule is met for satellites with precise orbits but not for random objects. At geosynchronous height it is met on nine satellites of two navigation systems only. So neither carries the label.

## 3. Randomly drawn objects

Here the reference is made from element sets published after the cutoff. It is less certain than a precise orbit. Closer than SGP4, in %:

| Objects | Version | Objects seen | Dates | Day 0 | Day 1 | Day 2 | Day 3 | Day 4 | Day 5 | Day 6 | Day 7 | Mean |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Under 600 km (a) | installed | 579 | 200 | 23 | 46 | 53 | 55 | 59 | 60 | 59 | 61 | 52 |
| 600 to 2,000 km (b) | installed | 236 | 14 | 91 | 88 | 86 | 81 | 77 | 73 | 73 | 71 | 80 |
| Eccentric, perigee under 1,000 km (b) | installed | 64 | 7 | 91 | 90 | 87 | 84 | 87 | 85 | 81 | 75 | 85 |
| Eccentric, perigee over 1,000 km (b) | installed | 21 | 6 | 88 | 88 | 78 | 82 | 84 | 89 | 88 | 100 | 87 |
| *Installed and new version on the same objects:* | | | | | | | | | | | | |
| 600 to 2,000 km (c) | installed | 110 | 2 | 92 | 86 | 85 | 78 | 76 | 78 | 84 | 80 | 82 |
| 600 to 2,000 km (c) | new | 110 | 2 | 92 | 89 | 91 | 81 | 83 | 81 | 88 | 83 | 86 |
| Geosynchronous (d) | installed | 97 | 2 | 88 | 93 | 82 | 65 | 43 | 38 | 35 | 36 | 60 |
| Geosynchronous (d) | new | 97 | 2 | 87 | 89 | 90 | 87 | 81 | 79 | 73 | 64 | 81 |
| Other high orbits (d) | installed | 123 | 2 | 87 | 84 | 81 | 82 | 74 | 63 | 53 | 53 | 72 |
| Other high orbits (d) | new | 123 | 2 | 83 | 78 | 76 | 76 | 70 | 73 | 73 | 73 | 75 |

Median position error, in km:

| Objects | Error | Day 0 | Day 1 | Day 2 | Day 3 | Day 4 | Day 5 | Day 6 | Day 7 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Under 600 km (a) | SGP4 | 0.34 | 1.73 | 5.05 | 9.61 | 15.0 | 23.9 | 37.3 | 52.3 |
| Under 600 km (a) | SDN-AP, installed | 0.78 | 2.07 | 4.16 | 7.30 | 12.8 | 19.1 | 26.9 | 36.9 |
| 600 to 2,000 km (b) | SGP4 | 0.51 | 0.50 | 0.58 | 0.67 | 0.76 | 0.89 | 1.02 | 1.27 |
| 600 to 2,000 km (b) | SDN-AP, installed | 0.17 | 0.17 | 0.21 | 0.28 | 0.44 | 0.67 | 0.80 | 1.01 |
| Eccentric, perigee under 1,000 km (b) | SGP4 | 4.08 | 3.80 | 4.41 | 6.26 | 6.78 | 7.04 | 8.28 | 10.4 |
| Eccentric, perigee under 1,000 km (b) | SDN-AP, installed | 0.72 | 0.79 | 1.13 | 2.16 | 2.18 | 3.30 | 4.97 | 6.82 |
| Eccentric, perigee over 1,000 km (b) | SGP4 | 2.58 | 2.56 | 2.73 | 3.04 | 3.16 | 3.54 | 3.69 | 4.59 |
| Eccentric, perigee over 1,000 km (b) | SDN-AP, installed | 1.48 | 1.57 | 1.68 | 1.95 | 2.34 | 2.72 | 3.09 | 2.69 |
| 600 to 2,000 km (c) | SGP4 | 0.54 | 0.57 | 0.72 | 0.71 | 0.83 | 1.12 | 1.67 | 2.41 |
| 600 to 2,000 km (c) | SDN-AP, installed | 0.18 | 0.23 | 0.28 | 0.33 | 0.55 | 0.96 | 1.31 | 1.83 |
| 600 to 2,000 km (c) | SDN-AP, new | 0.16 | 0.23 | 0.27 | 0.32 | 0.52 | 0.75 | 1.13 | 1.36 |
| Geosynchronous (d) | SGP4 | 7.56 | 8.43 | 8.50 | 8.28 | 8.21 | 7.25 | 7.85 | 7.38 |
| Geosynchronous (d) | SDN-AP, installed | 7.02 | 7.87 | 8.41 | 9.12 | 9.47 | 9.77 | 10.5 | 10.8 |
| Geosynchronous (d) | SDN-AP, new | 2.30 | 2.87 | 2.87 | 3.27 | 3.35 | 3.70 | 3.73 | 3.96 |
| Other high orbits (d) | SGP4 | 1.17 | 1.23 | 1.24 | 1.24 | 1.15 | 1.05 | 0.96 | 1.02 |
| Other high orbits (d) | SDN-AP, installed | 1.01 | 1.05 | 1.03 | 1.03 | 1.00 | 0.99 | 1.02 | 1.08 |
| Other high orbits (d) | SDN-AP, new | 0.42 | 0.47 | 0.51 | 0.53 | 0.60 | 0.64 | 0.69 | 0.75 |

How the reference was made:

- (a) the two later sets nearest to each day mark, flown with SGP4. They share SGP4's own error, so this reference leans to SGP4 on days 0 and 1: against precise orbits SDN-AP is closer in 93 and 68 % of the cases on those days.
- (b) a numerical orbit through the later sets, made with the full-force module and not with SDN-AP. A day counts where the orbits through either half of the sets agree to 500 m, for eccentric orbits to 1 km.
- (c) an SDN-AP orbit fitted to the later sets of the day before and after each mark, two dates. It has SDN-AP's force model, so it may lean to SDN-AP.
- (d) one SDN-AP orbit fitted to the public sets from 14 days before to 21 days after the cutoff, two dates. It has SDN-AP's force model and shares the sets before the cutoff with the new version, so these figures may flatter the new version. A check against later sets alone is still to be made. Objects whose orbit misses its own sets by 8 km or more are left out: 81 geosynchronous cases, 77 of them satellites, and 1 other. Those that keep their place with burns are therefore mostly not in this figure.

With two dates a mean share is good to about 5 points.

## 4. Satellites with data from their operator

Closer than SGP4 on the newest public set, in %:

| Satellites | Record made from | Version | Seen | Day 0 | Day 1 | Day 2 | Day 3 | Day 4 | Day 5 | Day 6 | Day 7 | Mean |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Starlink | SpaceX's own file | installed | 237 | 86 | 92 | 90 | 86 | 76 | 76 | 70 | – | 82 |
| Starlink | SpaceX's own file | new | 237 | 86 | 89 | 89 | 92 | 87 | 92 | 90 | – | 89 |
| OneWeb | CelesTrak's sets of the operator's data | installed | 24 | 88 | 88 | 77 | 88 | 85 | 80 | 83 | 88 | 85 |
| Kuiper | CelesTrak's sets of the operator's data | installed | 24 | 30 | 27 | 35 | 67 | 59 | 59 | 55 | 50 | 48 |
| GPS and GLONASS | CelesTrak's sets of the operator's data | installed | 24 | 88 | 85 | 85 | 80 | 80 | 75 | 81 | 81 | 82 |
| Other operators and space stations | CelesTrak's sets of the operator's data | installed | 36 | 19 | 43 | 40 | 39 | 46 | 52 | 45 | 46 | 41 |
| Passive laser satellites | the laser stations' prediction | installed | 14 | 98 | 98 | 97 | 97 | 97 | 97 | 90 | 93 | 96 |
| Observation satellites from 600 km on | the laser stations' prediction | installed | 5 | 97 | 97 | 91 | 85 | 82 | 81 | 81 | 84 | 87 |

Median position error, in km:

| Satellites | Error | Day 0 | Day 1 | Day 2 | Day 3 | Day 4 | Day 5 | Day 6 | Day 7 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Starlink | SGP4, public set | 1.46 | 4.97 | 7.56 | 12.9 | 18.3 | 38.5 | 49.7 | – |
| Starlink | SGP4, CelesTrak's set of SpaceX's data | 0.25 | 13.4 | 53.8 | 119 | 212 | 325 | 485 | – |
| Starlink | SDN-AP, installed | 0.39 | 0.70 | 1.34 | 3.06 | 7.06 | 14.6 | 20.9 | – |
| Starlink | SDN-AP, new | 0.40 | 0.91 | 1.67 | 2.57 | 3.44 | 3.85 | 5.62 | – |
| OneWeb | SGP4, public set | 1.17 | 1.20 | 0.88 | 1.04 | 1.44 | 1.09 | 2.29 | 3.52 |
| OneWeb | SGP4, CelesTrak's set of the operator's data | 0.21 | 1.26 | 5.51 | 11.9 | 21.4 | 32.1 | 46.7 | 63.0 |
| OneWeb | SDN-AP, installed | 0.38 | 0.36 | 0.35 | 0.43 | 0.49 | 0.65 | 0.72 | 0.91 |
| Kuiper | SGP4, public set | 0.55 | 1.44 | 4.96 | 7.86 | 11.7 | 18.4 | 30.5 | 37.1 |
| Kuiper | SGP4, CelesTrak's set of the operator's data | 1.76 | 47.0 | 114 | 490 | 769 | 752 | 934 | 1242 |
| Kuiper | SDN-AP, installed | 1.18 | 4.64 | 5.15 | 5.96 | 9.25 | 10.3 | 15.7 | 19.0 |
| GPS and GLONASS | SGP4, public set | 1.05 | 0.81 | 1.08 | 0.75 | 0.96 | 1.16 | 1.27 | 1.32 |
| GPS and GLONASS | SGP4, CelesTrak's set of the operator's data | 0.57 | 0.63 | 0.62 | 0.56 | 0.67 | 1.09 | 1.62 | 2.54 |
| GPS and GLONASS | SDN-AP, installed | 0.18 | 0.21 | 0.22 | 0.23 | 0.29 | 0.34 | 0.39 | 0.53 |
| Other operators and space stations | SGP4, public set | 0.45 | 1.51 | 3.90 | 6.54 | 5.51 | 9.13 | 22.9 | 25.3 |
| Other operators and space stations | SGP4, CelesTrak's set of the operator's data | 0.41 | 1.87 | 7.28 | 15.3 | 17.6 | 24.4 | 49.4 | 54.9 |
| Other operators and space stations | SDN-AP, installed | 0.79 | 1.71 | 7.55 | 7.93 | 11.2 | 15.1 | 26.1 | 21.7 |
| Passive laser satellites | SGP4, public set | 0.43 | 0.44 | 0.44 | 0.48 | 0.53 | 0.57 | 0.64 | 0.67 |
| Passive laser satellites | SDN-AP, installed | 0.003 | 0.003 | 0.007 | 0.009 | 0.013 | 0.018 | 0.025 | 0.037 |
| Observation satellites from 600 km on | SGP4, public set | 0.54 | 0.53 | 0.64 | 0.90 | 1.05 | 1.09 | 1.24 | 1.43 |
| Observation satellites from 600 km on | SDN-AP, installed | 0.016 | 0.039 | 0.062 | 0.10 | 0.12 | 0.18 | 0.25 | 0.35 |

The Starlink rows hold all satellites of the test. On the half that had no part in choosing the arc the mean is 82 % for the installed and 88 % for the new version, 119 satellites.

The reference is a precise orbit for GPS, GLONASS and the satellites with laser predictions, and later sets of the same operator for the others. For satellites under 600 km a record from the laser stations' prediction was closer than SGP4 in 57 % of the cases, and from day 2 on it was further off than the one from public sets. So they keep that one.

**Halfway between two records (new version).** The operator's sets know its plans, the public ones where the satellite has been. The new version takes the orbit halfway between the two records where that is closer than SGP4 in at least as many cases, against both kinds of later sets:

| Satellites | Compared with | Seen | Operator's record alone, closer than SGP4 | Halfway record | Error, halfway to operator's alone (95 % range) |
| --- | --- | ---: | ---: | ---: | ---: |
| Kuiper | later public sets | 37 | 57 % | 63 % | 1.12 (0.86 to 1.51) |
| Kuiper | later sets of the operator | 37 | 63 % | 68 % | 1.14 (0.91 to 1.48) |
| Iridium | later public sets | 30 | 52 % | 50 % | 1.20 (0.99 to 1.47) |
| Iridium | later sets of the operator | 30 | 53 % | 52 % | 1.25 (1.03 to 1.54) |
| Under 2,000 km, others | later public sets | 25 | 22 % | 35 % | 0.72 (0.55 to 0.95) |
| Under 2,000 km, others | later sets of the operator | 25 | 45 % | 59 % | 0.83 (0.68 to 1.06) |
| About 8,000 km | later public sets | 14 | 48 % | 68 % | 0.77 (0.66 to 0.89) |
| About 8,000 km | later sets of the operator | 14 | 96 % | 97 % | 1.88 (1.54 to 2.25) |
| Geosynchronous | later public sets | 63 | 42 % | 49 % | 0.83 (0.75 to 0.93) |
| Geosynchronous | later sets of the operator | 63 | 63 % | 67 % | 1.11 (0.97 to 1.25) |

Iridium did not meet that condition and keeps the operator's record.

## 5. Where it falls short

- **Under 600 km.** The error comes mostly from drag, which depends on the Sun's activity in the coming days. From day 2 on SDN-AP is closer in 54 to 58 % of the cases with precise orbits and in 53 to 61 % for random objects. Median errors on day 7: 14.9 km against SGP4's 18.1, and 36.9 against 52.3 for random objects. The new version changes nothing there.
- **Small operators.** With the installed version records made from operators' sets are closer than SGP4 on the public set in only 41 % of the cases. With the new version it is 35 % against later public sets and 59 % against later sets of the operator, for satellites under 2,000 km.
- **Kuiper.** Closer in 48 % of the cases. The halfway record wins more of them, but its errors are not smaller.
- **Starlink on day 0.** SGP4 on CelesTrak's newest set of SpaceX's data is better at first, with a median of 0.25 km against 0.40. On day 1 it is 13.4 against 0.91 km.
- **Starlink's uncertainty.** 78 and 81 % of the errors lie inside the stated 95 % region on days 5 and 6. Many of these satellites change their orbit, and later changes are not known ahead.
- **Over 2,000 km** the uncertainty is wider than needed: 97.2 % inside, mean d²/3 0.71.
- **High orbits, new version.** The figures for random objects rest on a reference that shares sets with it (section 3, d). Against the precise orbits of navigation satellites its errors are smaller in the median, but it is closer than SGP4 no more often than the installed one (67 % against 66 %).
- **Geosynchronous, installed version.** Behind SGP4 from day 4 on for random objects (43 to 35 % closer). The new version is ahead on every day.
- **Burns.** A burn after the cutoff spoils every forecast. Days after a known burn are left out in section 1. In sections 3 and 4 nobody marked them.

## 6. What was known when

- **Element sets:** those received before the cutoff at 12:00 UTC (Starlink: 20:00 and 04:00 UTC). Operators' files and sets: likewise.
- **Space weather:** measured values through one or two days before the cutoff, as GFZ lists them today, then the forecast issued before the cutoff, then the last 27 days repeated.
- **Precise orbits and later sets** were published after the cutoff and serve only as the reference.
- **Kind of result:** forecasts for past dates, made again in December 2026. None was made in real time.

## 7. Data and scripts

Only aggregates are shown. No element set, single case or satellite number is published here. ESA data and the information analysed from it are marked as ESA asks: © ESA 2026; Data provided by the European Space Agency (ESA).

- © ESA 2026 on the data and on analysed information derived from it; "Data provided by the European Space Agency (ESA)"; product DOIs: SW_SP3xCOM_2_ doi:10.57780/esa-8579355, SW_DNSxPOD_2_ doi:10.57780/esa-ef59315, GF_DNSxACC_2_ doi:10.57780/esa-2559fd1.
- © Navigation Support Office at ESA/ESOC 2026; IGS analysis-center products, courtesy of the International GNSS Service (Johnston et al. 2017, doi:10.1007/978-3-319-42928-1).
- GRACE-FO rapid science orbits: Schreiner, P., Neumayer, K. H., Koenig, R. (2022), GFZ Rapid Science Orbits, GFZ Data Services, doi:10.5880/GFZ_ORBIT/RSO (GRACE-FO-1 and GRACE-FO-2 records doi:10.5880/GFZ_ORBIT/RSO/L64_G_v02 and doi:10.5880/GFZ_ORBIT/RSO/L65_G_v02), CC BY-NC 4.0, distributed by the GFZ Information System and Data Center (ISDC).
- ILRS data and products (Pearlman et al. 2019, J Geod 93:2161–2180, doi:10.1007/s00190-019-01241-1), from the EUROLAS Data Center, DGFI-TUM (Noll et al. 2019, J Geod 93:2211–2225, doi:10.1007/s00190-018-1207-2).
- NERC Space Geodesy Facility (ILRS analysis center) orbits; contains British Geological Survey materials © UKRI 2026, Open Government License v3.0; ILRS citations as in the ILRS row.
- CNES SSALTO precise orbits (POE) of DORIS satellites, from the International DORIS Service (IDS) data centers at IGN and NASA CDDIS: Willis, P., et al. (2015), The International DORIS Service (IDS), recent developments in preparation for ITRF2013, IAG Symposia Series 143, 631–639, doi:10.1007/1345_2015_164.
- IERS EOP 20 C04 (IERS Earth Orientation Centre, Observatoire de Paris); finals2000A (IERS Rapid Service/Prediction Centre, U.S. Naval Observatory).
- Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org (https://www.space-track.org).
- CelesTrak, https://celestrak.org (T. S. Kelso).
- SpaceX Starlink public ephemerides, https://api.starlink.com/public-files/ephemerides/ (SpaceX).
- Kp, ap, Ap: GFZ Helmholtz Centre for Geosciences, CC BY 4.0 (Matzka et al. 2021, GFZ Data Services, doi:10.5880/Kp.0001; Space Weather, doi:10.1029/2020SW002641). Sunspot number: WDC-SILSO, Royal Observatory of Belgium, Brussels, doi:10.24414/qnza-ac80, CC BY-NC 4.0. F10.7: Dominion Radio Astrophysical Observatory and Natural Resources Canada.
- NOAA Space Weather Prediction Center, Report of Solar-Geophysical Activity (U.S. Government material, not subject to copyright protection).

Every source and its terms: [docs/data-licenses.md](../../docs/data-licenses.md).

`python3 experiments/sdn-ap-seven-days/score.py LOOKS NEW STARLINK CHECKS` makes [metrics.json](metrics.json) and [manifest.json](manifest.json) with the SHA-256 of all 225 input files, and `report.py` makes this page. SDN-AP 0.7.27, fit module `bbaf45d7e31ada47…`, evaluator `86d672f44fc59ba4…`.
