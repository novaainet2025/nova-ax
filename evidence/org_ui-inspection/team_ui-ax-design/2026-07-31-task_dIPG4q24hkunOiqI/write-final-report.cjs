#!/usr/bin/env node
/**
 * Post-binding report writer. Re-reads final state from the two operational
 * databases — it does NOT copy the HTTP responses — so the report is an
 * independent observation of what actually landed.
 */
const { readFileSync, writeFileSync, readdirSync, statSync } = require("node:fs");
const { createHash } = require("node:crypto");
const { resolve } = require("node:path");
const Database = require("better-sqlite3");

const evidenceDir = __dirname;
const nco = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });
const ax = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });

const TASK_ID = "task_dIPG4q24hkunOiqI";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";

const verificationResponse = JSON.parse(
  readFileSync(resolve(evidenceDir, "verification-response.json"), "utf8")
);
const RUN_ID = verificationResponse.body.runId;
const RECEIPT_ID = verificationResponse.body.receiptId;

const run = ax.prepare("SELECT * FROM verification_runs WHERE id=?").get(RUN_ID);
const institutionResults = JSON.parse(run.results_json).map(r => ({
  institution: r.institution,
  name: r.name,
  passed: r.passed,
  failures: r.failures,
}));
const receipt = ax.prepare("SELECT * FROM verification_receipts WHERE id=?").get(RECEIPT_ID);
const consumption = ax
  .prepare("SELECT * FROM verification_receipt_consumptions WHERE receipt_id=?")
  .get(RECEIPT_ID);
const ncoTaskAfter = nco
  .prepare("SELECT id,status,completed_at,team_id,assigned_to FROM tasks WHERE id=?")
  .get(TASK_ID);
const openLoops = ax
  .prepare(
    "SELECT id,status FROM verification_loops WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')"
  )
  .all(COMPANY_ID, TEAM_ID);
const subjectLoops = ax.prepare("SELECT * FROM verification_loops WHERE task_id=?").all(TASK_ID);
const unresolved = ax
  .prepare(
    "SELECT COUNT(*) n FROM verification_remediations r JOIN verification_loops l ON l.id=r.loop_id WHERE l.company_id=? AND l.team_id=? AND r.status!='resolved'"
  )
  .get(COMPANY_ID, TEAM_ID);
const directives = ax
  .prepare(
    "SELECT id,type,status,created_at FROM verification_directives WHERE subject_task_id=? ORDER BY created_at DESC"
  )
  .all(TASK_ID);
const auditTrail = ax
  .prepare(
    "SELECT event_type,run_id,receipt_id,created_at FROM verification_audit WHERE task_id=? ORDER BY created_at"
  )
  .all(TASK_ID);

const sha256 = b => createHash("sha256").update(b).digest("hex");
const evidenceFiles = readdirSync(evidenceDir)
  .filter(n => n !== "final-audit-report.json")
  .sort()
  .map(name => {
    const path = resolve(evidenceDir, name);
    const bytes = readFileSync(path);
    return { name, byteSize: bytes.length, sha256: sha256(bytes), modifiedAt: statSync(path).mtime.toISOString() };
  });

const report = {
  schema: "nova-ax.team-verification-audit-report.v2",
  generatedAt: new Date().toISOString(),
  scope: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: run.actor_id },
  verificationRun: {
    id: run.id,
    task_id: run.task_id,
    company_id: run.company_id,
    team_id: run.team_id,
    actor_id: run.actor_id,
    status: run.status,
    passed_institutions: run.passed_institutions,
    evidence_digest: run.evidence_digest,
    created_at: run.created_at,
  },
  institutionResults,
  receipt,
  receiptConsumption: consumption,
  remediationLoops: { subjectLoops, openInScope: openLoops },
  openRemediationLoops: openLoops.length,
  unresolvedRemediationActions: unresolved.n,
  ncoTaskAfter,
  directives,
  auditTrail,
  databaseIntegrity: {
    nco: nco.prepare("PRAGMA integrity_check").get(),
    novaAx: ax.prepare("PRAGMA integrity_check").get(),
  },
  residualIssue: {
    id: "duplicate-completion-event-requeues-directive",
    observed:
      "15ms after completion_accepted, a duplicate completion event was re-evaluated against the already-consumed receipt, producing completion_rejected and a fresh completion_audit_queued event. This re-issues the same audit directive for the next subject task.",
    impactOnThisBinding:
      "none — tasks.status=completed and the receipt consumption row both persist; confirmed by direct DB read after the fact",
    status: "unfixed, code change not authorized in this audit",
    location: "src/core/verification-authority.ts queueCompletionAudit",
  },
  evidenceFiles,
};

writeFileSync(
  resolve(evidenceDir, "final-audit-report.json"),
  `${JSON.stringify(report, null, 2)}\n`
);
nco.close();
ax.close();
process.stdout.write(
  `${JSON.stringify(
    {
      runId: run.id,
      status: run.status,
      passedInstitutions: run.passed_institutions,
      receiptId: receipt.id,
      consumptionId: consumption?.id ?? null,
      ncoStatus: ncoTaskAfter.status,
      completedAt: ncoTaskAfter.completed_at,
      openRemediationLoops: openLoops.length,
      unresolvedRemediationActions: unresolved.n,
    },
    null,
    2
  )}\n`
);
