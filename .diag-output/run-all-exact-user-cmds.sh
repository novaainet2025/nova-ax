#!/bin/bash
OUT=/Users/nova-ai/project/nova-ax/.diag-output
cd /Users/nova-ai/project/nova-ax

{
  node -e "
const Database = require('better-sqlite3');
const ax = new Database('/Users/nova-ai/project/nova-ax/db/nova-ax.db', { readonly: true });
const runs = ax.prepare(\"SELECT id, task_id, status, passed_institutions, receipt_id, created_at FROM verification_runs WHERE company_id='org_nco-command' AND team_id='team_gov-command-routing' ORDER BY created_at DESC LIMIT 5\").all();
const loops = ax.prepare(\"SELECT id, status, current_iteration, source_run_id, task_id FROM verification_loops WHERE company_id='org_nco-command' AND team_id='team_gov-command-routing'\").all();
const directives = ax.prepare(\"SELECT id, type, status, task_id FROM verification_directives WHERE company_id='org_nco-command' AND team_id='team_gov-command-routing'\").all();
console.log(JSON.stringify({runs, loops, directives}, null, 2));
" 
} > "$OUT/exact-cmd1-all.out" 2>&1

curl -sS "http://localhost:6300/api/verification/oversight?companyId=org_nco-command&teamId=team_gov-command-routing" > "$OUT/exact-cmd2-all.out" 2>&1

{
  curl -sS "http://localhost:6300/api/health" | head -c 300
} > "$OUT/exact-cmd3-all.out" 2>&1
