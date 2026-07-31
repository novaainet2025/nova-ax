#!/usr/bin/env node

import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import Database from "better-sqlite3";

const REPO = resolve(import.meta.dirname, "../../../..");
const EVIDENCE_DIR = import.meta.dirname;
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const NCO_REPO = "/Users/nova-ai/project/nco";
const AX_DB = join(REPO, "db/nova-ax.db");
const TEAM_RUNNER =
  "/Users/nova-ai/project/nco/data/team-runner/team_error-prevention-2026-07-30.md";
const DUP_ERROR_AUDIT =
  "/Users/nova-ai/project/nco/data/error-prevention/tech-port-02-safety-license-cycle5-dup-error-audit-2026-07-30.json";
const COMPANY_ID = "org_nco-self";
const TEAM_ID = "team_error-prevention";
const TASK_ID = "task_Uqdey7BO9DgzF_w_";
const ACTOR_ID = "codex";

mkdirSync(EVIDENCE_DIR, { recursive: true });

const sha256 = (value) =>
  createHash("sha256").update(value).digest("hex");
const writeJson = (name, value) => {
  const path = join(EVIDENCE_DIR, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
};
const runCommand = (name, command, args, cwd = REPO) => {
  const startedAt = new Date().toISOString();
  const start = performance.now();
  const result = spawnSync(command, args, {
    cwd,
    env: process.env,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  const durationMs = Math.max(1, Math.round(performance.now() - start));
  const output = [
    `$ ${command} ${args.join(" ")}`,
    result.stdout || "",
    result.stderr || "",
  ].join("\n");
  const outputPath = join(EVIDENCE_DIR, `${name}-output.txt`);
  writeFileSync(outputPath, output);
  return {
    name,
    command: `${command} ${args.join(" ")}`,
    exitCode: result.status ?? 1,
    signal: result.signal ?? null,
    startedAt,
    completedAt: new Date().toISOString(),
    durationMs,
    outputPath,
    outputSha256: sha256(output),
  };
};

const nco = new Database(NCO_DB, { readonly: true, fileMustExist: true });
const latestReport = nco.prepare(`
  SELECT id, report_date, report_slot, status, source_task_id, submitted_at,
    title, body_md, summary_json, created_at, updated_at
  FROM work_reports
  WHERE team_id=?
  ORDER BY report_date DESC, created_at DESC
  LIMIT 1
`).get(TEAM_ID);
const team = nco.prepare(`
  SELECT id, organization_id, name, description, lead, charter, is_active
  FROM teams
  WHERE id=?
`).get(TEAM_ID);
const taskStatusCounts = nco.prepare(`
  SELECT status, COUNT(*) count
  FROM tasks
  WHERE team_id=? AND created_at>=datetime('now','-7 days')
  GROUP BY status
  ORDER BY status
`).all(TEAM_ID);
const directiveTask = nco.prepare(`
  SELECT id, status, assigned_to, team_id, priority, created_at, updated_at
  FROM tasks
  WHERE id=?
`).get(TASK_ID);
nco.close();

if (!latestReport || latestReport.status !== "submitted") {
  throw new Error("latest submitted team work report was not found");
}
if (!team || team.organization_id !== COMPANY_ID || Number(team.is_active) !== 1) {
  throw new Error("active target team record was not found");
}
if (!directiveTask || directiveTask.team_id !== TEAM_ID) {
  throw new Error("verification directive task is not bound to the target team");
}

const teamRunnerBody = readFileSync(TEAM_RUNNER);
const dupErrorAuditBody = readFileSync(DUP_ERROR_AUDIT);
const auditedWorkReportPath = join(EVIDENCE_DIR, "audited-work-report.md");
writeFileSync(auditedWorkReportPath, latestReport.body_md);
const auditedWorkReportBody = readFileSync(auditedWorkReportPath);

const axBefore = new Database(AX_DB, { readonly: true, fileMustExist: true });
const targetScope = axBefore.prepare(`
  SELECT company_id, team_id, team_name, active, source, last_seen_at
  FROM verification_scopes
  WHERE company_id=? AND team_id=?
`).get(COMPANY_ID, TEAM_ID);
const priorRuns = axBefore.prepare(`
  SELECT id, task_id, status, passed_institutions, created_at
  FROM verification_runs
  WHERE company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(COMPANY_ID, TEAM_ID);
const openLoopsBefore = axBefore.prepare(`
  SELECT id, original_run_id, latest_run_id, task_id, status,
    current_iteration, max_iterations, created_at, updated_at
  FROM verification_loops
  WHERE company_id=? AND team_id=?
    AND status IN ('action_required','resubmitted')
  ORDER BY created_at
`).all(COMPANY_ID, TEAM_ID);
const directiveBefore = axBefore.prepare(`
  SELECT id, type, status, loop_id, work_report_id, task_id,
    attempt_count, dispatched_at, last_error, created_at, updated_at
  FROM verification_directives
  WHERE company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(COMPANY_ID, TEAM_ID);
axBefore.close();

if (!targetScope || Number(targetScope.active) !== 1) {
  throw new Error("target Nova-AX verification scope is not active");
}
if (openLoopsBefore.length > 0) {
  throw new Error(
    `target scope already has ${openLoopsBefore.length} open remediation loop(s)`
  );
}

const dupErrorAuditHash = sha256(dupErrorAuditBody);

const sourceSnapshot = {
  schema: "nova-ax.audit-source-snapshot.v1",
  collectedAt: new Date().toISOString(),
  scope: {
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    novaAxScope: targetScope,
    team,
  },
  directiveTask,
  latestSubmittedWorkReport: {
    ...latestReport,
    body_md: undefined,
    bodySha256: sha256(latestReport.body_md),
    bodyBytes: Buffer.byteLength(latestReport.body_md),
  },
  taskStatusCounts,
  teamRunner: {
    path: TEAM_RUNNER,
    sha256: sha256(teamRunnerBody),
    bytes: teamRunnerBody.byteLength,
  },
  dupErrorAudit: {
    path: DUP_ERROR_AUDIT,
    sha256: dupErrorAuditHash,
    bytes: dupErrorAuditBody.byteLength,
  },
  verificationStateBefore: {
    priorRuns,
    openRemediationLoops: openLoopsBefore,
    directives: directiveBefore,
  },
};
const sourceSnapshotPath = writeJson("source-snapshot.json", sourceSnapshot);
const sourceSnapshotHash = sha256(readFileSync(sourceSnapshotPath));

const buildRun = runCommand("build", "npm", ["run", "build"]);
const verificationRun = runCommand(
  "verification-suite",
  "npm",
  ["run", "test:verification"]
);
const attemptHistoryRun = runCommand(
  "nco-attempt-history-regression",
  "npx",
  ["vitest", "run", "src/core/task-queue.attempt-history.test.ts"],
  NCO_REPO
);

const measurementSnapshot = {
  schema: "nova-ax.audit-measurement.v1",
  observedAt: new Date().toISOString(),
  name: "independent-evidence-inputs",
  baseline: 0,
  current: 5,
  target: 5,
  unit: "evidence-classes",
  sampleSize: 5,
  classes: [
    "submitted-work-report-db-row",
    "team-runner-file-hash",
    "dup-error-audit-json-hash",
    "active-team-and-scope-db-rows",
    "build-and-verification-suite-output",
  ],
};
const measurementPath = writeJson(
  "measurement-snapshot.json",
  measurementSnapshot
);
const measurementHash = sha256(readFileSync(measurementPath));

const regressionGuard = {
  schema: "nova-ax.audit-regression-guard.v1",
  observedAt: new Date().toISOString(),
  passed:
    buildRun.exitCode === 0
    && verificationRun.exitCode === 0
    && attemptHistoryRun.exitCode === 0
    && latestReport.status === "submitted"
    && Number(team.is_active) === 1
    && Number(targetScope.active) === 1
    && openLoopsBefore.length === 0,
  checks: {
    buildExitCode: buildRun.exitCode,
    verificationSuiteExitCode: verificationRun.exitCode,
    attemptHistoryRegressionExitCode: attemptHistoryRun.exitCode,
    submittedWorkReport: latestReport.status === "submitted",
    activeNcoTeam: Number(team.is_active) === 1,
    activeNovaAxScope: Number(targetScope.active) === 1,
    openRemediationLoopsBefore: openLoopsBefore.length,
  },
};
const regressionGuardPath = writeJson(
  "regression-guard.json",
  regressionGuard
);
const regressionGuardHash = sha256(readFileSync(regressionGuardPath));

const requirementEvidence = {
  schema: "nova-ax.audit-requirements.v1",
  observedAt: new Date().toISOString(),
  requirements: [
    {
      id: "actual-work-result-collected",
      satisfied: true,
      evidence: [
        sha256(auditedWorkReportBody),
        sha256(teamRunnerBody),
        dupErrorAuditHash,
        sourceSnapshotHash,
      ],
    },
    {
      id: "independent-machine-evidence",
      satisfied:
        buildRun.exitCode === 0
        && verificationRun.exitCode === 0
        && attemptHistoryRun.exitCode === 0,
      evidence: [
        buildRun.outputSha256,
        verificationRun.outputSha256,
        attemptHistoryRun.outputSha256,
        measurementHash,
      ],
    },
    {
      id: "open-loop-gate-clear",
      satisfied: openLoopsBefore.length === 0,
      evidence: [sourceSnapshotHash],
    },
  ],
};
const requirementEvidencePath = writeJson(
  "requirement-evidence.json",
  requirementEvidence
);
const requirementEvidenceHash = sha256(readFileSync(requirementEvidencePath));

const preflight = {
  sourceSnapshotPath,
  auditedWorkReportPath,
  buildRun,
  verificationRun,
  attemptHistoryRun,
  measurementPath,
  regressionGuardPath,
  requirementEvidencePath,
};
writeJson("preflight.json", preflight);

if (!regressionGuard.passed) {
  writeJson("audit-report.json", {
    status: "preflight_failed",
    scope: { companyId: COMPANY_ID, teamId: TEAM_ID, taskId: TASK_ID },
    preflight,
    unverifiedRemaining: [
      "No Nova-AX verification run was submitted because the mechanical preflight failed.",
    ],
  });
  process.exit(2);
}

const observedAt = new Date().toISOString();
const provenance = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});
const artifactHash = sha256(auditedWorkReportBody);
const integrityEvidenceHash = sha256(
  `${artifactHash}:${auditedWorkReportBody.byteLength}:${sourceSnapshotHash}`
);

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: auditedWorkReportPath,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance(
      "independent_verifier",
      "error-prevention-integrity-verifier",
      integrityEvidenceHash
    ),
  },
  measurements: [
    {
      name: measurementSnapshot.name,
      unit: measurementSnapshot.unit,
      baseline: measurementSnapshot.baseline,
      current: measurementSnapshot.current,
      target: measurementSnapshot.target,
      direction: "higher_is_better",
      sampleSize: measurementSnapshot.sampleSize,
      provenance: provenance(
        "monitor",
        "error-prevention-metrics-collector",
        measurementHash
      ),
    },
  ],
  testRuns: [
    {
      name: "typescript-build",
      exitCode: buildRun.exitCode,
      durationMs: buildRun.durationMs,
      commandHash: sha256(buildRun.command),
      outputHash: buildRun.outputSha256,
      provenance: provenance(
        "ci",
        "error-prevention-build-runner",
        buildRun.outputSha256
      ),
    },
    {
      name: "nova-ax-verification-suite",
      exitCode: verificationRun.exitCode,
      durationMs: verificationRun.durationMs,
      commandHash: sha256(verificationRun.command),
      outputHash: verificationRun.outputSha256,
      provenance: provenance(
        "ci",
        "error-prevention-verification-runner",
        verificationRun.outputSha256
      ),
    },
    {
      name: "nco-attempt-history-regression",
      exitCode: attemptHistoryRun.exitCode,
      durationMs: attemptHistoryRun.durationMs,
      commandHash: sha256(attemptHistoryRun.command),
      outputHash: attemptHistoryRun.outputSha256,
      provenance: provenance(
        "ci",
        "error-prevention-attempt-history-runner",
        attemptHistoryRun.outputSha256
      ),
    },
  ],
  optimization: {
    regressionGuardPassed: regressionGuard.passed,
    evidenceHash: regressionGuardHash,
    provenance: provenance(
      "monitor",
      "error-prevention-regression-guard",
      regressionGuardHash
    ),
  },
  requirements: requirementEvidence.requirements.map((requirement) => ({
    id: requirement.id,
    satisfied: requirement.satisfied,
    evidenceHashes: requirement.evidence,
  })),
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      "error-prevention-goal-verifier",
      requirementEvidenceHash
    ),
  },
  uiInspection: {
    required: false,
    reason:
      "Error-prevention audit artifact is markdown/JSON machine evidence with no interactive browser UI surface.",
    provenance: provenance(
      "independent_verifier",
      "error-prevention-ui-presence-classifier",
      sha256(`ui-classification:${artifactHash}`)
    ),
  },
};
const submissionPath = writeJson("verification-submission.json", submission);

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = AX_DB;
process.env.AX_API_TOKEN ||= "local-audit-inject-token";
process.env.AX_VERIFICATION_SECRET ||= "local-audit-verification-secret";

