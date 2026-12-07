# Conjunction Assessment 0.20.2 + SDN-AP 0.7.17 + OrbPro Refurbished CA Speedup Benchmark

Task `issue-1816-ca-orbpro-speedup` (`DigitalArsenal/spacedatanetwork-stack#1816`).

## Objective

Measure the real, end-to-end wall-time, `prepare_sample_screening_index`, `screen_window`, FlatBuffer encoding, and `sdn-ap` sampling speedup from wiring:

- `analysis/conjunction-assessment` `0.20.2` (`7aa21bf7`, generalized exact 3D spatial-hash sieve, OEM Hermite deviation bounds, O(1) knot lookup, 8x faster index prepare)
- `propagator/sdn-ap` `0.7.17` (`7aa21bf7`, GTO cold-start speedup, cache purity, `load_epochs_open`/`part`/`close` + `sdnap_epochs_at` bulk sampling)
- OrbPro's refurbished CA integration (`@orbpro/integration/conjunction-assessment`, `OrbPro#263` / `#267`: `writeFloat64VectorFast`, zero-copy `encodeSampledScreeningIndex`, `screenSampledCatalog` with 24h full-slice windows, `outputStreamCap: 0`, and memory-budgeted batching)

against the pre-upgrade baselines (`conjunction-assessment 0.19.3` + `propagator/sdn-ap 0.7.8`: boxed `Array.from` + 30-min micro-slice, degree-12 Chebyshev `$PRW`/`$PPE` 4h windows, and SGP4 `screen_catalog` 6h windows).

## Public Non-Space-Track Data Policy (`#1745`)

Per the 2026-12-06 no-Space-Track-DSA ruling (`#1745`), this experiment reads zero Space-Track data:

1. **Committed verification fixture:** `analysis/conjunction-assessment/tests/fixtures/sampled-far-pairs/omm-subset.fb` (`702` CelesTrak GP objects, 24 h, `15 km` and `50 km`) + brute-force `expected-events.json`.
2. **Archived public CelesTrak SupGP catalog:** `/opt/data/sdn-archive/celestrak/supgp-host02/` (`12,756` unique public CelesTrak SupGP objects across 16 constellation/public groups, `2026-11-13`..`2026-11-14`).

Zero raw GP rows, object rows, or per-object identifiers are committed to git; outputs under `results/ca-orbpro-speedup/` contain aggregate metrics and artifact checksums only.
