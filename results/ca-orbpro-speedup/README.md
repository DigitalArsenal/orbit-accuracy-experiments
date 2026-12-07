# Conjunction Assessment 0.20.2 + SDN-AP 0.7.17 + OrbPro Refurbished CA Benchmark

Headline measure: wall time and event parity across `sampled-far-pairs` (702 public CelesTrak GP objects, 24 h) and the public CelesTrak Supplemental GP catalog (up to 12,756 unique objects across 16 groups, 24 h and 5 days; 5 km threshold, 60 s coarse step).

- **Data policy:** non-Space-Track public CelesTrak inputs only (`#1745`). No raw GP rows or per-object catalogs are stored in git.
- **Availability:** `summary.json` was measured on `2026-12-07T23:02:45Z` (nowcast/benchmark on static public inputs available before the run). Host: Apple M3 Ultra (28 CPUs, `darwin 25.3.0`, Node `v25.4.0`, `loadavgStart: [15.78, 17.21, 19.07]`, `loadavgEnd: [20.81, 18.68, 19]`).
- **Artifacts:**
  - After: `conjunction-assessment@0.20.2` (`f6012c74326dfc29b354ad07f61d9e816cc48d53a5ab7280c131654e8ba3ec33`), `propagator/sdn-ap@0.7.17` (`a3dbc7e728c4111ae512894b56d61329bbfce9e028c730af58a8a1482ba149aa`), `@orbpro/integration/conjunction-assessment` (`OrbPro#263/#267` zero-copy Float64 `encodeSampledScreeningIndex` + `screenSampledCatalog`, `outputStreamCap: 0`).
  - Before: `conjunction-assessment@0.19.3` (`a4dae8660acc5ac60261ceaaec049a25145d721d8f18fd767c73aaa4c01a0a57`), `propagator/sdn-ap@0.7.8` (`e918dac7a76c7c5113b9786012de26cd4cb9eeaf9fae344cac9a0a7ef07a5584`).

## Sampled Far-Pairs Parity (`sampled-far-pairs`, 702 GP objects, 24 h)

- Zero-copy `writeFloat64VectorFast` vs generated `createEphemerisDataVector`: byte-identical (`true`).
- Brute-force reference parity (`expected-events.json`, 10 s step, 4 WASI threads, `propagator/sgp4@1.6.2`): **exact match across all 6 primary/threshold pairs** (`25544` @ 15/50 km -> 6/194; `49411` @ 15/50 km -> 46/352; `5054` @ 15/50 km -> 1/5).
- All-vs-all 702 objects (24 h, 15 km, 60 s step, 1 worker):
  - Before (`0.19.3` boxed + 30 min micro-slices): `137,770.2 ms` (`encode 132.1`, `prepare 662.7`, `screen 136,974.2`), `1,359` events
  - After (`0.20.2` + OrbPro zero-copy Float64 + 24 h spatial-hash sieve): `307.1 ms` (`encode 3.5`, `prepare 83.2`, `screen 220.0`), `1,359` events (`eventParityExact: true`)
  - **Measured CA speedup:** **448.55x**

## CelesTrak Supplemental GP Ladder (12,756 unique objects, 5 km, 60 s step)

| Objects (`valid`) | Batches | AP Sample (`ms`) | Encode (`ms`) | Prepare (`ms`) | Screen (`ms`) | CA Total (`ms`) | End-to-End (`ms`) | Events | Baseline vs Before |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `500` (`500`) | 1 | 275.1 | 20.6 | 62.0 | 106.1 | **189.2** | **464.2** | 33 | **224.01x** vs `0.19.3` 30m boxed (`42,375.6 ms`); **2.55x** CA / **1.49x** e2e vs Cheb `$PRW/$PPE` (`691.5 ms`); **1.82x** CA vs `0.19.3` SGP4 6h (`343.5 ms`) — all 33/33 recall match |
| `1,000` (`1,000`) | 1 | 519.2 | 21.5 | 152.9 | 260.6 | **435.6** | **954.7** | 106 | **1.95x** CA / **1.24x** e2e vs Cheb `$PRW/$PPE` (`1,180.8 ms`); **1.52x** CA vs `0.19.3` SGP4 6h (`664.1 ms`) — all 106/106 recall match |
| `2,000` (`2,000`) | 1 | 1,004.9 | 36.3 | 614.0 | 621.6 | **1,272.8** | **2,277.7** | 377 | — |
| `4,000` (`3,999`) | 4 | 1,935.6 | 102.0 | 2,310.4 | 3,752.8 | **6,169.7** | **8,105.2** | 3,497 | — |
| `8,000` (`7,999`) | 11 | 3,917.5 | 419.6 | 1,538.5 | 15,876.8 | **17,853.4** | **21,770.9** | 11,123 | — |
| `12,756` (`12,755`) | 22 | 6,290.3 | 1,159.9 | 3,713.0 | 36,774.6 | **41,691.4** | **47,981.6** | 45,744 | — |
| **5-Day (`12,756`)** | 5×22 | **31,821.2** | **13,180.7** | **20,807.7** | **195,577.2** | **229,565.6** | **261,386.9** | **602,473** | Full 5-day 12,756-object SupGP end-to-end in **261.4 s** |
