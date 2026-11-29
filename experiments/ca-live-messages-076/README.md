# ca-live-messages-076: how to run

The registration is [PLAN.md](PLAN.md). This page lists the commands in the order they run. Run folders
(`runs/ca-live-messages-076/`) hold message rows and object numbers and are never committed; only the aggregates JSON
and text files under `results/ca-live-messages-076/` are.

All commands run from the repository root with the pinned module build:

```sh
export SDN_MODULES_ROOT=/path/to/space-data-network-modules   # a25262626af865b19561ff49e0ee1195941bb802
```

## Files

| File | What it does |
| --- | --- |
| `build-live-catalog.mjs` | Builds the X and O (and A) records of one screening epoch; `--objects <list.json>` builds a small test catalog |
| `screen-match.mjs` | One screening epoch: every arm the catalog holds screens the whole catalog 3 days ahead (events of 5 km or less, each arm's own collision probability), then measures each arm's closest approach of every provider pair in those 3 days |
| `screen-core.mjs` | The worker side of the screens (one job file per process) |
| `score.mjs` | Pools one or more epochs and scores them against the archived Space-Track public messages |
| `socrates-match.mjs` | One archived SOCRATES Plus run: parity of arm S first, then shared, only ours and only theirs per arm |
| `match-lib.mjs` | The matching rule, the emergency criteria, the bootstrap and Holm's correction |
| `test-match.mjs` | Self-test of `match-lib.mjs` on synthetic events |

## 1. Self-test

```sh
node --test experiments/ca-live-messages-076/test-match.mjs
```

## 2. Build the catalog of a screening epoch

```sh
SDN_LIVE_CATALOG_DIR=runs/ca-live-messages-076/live-20261124-full \
  node experiments/ca-live-messages-076/build-live-catalog.mjs --workers 8
```

The script's epoch is fixed at 2026-11-24T17:00Z today. The output folder holds `sgp4-catalog.omm.bin`, `xp-catalog.ocm.bin`, `ap-catalog.ocm.bin` and `build-summary.json`.
When the build used operator ephemerides (`apFromEph` above 0) `ap-catalog.ocm.bin` is arm O; arm A is then read from
`ap-public-catalog.ocm.bin` when that file exists and is reported as not buildable otherwise.

## 3. Screen each epoch

```sh
node experiments/ca-live-messages-076/screen-match.mjs --t0 2026-11-24T17:00:00Z \
  --catalog runs/ca-live-messages-076/live-20261124-full --workers 8 \
  > runs/ca-live-messages-076/screen-20261124T1700Z.log 2>&1
```

Writes `runs/ca-live-messages-076/screen-20261124T1700Z/`: `events-<arm>.json`, `pairs-<arm>.json`, `objects.json`,
`meta.json` (arms, timings, exclusions by reason, causality counts). The run stops when any arm input was created after
the epoch. `--limit n` screens the first n objects only (a smoke test).

## 4. Score

```sh
node experiments/ca-live-messages-076/score.mjs \
  --runs runs/ca-live-messages-076/screen-20261124T1700Z[,<more epoch folders>] \
  --out results/ca-live-messages-076/<label>.json [--tca-from ISO --tca-to ISO] [--draws 10000]
```

Writes `<label>.json` (aggregates only) and `<label>.txt` (short summary). The confirmatory run passes
`--tca-from 2026-11-30T00:00:00Z --tca-to 2026-12-14T00:00:00Z` and every epoch folder that covers those days.
`--gate none` reads the near-Earth probability part as not validated for every group.

## 5. SOCRATES Plus runs

```sh
node experiments/ca-live-messages-076/socrates-match.mjs --run 2026-11-24 [--catalog <catalog built at that run's epoch>] --workers 8
node experiments/ca-live-messages-076/socrates-match.mjs \
  --csv /opt/data/sdn-archive/ca-socrates-gp-parity/raw/socrates-20261029T210829Z/sort-minRange.csv --workers 8
```

Writes `results/ca-live-messages-076/socrates-<run>.json`. Arms X, A and O are screened only after arm S passes parity
and only from a catalog built at that run's epoch. `--limit n --hours h` runs a smoke test on n active payloads.

## Rules the code applies

- Same event: the same pair and closest approaches within 60 s (any message of a provider event).
- Emergency criteria: both perigees under 2,000 km: miss 1 km or less and collision probability 1e-4 or more;
  otherwise miss 5 km or less. The distance-only variant drops the probability part.
- Probability part read as confirmatory only where both objects' orbit groups passed the realism check registered in
  `ca-rollup-075` at the lead nearest the event; elsewhere the distance part is used and the probability counts are
  printed apart.
- Recall counts a provider event when an arm reported it at an epoch at or before the provider's first message
  (the earliest creation time among the archived messages of that event).
- Miss-distance error: the arm's closest approach of the pair, from its latest epoch at or before the provider's last
  message before closest approach, against that message.
- Statistics: paired differences against S, 95% intervals from 10,000 draws of a cluster bootstrap over days and
  objects, Holm's correction across the three primaries and the two comparisons, INSUFFICIENT below 300 provider
  events. Every exclusion is counted by reason.
