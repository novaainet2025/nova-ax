#!/bin/bash
set -u
OUT=/Users/nova-ai/project/nova-ax/.diag-output

sqlite3 /Users/nova-ai/project/nova-ax/nova-ax.db "SELECT run_id, task_id, team_id, status, passed_institutions, receipt_id, created_at FROM verification_runs WHERE task_id='pub_358633405030996903' ORDER BY created_at DESC LIMIT 5;" > "$OUT/audit-cmd1.out" 2>&1

sqlite3 /Users/nova-ai/project/nova-ax/nova-ax.db "SELECT loop_id, original_run_id, task_id, team_id, actor_id, status, current_iteration, latest_run_id FROM verification_loops WHERE loop_id='vloop_a246b6cc-6409-4b60-84a7-39205bb71b11';" > "$OUT/audit-cmd2.out" 2>&1

curl -s http://localhost:6300/api/verification/loops/vloop_a246b6cc-6409-4b60-84a7-39205bb71b11 | python3 -m json.tool > "$OUT/audit-cmd3.out" 2>&1

curl -s http://localhost:6300/api/verification/runs/vrun_0dae6040-83cc-49a6-8591-fa1adb8d5e32 | python3 -m json.tool > "$OUT/audit-cmd4.out" 2>&1

python3 -c "
import json
with open('/Users/nova-ai/project/nova-ax/.tmp-loops.json') as f:
    loops = json.load(f)
for loop in loops:
    if loop.get('loopId') == 'vloop_a246b6cc-6409-4b60-84a7-39205bb71b11':
        print(json.dumps(loop, indent=2))
        break
else:
    print('ERROR: loop not found')
" > "$OUT/audit-cmd5.out" 2>&1
