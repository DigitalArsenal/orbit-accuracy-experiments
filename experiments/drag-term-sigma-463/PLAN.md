# Historical drag-term uncertainty regression (#463)

Registered 2026-12-11 after recovering the published 2026-11-11 baseline, before
scoring the next candidate. This is a regression on **consumed historical data**,
not a new held-out experiment or a covariance-realism calibration. No candidate
parameter is selected or tuned from its result. The headline measure remains
`abs(log(B_AP / B_FFM)) / sigma_log_B`, the quantity named in #463 before this run.

The frozen configuration binds the exact archived AP 0.6.16 rows and WASM. The
reference is the original FFMq `L70S` fitted drag term on the same 72-hour arc.
The original published membership has 77 laser-sphere, 119 altimetry, 55 near
700 km and 153 Swarm windows, 404 total. Failed baseline AP fits and missing
numerical terms were absent from the published comparison; preparation records
those excluded baseline identities. No candidate failure changes that fixed
404-window denominator. Repeated reference rows must agree in their drag term.

The original comparison included the `STALLED` FFM fit for
`P|39451|2026-01-08`. It stays included and is explicitly reported. Imposing a
new convergence filter would change the original denominator. Preparation must
reproduce all four published baseline counts, medians (to their stated rounding)
and counts beyond three, or refuse to create the manifest.

`prepare` writes a new, immutable run manifest and digest, containing every
window, baseline fitted term and sigma, reference term, reference convergence
status, and hashes of all archived row inputs. Per-window values stay in ignored
`runs/` or a private local run directory. `score` verifies the manifest, its
source inputs, unique candidate rows and the entire fixed membership. Each group
must have all its rows, median absolute z at most 1 and share beyond 3 at most
5%. Missing, nonpositive or nonfinite terms/sigmas make the result incomplete;
they cannot disappear from the denominator or produce a pass.

`run` fits sequentially, one invocation at a time, with the committed candidate
WASM and the existing headline-loop truth readers, 72-hour thinning rule, weather
recipe and table PCF for the candidate's version. Only the fit arc enters the module; the existing readers can parse
later rows in a multi-day reference file, but there is no flight or scoring
against future truth. Each invocation saves the
actual OEM, PCF and SPW bytes by hash and the fitted record by hash. This makes
the exact candidate inputs reproducible even if the archive is later refreshed.
No orbit physics is implemented here. The candidate file must match its named
module commit. The source commit, module/runtime hashes, packages, actual legacy
host settings, command, generated timestamps and all read archive-file hashes are
recorded. A support checkout supplies the legacy readers' dependencies; the
candidate's bytes are taken only from the named candidate commit.

The weather reader is the historical headline-loop reader, which can use
retrospective daily values and whose acquisition chronology was not frozen in
the original experiment. Precise reference products also arrived after their
observation epochs. Therefore the entire replay is labeled **hindcast**; original
input availability times not established by receipts are **unknown**, never the
observation epoch. The measured step becomes available at its recorded run time.
This regression cannot establish a causal serving policy, independent forecast
coverage, or #1239/#1639 covariance realism. Their held-out gates remain separate.

Run in order, preserving the first manifest and recording the printed digest:

```sh
node experiments/drag-term-sigma-463/run.mjs prepare --out runs/drag-463/manifest.json
node experiments/drag-term-sigma-463/run.mjs run --manifest runs/drag-463/manifest.json --manifest-sha <digest> --modules-root <candidate-checkout> --modules-commit <commit> --support-modules <dependency-checkout> --out runs/drag-463/candidate
node experiments/drag-term-sigma-463/run.mjs score --manifest runs/drag-463/manifest.json --manifest-sha <digest> --rows runs/drag-463/candidate/rows.jsonl --out runs/drag-463/score.json
```

The one E2E is `node --test test/drag-term-regression.test.mjs`: actual archived
FFM/AP rows through the preparation CLI and scoring CLI, checked against #463's
published values. It visibly skips if the real archive is absent. It does not
establish that an unrun candidate passes. The first candidate invocation must
also be inspected for complete inputs, successful module execution and recorded
runtime before the full sequential run. `--diagnostic-window <original-key>`
runs just that preselected window in a separate output directory; its incomplete
coverage can never pass the full gate.


## Amendment — 2026-12-11: the full fit artifact's build contract

Before candidate scoring, the module build contract was confirmed: committed
`dist/isomorphic/module.wasm` is evaluator-only. The full fit artifact is built
under ignored `.build-full/dist/` and must never be committed. This supersedes
the initial plan's instruction to read the fitted candidate's binary from Git;
it changes no window, reference term, statistic or gate.

`run` additionally requires `--candidate-wasm <full-artifact>` and
`--candidate-sha256 <digest>`. It verifies those bytes, the full variant, module
version and digest in `build-provenance.txt`. The candidate source checkout HEAD
must equal `--modules-commit`; all tracked source/build/package inputs and shared
source dependencies must match that commit, with no untracked source inputs.
The run records their individual hashes and combined source-tree hash, the Git
tree, compiled translation-unit hash, complete full-build provenance and manifest
hash, and retains a private copy of the candidate bytes. The exact 404-window
manifest and frozen configuration remain unchanged.


## Amendment — 2026-12-11: require reported candidate convergence

Before any candidate aggregate was scored, review identified that the scorer
accepted finite terms without requiring the candidate fit's convergence flag.
`fit.converged` must now be exactly `true`; false, null or absence is an explicit
failure and the group cannot pass. This does not remove its window from the fixed
denominator or relax either original numeric threshold. All 404 archived baseline
AP fits report true, so the published-baseline reproduction is unchanged. The
original FFM STALLED reference remains included and disclosed as required.

The accessor was checked against the actual SDS 1.321.0 schema and generated
reader used by the runtime: `OCM.ORBIT_DETERMINATION.FIT_STATISTICS.CONVERGED`
(`OCMFitStatistics.CONVERGED: bool = false`). A successful invocation alone is not
convergence proof. The active candidate run's immutable raw OCMs and extracted
flags remain unchanged; the corrected scorer is a separately recorded commit.
