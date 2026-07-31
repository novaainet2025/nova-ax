const Database = require('better-sqlite3');

const nco = new Database('file:/Users/nova-ai/project/nco/db/nco.db', { readonly: true });
const teams = nco.prepare("SELECT id, name, is_active FROM teams WHERE organization_id='org_nco-triad-ultra' ORDER BY id").all();
console.log('===1 teams===');
console.log(JSON.stringify(teams));

const task = nco.prepare("SELECT id, status, assigned_to, priority, created_at, updated_at FROM tasks WHERE id='task_wizYO7_5W_d8W6Gs'").all();
console.log('===2 task===');
console.log(JSON.stringify(task));

const ax = new Database('file:/Users/nova-ai/project/nova-ax/db/nova-ax.db', { readonly: true });
const runs = ax.prepare("SELECT v.id, v.task_id, v.status, v.passed_institutions, v.created_at, r.id as receipt_id FROM verification_runs v LEFT JOIN verification_receipts r ON r.run_id=v.id WHERE v.company_id='org_nco-triad-ultra' ORDER BY v.created_at DESC LIMIT 20").all();
console.log('===3 runs===');
console.log(JSON.stringify(runs));
