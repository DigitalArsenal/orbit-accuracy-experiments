#!/bin/bash
# The daily job's weather input for each day of the test, made by the pinned build's own code from what the archive had received by 12:00 UTC of that day.
#   ./environments.sh <pinned build root> <hac root> <new out dir> <first day> <last day>
set -euo pipefail
B=$1 HAC=$2 OUT=$3 D=$4 LAST=$5
mkdir "$OUT"
while [[ ! "$D" > "$LAST" ]]; do
  mkdir "$OUT/$D"
  if ! SDN_AP_ISSUE_UTC="${D}T12:00:00Z" python3 -B "$B/producers/propagator/sdn-ap/tools/sources/environment.py" "$HAC" "$OUT/$D" > "$OUT/$D.log" 2>&1; then
    echo "$D cannot be built: $(tail -n 1 "$OUT/$D.log")"; [ -z "$(ls -A "$OUT/$D")" ] && rmdir "$OUT/$D"
  fi
  D=$(python3 -c 'import sys,datetime as d; print(d.date.fromisoformat(sys.argv[1])+d.timedelta(1))' "$D")
done
