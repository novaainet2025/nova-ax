#!/usr/bin/env node
import { execSync } from "node:child_process";

const dbPath = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const companyId = "org_ui-inspection";
const teamId = "team_ui-audit-approval";

const runsQuery = `SELECT v.id, v.task_id, v.status, v.passed_institutions, r.id AS receipt_id, v.created_at FROM verification_runs v LEFT JOIN verification_receipts r ON r.run_id=v.id WHERE v.company_id='${companyId}' AND v.team_id='${teamId}' ORDER BY v.created_at DESC LIMIT 10;`;
const loopsQuery = `SELECT id, status, current_iteration, original_run_id, latest_run_id FROM verification_loops WHERE company_id='${companyId}' AND team_id='${teamId}';`;

try {
  console.log("=== RUNS ===");
  console.log(execSync(`sqlite3 ${dbPath} "${runsQuery}"`, { encoding: "utf8" }));
} catch (error) {
  console.log("=== RUNS ERROR ===");
  console.log(error.stdout || "");
  console.log(error.stderr || "");
  console.log(error.message);
}

try {
  console.log("=== LOOPS ===");
  console.log(execSync(`sqlite3 ${dbPath} "${loopsQuery}"`, { encoding: "utf8" }));
} catch (error) {
  console.log("=== LOOPS ERROR ===");
  console.log(error.stdout || "");
  console.log(error.stderr || "");
  console.log(error.message);
}
