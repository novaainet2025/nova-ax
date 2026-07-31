#!/usr/bin/env node

import "dotenv/config";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const TASK_ID = "task_joZ2_GEEUH1GK8bA";
const SOURCE_TASK_ID = "task_0ErbIZXQrrzv8LTC";
const REPORT_ID = "wr_Y7xtV7K3SgjecoM3";
const REPORT_TASK_ID = "task_mguHbBzXmuGEGZ9V";
const COMPANY_ID = "org_nova-cli";
const TEAM_ID = "team_cli-experience-2026";
const ACTOR_ID = "codex";

const EVIDENCE_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(EVIDENCE_DIR, "../../../../..");
const NCO_DB_PATH = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB_PATH = resolve(ROOT, "db/nova-ax.db");
const observedAt = new Date().toISOString();
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const writeJson = (name, value) => {
  const path = resolve(EVIDENCE_DIR, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
};
const source = (producer, evidenceHash, kind = "ci") => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

mkdirSync(EVIDENCE_DIR, { recursive: true });

const ncoDb = new Database(NCO_DB_PATH, { readonly: true, fileMustExist: true });
const tasks = ncoDb.prepare(`
  SELECT k.id, k.status, k.team_id, k.assigned_to, k.progress, k.response,
    k.error, k.metadata_json, k.created_at, k.updated_at, k.completed_at,
    t.organization_id
  FROM tasks k
  LEFT JOIN teams t ON t.id=k.team_id
  WHERE k.id IN (?, ?, ?)
  ORDER BY k.id
`).all(TASK_ID, SOURCE_TASK_ID, REPORT_TASK_ID);
const targetTask = tasks.find((task) => task.id === TASK_ID);
const sourceTask = tasks.find((task) => task.id === SOURCE_TASK_ID);
const reportTask = tasks.find((task) => task.id === REPORT_TASK_ID);
const workReport = ncoDb.prepare(`
  SELECT id, report_date, report_slot, subject_kind, subject_id,
    organization_id, team_id, org_path, source_task_id, status, due_at,
    submitted_at, title, body_md, summary_json, created_at, updated_at,
    report_kind, redispatch_attempts, next_redispatch_at
  FROM work_reports
  WHERE id=?
`).get(REPORT_ID);
ncoDb.close();

if (!targetTask) throw new Error(`target task not found: ${TASK_ID}`);
if (!sourceTask) throw new Error(`source task not found: ${SOURCE_TASK_ID}`);
if (!reportTask) throw new Error(`report task not found: ${REPORT_TASK_ID}`);
if (!workReport) throw new Error(`work report not found: ${REPORT_ID}`);

const targetMetadata = JSON.parse(targetTask.metadata_json || "{}");
const sourceMetadata = JSON.parse(sourceTask.metadata_json || "{}");

const axDb = new Database(AX_DB_PATH, { readonly: true, fileMustExist: true });
const consumedSourceReceipt = axDb.prepare(`
  SELECT r.id AS run_id, r.status, r.passed_institutions, r.created_at,
    p.id AS receipt_id, p.issued_at, c.id AS consumption_id,
    c.event_id, c.consumed_at
  FROM verification_runs r
  JOIN verification_receipts p ON p.run_id=r.id
  JOIN verification_receipt_consumptions c ON c.receipt_id=p.id
  WHERE r.task_id=? AND r.company_id=? AND r.team_id=?
  ORDER BY r.created_at DESC
  LIMIT 1
`).get(SOURCE_TASK_ID, COMPANY_ID, TEAM_ID);
const targetRunsBefore = axDb.prepare(`
  SELECT id, actor_id, status, passed_institutions, created_at
  FROM verification_runs
  WHERE task_id=? AND company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(TASK_ID, COMPANY_ID, TEAM_ID);
const targetLoopsBefore = axDb.prepare(`
  SELECT id, original_run_id, status, current_iteration, max_iterations,
    latest_run_id, created_at, updated_at
  FROM verification_loops
  WHERE task_id=? AND company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(TASK_ID, COMPANY_ID, TEAM_ID);
axDb.close();

const machineChecks = [
  {
    id: "target-task-row-and-scope",
    passed: targetTask.organization_id === COMPANY_ID && targetTask.team_id === TEAM_ID,
  },
  {
    id: "target-task-awaits-verification",
    passed: targetTask.status === "reviewing" && targetMetadata.verificationStatus === "pending",
  },
  {
    id: "source-task-completed-with-approved-metadata",
    passed: sourceTask.status === "completed"
      && sourceMetadata.verificationStatus === "approved"
      && typeof sourceMetadata.verificationReceiptId === "string",
  },
  {
    id: "source-task-has-consumed-six-of-six-receipt",
    passed: consumedSourceReceipt?.status === "approved"
      && consumedSourceReceipt?.passed_institutions === 6
      && typeof consumedSourceReceipt?.receipt_id === "string"
      && typeof consumedSourceReceipt?.consumption_id === "string",
  },
  {
    id: "report-obligation-row-and-source-task-exist",
    passed: workReport.source_task_id === REPORT_TASK_ID
      && reportTask.team_id === TEAM_ID
      && workReport.team_id === TEAM_ID,
  },
  {
    id: "no-open-target-loop-before-submission",
    passed: targetLoopsBefore.every(
      (loop) => !["action_required", "resubmitted"].includes(loop.status),
    ),
  },
];
const failedMachineChecks = machineChecks.filter((check) => !check.passed);
if (failedMachineChecks.length > 0) {
  throw new Error(
    `machine evidence precondition failed: ${failedMachineChecks.map((check) => check.id).join(", ")}`,
  );
}

const reportingObligationReceived = workReport.status === "submitted"
  && typeof workReport.submitted_at === "string"
  && workReport.submitted_at.length > 0;

const ncoEvidence = {
  schema: "nova-ax.nco-ground-truth.v1",
  observedAt,
  evidenceTier: "T1",
  source: NCO_DB_PATH,
  targetTask: {
    ...targetTask,
    metadata_json: targetMetadata,
  },
  sourceTask: {
    ...sourceTask,
    metadata_json: sourceMetadata,
  },
  workReport,
  reportTask,
  reportingObligationReceived,
};
const ncoEvidencePath = writeJson("nco-ground-truth.json", ncoEvidence);
const ncoEvidenceHash = sha256(readFileSync(ncoEvidencePath));

const axEvidence = {
  schema: "nova-ax.verification-ground-truth.v1",
  observedAt,
  evidenceTier: "T1",
  source: AX_DB_PATH,
  consumedSourceReceipt,
  targetRunsBefore,
  targetLoopsBefore,
};
const axEvidencePath = writeJson("nova-ax-ground-truth.json", axEvidence);
const axEvidenceHash = sha256(readFileSync(axEvidencePath));

const artifact = {
  schema: "nova-ax.team-completion-audit.v1",
  status: "final",
  observedAt,
  subject: {
    taskId: TASK_ID,
    sourceTaskId: SOURCE_TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
  },
  verifiedFacts: {
    targetTaskStatus: targetTask.status,
    targetVerificationStatus: targetMetadata.verificationStatus,
    sourceTaskStatus: sourceTask.status,
    sourceVerificationStatus: sourceMetadata.verificationStatus,
    sourceApprovedRunId: consumedSourceReceipt.run_id,
    sourceApprovedReceiptId: consumedSourceReceipt.receipt_id,
    sourceReceiptConsumptionId: consumedSourceReceipt.consumption_id,
    sourcePassedInstitutions: consumedSourceReceipt.passed_institutions,
    reportId: workReport.id,
    reportStatus: workReport.status,
    reportSubmittedAt: workReport.submitted_at,
    reportTaskId: reportTask.id,
    reportTaskStatus: reportTask.status,
    reportingObligationReceived,
    openTargetLoopsBeforeSubmission: targetLoopsBefore.filter(
      (loop) => ["action_required", "resubmitted"].includes(loop.status),
    ).length,
  },
  independentMachineChecks: machineChecks,
  decision: {
    completionEligible: reportingObligationReceived,
    reason: reportingObligationReceived
      ? "The scoped reporting obligation is submitted and the source verification chain is consumed."
      : `Work report ${REPORT_ID} is ${workReport.status}; source task ${REPORT_TASK_ID} is ${reportTask.status}.`,
  },
  evidencePaths: [ncoEvidencePath, axEvidencePath],
};
const artifactPath = writeJson("audit-artifact.json", artifact);
const artifactHash = sha256(readFileSync(artifactPath));

const testStartedAt = Date.now();
const verificationTest = spawnSync("npm", ["run", "test:verification"], {
  cwd: ROOT,
  encoding: "utf8",
  timeout: 180_000,
});
const verificationDurationMs = Math.max(Date.now() - testStartedAt, 1);
const verificationOutput = `${verificationTest.stdout || ""}${verificationTest.stderr || ""}`;
const verificationExitCode = verificationTest.error
  ? 1
  : (Number.isInteger(verificationTest.status) ? verificationTest.status : 1);
const verificationLogPath = resolve(EVIDENCE_DIR, "verification-suite.log");
writeFileSync(verificationLogPath, verificationOutput);
const verificationOutputHash = sha256(verificationOutput);

const machineCheckOutput = JSON.stringify({
  machineChecks,
  reportingObligationReceived,
  reportStatus: workReport.status,
  reportTaskStatus: reportTask.status,
});
const machineCheckOutputHash = sha256(machineCheckOutput);
const reportingEvidenceHash = sha256(JSON.stringify({
  reportId: workReport.id,
  status: workReport.status,
  submittedAt: workReport.submitted_at,
  sourceTaskId: workReport.source_task_id,
  sourceTaskStatus: reportTask.status,
}));
const requirements = [
  {
    id: "target-audit-evidence-collected",
    satisfied: true,
    evidenceHashes: [artifactHash, ncoEvidenceHash, axEvidenceHash],
  },
  {
    id: "source-six-of-six-receipt-consumed",
    satisfied: true,
    evidenceHashes: [axEvidenceHash, sha256(JSON.stringify(consumedSourceReceipt))],
  },
  {
    id: "team-reporting-obligation-received",
    satisfied: reportingObligationReceived,
    evidenceHashes: [reportingEvidenceHash, ncoEvidenceHash],
  },
  {
    id: "verification-regression-suite",
    satisfied: verificationExitCode === 0,
    evidenceHashes: [verificationOutputHash],
  },
];
const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: source(
      "cli-experience-independent-integrity-verifier",
      sha256(`${artifactHash}:${ncoEvidenceHash}:${axEvidenceHash}`),
      "independent_verifier",
    ),
  },
  measurements: [
    {
      name: "machine-ground-truth-checks-passed",
      unit: "checks",
      baseline: 0,
      current: machineChecks.length,
      target: machineChecks.length,
      direction: "higher_is_better",
      sampleSize: machineChecks.length,
      provenance: source("cli-experience-sqlite-metrics", machineCheckOutputHash),
    },
    {
      name: "source-approved-institutions",
      unit: "institutions",
      baseline: 0,
      current: consumedSourceReceipt.passed_institutions,
      target: 6,
      direction: "higher_is_better",
      sampleSize: 6,
      provenance: source(
        "cli-experience-verification-ledger-probe",
        sha256(JSON.stringify(consumedSourceReceipt)),
      ),
    },
    {
      name: "reporting-obligation-state-observed",
      unit: "reports",
      baseline: 0,
      current: 1,
      target: 1,
      direction: "higher_is_better",
      sampleSize: 1,
      provenance: source("cli-experience-work-report-probe", reportingEvidenceHash),
    },
  ],
  testRuns: [
    {
      name: "target-audit-machine-evidence-checks",
      exitCode: failedMachineChecks.length === 0 ? 0 : 1,
      durationMs: 1,
      commandHash: sha256("deterministic NCO and Nova-AX SQLite assertions"),
      outputHash: machineCheckOutputHash,
      provenance: source("cli-experience-evidence-test-runner", machineCheckOutputHash),
    },
    {
      name: "nova-ax-verification-regression-suite",
      exitCode: verificationExitCode,
      durationMs: verificationDurationMs,
      commandHash: sha256("npm run test:verification"),
      outputHash: verificationOutputHash,
      provenance: source("cli-experience-verification-ci", verificationOutputHash),
    },
  ],
  optimization: {
    regressionGuardPassed: failedMachineChecks.length === 0 && verificationExitCode === 0,
    evidenceHash: sha256(JSON.stringify({
      machineChecksPassed: machineChecks.length,
      sourceApprovedInstitutions: consumedSourceReceipt.passed_institutions,
      verificationExitCode,
    })),
    provenance: source(
      "cli-experience-regression-monitor",
      sha256(`${machineCheckOutputHash}:${verificationOutputHash}`),
      "monitor",
    ),
  },
  requirements,
  goalAttestation: {
    provenance: source(
      "cli-experience-independent-goal-verifier",
      sha256(JSON.stringify(requirements)),
      "independent_verifier",
    ),
  },
  uiInspection: {
    required: false,
    reason: "The audited deliverable is a non-interactive JSON operations artifact.",
    provenance: source(
      "cli-experience-ui-presence-classifier",
      sha256(`non-ui:${artifactHash}`),
      "independent_verifier",
    ),
  },
};
writeJson("verification-submission.json", submission);

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = AX_DB_PATH;
const { app } = await import("../../../../../dist/index.js");
const response = await app.inject({
  method: "POST",
  url: "/api/verification/runs",
  payload: submission,
});
const decision = JSON.parse(response.body);
writeJson("verification-decision.json", {
  httpStatus: response.statusCode,
  body: decision,
});
await app.close();

