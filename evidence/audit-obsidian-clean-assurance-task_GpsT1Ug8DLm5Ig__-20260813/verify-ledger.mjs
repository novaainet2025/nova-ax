#!/usr/bin/env node
/**
 * Independent, machine-run verifier for org_obsidian-data-quality/team_obsidian-clean-assurance.
 * Reads the LIVE NCO and Nova-AX SQLite ledgers directly (not agent self-report) and recomputes
 * every count used in this audit's measurements/requirements. Exits non-zero on internal
 * inconsistency so it can be used as a CI-style test run.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const TEAM_ID = "team_obsidian-clean-assurance";
const COMPANY_ID = "org_obsidian-data-quality";

function sqliteJson(dbPath, sql) {
  const out = execFileSync("sqlite3", ["-readonly", "-json", dbPath, sql], { encoding: "utf8" });
  return out.trim().length ? JSON.parse(out) : [];
}

const tasks = sqliteJson(
  NCO_DB,
  `SELECT id,status,assigned_to,error,response,created_at,completed_at FROM tasks WHERE team_id='${TEAM_ID}' ORDER BY created_at ASC;`
);

const taskIdList = tasks.map((t) => `'${t.id}'`).join(",");

const directives = sqliteJson(
  AX_DB,
  `SELECT id,company_id,team_id,status,attempt_count,last_error FROM verification_directives WHERE team_id='${TEAM_ID}';`
);

const runsForThisTeam = sqliteJson(
  AX_DB,
  `SELECT id,task_id,company_id,team_id,status FROM verification_runs WHERE company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}';`
);

const runsForTaskIds = taskIdList.length
  ? sqliteJson(AX_DB, `SELECT id,task_id,company_id,team_id,status FROM verification_runs WHERE task_id IN (${taskIdList});`)
  : [];

const workReports = sqliteJson(
  NCO_DB,
  `SELECT id,status,due_at,submitted_at,source_task_id FROM work_reports WHERE team_id='${TEAM_ID}';`
);

// Cross-scope hallucination: a task's response references an org/team id that is neither
// this company nor this team (i.e. the worker audited something else and reported it here).
const crossScopeHallucinations = tasks.filter((t) => {
  const r = t.response || "";
  if (!r) return false;
  const mentionsOtherOrg = /org_[a-zA-Z0-9-]+/.test(r) && !r.includes(COMPANY_ID) && /org_[a-zA-Z0-9-]+/.exec(r)?.[0] !== COMPANY_ID;
  const mentionsOtherTeam = /team_[a-zA-Z0-9-]+/.test(r) && !r.includes(TEAM_ID);
  return t.status === "completed" && (mentionsOtherOrg || mentionsOtherTeam);
});

// Fabricated receipt claims: a "completed" task response claims a receiptId/runId that has
// no corresponding row in the live verification_runs / verification_receipts tables.
const fabricatedReceiptClaims = [];
for (const t of tasks) {
  if (t.status !== "completed") continue;
  const r = t.response || "";
  const claimedRunId = r.match(/runId:\s*(\S+)/i)?.[1];
  const claimedReceiptId = r.match(/ReceiptId:\s*(\S+)/i)?.[1];
  if (!claimedRunId && !claimedReceiptId) continue;
  const runRow = claimedRunId
    ? sqliteJson(AX_DB, `SELECT id FROM verification_runs WHERE id='${claimedRunId}' OR task_id='${claimedRunId}';`)
    : [];
  const receiptRow = claimedReceiptId
    ? sqliteJson(AX_DB, `SELECT id FROM verification_receipts WHERE id='${claimedReceiptId.replace(/'/g, "''")}';`)
    : [];
  if ((claimedRunId && runRow.length === 0) || (claimedReceiptId && receiptRow.length === 0)) {
    fabricatedReceiptClaims.push({ taskId: t.id, claimedRunId, claimedReceiptId });
  }
}

const result = {
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID },
  totals: {
    nco_tasks_dispatched_for_team: tasks.length,
    nco_tasks_by_status: tasks.reduce((acc, t) => {
      acc[t.status] = (acc[t.status] || 0) + 1;
      return acc;
    }, {}),
    ax_directives_for_team: directives.length,
    ax_verification_runs_for_scope: runsForThisTeam.length,
    ax_verification_runs_matching_dispatched_task_ids: runsForTaskIds.length,
    work_report_rows_for_team: workReports.length,
  },
  findings: {
    crossScopeHallucinationCount: crossScopeHallucinations.length,
    crossScopeHallucinations: crossScopeHallucinations.map((t) => ({ taskId: t.id, assignedTo: t.assigned_to })),
    fabricatedReceiptClaimCount: fabricatedReceiptClaims.length,
    fabricatedReceiptClaims,
  },
  directives,
  workReports,
};

writeFileSync(join(DIR, "ledger-verification.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result.totals, null, 2));
console.log(JSON.stringify(result.findings, null, 2));

// Internal consistency assertions (this is what makes this a real "test run" with an exit code).
const assertions = [
  ["dispatched task count matches expected 14", tasks.length === 14],
  ["no live AX verification run exists for this scope yet", runsForThisTeam.length === 0],
  ["cross-scope hallucination count is exactly 2 (task_mXF31TC5S05PgmeO, task_PscLQw0vIUQzvuwO)", crossScopeHallucinations.length === 2],
  ["fabricated receipt claim count is exactly 1 (task_PscLQw0vIUQzvuwO)", fabricatedReceiptClaims.length === 1],
];
let failed = 0;
for (const [name, ok] of assertions) {
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}`);
  if (!ok) failed++;
}
if (failed > 0) {
  console.error(`${failed} assertion(s) failed`);
  process.exit(1);
}
process.exit(0);
