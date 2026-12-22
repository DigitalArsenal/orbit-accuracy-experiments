#!/bin/bash
# The whole run, in order, into a new empty work folder; stops at the first non-zero exit. Run it once, on or after the day make-config.py accepts.
#   WORK=<empty dir on the local disk> ARCHIVE=<sdn-archive root> SDN_AP_WASM=<sdn-ap 0.6.57, flies arm S only> ./run.sh <shards>
set -euo pipefail
cd "$(dirname "$0")"; F=../conjunction-miss-from-public-sets; N=${1:?shards}; HERE=$PWD
[ -z "$(ls -A "$WORK")" ] || { echo "the work folder is not empty"; exit 1; }
[ "$(node --version)" = v25.4.0 ] || { echo "Node 25.4.0 is registered"; exit 1; }
shasum -a 256 -c MANIFEST.sha256 > /dev/null
export PYTHONDONTWRITEBYTECODE=1 SDN_ARCHIVE_ROOT=$WORK/archive CONJ_STORE=$WORK/store
B=$(python3 -c 'import json; print(json.load(open("config-base.json"))["production"]["root"])')
(cd "$B" && shasum -a 256 -c "$HERE/BUILD.sha256" > /dev/null)
mkdir "$WORK/store" "$WORK/count"
python3 view.py "$ARCHIVE" "$WORK/archive"
python3 make-config.py "$WORK/count" | tee "$WORK/end.log"
FIRST=$(python3 -c 'import json; print(json.load(open("config.json"))["messages"]["from"])'); LAST=$(python3 -c 'import json; print(json.load(open("config.json"))["window"]["finalTo"][:10])')
./environments.sh "$B" "$ARCHIVE/hac" "$WORK/environments" "$FIRST" "$LAST" | tee "$WORK/environments.log"
python3 $F/build-events.py --config config.json > "$CONJ_STORE/events.log"
python3 $F/build-set-index.py --config config.json > "$CONJ_STORE/sets.log"
node $F/fly-sgp4.mjs --config config.json > "$CONJ_STORE/S.log" 2>&1
pids=(); for ((i=0;i<N;i++)); do nice -n 10 node ../conjunction-miss-forward/fly-forward.mjs --config config.json --environments "$WORK/environments" --recipe november --shard $i/$N > "$CONJ_STORE/W-$i.log" 2>&1 & pids+=($!); done
for p in "${pids[@]}"; do wait $p; done
python3 $F/score.py --config config.json > "$CONJ_STORE/score.log"
python3 verdict.py > "$CONJ_STORE/verdict.log"
echo finished
