#!/bin/bash
# Runs one checkpoint stage, recording exit code, duration, and output next to the bundle.
set -uo pipefail
CP="${1:?cp}"; NAME="${2:?name}"; shift 2
S=$(python3 -c 'import time;print(int(time.time()*1000))')
"$@" > "$CP/$NAME.out" 2>&1
RC=$?
E=$(python3 -c 'import time;print(int(time.time()*1000))')
echo "$RC" > "$CP/$NAME.exitcode"
echo $((E-S)) > "$CP/$NAME.durationms"
echo "[$NAME] rc=$RC dur=$((E-S))ms"
tail -n 12 "$CP/$NAME.out"
exit $RC
