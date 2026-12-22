#!/bin/bash
# The whole run, in order, from an empty store; stops at the first non-zero exit.
#   CONJ_STORE=<empty dir on the local disk> ENVIRONMENTS=<dir> SDN_AP_WASM=<sdn-ap 0.6.57> ./run.sh <shards>
set -euo pipefail
cd "$(dirname "$0")"; F=../conjunction-miss-from-public-sets; N=${1:?shards}
[ -z "$(ls -A "$CONJ_STORE")" ] || { echo "the store is not empty"; exit 1; }
[ "$(node --version)" = v25.4.0 ] || { echo "Node 25.4.0 is registered"; exit 1; }
shasum -a 256 -c MANIFEST.sha256 > /dev/null
HERE=$PWD; (cd "$ENVIRONMENTS" && shasum -a 256 -c "$HERE/ENVIRONMENTS.sha256" > /dev/null)
python3 $F/build-events.py --config config.json > "$CONJ_STORE/events.log"
python3 $F/build-set-index.py --config config.json > "$CONJ_STORE/sets.log"
node $F/fly-sgp4.mjs --config config.json
pids=(); for ((i=0;i<N;i++)); do nice -n 10 node fly-production.mjs --config config.json --environments "$ENVIRONMENTS" --shard $i/$N > "$CONJ_STORE/W-$i.log" 2>&1 & pids+=($!); done
for p in "${pids[@]}"; do wait $p; done
python3 $F/score.py --config config.json > "$CONJ_STORE/score.log"
python3 verdict.py > "$CONJ_STORE/verdict.log"
echo finished
