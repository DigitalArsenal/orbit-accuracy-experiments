# The version for the daily catalog: passes on all three past periods (stack #3715)

Written 2026-12-23, corrected the same day after a second check (see "Corrections"). **Retrospective, on events already used**, so not new independent evidence. The version and the rules were published at 13:57:28Z, before any score of it was made (`../../experiments/conjunction-miss-forward/LATE-START.md`, "The same version with the live job's forces"). One run on each period; nothing was changed to pass.

It replaces the version in `../conjunction-miss-late-start`, which passed too but can't be published: its records state other forces than the catalog's, and a reader that still holds an earlier catalog then refuses most objects.

SDN-AP 0.7.27, flown by `../../experiments/conjunction-miss-forward/fly-late-start.mjs --recipe job`: the newest public set's own SGP4 flight, sampled every 1500 s, from the later of 2.5 days before the set's epoch and 5.5 days before the message, to 5 days after the epoch, fitted with the live job's own forces. The 24-hour fit serves only where the set is over 8 days old or the forward fit is refused, doesn't converge or misses its arc by over 20 km. SGP4 flew the same sets.

| Events (primary) | Closer than SGP4, refusals counted against SDN-AP | Median error, SDN-AP vs SGP4 | Under 1 km missed, SDN-AP vs SGP4 | 95th percentile error, SDN-AP vs SGP4 | Five rules |
| --- | --- | --- | --- | --- | --- |
| Oct 14-Nov 15 (220) | 64.9 % of 590 rows | 196 vs 315 m | 101 vs 115 of 523 | 4,115 vs 5,663 m | pass |
| Nov 16-29 (91) | 70.8 % of 271 rows | 143 vs 362 m | 18 vs 33 of 258 | 1,984 vs 2,416 m | pass |
| Nov 30-Dec 20 (128) | 68.9 % of 344 rows | 180 vs 399 m | 57 vs 60 of 298 | 7,142 vs 7,965 m | pass |

"Missed" means a final miss distance under 1 km that was predicted at 1 km or more.

## What this shows, and what it doesn't

**It is a test of the predicted miss distance of approaches the provider had already listed.** The catalog was not searched for approaches. How many SDN-AP would find in it, and how many false warnings it would give, was not measured.

**The gain is in the typical error.** Over all 1,068 approaches, primary and secondary (2,137 predictions with an answer), SDN-AP is closer in 67 %, with a median error of 188 m (SGP4: 354 m).

**Large errors are as common as with SGP4.** The predicted distance was off by more than 10 km in 36 of the 2,137 (SGP4: 38). Where a set was over 3 days old it was 23 of 372 with both models, otherwise 13 of 1,765 (SGP4: 15). Two were off by more than 100 km, with both models: 814 km (SGP4: 818) for an approach between two highly eccentric orbits, one of which dips below 450 km altitude, and 142 km (SGP4: 143) near the geostationary ring. Neither is a primary event.

**A wide margin catches as many with either model.** Of the 1,996 predictions for approaches under 1 km, 364 were predicted at 1 km or more (SGP4: 476), but 61 at 5 km or more (SGP4: 66). To keep 95 % of them, the margin has to be 3.4 km with SDN-AP and 3.3 km with SGP4.

**Where the gain is weak.** On the October events at 2-3 days the median error ratio is 0.83 (95 % interval 0.52 to 1.00), both models missed 18 approaches under 1 km, and SDN-AP's 95th percentile error is the larger one (7.1 vs 4.9 km). It is also slightly larger there at 0-0.5 days (3.24 vs 3.17 km). In the last period 57 vs 60 missed is no measurable difference.

## Limits

- The two later periods were scored several times before: on Nov 30-Dec 20 this is the ninth result of SDN-AP 0.7.27, and three of the earlier ones failed. The October events were used in November to choose the arc. The three periods share no approach, but some objects are in more than one.
- **SGP4 had sets of the same age.** The daily catalog is made once a day, with a cutoff at 12:00 UTC, and a newer public set is often out before the next one. An exploratory count on the same stored rows: against SGP4 with sets 4 to 31 hours newer, SDN-AP was still closer in 60 % of 590 approaches (median error 206 vs 305 m), but both missed about as many under 1 km (110 vs 113 of 553).
- "Up to 3 days ahead" counts from the time the sets were taken, which for the daily catalog is its cutoff, not the time it is loaded.
- Public element sets only. Objects whose orbit comes from operator-supplied sets are not covered; they are 38 % of the catalog of 2026-12-21.
- SDN-AP's stated uncertainty is not tested here, and has failed the tests made of it.

**What was known when.** Events, sets, weather files and scorer are those of `../conjunction-miss-late-start`. Public sets were taken by their creation time before each message; about 5 % of them (207 of 4,276 uses) reached our archive only after it, half of those within 25 minutes. Without the rows they touch, SDN-AP is closer in 65.1, 70.6 and 69.9 % and still misses fewer in every period. Weather files were taken only as received before each message. The reference is the provider's last computed miss, known afterwards. Some weather was older than the job would have, because a day can't be built from files received at the time: 1 to 3 days older for 103 of the 590 October rows (six days), one day older for 27 of the 344 December rows (one day). The October rows were scored with `../../experiments/conjunction-miss-0727/verdict.py`, like the December ones.

## In a reader

- Of 424 released objects in a sample, all keep AP next to the catalog of 2026-12-20, in both reader versions the daily job uses.
- A reader that still holds an earlier catalog answers from the record with the latest epoch. The new records start earlier than the old ones, so at first many answers still come from the older record. Counted by set ages, 85 % of objects have changed over once the last older catalog is three days old, and all after five days. A reader that starts with an empty store has the new records at once.
- Keep the reader's default window of 7 days. The new records start about 3 days before the cutoff, so a shorter window drops them: of 68 sample objects, 6 had an AP answer with `cacheDays: 3`, 29 with 4 and 35 with 5.

## Tests still to come

The registered test on events from 2026-12-23 on (`../../experiments/conjunction-miss-new-events`) flies an earlier version: 300 s steps, other gravity terms, no later start and no 24-hour fallback. It says nothing about this one.

## Corrections

2026-12-23, after two second checks. The scores, recomputed with separate code, are unchanged. Corrected: the median errors were cut off instead of rounded; the 814 km error was described as an approach below 450 km altitude, which it wasn't; the page said all public sets had been received before the message; it named older weather only for October; and it read as if the registered test from 2026-12-23 on would check this version. New are the sections on what the test shows and on readers with a shorter window.
