#!/bin/sh
set -e
curl -sS "http://127.0.0.1:6300/api/health" | python3 -c "import json,sys; d=json.load(sys.stdin); print('healthy',d.get('healthy'),'version',d.get('version'))"
mkdir -p /Users/nova-ai/project/nova-ax/checkpoints
curl -sS "http://127.0.0.1:6300/api/verification/oversight?companyId=org_nco-assurance&teamId=team_gov-assurance-verification" -o /Users/nova-ai/project/nova-ax/checkpoints/oversight-nco-assurance.json
python3 -c "import pathlib; p=pathlib.Path('/Users/nova-ai/project/nova-ax/checkpoints/oversight-nco-assurance.json'); s=p.read_text(); print(s[:3000])"
ls -la /Users/nova-ai/project/nova-ax/db/ /Users/nova-ai/project/nova-ax/*.db
sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT run_id, task_id, status, passed_institutions, receipt_id, created_at FROM verification_runs WHERE company_id='org_nco-assurance' AND team_id='team_gov-assurance-verification' ORDER BY created_at DESC LIMIT 10;"
sqlite3 /Users/nova-ai/project/nova-ax/db/nova-ax.db "SELECT loop_id, status, current_iteration, source_run_id FROM verification_loops WHERE company_id='org_nco-assurance' AND team_id='team_gov-assurance-verification' ORDER BY updated_at DESC LIMIT 5;"
curl -sS "http://127.0.0.1:6300/api/verification/loops?companyId=org_nco-assurance&teamId=team_gov-assurance-verification"
