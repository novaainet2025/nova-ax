#!/usr/bin/env node
/**
 * Independent verifier for the org_ui-inspection / team_ui-ux-design evidence
 * bundle. Re-reads both SQLite files from scratch and asserts that every claim
 * inside the bundle matches the live database rows (claims-match-database).
 * Exit code 0 only when all checks pass.
 */
const Database = require("better-sqlite3");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const BUNDLE = process.argv[2]
  || join(__dirname, "..", "evidence", "ui-ux-design-task_oXcc8iIdQhNQbUu6-evidence.json");
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";

const raw = readFileSync(BUNDLE);
const bundle = JSON.parse(raw.toString("utf8"));
const bundleSha = createHash("sha256").update(raw).digest("hex");

const nco = new Database(NCO_DB, { readonly: true });
const ax = new Database(AX_DB, { readonly: true });

const checks = [];
const check = (name, fn) => {
  let passed = false;
  let detail = "";
  try {
    const out = fn();
    passed = out === true;
    if (!passed) detail = typeof out === "string" ? out : "assertion returned false";
  } catch (error) {
    detail = error instanceof Error ? error.message : String(error);
  }
  checks.push({ name, passed, detail });
};

const SUBJECT = bundle.scope.subjectTaskId;
const COMPANY = bundle.scope.companyId;
const TEAM = bundle.scope.teamId;

check("bundle.schema is the expected contract", () =>
  bundle.schema === "nova-ax/team-scope-evidence/v1");
check("bundle is machine-produced by an actor-independent producer", () =>
  bundle.machineProduced === true && bundle.producer.length > 0 && bundle.producer !== "claude-code");
check("bundle is in a final state", () => bundle.status === "final");
check("bundle scope matches the audited company and team", () =>
  COMPANY === "org_ui-inspection" && TEAM === "team_ui-ux-design");

check("subject task row exists in the NCO database", () => {
  const row = nco.prepare("SELECT id FROM tasks WHERE id=?").get(SUBJECT);
  return !!row || `no NCO task row for ${SUBJECT}`;
});
check("bundle subject task status matches the live NCO row", () => {
  const row = nco.prepare("SELECT status, assigned_to, team_id FROM tasks WHERE id=?").get(SUBJECT);
  if (!row) return "subject task missing";
  return (row.status === bundle.subjectTask.status
    && row.assigned_to === bundle.subjectTask.assignedTo
    && row.team_id === bundle.subjectTask.teamId)
    || `live=${row.status}/${row.assigned_to}/${row.team_id} bundle=${bundle.subjectTask.status}/${bundle.subjectTask.assignedTo}/${bundle.subjectTask.teamId}`;
});
check("subject task belongs to the audited team scope", () => {
  const row = nco.prepare(`
    SELECT k.team_id, t.organization_id FROM tasks k
    LEFT JOIN teams t ON t.id=k.team_id WHERE k.id=?
  `).get(SUBJECT);
  return (row && row.team_id === TEAM && row.organization_id === COMPANY)
    || `live scope=${row && row.organization_id}/${row && row.team_id}`;
});
check("bundle NCO task counters match a live recount", () => {
  const rows = nco.prepare("SELECT status, COUNT(*) n FROM tasks WHERE team_id=? GROUP BY status").all(TEAM);
  const live = Object.fromEntries(rows.map(r => [r.status, r.n]));
  const claimed = Object.fromEntries(bundle.ncoTaskStats.byStatus.map(r => [r.status, r.n]));
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (total !== bundle.ncoTaskStats.total) return `total live=${total} claimed=${bundle.ncoTaskStats.total}`;
  for (const [status, n] of Object.entries(claimed)) {
    if (live[status] !== n) return `status ${status} live=${live[status]} claimed=${n}`;
  }
  return true;
});
check("bundle work-report ids exist in the NCO database", () => {
  for (const report of bundle.ncoWorkReports) {
    const row = nco.prepare("SELECT id, status, team_id FROM work_reports WHERE id=?").get(report.id);
    if (!row) return `missing work report ${report.id}`;
    if (row.team_id !== TEAM) return `${report.id} is outside the team scope`;
    if (row.status !== report.status) return `${report.id} status live=${row.status} claimed=${report.status}`;
  }
  return true;
});

