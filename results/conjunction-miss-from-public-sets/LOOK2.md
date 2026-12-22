# Look 2 of the registered conjunction test (due 2026-12-01, run 2026-12-22)

Run three weeks late, with the registered code, configuration, module (sdn-ap 0.6.57) and message cutoff. The [disclosure of 2026-11-20](DISCLOSURE-2026-11-20.md) applies: the test is not blind. Final approaches 2026-11-16 to 2026-11-29, so look 1's events are included. Intervals are at 98.33 %. A first attempt the same day started the fits before the rows they read existed; the scorer refused it as INVALID and scored nothing.

Primary population: 91 events, 271 scored rows.

| Comparison | SDN-AP recipe W closer in | Median error | Ratio | Guard | Verdict |
| --- | --- | --- | --- | --- | --- |
| against SGP4 | 72.0 % [61.2..81.6] of rows | 130 m vs 361 m | 0.36 [0.24..0.56] | holds (1 event against 8) | CONFIRMED EARLY |
| against SGP4-XP | 69.0 % [58.9..78.0] of rows | 130 m vs 268 m | 0.49 [0.29..0.69] | holds (0 against 6) | CONFIRMED EARLY |

**This is not the shipped product.** The shipped 0.7.27 with the daily catalog's recipe failed its own test: [conjunction-miss-0727](../conjunction-miss-0727/README.md).

# Look 3 (final): not completed

Attempted 2026-12-22. The arm W fits stopped with `no weather input daily-solar-indices.txt for the epoch day 2026-12-10`: the archive has no NOAA daily solar or geomagnetic index file for that day, and the registered code stops rather than substitute one. Nothing was scored. **The test has no final verdict and no combined result**, and look 1's and look 2's early confirmations are not estimates of the effect.
