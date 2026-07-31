#!/bin/bash
cd /Users/nova-ai/project/nova-ax
echo '===CMD1==='
curl -sS http://localhost:6300/api/health 2>&1 | head -c 400
echo
echo '===CMD3==='
sqlite3 db/nova-ax.db "SELECT v.id, v.task_id, v.status, v.passed_institutions, r.id AS receipt_id, v.created_at FROM verification_runs v LEFT JOIN verification_receipts r ON r.run_id=v.id WHERE v.company_id='org_ui-inspection' AND v.team_id='team_ui-accessibility' ORDER BY v.created_at DESC LIMIT 10;" 2>&1
echo '===CMD4==='
sqlite3 db/nova-ax.db "SELECT id, status, current_iteration, original_run_id, latest_run_id, task_id FROM verification_loops WHERE company_id='org_ui-inspection' AND team_id='team_ui-accessibility';" 2>&1
echo '===CMD5==='
find evidence -path '*ui-inspection*' -o -path '*accessibility*' 2>&1 | head -30
