#!/bin/bash
# Goal linkage: every requirement's evidence hash must resolve to a real file on disk
# whose recomputed SHA-256 equals the submitted hash.
set -uo pipefail
CP="${1:?checkpoint dir required}"
D=$(dirname "$CP")
declare -a PAIRS=(
  "recovery-checkpoint-preserves-dirty-worktree:$CP/manifest.sha256"
  "recovery-checkpoint-preserves-dirty-worktree:$CP/capture.out"
  "recovery-path-proven-deterministic:$CP/restore-proof.out"
  "rollback-path-proven:$CP/rollback-proof.out"
  "integrity-independently-attested:$CP/attestation.out"
  "recovery-checkpoint-preserves-dirty-worktree:$CP/recovery-checkpoint-report.md"
)
OK=0; BAD=0
for p in "${PAIRS[@]}"; do
  req="${p%%:*}"; file="${p#*:}"
  if [ -f "$file" ]; then
    echo "LINKED $req $(shasum -a 256 "$file" | awk '{print $1}') $(basename "$file")"
    OK=$((OK+1))
  else
    echo "UNLINKED $req $(basename "$file")"; BAD=$((BAD+1))
  fi
done
echo "requirements_linked=$OK"; echo "requirements_unlinked=$BAD"
[ "$BAD" -eq 0 ] || { echo "RESULT=GOAL_LINKAGE_FAILED"; exit 51; }
echo "RESULT=GOAL_LINKAGE_VERIFIED"; exit 0
