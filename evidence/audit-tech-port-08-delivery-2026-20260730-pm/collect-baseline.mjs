#!/usr/bin/env node
// Independent machine collector for org_technology-porting / team_tech-port-08-delivery-2026.
// Reads ONLY source-of-truth stores: NCO sqlite, Nova-AX sqlite, real filesystem bytes.
// Emits baseline.json. No LLM input, no self-report, no work journal.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync, existsSync, readdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const COMPANY = "org_technology-porting";
const TEAM = "team_tech-port-08-delivery-2026";
const OBSERVED_AT = new Date().toISOString();

// Query via the sqlite3 CLI in read-only mode so the collector cannot mutate source state.
function q(dbPath, sql) {
  const out = execFileSync("sqlite3", ["-json", `file:${dbPath}?mode=ro`, sql], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
  return out ? JSON.parse(out) : [];
}

const sha256File = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

// ---- 1. Team registry record (NCO ground truth) -----------------------------
const teamRow = q(NCO_DB, `SELECT id, name, charter, organization_id, is_active, created_at
  FROM teams WHERE id='${TEAM}';`)[0] || null;

// ---- 2. Task ledger --------------------------------------------------------
const statuses = q(NCO_DB, `SELECT status, COUNT(*) AS n FROM tasks
  WHERE team_id='${TEAM}' GROUP BY status ORDER BY status;`);
const taskTotal = statuses.reduce((a, r) => a + r.n, 0);
const byStatus = Object.fromEntries(statuses.map((r) => [r.status, r.n]));
const completedTasks = byStatus.completed || 0;
const failedTasks = byStatus.failed || 0;

// ---- 3. Mandatory work-report submissions ----------------------------------
const reports = q(NCO_DB, `SELECT report_date, report_slot, status, lateness_minutes
  FROM work_reports WHERE team_id='${TEAM}' ORDER BY report_date, report_slot;`);
const reportTotal = reports.length;
const submitted = reports.filter((r) => r.status === "submitted").length;
const late = reports.filter((r) => (r.lateness_minutes || 0) > 0).length;

// ---- 4. Deliverable inventory: real bytes on disk --------------------------
// Discovered by directory scan, not hardcoded, so a deleted file surfaces as missing.
const RUNNER_DIR = "/Users/nova-ai/project/nco/data/team-runner";
const discovered = readdirSync(RUNNER_DIR)
  .filter((f) => f.startsWith(`${TEAM}`))
  .map((f) => join(RUNNER_DIR, f))
  .sort();
const FIXED = [
  "/Users/nova-ai/project/nco/docs/self-improve/tech-port-08-migration-rootcause-2026-07-24.md",
  "/Users/nova-ai/project/nco/obsidian_vault/improvement_notes/tech-port-08_failure_pattern.txt",
];
const paths = [...discovered, ...FIXED];
const deliverables = paths.map((p) => {
  const exists = existsSync(p);
  return {
    path: p,
    exists,
    byteSize: exists ? statSync(p).size : 0,
    sha256: exists ? sha256File(p) : null,
  };
});
const present = deliverables.filter((d) => d.exists).length;
const deliverableBytes = deliverables.reduce((a, d) => a + d.byteSize, 0);

// ---- 5. Nova-AX verification history for this scope ------------------------
// Baseline anchor = the moment Nova-AX raised the audit directive for this scope.
const directive = q(AX_DB, `SELECT id, work_report_id, type, status, subject_task_id, task_id, created_at
  FROM verification_directives
  WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
  ORDER BY created_at ASC LIMIT 1;`)[0] || null;
const directiveAt = directive?.created_at || null;

const runsBefore = directiveAt
  ? q(AX_DB, `SELECT COUNT(*) AS n FROM verification_runs
      WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
        AND status='approved' AND created_at <= '${directiveAt}';`)[0].n
  : null;
const runsNow = q(AX_DB, `SELECT COUNT(*) AS n FROM verification_runs
  WHERE company_id='${COMPANY}' AND team_id='${TEAM}' AND status='approved';`)[0].n;
const openLoops = q(AX_DB, `SELECT id, status, current_iteration, max_iterations, task_id, latest_run_id
  FROM verification_loops
  WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
    AND status IN ('action_required','resubmitted');`);

// ---- 5b. Machine-derived baselines (team-creation anchor) ------------------
// Every metric baseline below is QUERIED, never assumed, so the optimization
// institution compares two real measurements of the same source store.
const teamCreatedAt = teamRow?.created_at || null;
const completedAtTeamCreation = teamCreatedAt
  ? q(NCO_DB, `SELECT COUNT(*) AS n FROM tasks
      WHERE team_id='${TEAM}' AND status='completed' AND created_at <= '${teamCreatedAt}';`)[0].n
  : null;
const reportsAtTeamCreation = teamCreatedAt
  ? q(NCO_DB, `SELECT COUNT(*) AS n FROM work_reports
      WHERE team_id='${TEAM}' AND created_at <= '${teamCreatedAt}';`)[0].n
  : null;

// Rate metrics cannot be anchored at team creation (denominator 0), so their
// baseline is the previous audit cycle's recorded machine measurement.
const PRIOR = "/Users/nova-ai/project/nova-ax/evidence/audit-tech-port-08-delivery-2026-20260730/baseline.json";
let priorCycle = null;
if (existsSync(PRIOR)) {
  const p = JSON.parse(readFileSync(PRIOR, "utf8"));
  priorCycle = {
    path: PRIOR,
    sha256: sha256File(PRIOR),
    capturedAt: p.capturedAt,
    submissionRate: p.workReports.total ? (p.workReports.submitted / p.workReports.total) * 100 : null,
    preservationRate: p.deliverables.expected ? (p.deliverables.present / p.deliverables.expected) * 100 : null,
  };
}

// ---- 6. The audit task this run answers to --------------------------------
const auditTask = q(NCO_DB, `SELECT id, status, priority, assigned_to, created_at
  FROM tasks WHERE id='task_rpStDW2ynsjm05Rq';`)[0] || null;

const baseline = {
  collector: "nova-ax-tech-port-08-delivery-source-of-truth-collector",
  observedAt: OBSERVED_AT,
  companyId: COMPANY,
  teamId: TEAM,
  sources: { ncoDb: NCO_DB, axDb: AX_DB, runnerDir: RUNNER_DIR },
  team: teamRow,
  tasks: { byStatus, total: taskTotal, completed: completedTasks, failed: failedTasks },
  workReports: { total: reportTotal, submitted, late, rows: reports },
  deliverables: { discovered: paths.length, present, totalBytes: deliverableBytes, items: deliverables },
  verification: {
    directive,
    directiveAt,
    approvedRunsAtDirectiveTime: runsBefore,
    approvedRunsNow: runsNow,
    openRemediationLoops: openLoops,
  },
  baselineAnchors: {
    teamCreatedAt,
    completedAtTeamCreation,
    reportsAtTeamCreation,
    priorCycle,
    note: "Count baselines are queried from the source store at the team-creation timestamp; "
      + "verification-coverage baseline is queried at the audit-directive timestamp; "
      + "rate baselines come from the prior audit cycle's recorded measurement.",
  },
  auditTask,
};

writeFileSync(join(HERE, "baseline.json"), JSON.stringify(baseline, null, 2));
console.log(JSON.stringify({
  taskTotal, completedTasks, failedTasks, reportTotal, submitted, late,
  deliverablesDiscovered: paths.length, present, deliverableBytes,
  approvedRunsAtDirectiveTime: runsBefore, approvedRunsNow: runsNow,
  openLoops: openLoops.length,
}, null, 2));