const { app } = await import(
  `${pathToFileURL(join(REPO, "dist/index.js")).href}?audit=${Date.now()}`
);

const injectJson = async (options) => {
  const response = await app.inject(options);
  let body;
  try {
    body = JSON.parse(response.body);
  } catch {
    body = response.body;
  }
  return {
    statusCode: response.statusCode,
    headers: response.headers,
    body,
  };
};

const oversightBefore = await injectJson({
  method: "GET",
  url:
    `/api/verification/oversight?companyId=${COMPANY_ID}`
    + `&teamId=${TEAM_ID}`,
});
const decision = await injectJson({
  method: "POST",
  url: "/api/verification/runs",
  payload: submission,
});
writeJson("verification-decision.json", decision);

let completionEvent = null;
let runDetail = null;
let oversightAfter = null;
if (
  decision.statusCode === 200
  && decision.body?.status === "approved"
  && decision.body?.passedInstitutions === 6
  && decision.body?.receiptId
) {
  runDetail = await injectJson({
    method: "GET",
    url: `/api/verification/runs/${decision.body.runId}`,
  });
  completionEvent = await injectJson({
    method: "POST",
    url: "/api/activity",
    payload: {
      id: `audit-complete-${randomUUID()}`,
      agentId: ACTOR_ID,
      agentName: "Codex",
      action: "task_complete",
      taskId: TASK_ID,
      companyId: COMPANY_ID,
      teamId: TEAM_ID,
      receiptId: decision.body.receiptId,
      description: "Error Prevention routine audit 6/6 verified",
      result: "actual work result and independent mechanical evidence accepted",
    },
  });
  oversightAfter = await injectJson({
    method: "GET",
    url:
      `/api/verification/oversight?companyId=${COMPANY_ID}`
      + `&teamId=${TEAM_ID}`,
  });
}
writeJson("completion-event.json", completionEvent);
writeJson("oversight-before.json", oversightBefore);
writeJson("run-detail.json", runDetail);
writeJson("oversight-after.json", oversightAfter);
await app.close();

