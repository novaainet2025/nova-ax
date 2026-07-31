#!/bin/bash
# Atomic recovery-checkpoint capture for team_tech-port-03-recovery-checkpoint.
# Captures baseline commit SHA, tracked modifications, untracked user work, and a
# SHA-256 manifest of every preserved file, in immediate succession.
set -euo pipefail

SRC=/Users/nova-ai/project/nova-use
CP="${1:?checkpoint dir required}"
mkdir -p "$CP"
cd "$SRC"

git rev-parse HEAD               > "$CP/baseline-commit-sha.txt"
git rev-parse --abbrev-ref HEAD  > "$CP/baseline-branch.txt"
git status --porcelain           > "$CP/dirty-status.porcelain"
git diff HEAD                    > "$CP/tracked-modifications.patch"
git diff --name-only -z HEAD     > "$CP/tracked-files.z"
git ls-files --others --exclude-standard -z > "$CP/untracked-files.z"
tar --null -T "$CP/untracked-files.z" -czf "$CP/untracked-work.tar.gz"

# SHA-256 manifest of every preserved file, captured with the bundle
: > "$CP/manifest.sha256"
cat "$CP/tracked-files.z" "$CP/untracked-files.z" \
  | while IFS= read -r -d '' f; do
      [ -f "$f" ] && shasum -a 256 "$f" >> "$CP/manifest.sha256"
    done
sort -o "$CP/manifest.sha256" "$CP/manifest.sha256"

awk 'END{print NR}' "$CP/manifest.sha256" > "$CP/manifest-count.txt"
echo "captured $(cat "$CP/manifest-count.txt") files at $(cat "$CP/baseline-commit-sha.txt")"
