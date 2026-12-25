# Amendments to RULE.md

## 1. 2026-12-23, 20:45Z. After stage 1 of three groups was scored, before any case of stage 2 of the two groups below was fitted or read

**What stage 1 showed.** The public sets of some satellites were several times worse before June 2023 than on any later date. This is seen in SGP4's own error at the cutoff, without any figure of SDN-AP (`../precise-7d-cov2/period.py`): from 600 to 2,000 km the part normal to the orbit was 393 m (December 2022 to February 2023) and 366 m (March to May 2023), then 150 to 178 m in every later half-year. LARES went from 762 to 161 m, HY-2C from 491 to 193, HY-2D from 412 to 141, Sentinel-6A from 409 to 161.

**The test of the stated uncertainty, 600 to 2,000 km and over 2,000 km,** therefore counts cutoffs from 2023-06-01 on. The label is about sets as they are published now, and it states its test window. Earlier cutoffs are shown apart, with their own figures. Nothing else of the rule changes. Under 600 km the rule stays as it was: that group passed stage 1 with all dates. The test of the positions keeps all dates in every group.

**600 to 2,000 km:** the sizes are not changed. Stage 1 from June 2023: 95.4 % inside, mean d2/3 0.85, single days 93 to 98 %; all of stage 1: 91.4 % and 1.87 (failed). Stage 2 is run once with the same code. Figure for the label: both stages together from June 2023, with stage 2 alone beside it, because the period was chosen on stage 1.

**Over 2,000 km:** the sizes are fitted again (`../precise-7d-cov2/high4.py`, form "one"): the constant parts along the orbit and radial now depend on the number of earlier sets of the 8 days before the newest one, because satellites with few sets were described too narrowly (2 to 4 sets: 89.5 % inside) and those with many too widely (8 and more: 98.9 %). A record of an object with fewer than two earlier sets keeps the label Uncalibrated in every group; such cases are shown apart and don't count (six such cases in stage 1 from June 2023, one of them with 14 to 49 km of error in SGP4 and SDN-AP alike). The rule is applied to stage 2 alone, once, cutoffs from 2023-06-01 on.

If stage 2 of the high group has fewer than 60 cases that count, or its result is outside the limits by less than its own 95 % range over dates, more unseen dates (2024-09 to 2025-09) are fetched and scored once together with it.

## 2. 2026-12-23, 20:47Z. Before stage 2 of any group was scored
A second agent checked the precise orbits with its own code (energy along the orbit), without seeing any error of SDN-AP or SGP4. It found steps in the orbit's size that the automatic flags had missed.
- Under 600 km, 18 cases hold a step of 8 m or more in the semi-major axis within a window marked "ok": Swarm 10, 90, 114, 116, 136, 142, 166, 178, 280, 300, 302 and GFZ 19, 77, 79, 309, 311, 321, 331. A burn after the cutoff is no error of a forecast, so these cases are left out (`exclude.json` in the folder), in both stages. The figures with them are given beside.
- 600 to 2,000 km: case 160 (HY-2D) has a jump of 371 m inside one file of the precise orbit half a day before the cutoff. It is left out. The other jumps it found (under 12 m, and Larets up to 112 m) stay.
- Its other remarks change nothing here: burns of the DORIS satellites are taken from the official lists, not from the flags.

## 3. 2026-12-23, 20:53Z. After stage 2 over 2,000 km was scored (20:48Z), before any added case was drawn, fitted or read
Stage 2 over 2,000 km (cutoffs from June 2023, two or more earlier sets, 70 cases): 97.7 % inside (range over dates 95 to 100), mean d2/3 0.73 (0.61 to 0.86). This is outside the limits (0.93 to 0.97, 0.8 to 1.25) on the cautious side, by less than its own range, so the case foreseen in amendment 1 applies: cutoffs from 2024-09 to 2025-09 are added and scored once together with stage 2. The result of both together is final for this group and these sizes.

Amendment 1 called these dates unseen. That was wrong: the earlier studies used cutoffs in that period too, with other satellites. So the added cases are drawn as unused pairs: a satellite is taken only if no case of any earlier study has the same satellite with a cutoff within 14 days. Cutoffs: every 10 days at 12:00 UTC from 2024-09-01 to 2025-09-26 (40 dates), one GPS, one GLONASS, one Galileo and one laser sphere each, drawn with seed 20240901 by the same tool as before (`../precise-7d-older-high2/tools/draw.py`), looking at coverage and identity only. Everything else (burn flags, code `sources-d`, `score2.py`, what counts) stays as it is. The write-up says that other satellites on dates of that period were used to fit the sizes.

## 4. 2026-12-23, 21:01Z. Before the geosynchronous half b was fitted or read
`score2.py` wants burn flags for every group. The lists of the geosynchronous half were made from cases already screened for burns on the precise orbit alone (`../precise-7d-geo/burns-*.jsonl`, 825 of 1,304 cases), so their flags are "ok" in every window and "maneuver" for the rest. Nothing else changes.
