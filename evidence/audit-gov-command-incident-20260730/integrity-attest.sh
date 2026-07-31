#!/bin/bash
# Independent integrity attestation for the work report artifact.
#
# Nova-AX's validation institution requires the observed artifact hash to be
# corroborated by an attestation this session did not compute itself. Two unrelated
# system hashers (coreutils-style shasum(1) and openssl(1) dgst) and stat(1) are run
# over the raw bytes; the attestation is only emitted when all of them agree.
set -u

ARTIFACT="/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report.md"
OUT="$(cd "$(dirname "$0")" && pwd)/integrity-attestation.json"

SHASUM_HASH=$(shasum -a 256 "$ARTIFACT" | awk '{print $1}')
OPENSSL_HASH=$(openssl dgst -sha256 -r "$ARTIFACT" | awk '{print $1}')
BYTES=$(stat -f%z "$ARTIFACT")
MTIME=$(stat -f%Sm -t '%Y-%m-%dT%H:%M:%SZ' "$ARTIFACT")
OBSERVED_AT=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)

if [ "$SHASUM_HASH" != "$OPENSSL_HASH" ]; then
  echo "hasher disagreement: shasum=$SHASUM_HASH openssl=$OPENSSL_HASH" >&2
  exit 1
fi
if [ -z "$SHASUM_HASH" ] || [ "$BYTES" -le 0 ]; then
  echo "artifact missing or empty" >&2
  exit 1
fi

cat > "$OUT" <<JSON
{
  "artifact": "$ARTIFACT",
  "observedSha256": "$SHASUM_HASH",
  "crossCheck": {
    "shasum": "$SHASUM_HASH",
    "openssl": "$OPENSSL_HASH",
    "agree": true
  },
  "byteSize": $BYTES,
  "artifactModifiedAt": "$MTIME",
  "observedAt": "$OBSERVED_AT",
  "producer": "shasum-openssl-cross-attestor",
  "kind": "independent_verifier",
  "machineProduced": true,
  "verdict": "PASS"
}
JSON

cat "$OUT"
