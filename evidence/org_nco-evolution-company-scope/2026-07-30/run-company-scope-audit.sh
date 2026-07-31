#!/bin/bash
set -uo pipefail
cd /Users/nova-ai/project/nova-ax
EVID=evidence/org_nco-evolution-company-scope/2026-07-30

{
  echo "=== HEALTH ==="
  curl -sS http://localhost:6300/api/health | head -c 300
  echo ""
  echo "=== OVERSIGHT BEFORE (saved earlier) ==="
  wc -c < "$EVID/oversight-before.json"
  echo ""
  echo "=== DB RUNS ==="
  sqlite3 db/nova-ax.db "SELECT id, task_id, status, passed_institutions, created_at FROM verification_runs WHERE company_id='org_nco-evolution' AND team_id='company-scope' ORDER BY created_at DESC LIMIT 10;"
  echo ""
  echo "=== DB LOOPS ==="
  sqlite3 db/nova-ax.db "SELECT id, task_id, status, current_iteration FROM verification_loops WHERE company_id='org_nco-evolution' AND team_id='company-scope';"
  echo ""
  echo "=== DB DIRECTIVES ==="
  sqlite3 db/nova-ax.db "SELECT id, task_id, status, type FROM verification_directives WHERE company_id='org_nco-evolution' AND team_id='company-scope';"
} > "$EVID/db-snapshot.txt" 2>&1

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

curl -sS "http://localhost:6300/api/verification/oversight?companyId=org_nco-evolution&teamId=company-scope" > "$EVID/oversight-after.json"

exit $SUBMIT_EXIT
