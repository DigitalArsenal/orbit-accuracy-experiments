# Registered test: SDN-AP 0.7.27 against SGP4 on real conjunctions, from public element sets

Stack issue DigitalArsenal/spacedatanetwork-stack#3715. Registered by the commit that merges this folder, before any score of this test is computed. The owner lifted the 2026-11-30 stop on conjunction runs for this test on 2026-12-22.

## Question

The registered test in `../conjunction-miss-from-public-sets` flies SDN-AP 0.6.57 with a recipe chosen in November. The shipped product is 0.7.27 with another recipe. **From the same public element sets, does the shipped product predict the miss distance of real conjunctions better than SGP4, up to 3 days ahead, without missing more close ones?**

It decides whether the product's Status page may say: "Recommended over SGP4 for screening close approaches from public element sets, up to 3 days ahead. Not for maneuver decisions on its own."

## What kind of evidence this is

- **Retrospective.** The conjunctions were over before this plan was written. Every input of a prediction was available before the message it is compared at, but the build (records fitted by the build of 2026-12-20) is newer than most of the events. 0.7.27 was not tuned on conjunction messages.
- **What had been read.** Look 1 of the earlier test (0.6.57, approaches 2026-11-16 to 11-22) was known and is why SDN-AP is expected to win. The live message series of `deployment/ca-delta` read messages created through 2026-11-28; every event with a message created before 2026-11-29T00:00Z is excluded. A search of the repositories and issues on 2026-12-22 found no score of later messages. That is a search, not proof.
- **Looks 2 and 3 of the earlier test overlap this window** (approaches 2026-11-30 to 12-13, on 0.6.57) and were started the same day, before this plan merged. Their results had not been read when this plan was written. A first attempt at both was invalid (fits started before the rows they read existed) and was refused by the scorer without a score.
- The code was tried on four rows of events before 2026-11-30, outside this window, printing fit statuses and residuals and no miss distance.

## Events, rows, reference, arm S

Exactly the frozen code of `../conjunction-miss-from-public-sets` (`build-events.py`, `build-set-index.py`, `fly-sgp4.mjs`, `score.py`), unchanged, with this folder's `config.json`. Final approaches from 2026-11-30T00:00Z to 2026-12-21T00:00Z (end excluded); messages created before 2026-12-22T00:00Z; one row per event and lead bin (0 to 0.5, 0.5 to 1, 1 to 2, 2 to 3 days), chosen by lead alone; the reference is the provider's last message; PRIMARY events have a reference created at most 12 h before the approach. Arm S is each object's newest public set created at or before the message, on SGP4.

## Arm W: the product

For each object of a row, `fly-production.mjs` calls the daily catalog job's own code and builds (hashes in `config.json`), as installed on 2026-12-20, on its public-GP branch: the object's public sets created at or before the message, flown on SGP4 over the 24 hours before the message, are fitted with the AP theory (70 by 70 gravity, IERS 2010 tides, NRLMSISE-00 on dated weather). A fit that does not converge counts as no answer, because the job leaves it out of the catalog. The shipped evaluator flies the record.

Differences from the live service, all stated with the result:
- the job runs once a day; here each record is made at the message's time, so both arms have equally fresh sets;
- the sets come from the Space-Track history, as arm S's do, not from CelesTrak's copy;
- the job prefers operator orbits where it may use them; this test uses public sets only;
- weather is the job's 12:00 UTC input of the day before or of the day of the message, whichever is the newest already made. 2026-12-06 cannot be built (a day of solar flux is missing, as on 2026-12-22 in production), so that day uses 2026-12-05's. `environment-before.py` runs the job's code for days before 2026-12-08, which its guard refuses. Rebuilt weather for 12-19, 12-20 and 12-21 equals production's.

## Pass rules

PRIMARY population. **PASS needs all five.** Anything else is FAIL, and the Status page keeps its present sentence.

- **A.** The scorer prints CONFIRMED at 95 %: SDN-AP closer in more than half the rows with the interval above 50 %; ratio of median errors below 1 with the interval below 1; the guard holds; at least 100 events. (The scorer adds "not the registered run" because its registered configuration is the earlier test's.)
- **B.** In each of the four lead bins, closer in more than half the rows and a median error ratio below 1 (point values; a bin with under 20 events fails).
- **C.** Among rows whose final miss is under 1 km, SDN-AP predicts 1 km or more in no more rows than SGP4 does.
- **D.** SDN-AP's 95th percentile error is no larger than SGP4's.
- **E.** SDN-AP gives no answer in at most 5 % of the rows SGP4 answers, and is still closer in more than half of all of them when those count against it.

The Status sentence also needs the combined result of the earlier test, W against S, to be CONFIRMED.

One run. A run that stops on an error is repeated from an empty store only if nothing was scored. The result is published either way.

## What a PASS does not show

- **False warnings.** The provider publishes only events that met its own emergency criteria.
- **Collision probability.** SDN-AP's stated uncertainty passes 0 of 38 strict realism cells.
- **Truth.** The reference is the provider's last computed miss, not a measured one.
- Conjunctions of kinds the provider does not publish, and anything beyond 3 days.

## Data

Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org. Aggregates only are published: no message, set, object or date of an object. Weather: GFZ Potsdam and NOAA SWPC.
