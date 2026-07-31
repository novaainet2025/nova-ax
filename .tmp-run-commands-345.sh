#!/bin/bash
cd /Users/nova-ai/project/nova-ax

echo "===== COMMAND 3 ====="
sqlite3 -json "file:/Users/nova-ai/project/nova-ax/db/nova-ax.db?mode=ro" "SELECT id, task_id, status, passed_institutions, receipt_id, created_at FROM verification_runs WHERE company_id='org_nco-triad-ultra' AND team_id='company-scope' ORDER BY created_at DESC LIMIT 5;" 2>&1 || true

echo "===== COMMAND 4 ====="
sqlite3 -json "file:/Users/nova-ai/project/nco/db/nco.db?mode=ro" "SELECT id, status, assigned_to, priority FROM tasks WHERE team_id='company-scope' OR id IN (SELECT task_id FROM verification_directives WHERE company_id='org_nco-triad-ultra' AND team_id='company-scope') ORDER BY updated_at DESC LIMIT 10;" 2>&1 || true

echo "===== COMMAND 5 ====="
python3 -c "
import json
with open('/Users/nova-ai/project/nco/.oversight-live.json') as f:
    d=json.load(f)
for key in ['unverifiedScopeQueue','directives','remediationLoops','scopes']:
    items=d.get(key,[])
    filt=[x for x in items if x.get('companyId')=='org_nco-triad-ultra']
    if filt:
        print('===',key,'===')
        print(json.dumps(filt, indent=2))
"
