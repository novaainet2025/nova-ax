import Database from 'better-sqlite3';
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const outDir = '/Users/nova-ai/project/nova-ax/.diag-output';

function runQuery(dbPath, sql, outFile) {
  let output = '';
  try {
    const db = new Database(dbPath, { readonly: true });
    const rows = db.prepare(sql).all();
    output = rows.map((r) => Object.values(r).join('|')).join('\n');
    if (output) output += '\n';
    db.close();
  } catch (err) {
    output = String(err) + '\n';
  }
  writeFileSync(outFile, output);
}

runQuery(
  '/Users/nova-ai/project/nova-ax/db/nova-ax.db',
  "SELECT id, task_id, team_id, status, passed_institutions, required_institutions, receipt_id, created_at FROM verification_runs WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 20",
  `${outDir}/cmd5-runs.txt`
);

runQuery(
  '/Users/nova-ai/project/nova-ax/db/nova-ax.db',
  "SELECT id, task_id, team_id, status, current_iteration, source_run_id, latest_run_id FROM verification_loops WHERE company_id='org_sns-blog' ORDER BY updated_at DESC LIMIT 10",
  `${outDir}/cmd6-loops-db.txt`
);

let cmd7 = '';
try {
  const db = new Database('/Users/nova-ai/project/nova-ax/nova-ax.db', { readonly: true });
  const rows = db.prepare("SELECT id, task_id, team_id, status, passed_institutions FROM verification_runs WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 5").all();
  cmd7 = rows.map((r) => Object.values(r).join('|')).join('\n');
  if (cmd7) cmd7 += '\n';
  db.close();
} catch (err) {
  cmd7 = String(err) + '\n';
  cmd7 += execSync('ls -la /Users/nova-ai/project/nova-ax/db/ /Users/nova-ai/project/nova-ax/*.db 2>&1', { encoding: 'utf8' });
}
writeFileSync(`${outDir}/cmd7-runs-alt-db.txt`, cmd7);
