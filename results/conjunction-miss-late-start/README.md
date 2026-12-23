# The forward fit with a later start for older sets: passes on all three past periods (stack #3715)

**Correction, 2026-12-23: this version can't be published.** Its records state other forces than the catalog's, and a reader that still holds an earlier catalog then refuses most objects: 395 of 424 in a sample. The version that went into the daily job is in `../conjunction-miss-live-forces`. The scores below stand.

Written 2026-12-23. **Retrospective, on events already used**, so not new independent evidence. The version and the rules were published before any score of it was made (`../../experiments/conjunction-miss-forward/LATE-START.md`). One run on each period; nothing was changed to pass.

SDN-AP 0.7.27, flown by `../../experiments/conjunction-miss-forward/fly-late-start.mjs --recipe november`: the newest public set's own SGP4 flight, sampled every 1500 s, from the later of 2.5 days before the set's epoch and 5.5 days before the message, to 5 days after the epoch. The 24-hour fit serves only where the set is over 8 days old or the forward fit is refused, doesn't converge or misses its arc by over 20 km.

| Events (primary) | Closer than SGP4, refusals counted against SDN-AP | Median error, SDN-AP vs SGP4 | Under 1 km missed, SDN-AP vs SGP4 | 95th percentile error, SDN-AP vs SGP4 | Five rules |
| --- | --- | --- | --- | --- | --- |
| Oct 14-Nov 15 (220) | 64.7 % of 590 rows | 191 vs 315 m | 103 vs 115 of 523 | 4,110 vs 5,663 m | pass |
| Nov 16-29 (91) | 70.5 % of 271 | 137 vs 361 m | 19 vs 33 of 258 | 1,981 vs 2,416 m | pass |
| Nov 30-Dec 20 (128) | 67.7 % of 344 | 193 vs 398 m | 56 vs 60 of 298 | 7,192 vs 7,965 m | pass |

In every period the median error is smaller than SGP4's in each lead bin up to 3 days. The gain shrinks with lead time on the October events: at 2-3 days the median error ratio is 0.84.

**What was known when.** Public sets were taken by their creation time before each message (about 5 % reached our archive only after it), weather files only as received before it; the reference is the provider's last computed miss, known afterwards. A second reader rebuilt the October weather inputs, event table and set choices with separate code and found no file received at or after its cutoff and no later set.

**The October inputs have gaps.** The first cutoff whose weather can be built is 2026-10-11, so scored approaches start on 2026-10-14. Six days can't be built from files received at the time (Oct 22 and 23, Nov 4, 9, 10 and 11), and the newest earlier day was used there: 192 of 1,037 rows, 103 of the 590 primary ones, used weather 1 to 3 days older than the job would have. `../../experiments/conjunction-miss-october-events` holds the configuration and the input hashes.

**Limits.**
- The two later periods were scored several times before. The October events were used in November, with module 0.6.57, to choose the forces and the arc. The three periods share no approach, but some objects are in more than one.
- Public element sets only. Objects whose orbit comes from operator-supplied sets are not covered.
- Up to 3 days ahead. False warnings are not measured.
- The registered test on events from 2026-12-23 on stays `../../experiments/conjunction-miss-new-events`.
