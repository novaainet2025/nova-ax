import Database from "better-sqlite3";

const db = new Database("db/nova-ax.db");

console.log("===3===");
const runs = db.prepare(`
  SELECT v.id, v.task_id, v.status, v.passed_institutions, r.id AS receipt_id, v.created_at
  FROM verification_runs v
  LEFT JOIN verification_receipts r ON r.run_id = v.id
  WHERE v.company_id = 'org_ui-inspection' AND v.team_id = 'team_ui-e2e-verification'
  ORDER BY v.created_at DESC
  LIMIT 10
`).all();
for (const row of runs) {
  console.log(Object.values(row).map((v) => (v == null ? "" : String(v))).join("|"));
}

console.log("===4===");
const loops = db.prepare(`
  SELECT id, status, current_iteration, original_run_id, task_id
  FROM verification_loops
  WHERE company_id = 'org_ui-inspection' AND team_id = 'team_ui-e2e-verification'
`).all();
for (const row of loops) {
  console.log(Object.values(row).map((v) => (v == null ? "" : String(v))).join("|"));
}

db.close();
