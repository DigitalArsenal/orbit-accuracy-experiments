# ca-live-messages-076: how to run

The registration is [PLAN.md](PLAN.md) with its Amendment 1. This page lists the commands in the order they run.
Run folders (`runs/ca-live-messages-076/`) hold message rows and object numbers and are never committed; only the
aggregates JSON and text files under `results/ca-live-messages-076/` are.

Cadence: one screening epoch a day at 00:00Z; the provider re-screens every 8 hours. This is a departure from the
provider's method (Amendment 1, point 3) and every output states it.

All commands run from the repository root with the pinned module build:

```sh
export SDN_MODULES_ROOT=/path/to/space-data-network-modules   # a25262626af865b19561ff49e0ee1195941bb802
```

## Files

| File | What it does |
| --- | --- |
| `build-live-catalog.mjs` | Builds the arm records of one epoch T0: S (newest public sets at T0), X and A (public set history only), O (A with the operator's ephemeris captured before T0) |
| `screen-match.mjs` | Screens one epoch: every arm screens the whole catalog 3 days ahead (events of 5 km or less, each arm's own collision probability), then measures each arm's closest approach of every provider pair in those 3 days |
| `screen-core.mjs` | The worker side of the screens (one job file per process) |
| `run-day.mjs` | One day: builds and screens that day's 00:00Z epoch; never scores; safe to re-run |
| `score.mjs` | Pools epochs and scores them against the archived Space-Track public messages |
| `socrates-match.mjs` | One archived SOCRATES Plus run: arm S parity, then shared, only ours and only theirs for X, A and O |
| `match-lib.mjs` | Matching rule, criteria, starting sets, windows, bootstrap, Holm's correction |
| `test-match.mjs` | Self-test of `match-lib.mjs` on synthetic events |

## 1. Self-test

```sh
node --test experiments/ca-live-messages-076/test-match.mjs
```

## 2. One day (build and screen of the 00:00Z epoch)

```sh
node experiments/ca-live-messages-076/run-day.mjs --date 2026-12-02 --workers 8
```

Writes `runs/ca-live-messages-076/live-20261202T0000Z/` (the build), `screen-20261202T0000Z/` (the screen) and
`day-2026-12-02.log`. Re-running resumes an interrupted build or screen and skips finished ones. It stops when the
epoch is under an hour old, the public set history does not reach the epoch yet, or the run disk has under 40 GiB
free. After the screen it deletes the build's large intermediate files (`--keep-prep` keeps them). About 7 hours a
day at 8 workers. Nothing schedules it.

The two steps can also run by hand:

```sh
node experiments/ca-live-messages-076/build-live-catalog.mjs --t0 2026-12-02T00:00:00Z --workers 8
node experiments/ca-live-messages-076/screen-match.mjs --t0 2026-12-02T00:00:00Z \
  --catalog runs/ca-live-messages-076/live-20261202T0000Z --workers 8
```

`build-live-catalog.mjs --patch-from <earlier build of the same T0>` rebuilds only what the earlier build lacks
(objects whose starting set changed, and X and A for objects with an operator ephemeris) and reuses its other records.
A record is reused only when its inputs pass the same audit a fresh build passes: its starting set unchanged, every
input set created at or before T0 (from the earlier build's prep shards), the same space-weather day, and for O the
same operator cycle with an ephemeris that passes the operator audit. An earlier build that does not record its cycle
and space-weather day needs them declared: `--patch-from-cycle <name> --patch-from-weather-cutoff YYYY-MM-DD`.

## 3. Score

```sh
node experiments/ca-live-messages-076/score.mjs --window development \
  --runs runs/ca-live-messages-076/screen-20261124T1700Z,<more epoch folders> \
  --out results/ca-live-messages-076/<label>.json
```

Writes `<label>.json` (aggregates only) and `<label>.txt`. `--window development` scores closest approaches up to
2026-12-03. `--window confirmatory` (2026-12-04 to 2026-12-21) refuses to run before 2026-12-22.

## 4. SOCRATES Plus runs

```sh
node experiments/ca-live-messages-076/socrates-match.mjs --run 2026-12-07 --workers 8              # S parity
node experiments/ca-live-messages-076/socrates-match.mjs --run 2026-12-07 --epoch-only             # the run's epoch
node experiments/ca-live-messages-076/build-live-catalog.mjs --t0 <that epoch> --workers 8
node experiments/ca-live-messages-076/socrates-match.mjs --run 2026-12-07 \
  --catalog runs/ca-live-messages-076/live-<tag> --workers 8                                       # X, A, O
```

Writes `results/ca-live-messages-076/socrates-<run>.json`. Arm S parity runs for every archived run; X, A and O are
compared only after parity passes, only from a catalog built at the run's epoch, and only for the runs of 2026-12-07,
12-14 and 12-21 (`--development` lifts that for a development check, marked in the output).

## Rules the code applies

- Same event: the same pair and closest approaches within 60 s (any message of a provider event).
- Criteria: both perigees under 2,000 km: miss 1 km or less (and, in the descriptive version, collision probability
  1e-4 or more); otherwise miss 5 km or less. Primary endpoints 1 and 2 use the distance part; the version with each
  arm's own collision probability is reported beside it, marked "uncertainty not validated".
- Recall: a provider event is reported when an arm reports it at one or more epochs before its closest approach.
- First message: the earliest creation time among the archived messages of the event (one copy of the public list a
  day); lead time is a secondary endpoint, quantized to a day.
- Miss-distance error: the arm's closest approach of the pair nearest the provider's time, within 10 minutes, from
  the arm's latest epoch at or before the provider's last message before closest approach, against that message.
- Statistics: paired differences against S, 95% intervals from 10,000 draws (days and objects resampled with
  replacement; an event weighs its day's count times both its objects' counts), Holm's correction across the three
  primaries and the two comparisons (endpoint 3 as the difference in medians; the worst 1 in 20 outside the family),
  INSUFFICIENT below 300 provider events. Every exclusion is counted by reason.
- Operator ephemerides: one counts as created before T0 by the time the operator created it (the capture's
  record of it); a missing time fails. A copy the archive retrieved after T0 of an ephemeris created before it is
  counted and reported, not judged. An ephemeris that fails is not used (O is then A for that object).
- TraCSS counts are counts inside the 3-day 5 km screen (lower bounds); SpaceX limits are judged at the latest epoch at
  least 12 hours (maneuver) or 48 hours (operator alert) before closest approach.
