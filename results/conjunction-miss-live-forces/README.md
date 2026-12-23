# The version for the daily catalog: passes on all three past periods (stack #3715)

Written 2026-12-23. **Retrospective, on events already used**, so not new independent evidence. The version and the rules were published at 13:57:28Z, before any score of it was made (`../../experiments/conjunction-miss-forward/LATE-START.md`, "The same version with the live job's forces"). One run on each period; nothing was changed to pass.

It replaces the version in `../conjunction-miss-late-start`, which passed too but can't be published: its records state other forces than the catalog's, and a reader that still holds an earlier catalog then refuses most objects.

SDN-AP 0.7.27, flown by `../../experiments/conjunction-miss-forward/fly-late-start.mjs --recipe job`: the newest public set's own SGP4 flight, sampled every 1500 s, from the later of 2.5 days before the set's epoch and 5.5 days before the message, to 5 days after the epoch, fitted with the live job's own forces. The 24-hour fit serves only where the set is over 8 days old or the forward fit is refused, doesn't converge or misses its arc by over 20 km.

| Events (primary) | Closer than SGP4, refusals counted against SDN-AP | Median error, SDN-AP vs SGP4 | Under 1 km missed, SDN-AP vs SGP4 | 95th percentile error, SDN-AP vs SGP4 | Five rules |
| --- | --- | --- | --- | --- | --- |
| Oct 14-Nov 15 (220) | 64.9 % of 590 rows | 195 vs 314 m | 101 vs 115 of 523 | 4,115 vs 5,663 m | pass |
| Nov 16-29 (91) | 70.8 % of 271 rows | 142 vs 361 m | 18 vs 33 of 258 | 1,984 vs 2,416 m | pass |
| Nov 30-Dec 20 (128) | 68.9 % of 344 rows | 179 vs 398 m | 57 vs 60 of 298 | 7,142 vs 7,965 m | pass |

**What was known when.** Events, sets, weather files and scorer are those of `../conjunction-miss-late-start`. Public sets and weather files were taken only as received before each message; the reference is the provider's last computed miss, known afterwards. For the October events, 103 of the 590 primary rows used weather 1 to 3 days older than the job would have, because six days can't be built from files received at the time.

**Large errors.** Over all 2,137 predictions with an answer, primary and secondary, the predicted miss distance was off by more than 10 km in 36 (SGP4: 38). Where either orbit's perigee is below 450 km it was 8 of 77 (SGP4: 5). Two were off by more than 100 km, with both models: 814 km below 450 km altitude and 142 km near the geostationary ring (SGP4: 818 and 143 km). Neither is a primary event.

**In a reader.** In a sample of 68 released objects, all keep AP next to the catalog of 2026-12-20, in both reader versions the daily job uses.

**Limits.**
- The two later periods were scored several times before, and the October events were used in November to choose the arc. The three periods share no approach, but some objects are in more than one.
- Public element sets only. Objects whose orbit comes from operator-supplied sets are not covered.
- Up to 3 days ahead. False warnings are not measured.
- The scores are for the records of one catalog. A reader that still holds an earlier catalog answers from the record with the latest epoch. In the sample that was the earlier one for 62 of 68 objects. Counted by set ages, 85 % of objects change over once the last older catalog is three days old, and all after five days. A reader that starts with an empty store has the new records at once.
- The registered test on events from 2026-12-23 on stays `../../experiments/conjunction-miss-new-events`.
