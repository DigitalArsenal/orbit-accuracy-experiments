# SDN-AP against SGP4 on days 0 to 7

Stack issue #3715. Results: [results/sdn-ap-seven-days](../../results/sdn-ap-seven-days/README.md).

## Question

Someone holds the newest data there is at a moment and needs positions for the next seven days. Is the SDN-AP record closer to where the object really is than SGP4 on the newest public element set, on every day, for every kind of orbit? And does the uncertainty that the record states match its real errors?

## Measure, named before the results

- **Closer:** the share of cases in which the SDN-AP position is closer to the reference than SGP4's, by day 0 to 7. The error of a case and day is the root mean square of the position error within an hour of the day mark (on eccentric orbits: over one turn).
- **Size:** the median and the 90 % limit of that error.
- **Uncertainty:** d² = eᵀ P⁻¹ e with the stated position covariance P. The rule is that of the SDS standard ($CVR CALIBRATION): mean d²/3 from 0.8 to 1.25 and 93 to 97 % of the errors inside the 95 % region, days 0 to 7 together. In addition at least 90 % inside on every single day.

Both sides hold what was known at the same cutoff. Nothing is compared across data of different age.

## Cases

| Group | Reference | Cutoffs (12:00 UTC unless noted) |
| --- | --- | --- |
| Under 600 km: Swarm, GRACE-FO, TerraSAR-X, TanDEM-X | precise orbits (ESA/TU Delft, GFZ) | every 6 days, 2022-12-05 to 2025-09-20 |
| 600 to 2,000 km: laser spheres and DORIS satellites | precise orbits (NSGF, CNES SSALTO) | the same |
| Over 2,000 km: GPS, GLONASS, Galileo, LAGEOS, Etalon, LARES-2 | precise orbits (ESA final, ILRS, NSGF) | every 10 days, 2022-12-06 to 2025-09-26 |
| Geosynchronous: QZSS, BeiDou-3 | precise orbits (ESA final) | 66 dates, 2025 and 2026 |
| Navigation and laser satellites over 2,000 km, both versions | precise orbits | 2026-11-27 |
| Random objects under 600 km | the two later sets nearest to each day mark | 200 dates, 2024-11 to 2026-12 |
| Random objects from 600 to 2,000 km | a numerical orbit through the later sets, checked by halves | 14 dates of 2026 |
| Random objects on eccentric orbits (0.05 and more) | the same | 7 dates of 2026 |
| Random objects from 600 to 2,000 km, both versions | an SDN-AP orbit fitted to the later sets of the day before and after each mark | 2026-12-15 and 2026-12-17 |
| Random geosynchronous and other high objects, both versions | one SDN-AP orbit fitted to the public sets from 14 days before to 21 days after the cutoff | 2026-10-20 and 2026-11-05 |
| Starlinks with SpaceX's own file, both versions | CelesTrak's later sets of SpaceX's data | 2026-11-23, 20:00, and 2026-12-19, 04:00 |
| Satellites with CelesTrak's sets of their operator's data | precise orbits for GPS and GLONASS, else later sets of the same operator | 6 dates, 2026-11-27 to 2026-12-16 |
| Satellites with laser predictions | precise orbits | every second of 48 cutoffs, 2025-10 to 2026-12 |
| The halfway record (new version) | later public sets, and later sets of the operator | 2026-12-15 and 2026-12-17 |

Left out in the first four groups: days after a known burn (official lists where there are any, else steps found in the precise orbit alone), days without a reference, and public sets that are over 20 km off on the first day. The last are counted.

## Versions

- **Installed:** the daily catalogs from 2026-12-24 on (space-data-network-modules#640, #649 and #656).
- **New:** space-data-network-modules#661. It changes the fits from 600 to 2,000 km, of high orbits, of Starlinks after SpaceX's file ends, and of satellites with sets of their operator.

## When each rule was written

This plan was not committed before the tests ran. The rules were kept in the working folder. Two of them are given here as they were; the others are summed up with the time they were written.

1. **Precise orbits**, 2026-12-23: `RULE-2026-12-23.md`, written after the code was frozen and before any of its cases was fitted or scored. Its SHA-256, noted at 20:45Z that day, is in `config.json`. `AMENDMENTS-2026-12-23.md` holds four amendments of the same evening, each with its time and with what was known. An earlier test the same day (19:29Z) had passed on positions and failed on the uncertainty in every group, which is why the sizes were fitted again and tested on new cases.
2. **Random objects from 600 to 2,000 km**, 2026-12-23, 20:53Z, before any prediction of them was made: share closer by day, days count where the halves of the reference agree to 500 m, at least 90 % of the errors along the orbit inside their limits. Scored once.
3. **Operators' sets**, 2026-12-23, 20:24Z: the arc of each group was chosen on six dates (22:12Z) and scored once on six others, no satellite in both.
4. **Eccentric orbits**, 2026-12-24, 03:50Z. Against later sets on SGP4 the group could not be decided, so the numerical reference replaced them (04:08Z, before its comparison was made). Sizes from 265 objects; one check on the untouched half, rules of 04:34Z: closer in more than half in each kind, 90 to 98 % inside. Passed at 05:21Z.
5. **Starlink**, 2026-12-24: the arc was chosen on several samples and the sizes on 412 satellites; both were checked once on 120 others (rule of 02:54Z: closer than SGP4 in the median and for more than half on every day). The new version, 2026-12-25, 08:53Z, follows a satellite's usual height after the end of SpaceX's file. When it does so was chosen on every second satellite of the same sample and checked on the others.
6. **Under 600 km**, 2026-12-24. The shared drag of low objects was to be installed if the errors were smaller than before. The first check (06:49Z, 100 dates) did not meet its rule: errors 0.96 of the earlier version's, 95 % range 0.86 to 1.08. A second and last one was declared at 07:30Z (100 other dates, its rule over all three sets without a part in the change) and met: 0.91, range 0.84 to 0.99. The results page counts both checks.
7. **Laser predictions**, 2026-12-24, 12:19Z: the fit was chosen on one half of the cutoffs (12:35Z) and scored once on the other (12:43Z). Under 600 km it did not beat the record from public sets, so those keep that one.
8. **New version, 600 to 2,000 km**, 2026-12-25, 10:48Z, after the scores of the first 75 to 100 of the 513 cases had been seen: it replaces the installed one if its share closer than SGP4 is not lower on the mean over days 0 to 7 and its median errors are smaller. Its uncertainty was chosen on stage 1 alone (258 cases) and frozen at 10:59Z. Stage 2 was then scored once: 93.6 % inside, mean d²/3 0.92, passed.
9. **Deviation, 2026-12-25, 11:21Z:** on random objects those sizes held 88 to 80 % from day 5 on, so their growth with time was raised from 0.95 to 1.10 of the installed one. The figures of stage 2 on the results page are therefore a second look at it, with the uncertainty as the records state it.
10. **New version, high orbits**, 2026-12-25: a fit over a month (geosynchronous) or half a month is used if it follows its own arc closely enough. Limits and sizes were set while cases of these dates could be seen, so the figures are not a separate check.
11. **New version, halfway record**, 2026-12-25: used for a group if its share closer than SGP4 is not lower than that of the operator's record alone, against both kinds of later sets. Iridium did not meet this and keeps the operator's record alone (13:06Z).

## Scripts

`score.py` reads the stored cases and writes `metrics.json` and `manifest.json`; `report.py` writes the results page from them. No number on that page is typed. The cases themselves were made by the daily job's own code with the SDN-AP module. They hold element sets under Space-Track's terms and stay on our machines, as do the tools that fetched the precise orbits and marked the burns.
