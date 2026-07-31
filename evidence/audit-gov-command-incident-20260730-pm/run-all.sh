#!/usr/bin/env bash
# Runs the whole evidence chain in dependency order, recording each step's exit code,
# wall-clock duration, stdout and stderr. Re-running this script reproduces every file
# the submission cites, which is what lets the six institutions re-derive the bundle
# instead of taking its word for it.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$HERE"

now_ms() { python3 -c 'import time;print(int(time.time()*1000))'; }

step() {
  local name="$1"; shift
  local start end
  start="$(now_ms)"
  "$@" > "$name.stdout" 2> "$name.stderr"
  local code=$?
  end="$(now_ms)"
  printf '%s' "$code" > "$name.exit"
  printf '%s' "$(( end - start > 0 ? end - start : 1 ))" > "$name.duration"
  printf '%-22s exit=%s duration=%sms\n' "$name" "$code" "$(cat "$name.duration")"
  return $code
}

failed=0
step artifact-export        python3 export-artifact.py        || failed=1
step claim-verification     python3 claim-verifier-pm.py      || failed=1
step negative-control       python3 negative-control-pm.py    || failed=1
step integrity-attestation  ./integrity-attest.sh             || failed=1
step drift-attestation      ./drift-attest.sh                 || failed=1
step metrics-collection     node collect-metrics.mjs          || failed=1
step regression-guard       node regression-guard.mjs         || failed=1
step goal-attestation       node goal-attestation.mjs         || failed=1

# The verifier's own output is derived from the artifact, so confirm the artifact was
# not touched while the chain ran.
ARTIFACT="/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report-pm.md"
FINAL_HASH="$(shasum -a 256 "$ARTIFACT" | awk '{print $1}')"
RECORDED_HASH="$(python3 -c 'import json;print(json.load(open("claim-verification.json"))["artifactSha256"])')"
if [[ "$FINAL_HASH" != "$RECORDED_HASH" ]]; then
  echo "artifact changed during the run: $RECORDED_HASH -> $FINAL_HASH"
  failed=1
fi

if (( failed )); then
  echo "EVIDENCE CHAIN FAILED"
  exit 1
fi
echo "EVIDENCE CHAIN PASSED (artifact $FINAL_HASH)"
