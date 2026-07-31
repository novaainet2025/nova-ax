#!/usr/bin/env bash
# Cross-attests the audited artifact's hash with three unrelated hashers.
# One tool agreeing with itself proves nothing; shasum(1), openssl(1) and Python's
# hashlib share no implementation, so agreement rules out a broken or spoofed hasher.
set -euo pipefail

ARTIFACT="/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report-pm.md"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$HERE/integrity-attestation.json"

A="$(shasum -a 256 "$ARTIFACT" | awk '{print $1}')"
B="$(openssl dgst -sha256 "$ARTIFACT" | awk '{print $NF}')"
C="$(python3 -c 'import hashlib,sys;print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$ARTIFACT")"
BYTES="$(wc -c < "$ARTIFACT" | tr -d ' ')"
MODIFIED="$(python3 -c 'import os,sys,datetime;print(datetime.datetime.utcfromtimestamp(os.path.getmtime(sys.argv[1])).isoformat()+"Z")' "$ARTIFACT")"
OBSERVED="$(python3 -c 'import datetime;print(datetime.datetime.utcnow().isoformat()+"Z")')"

# The database row the artifact was exported from is a fourth, independent source.
D="$(python3 -c '
import hashlib, sqlite3
conn = sqlite3.connect("file:/Users/nova-ai/project/nco/db/nco.db?mode=ro", uri=True)
body = conn.execute("SELECT body_md FROM work_reports WHERE id=?", ("wr_j6HmtOVyqpwM2YA2",)).fetchone()[0]
print(hashlib.sha256(body.encode("utf-8")).hexdigest())
')"

if [[ "$A" == "$B" && "$B" == "$C" && "$C" == "$D" ]]; then
  VERDICT="PASS"
else
  VERDICT="FAIL"
fi

cat > "$OUT" <<JSON
{
  "artifactPath": "$ARTIFACT",
  "observedSha256": "$A",
  "byteSize": $BYTES,
  "artifactModifiedAt": "$MODIFIED",
  "observedAt": "$OBSERVED",
  "hashers": {
    "shasum": "$A",
    "openssl": "$B",
    "python-hashlib": "$C",
    "nco-db-row": "$D"
  },
  "allAgree": $( [[ "$VERDICT" == "PASS" ]] && echo true || echo false ),
  "verdict": "$VERDICT"
}
JSON

cat "$OUT"
[[ "$VERDICT" == "PASS" ]]
