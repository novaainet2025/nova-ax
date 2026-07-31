#!/bin/bash
set -uo pipefail
cd /Users/nova-ai/project/nova-ax
EVID=evidence/org_nco-self-company-scope/2026-07-30

echo "=== STEP 1: HEALTH ==="
curl -s http://localhost:6300/api/health | head -c 300
echo ""
echo ""

echo "=== STEP 2: OVERSIGHT BEFORE ==="
curl -s "http://localhost:6300/api/verification/oversight?companyId=org_nco-self&teamId=company-scope" | python3 -m json.tool | head -150
curl -s "http://localhost:6300/api/verification/oversight?companyId=org_nco-self&teamId=company-scope" > "$EVID/oversight-before.json"
echo ""

echo "=== STEP 3: DIRECTIVES ==="
sqlite3 -json db/nova-ax.db "SELECT id, type, status, task_id, work_report_id FROM verification_directives WHERE company_id='org_nco-self' AND team_id='company-scope' ORDER BY created_at DESC LIMIT 5"
echo ""

echo "=== STEP 4: NCO TEAMS ==="
sqlite3 -json /Users/nova-ai/project/nco/db/nco.db "SELECT id, name FROM teams WHERE organization_id='org_nco-self' AND is_active=1"
echo ""

echo "=== STEP 5: EVIDENCE DIR ==="
ls -la /Users/nova-ai/project/nova-ax/evidence/org_nco-self-company-scope/ 2>/dev/null || echo "no evidence dir yet"
