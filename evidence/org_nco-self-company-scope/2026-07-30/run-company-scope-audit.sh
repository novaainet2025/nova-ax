#!/bin/bash
set -uo pipefail
cd /Users/nova-ai/project/nova-ax
EVID=evidence/org_nco-self-company-scope/2026-07-30

date -u +%Y-%m-%dT%H:%M:%S.000Z > "$EVID/test-start.txt"
cd /Users/nova-ai/project/nova-ax && npm run test:verification > "$EVID/verification-suite-output.log" 2>&1
echo "EXIT=$?" >> "$EVID/verification-suite-output.log"
date -u +%Y-%m-%dT%H:%M:%S.000Z > "$EVID/test-end.txt"

node "$EVID/collect-company-scope-audit.mjs" | tee "$EVID/collector-output.json"
node "$EVID/attest-independently.mjs" | tee "$EVID/attest-output.json"
node "$EVID/submit-company-scope-audit.mjs" | tee "$EVID/submit-output.json"
SUBMIT_EXIT=${PIPESTATUS[0]}

DECISION=$(node -e "const d=require('./$EVID/verification-decision.json'); console.log(JSON.stringify({status:d.decision.status,passed:d.decision.passedInstitutions,receipt:d.decision.receiptId||'',runId:d.decision.runId}))")
echo "DECISION=$DECISION"

if echo "$DECISION" | grep -q '"status":"approved"'; then
  node "$EVID/bind-completion-event.mjs" | tee "$EVID/bind-output.json"
elif [ -f "$EVID/verification-decision.json" ]; then
  node "$EVID/remediate-loop.mjs" | tee "$EVID/remediate-output.json"
  node "$EVID/submit-company-scope-audit.mjs" | tee "$EVID/resubmit-output.json"
  if node -e "const d=require('./$EVID/verification-decision.json'); process.exit(d.decision.status==='approved'?0:1)"; then
    node "$EVID/bind-completion-event.mjs" | tee "$EVID/bind-output.json"
  fi
fi

curl -sS "http://localhost:6300/api/verification/oversight?companyId=org_nco-self&teamId=company-scope" > "$EVID/oversight-after.json"
curl -sS "http://localhost:6300/api/verification/oversight?companyId=org_nco-self&teamId=company-scope" | python3 -m json.tool | head -150 > "$EVID/oversight-after-formatted.txt"

exit $SUBMIT_EXIT
