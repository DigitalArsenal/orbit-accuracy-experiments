#!/bin/bash
#   CONJ_STORE=<empty dir> ENVIRONMENTS=<dir> SDN_ARCHIVE_ROOT=<archive> SDN_AP_WASM=<sdn-ap 0.6.57, flies arm S only> ./run.sh <shards>
set -euo pipefail
cd "$(dirname "$0")"; F=../conjunction-miss-from-public-sets; N=${1:?shards}; HERE=$PWD
[ -z "$(ls -A "$CONJ_STORE")" ] || { echo "the store is not empty"; exit 1; }
[ "$(node --version)" = v25.4.0 ] || { echo "Node 25.4.0 is registered"; exit 1; }
shasum -a 256 -c MANIFEST.sha256 > /dev/null
(cd "$ENVIRONMENTS" && shasum -a 256 -c "$HERE/ENVIRONMENTS.sha256" > /dev/null)
B=$(python3 -c 'import json; print(json.load(open("config.json"))["production"]["root"])')
(cd "$B" && shasum -a 256 -c "$HERE/../conjunction-miss-new-events/BUILD.sha256" > /dev/null)
python3 $F/build-events.py --config config.json > "$CONJ_STORE/events.log"
python3 $F/build-set-index.py --config config.json > "$CONJ_STORE/sets.log"
node $F/fly-sgp4.mjs --config config.json > "$CONJ_STORE/S.log" 2>&1
pids=(); for ((i=0;i<N;i++)); do nice -n 20 node ../conjunction-miss-forward/fly-forward.mjs --config config.json --environments "$ENVIRONMENTS" --recipe november --shard $i/$N > "$CONJ_STORE/W-$i.log" 2>&1 & pids+=($!); done
for p in "${pids[@]}"; do wait $p; done
python3 $F/score.py --config config.json > "$CONJ_STORE/score.log"
python3 verdict.py > "$CONJ_STORE/verdict.log"
echo finished
