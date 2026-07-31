import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";

const dbPath = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const trendsPath = "/Users/nova-ai/project/nova-sns/data/trends_2026-07-30.json";

const bytes = readFileSync(trendsPath);
const hash = createHash("sha256").update(bytes).digest("hex");
console.log(`${hash}  ${trendsPath}`);
console.log(`${bytes.length} ${trendsPath}`);

const db = new Database(dbPath, { readonly: true });
const runs = db.prepare(
  "SELECT run_id, task_id, company_id, team_id, status, passed_institutions, receipt_id, created_at FROM verification_runs WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 20"
).all() as any[];
for (const row of runs) {
  console.log([
    row.run_id, row.task_id, row.company_id, row.team_id, row.status,
    row.passed_institutions, row.receipt_id ?? "", row.created_at,
  ].join("|"));
}
const loops = db.prepare(
  "SELECT loop_id, task_id, company_id, team_id, status, current_iteration, max_iterations FROM verification_loops WHERE company_id='org_sns-blog' ORDER BY created_at DESC LIMIT 10"
).all() as any[];
for (const row of loops) {
  console.log([
    row.loop_id, row.task_id, row.company_id, row.team_id, row.status,
    row.current_iteration, row.max_iterations,
  ].join("|"));
}
db.close();
