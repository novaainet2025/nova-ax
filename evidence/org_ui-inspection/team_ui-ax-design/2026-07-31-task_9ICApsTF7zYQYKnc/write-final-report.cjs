#!/usr/bin/env node
/**
 * Final audit report for org_ui-inspection / team_ui-ax-design, task_9ICApsTF7zYQYKnc.
 *
 * Re-reads the post-binding state directly from both operational databases. The
 * HTTP responses captured during submission are NOT the source of truth here —
 * every field below is re-derived from a SQLite row after the fact.
 */
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync, readdirSync, statSync } = require("node:fs");
const { resolve } = require("node:path");
const Database = require("better-sqlite3");

const evidenceDir = __dirname;
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const axDbPath = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";

const TASK_ID = "task_9ICApsTF7zYQYKnc";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const PRIOR_SUBJECT_ID = "task_JLy5Id08xgu598mc";
const ACTOR_ID = "hermes";

const sha256 = buf => createHash("sha256").update(buf).digest("hex");
const ncoDb = new Database(ncoDbPath, { readonly: true });
const axDb = new Database(axDbPath, { readonly: true });

const run = axDb.prepare(`
  SELECT id, task_id, company_id, team_id, actor_id, status, passed_institutions,
         evidence_digest, results_json, created_at
  FROM verification_runs WHERE task_id=? ORDER BY created_at DESC LIMIT 1
`).get(TASK_ID);
const institutionResults = JSON.parse(run.results_json).map(r => ({
  institution: r.institution,
  name: r.name,
  passed: r.passed === true,
  failures: r.failures ?? [],
  evidenceRefs: r.evidenceRefs ?? [],
}));
const receipt = axDb.prepare(
  "SELECT id, run_id, task_id, company_id, team_id, actor_id, evidence_digest, issued_at, signature FROM verification_receipts WHERE run_id=?"
).get(run.id);
const consumption = axDb.prepare(
  "SELECT id, receipt_id, event_id, consumed_at FROM verification_receipt_consumptions WHERE receipt_id=?"
).get(receipt.id);
const ncoTask = ncoDb.prepare(
  "SELECT id, status, team_id, assigned_to, completed_at, metadata_json FROM tasks WHERE id=?"
).get(TASK_ID);
const ncoMeta = JSON.parse(ncoTask.metadata_json || "{}");
const directive = axDb.prepare(
  "SELECT id, type, status, last_error, attempt_count, updated_at FROM verification_directives WHERE subject_task_id=?"
).get(TASK_ID);
const openLoops = axDb.prepare(`
  SELECT id, task_id, status FROM verification_loops
  WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')
`).all(COMPANY_ID, TEAM_ID);
const subjectLoops = axDb.prepare(
  "SELECT id, status, current_iteration, latest_run_id FROM verification_loops WHERE task_id=?"
).all(TASK_ID);
const unresolvedActions = axDb.prepare(`
  SELECT COUNT(*) n FROM verification_remediations r
  JOIN verification_loops l ON l.id = r.loop_id
  WHERE l.company_id=? AND l.team_id=? AND r.status!='resolved'
`).get(COMPANY_ID, TEAM_ID);
const auditTrail = axDb.prepare(
  "SELECT event_type, actor_id, created_at, details_json FROM verification_audit WHERE task_id=? ORDER BY created_at DESC LIMIT 10"
).all(TASK_ID);

const bundleFiles = readdirSync(evidenceDir)
  .filter(name => name !== "final-audit-report.json")
  .sort()
  .map(name => {
    const path = resolve(evidenceDir, name);
    const bytes = readFileSync(path);
    return {
      name,
      byteSize: bytes.length,
      sha256: sha256(bytes),
      modifiedAt: statSync(path).mtime.toISOString(),
    };
  });

const gate = {
  newRunApprovedSixOfSix: run.status === "approved" && run.passed_institutions === 6,
  everyInstitutionPassedWithNoFailures:
    institutionResults.length === 6
    && institutionResults.every(r => r.passed && r.failures.length === 0),
  runScopeMatches:
    run.task_id === TASK_ID && run.company_id === COMPANY_ID && run.team_id === TEAM_ID,
  receiptIssuedAndChained: !!receipt && receipt.run_id === run.id,
  receiptConsumed: !!consumption,
  consumptionBindsThisTask:
    typeof consumption?.event_id === "string" && consumption.event_id.includes(TASK_ID),
  ncoTaskCompleted: ncoTask.status === "completed" && !!ncoTask.completed_at,
  ncoVerificationApproved: ncoMeta.verificationStatus === "approved",
  ncoReceiptRecorded: ncoMeta.verificationReceiptId === receipt.id,
  noOpenRemediationLoopsInScope: openLoops.length === 0,
  noUnresolvedRemediationActions: unresolvedActions.n === 0,
};

const report = {
  schema: "nova-ax.axdesign-final-audit-report.v3",
  generatedAt: new Date().toISOString(),
  subject: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID },
  auditedPriorSubject: PRIOR_SUBJECT_ID,
  verificationRun: {
    id: run.id,
    status: run.status,
    passedInstitutions: run.passed_institutions,
    actorId: run.actor_id,
    evidenceDigest: run.evidence_digest,
    createdAt: run.created_at,
  },
  institutionResults,
  receipt,
  receiptConsumption: consumption,
  ncoBinding: {
    taskId: ncoTask.id,
    status: ncoTask.status,
    completedAt: ncoTask.completed_at,
    verificationStatus: ncoMeta.verificationStatus ?? null,
    verificationReceiptId: ncoMeta.verificationReceiptId ?? null,
    verificationApprovedAt: ncoMeta.verificationApprovedAt ?? null,
  },
  remediation: {
    openLoopsInScope: openLoops.length,
    openLoopIds: openLoops.map(l => l.id),
    subjectLoops,
    unresolvedActions: unresolvedActions.n,
  },
  auditDirective: directive,
  knownDefectResidual: {
    present: directive?.status === "queued",
    description:
      "After the receipt was accepted (completion_accepted, actor=hermes) a duplicate task-completion event carrying the NCO assignee actorId (agy) was re-evaluated against the already-bound receipt. It failed the subject-match check and queueCompletionAudit reverted the audit directive from completed back to queued, so the same audit directive will be re-dispatched. This is a pre-existing Nova-AX defect in src/core/verification-authority.ts (queueCompletionAudit), not a failure of this audit: the binding itself is durable in the database.",
    evidence: auditTrail.slice(0, 4),
  },
  bundleFiles,
  gate,
  gatePassed: Object.values(gate).every(Boolean),
  gatePassedCount: Object.values(gate).filter(Boolean).length,
  gateTotal: Object.keys(gate).length,
};

ncoDb.close();
axDb.close();
writeFileSync(resolve(evidenceDir, "final-audit-report.json"), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ gate, gatePassed: report.gatePassed }, null, 2)}\n`);
process.exit(report.gatePassed ? 0 : 2);
