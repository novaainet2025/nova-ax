#!/bin/bash
set -uo pipefail
cd /Users/nova-ai/project/nova-ax
EVID=evidence/triad-experience-challenge/2026-07-30
mkdir -p "$EVID"

{
  echo "=== HEALTH ==="
  curl -sS http://localhost:6300/api/health | head -c 200
  echo ""
  echo "=== OVERSIGHT ==="
  curl -sS "http://localhost:6300/api/verification/oversight?companyId=org_nco-triad-ultra&teamId=team_triad-experience-challenge"
  echo ""
  echo "=== RUNS ==="
  sqlite3 db/nova-ax.db "SELECT v.id, v.task_id, v.status, v.passed_institutions, r.id AS receipt_id, v.created_at FROM verification_runs v LEFT JOIN verification_receipts r ON r.run_id=v.id WHERE v.company_id='org_nco-triad-ultra' AND v.team_id='team_triad-experience-challenge' ORDER BY v.created_at DESC LIMIT 10;"
  echo ""
  echo "=== LOOPS ==="
  sqlite3 db/nova-ax.db "SELECT id, status, current_iteration, original_run_id FROM verification_loops WHERE company_id='org_nco-triad-ultra' AND team_id='team_triad-experience-challenge';"
} > "$EVID/command-outputs.txt" 2>&1

node "$EVID/submit-audit.mjs" 2>&1 | tee "$EVID/submit.log"
EXIT=${PIPESTATUS[0]}
echo "SUBMIT_EXIT=$EXIT" >> "$EVID/submit.log"
exit $EXIT
