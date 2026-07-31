#!/bin/bash
set -euo pipefail
sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db ".schema verification_receipts"
echo "---SEPARATOR---"
sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT r.id, r.task_id, r.company_id, r.team_id, r.status, r.passed_institutions, rcpt.id as receipt_id, r.created_at FROM verification_runs r LEFT JOIN verification_receipts rcpt ON rcpt.run_id = r.id WHERE r.company_id='org_sns-blog' ORDER BY r.created_at DESC LIMIT 20;"
echo "---SEPARATOR---"
sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT run_id, task_id, company_id, team_id, status, passed_institutions, receipt_id, created_at FROM verification_runs WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 20;"
