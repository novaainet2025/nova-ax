#!/bin/bash
sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT id, task_id, team_id, status, current_iteration, source_run_id, latest_run_id FROM verification_loops WHERE company_id='org_sns-blog' ORDER BY updated_at DESC LIMIT 10;" > /Users/nova-ai/project/nova-ax/.diag-output/cmd6-loops-db.txt 2>&1

sqlite3 /Users/nova-ai/project/nova-ax/nova-ax.db "SELECT id, task_id, team_id, status, passed_institutions FROM verification_runs WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 5;" > /Users/nova-ai/project/nova-ax/.diag-output/cmd7-runs-alt-db.txt 2>&1
if [ $? -ne 0 ]; then
  ls -la /Users/nova-ai/project/nova-ax/db/ /Users/nova-ai/project/nova-ax/*.db >> /Users/nova-ai/project/nova-ax/.diag-output/cmd7-runs-alt-db.txt 2>&1
fi