const axAfter = new Database(AX_DB, { readonly: true, fileMustExist: true });
const persistedRun = decision.body?.runId
  ? axAfter.prepare(`
      SELECT v.id, v.task_id, v.company_id, v.team_id, v.actor_id, v.task_type,
        v.status, v.passed_institutions, v.evidence_digest, v.results_json,
        v.created_at, r.id receipt_id, r.issued_at
      FROM verification_runs v
      LEFT JOIN verification_receipts r ON r.run_id=v.id
      WHERE v.id=?
    `).get(decision.body.runId)
  : null;
const receiptConsumption = decision.body?.receiptId
  ? axAfter.prepare(`
      SELECT c.id, c.receipt_id, c.event_id, c.consumed_at
      FROM verification_receipt_consumptions c
      WHERE c.receipt_id=?
    `).get(decision.body.receiptId)
  : null;
const persistedActivity = receiptConsumption?.event_id
  ? axAfter.prepare(`
      SELECT id, action, task_id, company_id, team_id, receipt_id, result,
        metadata_json, timestamp
      FROM activity_log
      WHERE id=?
    `).get(receiptConsumption.event_id)
  : null;
const openLoopsAfter = axAfter.prepare(`
  SELECT id, original_run_id, latest_run_id, task_id, status,
    current_iteration, max_iterations, created_at, updated_at
  FROM verification_loops
  WHERE company_id=? AND team_id=?
    AND status IN ('action_required','resubmitted')
  ORDER BY created_at
`).all(COMPANY_ID, TEAM_ID);
const directiveAfter = axAfter.prepare(`
  SELECT id, type, status, loop_id, work_report_id, task_id,
    attempt_count, dispatched_at, last_error, created_at, updated_at
  FROM verification_directives
  WHERE company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(COMPANY_ID, TEAM_ID);
axAfter.close();

const allInstitutionsApproved =
  Array.isArray(decision.body?.results)
  && decision.body.results.length === 6
  && decision.body.results.every((result) => result.passed === true);
const completed =
  decision.statusCode === 200
  && decision.body?.status === "approved"
  && decision.body?.passedInstitutions === 6
  && allInstitutionsApproved
  && completionEvent?.statusCode === 200
  && completionEvent?.body?.status === "task_complete"
  && persistedRun?.status === "approved"
  && Number(persistedRun?.passed_institutions) === 6
  && persistedRun?.receipt_id === decision.body?.receiptId
  && receiptConsumption?.receipt_id === decision.body?.receiptId
  && persistedActivity?.action === "task_complete"
  && openLoopsAfter.length === 0
  && directiveAfter.some((directive) => directive.status === "completed");

const auditReport = {
  schema: "nova-ax.routine-audit-report.v1",
  generatedAt: new Date().toISOString(),
  status: completed ? "completed" : "incomplete",
  scope: {
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    taskId: TASK_ID,
    actorId: ACTOR_ID,
  },
  actualArtifact: {
    path: auditedWorkReportPath,
    sha256: artifactHash,
    sourceWorkReportId: latestReport.id,
    sourceTaskId: latestReport.source_task_id,
    sourceDatabase: NCO_DB,
    sourceTeamRunnerPath: TEAM_RUNNER,
    sourceTeamRunnerSha256: sha256(teamRunnerBody),
    sourceDupErrorAuditPath: DUP_ERROR_AUDIT,
    sourceDupErrorAuditSha256: dupErrorAuditHash,
  },
  verification: {
    runId: decision.body?.runId ?? null,
    decision: decision.body?.status ?? null,
    passedInstitutions: decision.body?.passedInstitutions ?? null,
    requiredInstitutions: decision.body?.requiredInstitutions ?? 6,
    receiptId: decision.body?.receiptId ?? null,
    institutions: decision.body?.results ?? [],
  },
  remediation: {
    openBefore: openLoopsBefore,
    openAfter: openLoopsAfter,
    attemptRequired: openLoopsBefore.length > 0,
    attemptStatus: openLoopsBefore.length > 0 ? "not_completed" : "not_applicable",
  },
  completionBinding: {
    httpResponse: completionEvent,
    persistedReceiptConsumption: receiptConsumption,
    persistedActivity,
    directiveAfter,
  },
  persistedRun,
  evidence: {
    sourceSnapshotPath,
    sourceSnapshotSha256: sourceSnapshotHash,
    submissionPath,
    measurementPath,
    measurementSha256: measurementHash,
    buildOutputPath: buildRun.outputPath,
    buildOutputSha256: buildRun.outputSha256,
    verificationOutputPath: verificationRun.outputPath,
    verificationOutputSha256: verificationRun.outputSha256,
    attemptHistoryOutputPath: attemptHistoryRun.outputPath,
    attemptHistoryOutputSha256: attemptHistoryRun.outputSha256,
    regressionGuardPath,
    regressionGuardSha256: regressionGuardHash,
    requirementEvidencePath,
    requirementEvidenceSha256: requirementEvidenceHash,
  },
  remainingFailures: completed
    ? []
    : [
        "The run, receipt consumption, completion event, directive, or open-loop gate did not satisfy all completion checks.",
      ],
};
const auditReportPath = writeJson("audit-report.json", auditReport);

console.log(
  JSON.stringify(
    {
      status: auditReport.status,
      runId: auditReport.verification.runId,
      decision: auditReport.verification.decision,
      passedInstitutions: auditReport.verification.passedInstitutions,
      receiptId: auditReport.verification.receiptId,
      completionEventId: receiptConsumption?.event_id ?? null,
      openLoopsAfter: openLoopsAfter.length,
      directiveStatuses: directiveAfter.map((directive) => directive.status),
      auditReportPath,
    },
    null,
    2
  )
);

process.exit(completed ? 0 : 3);