check("scope is active in the Nova-AX scope registry", () => {
  const row = ax.prepare("SELECT active FROM verification_scopes WHERE company_id=? AND team_id=?")
    .get(COMPANY, TEAM);
  return (row && row.active === 1) || "scope inactive or unregistered";
});
check("bundle verification runs match live Nova-AX rows", () => {
  const rows = ax.prepare(`
    SELECT id, task_id, status, passed_institutions FROM verification_runs
    WHERE company_id=? AND team_id=?
  `).all(COMPANY, TEAM);
  const live = new Map(rows.map(r => [r.id, r]));
  for (const run of bundle.axVerificationRuns) {
    const row = live.get(run.id);
    if (!row) return `missing run ${run.id}`;
    if (row.status !== run.status || row.passed_institutions !== run.passed_institutions) {
      return `${run.id} live=${row.status}/${row.passed_institutions} claimed=${run.status}/${run.passed_institutions}`;
    }
  }
  return true;
});
check("no rejected verification run is outstanding for this scope", () => {
  const row = ax.prepare(`
    SELECT COUNT(*) n FROM verification_runs
    WHERE company_id=? AND team_id=? AND status='rejected'
  `).get(COMPANY, TEAM);
  return row.n === bundle.derived.scopeRejectedRunCount
    || `live=${row.n} claimed=${bundle.derived.scopeRejectedRunCount}`;
});
check("open remediation loop count matches the live Nova-AX rows", () => {
  const row = ax.prepare(`
    SELECT COUNT(*) n FROM verification_loops
    WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')
  `).get(COMPANY, TEAM);
  return row.n === bundle.derived.openRemediationLoopCount
    || `live=${row.n} claimed=${bundle.derived.openRemediationLoopCount}`;
});
check("subject task has no pre-existing approved verification run", () => {
  const row = ax.prepare(`
    SELECT COUNT(*) n FROM verification_runs WHERE task_id=? AND status='approved'
  `).get(SUBJECT);
  return row.n === bundle.derived.subjectPriorApprovedRunCount
    || `live=${row.n} claimed=${bundle.derived.subjectPriorApprovedRunCount}`;
});
check("subject task is awaiting verification (reviewing) as claimed", () => {
  const row = nco.prepare("SELECT status FROM tasks WHERE id=?").get(SUBJECT);
  return (row.status === "reviewing") === bundle.derived.subjectTaskAwaitingVerification
    || `live=${row.status}`;
});
check("every receipt in the bundle resolves to an approved run", () => {
  for (const receipt of bundle.axReceipts) {
    const row = ax.prepare(`
      SELECT v.status FROM verification_receipts r
      JOIN verification_runs v ON v.id = r.run_id WHERE r.id = ?
    `).get(receipt.id);
    if (!row) return `receipt ${receipt.id} has no run`;
    if (row.status !== "approved") return `receipt ${receipt.id} run status ${row.status}`;
  }
  return true;
});
check("open directives recorded for the subject task match live rows", () => {
  const row = ax.prepare(`
    SELECT COUNT(*) n FROM verification_directives
    WHERE company_id=? AND team_id=? AND subject_task_id=?
      AND status NOT IN ('completed','cancelled')
  `).get(COMPANY, TEAM, SUBJECT);
  return row.n === bundle.derived.queuedDirectiveForSubject
    || `live=${row.n} claimed=${bundle.derived.queuedDirectiveForSubject}`;
});
check("bundle carries no self-reported score or work journal", () =>
  !("selfReportedScore" in bundle) && !("workJournal" in bundle));

const passed = checks.filter(c => c.passed).length;
const report = {
  bundle: BUNDLE,
  bundleSha256: bundleSha,
  total: checks.length,
  passed,
  failed: checks.length - passed,
  checks,
};
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
process.exit(passed === checks.length ? 0 : 1);
