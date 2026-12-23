# The recipe as installed: every 1500 s, with the 24-hour fallback (stack #3715)

Written 2026-12-23. **Retrospective, on events already used** (`../conjunction-miss-november-events`, `../conjunction-miss-0727`), so not new independent evidence. No rule was changed. The registered test on new events stays `../../experiments/conjunction-miss-new-events`.

SDN-AP 0.7.27, fitted by `../../experiments/conjunction-miss-forward/fly-forward-1500.mjs --recipe november`: the November recipe with its arc sampled every 1500 s in place of 300 s, because fitting the whole catalog at 300 s was estimated to take over 4 hours. The daily job also keeps its older 24-hour fit for a public set over 4.5 days old, a refused or unconverged fit, and a fit over 20 km off its arc.

| Events | Version | Closer than SGP4, refusals counted against SDN-AP | Under 1 km missed, SDN-AP vs SGP4 | 95th percentile error, SDN-AP vs SGP4 | Five rules |
| --- | --- | --- | --- | --- | --- |
| Nov 16-29 (90) | 1500 s | 69.7 % | 19 vs 33 of 258 | 1,608 vs 1,862 m | pass |
| Nov 16-29 (90) | with fallback, as installed | 70.1 % | 19 vs 33 of 258 | 1,431 vs 1,862 m | pass |
| Nov 30-Dec 20 (128) | 1500 s | 70.1 % | 53 vs 60 of 298 | 6,440 vs 7,965 m | pass |
| Nov 30-Dec 20 (128) | with fallback, as installed | 65.7 % | 58 vs 60 of 298 | 7,420 vs 7,965 m | pass |

How the fallback was scored: a row where either set was over 4.5 days old at the message took both objects' older 24-hour fits (36 of 493 November rows, 68 of 615 December rows). The job would replace only the older object's fit, so this is close to the installed behavior, not identical. No fit in either run was over 20 km off its arc. Five November fits were refused; they still count as unanswered, where the job would use the 24-hour fit.

One earlier scoring of the November fallback counted its 36 rows as unanswered and failed rule E for that reason alone. It was replaced after those rows were flown with the 24-hour fit.

Limits: public element sets only; up to 3 days ahead; the reference is the provider's last computed miss; false warnings are not measured.
