#!/usr/bin/env node
// Machine collector for team_gov-government-treasury audit evidence.
// Reads only durable Nova-AX state (SQLite rows + NCO HTTP) and emits a final JSON artifact.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../..");
const dbPath = join(projectRoot, "db/nova-ax.db");
const outputPath = process.argv[2] || join(evidenceDir, "audit-artifact.json");

const COMPANY_ID = "org_nco-government";
const TEAM_ID = "team_gov-government-treasury";
const SUBJECT_TASK_ID = "task_M0FWfvo3IfcIOOy3";

const Database = require("better-sqlite3");
const db = new Database(dbPath, { readonly: true });

const all = (sql, ...params) => db.prepare(sql).all(...params);
const one = (sql, ...params) => db.prepare(sql).get(...params);

const scope = one(
  "SELECT company_id, team_id, team_name, active, source, last_seen_at FROM verification_scopes WHERE company_id=? AND team_id=?",
  COMPANY_ID,
  TEAM_ID
);

const runs = all(
  "SELECT id, task_id, actor_id, status, passed_institutions, evidence_digest, created_at FROM verification_runs WHERE company_id=? AND team_id=? ORDER BY created_at",
  COMPANY_ID,
  TEAM_ID
);

const loops = all(
  "SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations, original_run_id, latest_run_id, created_at, updated_at FROM verification_loops WHERE company_id=? AND team_id=? ORDER BY created_at",
  COMPANY_ID,
  TEAM_ID
);

const actions = all(
  "SELECT id, loop_id, iteration, institution, status, priority FROM verification_remediations WHERE owner_company_id=? AND owner_team_id=? ORDER BY created_at",
  COMPANY_ID,
  TEAM_ID
);

const attempts = all(
  `SELECT a.id, a.loop_id, a.iteration, a.actor_id, a.run_id, a.decision, a.created_at
   FROM verification_loop_attempts a
   JOIN verification_loops l ON l.id = a.loop_id
   WHERE l.company_id=? AND l.team_id=? ORDER BY a.created_at`,
  COMPANY_ID,
  TEAM_ID
);

const receipts = all(
  `SELECT r.id, r.run_id, r.task_id, r.actor_id, r.issued_at,
     (SELECT COUNT(*) FROM verification_receipt_consumptions c WHERE c.receipt_id = r.id) AS consumptions
   FROM verification_receipts r WHERE r.company_id=? AND r.team_id=? ORDER BY r.issued_at`,
  COMPANY_ID,
  TEAM_ID
);

const directives = all(
  "SELECT id, subject_task_id, type, status, attempt_count, last_error FROM verification_directives WHERE company_id=? AND team_id=? ORDER BY id",
  COMPANY_ID,
  TEAM_ID
);

const openLoops = loops.filter(loop => loop.status !== "completed" && loop.status !== "exhausted");
const unresolvedActions = actions.filter(action => action.status !== "resolved");
const priorRunsForSubject = runs.filter(run => run.task_id === SUBJECT_TASK_ID);

let ncoTask = null;
try {
  const response = await fetch(`http://localhost:6200/api/tasks/${SUBJECT_TASK_ID}`);
  const body = await response.json();
  const task = body?.task || {};
  ncoTask = {
    id: task.id,
    status: task.status,
    assignedTo: task.assigned_to,
    teamId: task.team_id,
    httpStatus: response.status,
    updatedAt: task.updated_at
  };
} catch (error) {
  ncoTask = { error: error instanceof Error ? error.message : String(error) };
}

const artifact = {
  schemaVersion: "1.0",
  producer: "treasury-scope-state-collector",
  machineProduced: true,
  documentStatus: "final",
  observedAt: new Date().toISOString(),
  subject: {
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    auditTaskId: SUBJECT_TASK_ID,
    sourceOfTruth: dbPath
  },
  scopeRegistration: scope || null,
  totals: {
    verificationRuns: runs.length,
    approvedRuns: runs.filter(run => run.status === "approved").length,
    rejectedRuns: runs.filter(run => run.status === "rejected").length,
    remediationLoops: loops.length,
    completedRemediationLoops: loops.filter(loop => loop.status === "completed").length,
    openRemediationLoops: openLoops.length,
    remediationActions: actions.length,
    resolvedRemediationActions: actions.filter(action => action.status === "resolved").length,
    unresolvedRemediationActions: unresolvedActions.length,
    loopAttempts: attempts.length,
    approvedLoopAttempts: attempts.filter(attempt => attempt.decision === "approved").length,
    issuedReceipts: receipts.length,
    consumedReceipts: receipts.filter(receipt => receipt.consumptions > 0).length,
    priorVerificationRunsForAuditTask: priorRunsForSubject.length
  },
  verificationRuns: runs,
  remediationLoops: loops,
  remediationActions: actions,
  loopAttempts: attempts,
  receipts,
  directives,
  ncoAuditTask: ncoTask,
  findings: {
    scopeActive: Boolean(scope && scope.active === 1),
    allRemediationLoopsClosed: openLoops.length === 0,
    allRemediationActionsResolved: unresolvedActions.length === 0,
    everyLoopAttemptApproved: attempts.length > 0 && attempts.every(attempt => attempt.decision === "approved"),
    auditTaskLacksVerificationRun: priorRunsForSubject.length === 0
  }
};

const serialized = `${JSON.stringify(artifact, null, 2)}\n`;
writeFileSync(outputPath, serialized);
process.stdout.write(JSON.stringify(artifact.totals));
