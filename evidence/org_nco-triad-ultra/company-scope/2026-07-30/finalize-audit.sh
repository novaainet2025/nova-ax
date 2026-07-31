#!/bin/bash
set -uo pipefail
EVID=/Users/nova-ai/project/nova-ax/evidence/org_nco-triad-ultra/company-scope/2026-07-30
cd "$EVID"

node remediate-loop.mjs || exit 1

node collect-company-scope-audit.mjs
node attest-independently.mjs
node submit-company-scope-audit.mjs | tee submit-final-output.json

DECISION=$(node -e "const d=require('./verification-decision.json'); console.log(JSON.stringify({status:d.decision.status,passed:d.decision.passedInstitutions,receipt:d.decision.receiptId||'',runId:d.decision.runId}))")
echo "FINAL_DECISION=$DECISION"

if echo "$DECISION" | grep -q '"status":"approved"'; then
  node bind-completion-event.mjs | tee bind-final-output.json
fi

curl -sS "http://localhost:6300/api/verification/oversight?companyId=org_nco-triad-ultra&teamId=company-scope" > oversight-after.json
