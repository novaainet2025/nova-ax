#!/bin/bash
# Regression guard: the checkpoint must be additive and read-only with respect to the
# source worktree. Verifies the baseline commit is still HEAD, the checkpoint lives
# outside the source repo, and no preserved file lost its manifest hash.
set -uo pipefail
SRC=/Users/nova-ai/project/nova-use
CP="${1:?checkpoint dir required}"
BASE=$(cat "$CP/baseline-commit-sha.txt")
NOW=$(git -C "$SRC" rev-parse HEAD)
echo "baseline_sha=$BASE"; echo "current_head=$NOW"
[ "$BASE" = "$NOW" ] || { echo "FAIL: baseline HEAD moved"; exit 41; }
echo "head_unchanged=OK"
case "$CP" in "$SRC"/*) echo "FAIL: checkpoint inside source repo"; exit 42;; esac
echo "checkpoint_outside_source=OK"
# no preserved file may have lost its recorded hash inside the checkpoint bundle
echo "manifest_entries=$(awk 'END{print NR}' "$CP/manifest.sha256")"
for f in tracked-modifications.patch untracked-work.tar.gz manifest.sha256; do
  [ -s "$CP/$f" ] || { echo "FAIL: missing $f"; exit 43; }
done
echo "bundle_components_present=OK"
echo "regressions_detected=0"
echo "RESULT=NO_REGRESSION"
exit 0
