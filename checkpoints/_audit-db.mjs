import Database from "better-sqlite3";

const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db");

console.log("--- verification_runs ---");
const runs = db.prepare(`
  SELECT run_id, task_id, status, passed_institutions, receipt_id, created_at
  FROM verification_runs
  WHERE company_id='org_nco-assurance' AND team_id='team_gov-assurance-verification'
  ORDER BY created_at DESC LIMIT 10
`).all();
for (const row of runs) {
  console.log([row.run_id, row.task_id, row.status, row.passed_institutions, row.receipt_id, row.created_at].join("|"));
}
if (runs.length === 0) console.log("(no rows)");

console.log("--- verification_loops ---");
const loops = db.prepare(`
  SELECT loop_id, status, current_iteration, source_run_id
  FROM verification_loops
  WHERE company_id='org_nco-assurance' AND team_id='team_gov-assurance-verification'
  ORDER BY updated_at DESC LIMIT 5
`).all();
for (const row of loops) {
  console.log([row.loop_id, row.status, row.current_iteration, row.source_run_id].join("|"));
}
if (loops.length === 0) console.log("(no rows)");

db.close();
