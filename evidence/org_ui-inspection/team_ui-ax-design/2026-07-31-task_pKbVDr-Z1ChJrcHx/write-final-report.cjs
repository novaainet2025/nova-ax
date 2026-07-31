#!/usr/bin/env node
/**
 * Write final audit report from on-disk evidence + live SQLite/HTTP re-reads.
 */
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync, readdirSync, statSync } = require("node:fs");
const { resolve, dirname } = require("node:path");
const Database = require("better-sqlite3");

const evidenceDir = dirname(__filename);
const axDb = new Database(resolve(evidenceDir, "../../../../db/nova-ax.db"), { readonly: true });
const ncoDb = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });
const sha = b => createHash("sha256").update(b).digest("hex");

const verification = JSON.parse(readFileSync(resolve(evidenceDir, "verification-response.json"), "utf8"));
const activity = JSON.parse(readFileSync(resolve(evidenceDir, "ax-activity-consumption.json"), "utf8"));
const ncoBinding = JSON.parse(readFileSync(resolve(evidenceDir, "nco-binding-response.json"), "utf8"));
const postcondition = JSON.parse(readFileSync(resolve(evidenceDir, "postcondition.json"), "utf8"));
const submission = JSON.parse(readFileSync(resolve(evidenceDir, "submission.json"), "utf8"));

const RUN_ID = verification.body.runId;
const RECEIPT_ID = verification.body.receiptId;
const SUBJECT = "task_9ICApsTF7zYQYKnc";
const AUDIT = "task_pKbVDr-Z1ChJrcHx";
const DIRECTIVE = "vdir_f7df008f-ae1b-4548-a047-0eb652cbea0f";

const run = axDb.prepare("SELECT * FROM verification_runs WHERE id=?").get(RUN_ID);
const receipt = axDb.prepare("SELECT * FROM verification_receipts WHERE id=?").get(RECEIPT_ID);
const consumption = axDb.prepare("SELECT * FROM verification_receipt_consumptions WHERE receipt_id=?").get(RECEIPT_ID);
const directive = axDb.prepare("SELECT * FROM verification_directives WHERE id=?").get(DIRECTIVE);
const openLoops = axDb.prepare(`
  SELECT id, task_id, status FROM verification_loops
  WHERE company_id='org_ui-inspection' AND team_id='team_ui-ax-design'
    AND status IN ('action_required','resubmitted')
`).all();
const ncoSubject = ncoDb.prepare(`
  SELECT id, status, completed_at, metadata_json FROM tasks WHERE id=?
`).get(SUBJECT);
const meta = JSON.parse(ncoSubject.metadata_json || "{}");
const results = JSON.parse(run.results_json);

const bundleFiles = readdirSync(evidenceDir).filter(n => !n.startsWith(".")).sort().map(name => {
  const p = resolve(evidenceDir, name);
  const st = statSync(p);
  if (!st.isFile()) return null;
  const bytes = readFileSync(p);
  return { name, byteSize: bytes.length, sha256: sha(bytes), modifiedAt: st.mtime.toISOString() };
}).filter(Boolean);

const gate = {
  newRunApprovedSixOfSix: run.status === "approved" && Number(run.passed_institutions) === 6,
  everyInstitutionPassedWithNoFailures: results.every(r => r.passed === true && (!r.failures || r.failures.length === 0)),
  runScopeMatches:
    run.task_id === SUBJECT
    && run.company_id === "org_ui-inspection"
    && run.team_id === "team_ui-ax-design"
    && run.actor_id === "cursor-agent",
  receiptIssuedAndChained: !!receipt && receipt.run_id === RUN_ID,
  receiptConsumed: !!consumption && consumption.receipt_id === RECEIPT_ID,
  consumptionBindsThisTask:
    typeof consumption?.event_id === "string" && consumption.event_id.includes(SUBJECT),
  auditDirectiveCompleted: directive?.status === "completed",
  noOpenRemediationLoopsInScope: openLoops.length === 0,
  ncoSubjectRemainsCompletedApproved:
    ncoSubject.status === "completed"
    && meta.verificationStatus === "approved"
    && typeof meta.verificationReceiptId === "string",
  activityHttpAccepted: activity.response.statusCode === 200,
  ncoVerificationPostObserved: ncoBinding.statusCode === 409
    && ncoBinding.body?.error === "task_not_waiting_for_verification",
};

const report = {
  schema: "nova-ax.axdesign-final-reaudit-report.v1",
  generatedAt: new Date().toISOString(),
  subject: {
    taskId: SUBJECT,
    auditTaskId: AUDIT,
    companyId: "org_ui-inspection",
    teamId: "team_ui-ax-design",
    actorId: "cursor-agent",
    directiveId: DIRECTIVE,
  },
  verificationRun: {
    id: run.id,
    status: run.status,
    passedInstitutions: Number(run.passed_institutions),
    actorId: run.actor_id,
    evidenceDigest: run.evidence_digest,
    createdAt: run.created_at,
  },
  institutionResults: results.map(r => ({
    institution: r.institution,
    name: r.name,
    passed: r.passed === true,
    failures: r.failures || [],
    evidenceRefs: r.evidenceRefs || [],
  })),
  receipt,
  receiptConsumption: consumption,
  auditDirective: {
    id: directive.id,
    type: directive.type,
    status: directive.status,
    subject_task_id: directive.subject_task_id,
    task_id: directive.task_id,
    updated_at: directive.updated_at,
  },
  ncoSubject: {
    taskId: ncoSubject.id,
    status: ncoSubject.status,
    completedAt: ncoSubject.completed_at,
    verificationStatus: meta.verificationStatus,
    verificationReceiptId: meta.verificationReceiptId,
    note: "Subject was already NCO-completed before this re-audit; NCO POST /verification returned 409 task_not_waiting_for_verification. New receipt was consumed via Nova-AX /api/activity, which closed the re-queued audit_required directive.",
  },
  ncoBindingAttempt: ncoBinding,
  activityConsumption: activity.response,
  remediation: {
    openLoopsInScope: openLoops.length,
    openLoopIds: openLoops.map(l => l.id),
  },
  submissionArtifact: {
    path: resolve(evidenceDir, "audit-deliverable.json"),
    expectedSha256: submission.artifact.expectedSha256,
  },
  bundleFiles,
  gate,
  gatePassed: Object.values(gate).every(Boolean),
  gatePassedCount: Object.values(gate).filter(Boolean).length,
  gateTotal: Object.keys(gate).length,
};

writeFileSync(resolve(evidenceDir, "final-audit-report.json"), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({
  gatePassed: report.gatePassed,
  gatePassedCount: report.gatePassedCount,
  gateTotal: report.gateTotal,
  runId: RUN_ID,
  receiptId: RECEIPT_ID,
  directiveStatus: directive.status,
  openLoops: openLoops.length,
}, null, 2)}\n`);

axDb.close();
ncoDb.close();
process.exit(report.gatePassed ? 0 : 2);
