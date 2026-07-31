#!/bin/bash
set -e
OUT="/Users/nova-ai/project/nova-ax/.diag-output"
mkdir -p "$OUT"

curl -s http://localhost:6300/api/health > "$OUT/cmd1-health.txt"
curl -s "http://localhost:6300/api/verification/oversight?companyId=org_sns-blog&teamId=company-scope" > "$OUT/cmd2-oversight-team.txt"
curl -s "http://localhost:6300/api/verification/oversight?companyId=org_sns-blog" > "$OUT/cmd3-oversight-no-team.txt"
curl -s "http://localhost:6300/api/verification/loops?companyId=org_sns-blog" > "$OUT/cmd4-loops.txt"

sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT id, task_id, team_id, status, passed_institutions, required_institutions, receipt_id, created_at FROM verification_runs WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 20;" > "$OUT/cmd5-runs.txt" 2>&1

sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT id, task_id, team_id, status, current_iteration, source_run_id, latest_run_id FROM verification_loops WHERE company_id='org_sns-blog' ORDER BY updated_at DESC LIMIT 10;" > "$OUT/cmd6-loops-db.txt" 2>&1

sqlite3 /Users/nova-ai/project/nova-ax/nova-ax.db "SELECT id, task_id, team_id, status, passed_institutions FROM verification_runs WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 5;" > "$OUT/cmd7-runs-alt-db.txt" 2>&1 || true

if [ ! -s "$OUT/cmd7-runs-alt-db.txt" ] || grep -qi error "$OUT/cmd7-runs-alt-db.txt" 2>/dev/null; then
  ls -la /Users/nova-ai/project/nova-ax/db/ /Users/nova-ai/project/nova-ax/*.db >> "$OUT/cmd7-runs-alt-db.txt" 2>&1
fi

echo "done"
