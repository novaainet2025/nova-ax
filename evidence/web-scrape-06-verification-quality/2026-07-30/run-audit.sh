#!/bin/bash
set -uo pipefail
cd /Users/nova-ai/project/nova-ax
EVID=evidence/web-scrape-06-verification-quality/2026-07-30
mkdir -p "$EVID"

{
  echo "=== HEALTH ==="
  curl -sS http://localhost:6300/api/health | head -c 300
  echo ""
  echo "=== OVERSIGHT (before) ==="
  curl -sS "http://localhost:6300/api/verification/oversight?companyId=org_web-scraping&teamId=team_web-scrape-06-verification-quality"
  echo ""
  echo "=== RUNS ==="
  sqlite3 db/nova-ax.db "SELECT v.id, v.task_id, v.status, v.passed_institutions, r.id AS receipt_id FROM verification_runs v LEFT JOIN verification_receipts r ON r.run_id=v.id WHERE v.company_id='org_web-scraping' AND v.team_id='team_web-scrape-06-verification-quality' ORDER BY v.created_at DESC LIMIT 10;"
  echo ""
  echo "=== LOOPS ==="
  sqlite3 db/nova-ax.db "SELECT id, status, current_iteration FROM verification_loops WHERE company_id='org_web-scraping' AND team_id='team_web-scrape-06-verification-quality';"
} > "$EVID/command-outputs.txt" 2>&1

npx --yes tsx "$EVID/submit-audit.ts" 2>&1 | tee "$EVID/submit.log"
EXIT=${PIPESTATUS[0]}
echo "SUBMIT_EXIT=$EXIT" >> "$EVID/submit.log"
exit $EXIT
