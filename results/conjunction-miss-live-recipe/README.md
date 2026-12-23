# The recipe for the daily job: every 1500 s, with the 24-hour fallback (stack #3715)

**Correction, 2026-12-23: this recipe is not live, and the version that can be published fails.** It was in the daily job from 10:18Z to 10:47Z that day; no catalog was made with it. Publishing refuses the whole catalog when any record starts over 7 days before the publish time, and readers drop such records. With the fallback at 4.5 days, some records would have started too early. The tables below for the 4.5-day fallback therefore describe a version that cannot be used as it is.

The limit that timing allows is a public set at most 3.0 days old. That version was run per object, as the job would (`../../experiments/conjunction-miss-forward/fly-live.mjs`): the 24-hour fit for an object whose set is over 3.0 days old, or whose forward fit is refused, unconverged or over 20 km off. Before its score was read, the rule was fixed: it goes live only if all five rules hold on both event sets, and the 3.0 days are not changed to pass. A rougher scoring, switching both objects of a pair, had already failed rule C on the second set (62 vs 60).

| Events | Closer than SGP4 | Median error, SDN-AP vs SGP4 | Under 1 km missed, SDN-AP vs SGP4 | 95th percentile error, SDN-AP vs SGP4 | Five rules |
| --- | --- | --- | --- | --- | --- |
| Nov 16-29 (91) | 68.6 % | 140 vs 361 m | 24 vs 33 of 258 | 2,273 vs 2,416 m | pass |
| Nov 30-Dec 20 (128) | 64.0 % | 215 vs 398 m | **63 vs 60 of 298** | 7,624 vs 7,965 m | **fail (rule C)** |

So the daily job keeps its older recipe, and SDN-AP is not recommended for conjunction alerts. Differences of 2 or 3 misses in 298 are small either way: they show neither that this version misses more than SGP4 nor that the 4.5-day version misses fewer.

## Written earlier the same day, about the 4.5-day fallback

Written 2026-12-23. **Retrospective, on events already used** (`../conjunction-miss-november-events`, `../conjunction-miss-0727`), so not new independent evidence. No rule was changed. The registered test on new events stays `../../experiments/conjunction-miss-new-events`.

SDN-AP 0.7.27, fitted by `../../experiments/conjunction-miss-forward/fly-forward-1500.mjs --recipe november`: the November recipe with its arc sampled every 1500 s in place of 300 s, because fitting the whole catalog at 300 s was estimated to take over 4 hours. The version installed that morning also kept the older 24-hour fit for a public set over 4.5 days old, a refused or unconverged fit, and a fit over 20 km off its arc.

| Events | Version | Closer than SGP4, refusals counted against SDN-AP | Under 1 km missed, SDN-AP vs SGP4 | 95th percentile error, SDN-AP vs SGP4 | Five rules |
| --- | --- | --- | --- | --- | --- |
| Nov 16-29 (90) | 1500 s | 69.7 % | 19 vs 33 of 258 | 1,608 vs 1,862 m | pass |
| Nov 16-29 (90) | with 4.5-day fallback | 70.1 % | 19 vs 33 of 258 | 1,431 vs 1,862 m | pass |
| Nov 30-Dec 20 (128) | 1500 s | 70.1 % | 53 vs 60 of 298 | 6,440 vs 7,965 m | pass |
| Nov 30-Dec 20 (128) | with 4.5-day fallback | 65.7 % | 58 vs 60 of 298 | 7,420 vs 7,965 m | pass |

How the fallback was scored: a row where either set was over 4.5 days old at the message took both objects' older 24-hour fits (36 of 493 November rows, 68 of 615 December rows). The job would replace only the older object's fit, so this is close to the installed behavior, not identical. No fit in either run was over 20 km off its arc. Five November fits were refused; they still count as unanswered, where the job would use the 24-hour fit.

One earlier scoring of the November fallback counted its 36 rows as unanswered and failed rule E for that reason alone. It was replaced after those rows were flown with the 24-hour fit.

Limits: public element sets only; up to 3 days ahead; the reference is the provider's last computed miss; false warnings are not measured.