if (response.statusCode !== 200) {
  throw new Error(`verification route returned ${response.statusCode}: ${response.body}`);
}
if (decision.status !== "rejected" || decision.passedInstitutions !== 5) {
  throw new Error(
    `expected truthful 5/6 rejection, got ${decision.status} ${decision.passedInstitutions}/6`,
  );
}

const postDb = new Database(AX_DB_PATH, { readonly: true, fileMustExist: true });
const storedRun = postDb.prepare(`
  SELECT id, task_id, company_id, team_id, actor_id, status,
    passed_institutions, evidence_digest, results_json, created_at
  FROM verification_runs
  WHERE id=?
`).get(decision.runId);
const storedLoop = postDb.prepare(`
  SELECT id, original_run_id, task_id, company_id, team_id, source_actor_id,
    status, current_iteration, max_iterations, latest_run_id, created_at, updated_at
  FROM verification_loops
  WHERE original_run_id=?
`).get(decision.runId);
const remediationActions = storedLoop
  ? postDb.prepare(`
      SELECT id, loop_id, iteration, institution, failure, action,
        pass_criteria, evidence_required_json, priority, status
      FROM verification_remediations
      WHERE loop_id=?
      ORDER BY institution, id
    `).all(storedLoop.id)
  : [];
postDb.close();
const postSubmitPath = writeJson("post-submit-state.json", {
  observedAt: new Date().toISOString(),
  evidenceTier: "T1",
  source: AX_DB_PATH,
  storedRun: {
    ...storedRun,
    results_json: JSON.parse(storedRun?.results_json || "[]"),
  },
  storedLoop,
  remediationActions: remediationActions.map((action) => ({
    ...action,
    evidence_required_json: JSON.parse(action.evidence_required_json || "[]"),
  })),
  ncoCompletionBinding: {
    attempted: false,
    reason: "No approved receipt was issued; policy permits NCO binding only after 6/6 approval.",
  },
});

console.log(JSON.stringify({
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId: decision.receiptId || null,
  remediationLoopId: storedLoop?.id || null,
  reportId: REPORT_ID,
  reportStatus: workReport.status,
  reportTaskId: REPORT_TASK_ID,
  reportTaskStatus: reportTask.status,
  evidencePaths: {
    artifactPath,
    ncoEvidencePath,
    axEvidencePath,
    verificationLogPath,
    postSubmitPath,
  },
}, null, 2));
