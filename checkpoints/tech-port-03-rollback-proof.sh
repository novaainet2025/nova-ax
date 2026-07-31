#!/bin/bash
# Rollback-path proof for team_tech-port-03-recovery-checkpoint.
# Verifies the checkpoint can also roll the tree BACK to the clean baseline
# commit, and that doing so reverts exactly the tracked modifications the
# checkpoint recorded (not a live count that concurrent sessions can move).
set -uo pipefail

SRC=/Users/nova-ai/project/nova-use
CP="${1:?checkpoint dir required}"
WORK=$(mktemp -d /tmp/tech-port-03-rollback.XXXXXX)
trap 'rm -rf "$WORK"' EXIT

BASE=$(cat "$CP/baseline-commit-sha.txt")

# baseline commit must be a real, resolvable commit object
git -C "$SRC" cat-file -e "${BASE}^{commit}" || { echo "FAIL: baseline commit unresolvable"; exit 31; }
echo "baseline_commit_object=OK"

# untracked archive must be readable and match its recorded entry count
ARCHIVE_ENTRIES=$(tar -tzf "$CP/untracked-work.tar.gz" | grep -vc '/$') || { echo "FAIL: archive unreadable"; exit 32; }
RECORDED_UNTRACKED=$(tr -cd '\0' < "$CP/untracked-files.z" | wc -c | tr -d ' ')
echo "archive_entries=$ARCHIVE_ENTRIES"
echo "recorded_untracked=$RECORDED_UNTRACKED"
[ "$ARCHIVE_ENTRIES" -eq "$RECORDED_UNTRACKED" ] || { echo "FAIL: archive/manifest count mismatch"; exit 33; }

# rollback: baseline tree alone, no checkpoint deltas applied
git -C "$SRC" archive "$BASE" | tar -x -C "$WORK" || { echo "FAIL: rollback archive"; exit 34; }
echo "rollback_tree_files=$(find "$WORK" -type f | wc -l | tr -d ' ')"

# the rollback must differ from the PRESERVED state on exactly the tracked files
# the checkpoint recorded as modified
RECORDED_TRACKED=$(tr -cd '\0' < "$CP/tracked-files.z" | wc -c | tr -d ' ')
REVERTED=0
while IFS= read -r -d '' f; do
  want=$(awk -v p="$f" '{h=$1; $1=""; sub(/^ /,""); if ($0==p) print h}' "$CP/manifest.sha256")
  [ -n "$want" ] || continue
  if [ ! -f "$WORK/$f" ]; then REVERTED=$((REVERTED+1)); continue; fi
  got=$(shasum -a 256 "$WORK/$f" | awk '{print $1}')
  [ "$got" = "$want" ] || REVERTED=$((REVERTED+1))
done < "$CP/tracked-files.z"

echo "recorded_tracked_mods=$RECORDED_TRACKED"
echo "rollback_reverts_recorded_mods=$REVERTED"
[ "$REVERTED" -eq "$RECORDED_TRACKED" ] && [ "$RECORDED_TRACKED" -gt 0 ] \
  || { echo "RESULT=ROLLBACK_PROOF_FAILED"; exit 35; }

echo "RESULT=ROLLBACK_PROOF_PASSED"
exit 0
