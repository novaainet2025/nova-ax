#!/bin/bash
set -euo pipefail
OUT=/Users/nova-ai/project/nova-ax/.diag-output
python3 -c "
import json
with open('/Users/nova-ai/project/nova-ax/.diag-output/cmd3-oversight-no-team.txt') as f:
    d=json.load(f)
print('TOTALS:', json.dumps(d['totals'], indent=2))
print('SCOPES:')
for s in d.get('scopes',[]):
    print(json.dumps(s, indent=2))
print('UNVERIFIED:')
for s in d.get('unverifiedScopeQueue',[]):
    print(json.dumps(s, indent=2))
print('ACTIVE LOOPS in remediationLoops:')
for l in d.get('remediationLoops',[]):
    if l.get('status')=='action_required':
        print(json.dumps({k:l[k] for k in ['loopId','taskId','ownerTeamId','status','currentIteration']}, indent=2))
" > "$OUT/exact-cmd1.txt"

sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT id, task_id, team_id, status, passed_institutions, created_at FROM verification_runs WHERE company_id='org_sns-blog' AND team_id='company-scope' ORDER BY created_at DESC LIMIT 10;" > "$OUT/exact-cmd2.txt" || true

sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT id, task_id, team_id, status, current_iteration, latest_run_id FROM verification_loops WHERE company_id='org_sns-blog' AND team_id='company-scope';" > "$OUT/exact-cmd3.txt" || true

sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT id, task_id, team_id, status, passed_institutions, created_at FROM verification_runs WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 10;" > "$OUT/exact-cmd4.txt"

python3 -c "
import json
with open('/Users/nova-ai/project/nova-ax/.diag-output/cmd4-loops.txt') as f:
    loops=json.load(f)
print('LOOP COUNT', len(loops))
for l in loops:
    print(l['loopId'], l['taskId'], l['ownerTeamId'], l['status'], l['currentIteration'])
" > "$OUT/exact-cmd5.txt"
