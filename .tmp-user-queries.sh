#!/bin/bash
set +e

echo "===== COMMAND 1 ====="
sqlite3 -json "file:/Users/nova-ai/project/nco/db/nco.db?mode=ro" "SELECT id, name, is_active FROM teams WHERE organization_id='org_nco-triad-ultra' ORDER BY id;"

echo "===== COMMAND 2 ====="
sqlite3 -json "file:/Users/nova-ai/project/nco/db/nco.db?mode=ro" "SELECT id, status, assigned_to, priority, created_at, updated_at FROM tasks WHERE id='task_wizYO7_5W_d8W6Gs';"

echo "===== COMMAND 3 ====="
sqlite3 -json "file:/Users/nova-ai/project/nova-ax/db/nova-ax.db?mode=ro" "SELECT v.id, v.task_id, v.status, v.passed_institutions, v.created_at, r.id as receipt_id FROM verification_runs v LEFT JOIN verification_receipts r ON r.run_id=v.id WHERE v.company_id='org_nco-triad-ultra' ORDER BY v.created_at DESC LIMIT 20;"

echo "===== COMMAND 4 ====="
ls -la /Users/nova-ai/project/nova-ax/evidence/org_nco-triad-ultra/ 2>/dev/null || echo 'no evidence dir'

echo "===== COMMAND 5 ====="
find /Users/nova-ai/project/nco/data/team-runner -name '*triad*2026-07-30*' 2>/dev/null | head -20

echo "===== COMMAND 6 ====="
find /Users/nova-ai/project/nova-ax/evidence -path '*org_nco-triad-ultra*' -name 'audit-report.json' 2>/dev/null
