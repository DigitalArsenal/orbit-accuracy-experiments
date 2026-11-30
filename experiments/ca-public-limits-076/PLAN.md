# Conjunction warnings at the providers' published limits, SDN-AP 0.7.6

Stack issue DigitalArsenal/spacedatanetwork-stack#1296. Registered before any count is read: `alerts-eval.mjs` refuses to
run while this file, `config.json`, `limits.json` or itself is uncommitted.

## Why

The owner, 2026-11-29, on the modeled screening section of the SDN-AP site (fixed 1 km and 5 km limits, and warning
counts at equal recall up to 98%): "this makes no sense. the CA warnings should be against 15km, and PoC 1 in a million
like spacex uses." Then: "redo the CA study please using more accurate AP using the publicly known distance and PoC
limits from TraCSS and Space-Track and SpaceX and Celestrak".

## What is the same as `ca-rollup-075` amendment 6

The scripts here are copies of that experiment's (`amendment6-*.mjs`), with its method unchanged:

- the forward week 2026-11-17 to 2026-11-24, 32,923 objects of the Space-Track snapshot of 2026-11-16, screened by
  `analysis/conjunction-assessment` out to 1,000 km in the same sampled tiers (the list under 5 km must have the digest
  `7a721a3f...` of the earlier run);
- each object's predicted position is its true position plus a measured, signed error vector of its orbit group and
  arm, one and three days ahead (Starlink: one day only);
- the six arms: public sets on SGP4 (S), supplemental sets on SGP4 (SupGP), SGP4-XP and SDN-AP from public history
  (Xp, Op), and the same two with SpaceX ephemerides for Starlink (X, O);
- collision probability from each arm's own pre-T0 Student-t position uncertainty, by the conjunction module;
- 200 paired bootstrap replicates (40 with collision probability), by object, day and pair.

## What is new

1. **Builds.** `space-data-network-modules` commit `a25262626af865b19561ff49e0ee1195941bb802`: SDN-AP 0.7.6 (the build
   the site's accuracy figures cite), catalog-builder 0.2.8, gp-error-model 0.19.3, conjunction-assessment 0.19.3. The
   hashes are in `config.json`. The error vectors and the Starlink rows are measured again on these builds.
2. **A warning is defined by each provider's own published limits** (`limits.json`, with each source). For every rule
   and arm the run counts warnings, real events caught, real events missed and false warnings, with intervals:

   | Rule | A warning is | A real event is |
   | --- | --- | --- |
   | Space-Track emergency (TraCSS alertable is stated to be based on it) | predicted miss under 1 km and collision probability 1e-4 or more (near Earth); predicted miss under 5 km (deep space) | true miss under 1 km (near Earth), 5 km (deep space) |
   | Space-Track basic CDM | predicted miss under 1 km and collision probability 1e-7 or more (near Earth); under 5 km (deep space) | the same |
   | Space-Track screening volume | the predicted path enters the box about either object: 0.4 x 44 x 51 km (perigee to 500 km), 0.4 x 25 x 25 (to 750), 0.4 x 12 x 12 (to 1,200), 0.4 x 2 x 2 (to 2,000), 10 x 10 x 10 (above) | the true path enters the same box |
   | TraCSS screening volume | the same boxes in low orbit; 24.5 x 24.5 x 24.5 km above 2,000 km | the true path enters the same box |
   | SpaceX maneuver, on station | collision probability 3e-7 or more, or the predicted path inside 100 m radial x 1,500 m along-track x 1,500 m cross-track | the true path inside that box |
   | SpaceX maneuver, orbit raising or lowering | the same with 1e-6 | the same |
   | SpaceX operator alert | collision probability 1e-5 or more | the true path inside SpaceX's box |
   | CelesTrak SOCRATES Plus | predicted miss under 5 km | true miss under 5 km |
   | The owner's rule | predicted miss under 15 km and collision probability 1e-6 or more | true miss under 1 km (near Earth), 5 km (deep space) |

   Near Earth means both perigees under 2,000 km, as in amendment 6. Box sizes are read as half-widths about the
   primary, radial x in-track x cross-track; both objects are tried as the primary; the box regime is the primary's
   perigee height. A path is the straight relative motion through closest approach with each object's position error
   applied (velocity errors are not applied, as in amendment 6).
3. The fixed 1 km and 5 km counts, the equal-recall curves and the probability tiers of amendment 6 are still written,
   for continuity. They are not the headline.

## Headline, fixed now

For each rule, the view `allButStarlinkPairs` one day ahead: warnings, real events missed and false warnings for S and
for O, and O's change from S with its 95% interval. Three days ahead is reported beside it (no Starlink).

## What this run cannot say, fixed now

- Look-ahead: the providers screen 3 to 10 days ahead. This run scores one and three days ahead only.
- A collision probability rule depends on each arm's position uncertainty. Where an orbit group's held-out check reads
  `MISCALIBRATED_TAIL` in the output's audit, that is printed beside every probability count.
- It is a simulation over one week's encounter list, not counted live messages. Debris and rocket bodies take the error
  vectors of measured payloads of their orbit group.
- TraCSS has not published its alertable numbers; the Space-Track emergency rule stands in, on TraCSS's own statement.
- CelesTrak's page could not be read on the day of registration; 5 km and 7 days are from this repository's archived
  SOCRATES Plus run.
- SpaceX's rules are SpaceX's for Starlink; here they are applied to every pair of each view.

## Run

```sh
export SDN_MODULES_ROOT=<modules at a25262626>
node experiments/ca-public-limits-076/screen-week.mjs --workers 8
SDN_SITE_JSONL=results/ca-rollup-076/public-only-tests-0.7.6-m33.jsonl node experiments/ca-public-limits-076/public-vectors.mjs --workers 8
node experiments/ca-public-limits-076/starlink-11k.mjs --cycle train --pre-freeze-train --workers 8
node experiments/ca-public-limits-076/starlink-11k.mjs --cycle eval --workers 8
node experiments/ca-public-limits-076/alerts-eval.mjs --workers 8 --miss-reps 200 --pc-reps 40
```

Aggregates only are committed, under `results/ca-public-limits-076/`.
