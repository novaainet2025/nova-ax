#!/bin/bash
set -u
OUT=/Users/nova-ai/project/nova-ax/.diag-output

curl -s http://localhost:6300/api/health | head -c 300 > "$OUT/audit-gov-1.out" 2>&1

curl -s "http://localhost:6300/api/verification/oversight?companyId=org_nco-evolution&teamId=team_gov-evolution-learning" > "$OUT/audit-gov-2.out" 2>&1

sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT id,task_id,actor_id,status,passed_institutions,receipt_id,created_at FROM verification_runs WHERE company_id='org_nco-evolution' AND team_id='team_gov-evolution-learning' ORDER BY created_at DESC LIMIT 10;" > "$OUT/audit-gov-3.out" 2>&1

sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT id,task_id,status,current_iteration,latest_run_id FROM verification_loops WHERE company_id='org_nco-evolution' AND team_id='team_gov-evolution-learning';" > "$OUT/audit-gov-4.out" 2>&1

sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT id,task_id,status,type FROM verification_directives WHERE company_id='org_nco-evolution' AND team_id='team_gov-evolution-learning';" > "$OUT/audit-gov-5.out" 2>&1

shasum -a 256 /Users/nova-ai/project/nco/data/team-runner/team_gov-evolution-learning-2026-07-30.md > "$OUT/audit-gov-6.out" 2>&1

wc -c /Users/nova-ai/project/nco/data/team-runner/team_gov-evolution-learning-2026-07-30.md > "$OUT/audit-gov-7.out" 2>&1
