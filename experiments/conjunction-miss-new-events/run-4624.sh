#!/bin/bash
# The scoring of 2026-12-31 (PLAN.md, "Amendment, 2026-12-31"): three arms in two windows, with the frozen scripts. Stops at the first non-zero exit.
#   WORK=<empty dir> ARCHIVE=<sdn-archive root> BUILD_0737=<build root> SDN_AP_WASM=<sdn-ap 0.6.57, flies arm S only> ./run-4624.sh <shards>
set -euo pipefail
cd "$(dirname "$0")"; F=../conjunction-miss-from-public-sets; N=${1:?shards}
[ -z "$(ls -A "$WORK")" ] || { echo "the work folder is not empty"; exit 1; }
[ "$(node --version)" = v25.4.0 ] || { echo "Node 25.4.0 is registered"; exit 1; }
shasum -a 256 -c MANIFEST.sha256 > /dev/null
export PYTHONDONTWRITEBYTECODE=1 SDN_ARCHIVE_ROOT=$ARCHIVE
B=$(python3 -c 'import json; print(json.load(open("config-base.json"))["production"]["root"])')
HERE=$PWD; (cd "$B" && shasum -a 256 -c "$HERE/BUILD.sha256" > /dev/null)
python3 make-config-4624.py "$WORK/runs" "$BUILD_0737"
./environments.sh "$B" "$ARCHIVE/hac" "$WORK/environments" 2026-12-17 2026-12-29 | tee "$WORK/environments.log"
wait_all() { for p in "${pids[@]}"; do wait "$p"; done; pids=(); }
pids=()
for d in "$WORK"/runs/*; do ( export CONJ_STORE=$d/store
  nice -n 15 python3 $F/build-events.py --config "$d/config.json" > "$d/store/events.log"
  nice -n 15 python3 $F/build-set-index.py --config "$d/config.json" > "$d/store/sets.log"
  nice -n 15 node $F/fly-sgp4.mjs --config "$d/config.json" > "$d/store/S.log" 2>&1 ) & pids+=($!); done
wait_all
for d in "$WORK"/runs/*; do
  recipe=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["arms"]["W"]["recipe"])' "$d/config.json")
  for ((i=0;i<N;i++)); do CONJ_STORE=$d/store nice -n 15 node ../conjunction-miss-forward/fly-forward.mjs --config "$d/config.json" --environments "$WORK/environments" --recipe "$recipe" --shard $i/$N > "$d/store/W-$i.log" 2>&1 & pids+=($!); done
  wait_all; echo "$(date -u +%FT%TZ) $(basename "$d") flown"
done
for d in "$WORK"/runs/*; do ( export CONJ_STORE=$d/store
  nice -n 15 python3 $F/score.py --config "$d/config.json" > "$d/store/score.log"
  python3 "$d/verdict.py" > "$d/store/verdict.log" ) & pids+=($!); done
wait_all
echo finished
