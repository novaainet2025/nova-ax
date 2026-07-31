#!/bin/bash
set -euo pipefail
echo "=== CMD 1: verification_runs ==="
sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT run_id, task_id, company_id, team_id, status, passed_institutions, receipt_id, created_at FROM verification_runs WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 20;"
echo "=== CMD 2: verification_loops ==="
sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT loop_id, task_id, company_id, team_id, status, current_iteration, max_iterations FROM verification_loops WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 10;"
echo "=== CMD 3: shasum ==="
shasum -a 256 /Users/nova-ai/project/nova-sns/data/trends_2026-07-30.json
echo "=== CMD 4: wc ==="
wc -c /Users/nova-ai/project/nova-sns/data/trends_2026-07-30.json
