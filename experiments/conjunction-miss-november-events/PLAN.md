# Registered test on past conjunctions: SDN-AP 0.7.27 with the November recipe, against SGP4

Stack issue DigitalArsenal/spacedatanetwork-stack#3715. Registered by the commit that merges this folder, before 0.7.27 is scored on any of these events.

## Why this test, and what it replaces

On 2026-12-22 `../conjunction-miss-new-events` was registered as the test that decides the Status sentence, with its result in January. The owner asked on the same day for the decision from past data. **This test takes over that role. The January test stays registered, unchanged, as a check afterwards: if it fails, the recommendation is withdrawn.**

Past data can answer it because the recipe is older than the events. It was frozen on 2026-11-14, from events with approaches up to 2026-11-15. These events come after it: final approaches 2026-11-16 to 2026-11-29, the events of look 2 of `../conjunction-miss-from-public-sets`.

## What was already known: this test is not blind

- **The same recipe with an older build (0.6.57) beat SGP4 on these same events** (look 2: closer in 72.0 % of rows, median error 130 m against 361 m). A pass is therefore expected. What is open is whether the shipped build, 0.7.27, does it too.
- 0.7.27 with this recipe passed the same five rules on the approaches of 2026-11-30 to 12-20 (`../../results/conjunction-miss-forward`), one of two recipes tried there after the daily job's recipe had failed.
- 0.7.27 has not been scored on the events of this test with any recipe, and was not tuned on conjunction messages.

## Method

Events, rows, reference and arm S: the frozen code and dates of look 2, so the event table is the same. Arm W: `../conjunction-miss-forward/fly-forward.mjs --recipe november`, unchanged, on the pinned 0.7.27 build.

Weather: the daily job's own input as of 12:00 UTC of each day, built by `environment-november.py` from what the archive had received by then; a prediction uses the newest day already made at the message's time. For 2026-11-12 to 11-21 the archive did not yet hold GFZ's long file, so measured flux and Ap come from the same provider's file of 2026-10-09 and the daily nowcast files. On five later days where both exist, the two ways agree exactly in flux and within 1 in Ap.

**Restart, 2026-12-23.** The first run, started 00:13:06Z, stopped by itself: the weather began on 2026-11-13 and one row's message is from earlier that day. Nothing was scored and no row was read. The weather of 2026-11-12 was added, nothing else changed, and the run starts again from an empty store.

## Pass rules

PRIMARY population. **PASS needs all five**, as in `../conjunction-miss-0727`, with one change: **at least 80 events, not 100**, because the window holds 91.

- **A.** The scorer prints CONFIRMED at 95 %.
- **B.** Closer in more than half the rows and a median error ratio below 1 in every lead bin (a bin with under 20 events fails).
- **C.** No more approaches under 1 km predicted at 1 km or more than SGP4.
- **D.** 95th percentile error no larger than SGP4's.
- **E.** No answer in at most 5 % of rows, and still closer in more than half when those count against it.

One run. The result is published either way. A PASS supports "Recommended over SGP4 for screening close approaches from public element sets, up to 3 days ahead. Not for maneuver decisions on its own.", and only for a release whose published records are made with this recipe and this build. The daily job does not do so today.

## What a PASS does not show

False warnings; realistic collision probability (0 of 38 strict cells pass); a measured truth (the reference is the provider's last computed miss); operator orbits; anything beyond 3 days.

Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org. Aggregates only. Weather: GFZ Potsdam and NOAA SWPC.
