#!/bin/bash
# Recovery-path proof for team_tech-port-03-recovery-checkpoint.
#
# Proves two independent properties of the checkpoint bundle:
#   (A) DETERMINISM  — restoring the bundle twice yields byte-identical trees.
#   (B) FIDELITY     — the restored tree matches the SHA-256 manifest captured
#                      atomically with the bundle.
# Both are drift-immune: they compare against the checkpoint's own record, not a
# live worktree that concurrent sessions may mutate. Live drift is reported
# separately as informational accounting, never as a pass condition.
#
# Exit 0 only if determinism and fidelity both hold over a non-empty manifest.
set -uo pipefail

SRC=/Users/nova-ai/project/nova-use
CP="${1:?checkpoint dir required}"
WORK=$(mktemp -d /tmp/tech-port-03-restore.XXXXXX)
trap 'rm -rf "$WORK"' EXIT

BASE=$(cat "$CP/baseline-commit-sha.txt")

restore_into() {
  local dest="$1"
  mkdir -p "$dest"
  git -C "$SRC" archive "$BASE" | tar -x -C "$dest" || return 21
  if [ -s "$CP/tracked-modifications.patch" ]; then
    git -C "$dest" apply --whitespace=nowarn "$CP/tracked-modifications.patch" || return 22
  fi
  tar -xzf "$CP/untracked-work.tar.gz" -C "$dest" || return 23
  return 0
}

restore_into "$WORK/r1" || { echo "FAIL: restore #1 rc=$?"; exit 21; }
restore_into "$WORK/r2" || { echo "FAIL: restore #2 rc=$?"; exit 21; }

# (B) FIDELITY — restored tree vs manifest captured with the bundle
FID_CHECKED=0; FID_BAD=0; FID_MISSING=0
while read -r want path; do
  [ -n "$want" ] || continue
  r="$WORK/r1/$path"
  if [ ! -f "$r" ]; then FID_MISSING=$((FID_MISSING+1)); echo "MISSING: $path"; continue; fi
  got=$(shasum -a 256 "$r" | awk '{print $1}')
  FID_CHECKED=$((FID_CHECKED+1))
  [ "$got" = "$want" ] || { FID_BAD=$((FID_BAD+1)); echo "FIDELITY_MISMATCH: $path"; }
done < <(sed 's/  */ /' "$CP/manifest.sha256" | awk '{h=$1; $1=""; sub(/^ /,""); print h, $0}')

# (A) DETERMINISM — restore #1 vs restore #2 over the same manifest paths
DET_CHECKED=0; DET_BAD=0
while read -r _ path; do
  [ -n "$path" ] || continue
  a="$WORK/r1/$path"; b="$WORK/r2/$path"
  [ -f "$a" ] && [ -f "$b" ] || continue
  DET_CHECKED=$((DET_CHECKED+1))
  cmp -s "$a" "$b" || { DET_BAD=$((DET_BAD+1)); echo "NONDETERMINISTIC: $path"; }
done < <(sed 's/  */ /' "$CP/manifest.sha256" | awk '{h=$1; $1=""; sub(/^ /,""); print h, $0}')

# informational only: how far the live worktree has drifted since capture
DRIFT=0
while read -r want path; do
  [ -n "$want" ] || continue
  l="$SRC/$path"
  [ -f "$l" ] || { DRIFT=$((DRIFT+1)); continue; }
  got=$(shasum -a 256 "$l" | awk '{print $1}')
  [ "$got" = "$want" ] || DRIFT=$((DRIFT+1))
done < <(sed 's/  */ /' "$CP/manifest.sha256" | awk '{h=$1; $1=""; sub(/^ /,""); print h, $0}')

echo "baseline_sha=$BASE"
echo "manifest_files=$(cat "$CP/manifest-count.txt")"
echo "fidelity_verified=$FID_CHECKED"
echo "fidelity_mismatched=$FID_BAD"
echo "fidelity_missing=$FID_MISSING"
echo "determinism_verified=$DET_CHECKED"
echo "determinism_mismatched=$DET_BAD"
echo "live_worktree_drift_since_capture=$DRIFT"

if [ "$FID_BAD" -ne 0 ] || [ "$FID_MISSING" -ne 0 ] || [ "$DET_BAD" -ne 0 ] || [ "$FID_CHECKED" -eq 0 ]; then
  echo "RESULT=RECOVERY_PROOF_FAILED"; exit 1
fi
echo "RESULT=RECOVERY_PROOF_PASSED"
exit 0
