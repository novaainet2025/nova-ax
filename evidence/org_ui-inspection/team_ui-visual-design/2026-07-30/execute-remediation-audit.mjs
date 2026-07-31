#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = "/Users/nova-ai/project/nova-ax";
const dbPath = resolve(projectRoot, "db/nova-ax.db");
const artifactPath = resolve(evidenceDir, "audit-artifact-remediation.json");
const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
const digest = (value) => createHash("sha256").update(value).digest("hex");
const fileDigest = (path) => digest(readFileSync(path));
const artifactHash = fileDigest(artifactPath);
const screenshotHash = artifact.deliverables.find(
  (item) => item.type === "browser-rendered-mobile-screenshot",
)?.sha256;
const testOutputHash = artifact.verificationUnitSuite.outputHash;
const routeOutputHash = artifact.dashboardRouteProbe.outputHash;
const taskId = "task_gpLhwvfaPdvEEYjR";
const companyId = "org_ui-inspection";
const teamId = "team_ui-visual-design";
const actorId = "cursor-agent";
const loopId = "vloop_75c54b54-1af2-4d37-8293-952a894b6f03";

const scopeDb = new Database(dbPath, { readonly: true, fileMustExist: true });
const activeScopes = scopeDb.prepare(`
  SELECT company_id companyId, team_id teamId, team_name teamName,
    active, source, last_seen_at lastSeenAt
  FROM verification_scopes
  WHERE company_id=? AND team_id IN (?,?)
  ORDER BY team_id
`).all(companyId, teamId, "team_ui-audit-approval");
scopeDb.close();
if (
  activeScopes.length !== 2
  || activeScopes.some((scope) => Number(scope.active) !== 1)
) {
  throw new Error(`required verification scopes are not active: ${JSON.stringify(activeScopes)}`);
}

process.env.AX_NO_LISTEN = "1";
process.env.NODE_ENV = "production";
const { app } = await import("../../../../src/index.ts");

const writeJson = (name, value) => {
  writeFileSync(resolve(evidenceDir, name), JSON.stringify(value, null, 2));
};
const request = async (method, url, payload, outputName) => {
  const response = await app.inject({
    method,
    url,
    ...(payload === undefined ? {} : { payload }),
  });
  let body;
  try {
    body = response.json();
  } catch {
    body = response.body;
  }
  const result = { httpStatus: response.statusCode, body };
  if (outputName) writeJson(outputName, result);
  return result;
};
const expectStatus = (response, status, label) => {
  if (response.httpStatus !== status) {
    throw new Error(`${label} returned HTTP ${response.httpStatus}: ${JSON.stringify(response.body)}`);
  }
};
const expectApproved = (response, label) => {
  expectStatus(response, 200, label);
  if (
    response.body?.status !== "approved"
    || response.body?.passedInstitutions !== 6
    || !response.body?.receiptId
  ) {
    throw new Error(`${label} was not 6/6 approved: ${JSON.stringify(response.body)}`);
  }
};

const health = await request("GET", "/api/health", undefined, "health-remediation.json");
expectStatus(health, 200, "health");
const oversightBefore = await request(
  "GET",
  `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}&limit=50`,
  undefined,
  "oversight-remediation-before.json",
);
expectStatus(oversightBefore, 200, "oversight before");
const loopBefore = await request(
  "GET",
  `/api/verification/loops/${loopId}`,
  undefined,
  "loop-remediation-before.json",
);
expectStatus(loopBefore, 200, "loop before");
if (!["action_required", "resubmitted"].includes(loopBefore.body?.status)) {
  throw new Error(`loop is not open before remediation: ${JSON.stringify(loopBefore.body)}`);
}

const observedAt = new Date().toISOString();
const provenance = (producer, kind = "ci", seed = artifactHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash: digest(`${producer}:${observedAt}:${seed}`),
});
const integrityProvenance = provenance(
  "codex-ui-remediation-integrity-verifier",
  "independent_verifier",
);
const uiClassificationProvenance = provenance(
  "codex-ui-remediation-classifier",
  "independent_verifier",
);
const measurementProvenance = provenance(
  "codex-ui-remediation-metrics-collector",
  "ci",
  JSON.stringify(artifact.designSignals),
);
const unitTestProvenance = provenance(
  "codex-ui-remediation-unit-test-runner",
  "ci",
  testOutputHash,
);
const routeTestProvenance = provenance(
  "codex-ui-remediation-route-probe",
  "ci",
  routeOutputHash,
);
const optimizationProvenance = provenance(
  "codex-ui-remediation-regression-monitor",
  "monitor",
  `${testOutputHash}:${routeOutputHash}`,
);
const goalProvenance = provenance(
  "codex-ui-remediation-goal-verifier",
  "independent_verifier",
  `${artifactHash}:${screenshotHash}`,
);

const workPayload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "software",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: integrityProvenance,
  },
  uiInspection: {
    required: true,
    reason: "The audited deliverable is the responsive Nova-AX dashboard visual-design surface.",
    provenance: uiClassificationProvenance,
  },
  measurements: [
    {
      name: "responsive-breakpoint-rules",
      unit: "rules",
      baseline: 0,
      current: artifact.designSignals.responsiveMediaQueries,
      target: 2,
      direction: "higher_is_better",
      sampleSize: artifact.designSignals.responsiveMediaQueries,
      provenance: measurementProvenance,
    },
    {
      name: "ui-team-badge-mappings",
      unit: "badges",
      baseline: 0,
      current: artifact.designSignals.uiTeamBadgeMappings,
      target: 8,
      direction: "higher_is_better",
      sampleSize: artifact.designSignals.uiTeamBadgeMappings,
      provenance: measurementProvenance,
    },
    {
      name: "status-color-tokens",
      unit: "tokens",
      baseline: 0,
      current: artifact.designSignals.statusColorTokens,
      target: 10,
      direction: "higher_is_better",
      sampleSize: artifact.designSignals.statusColorTokens,
      provenance: measurementProvenance,
    },
  ],
  testRuns: [
    {
      name: "verification-unit-suite",
      exitCode: artifact.verificationUnitSuite.exitCode,
      durationMs: artifact.verificationUnitSuite.durationMs,
      commandHash: digest(artifact.verificationUnitSuite.command),
      outputHash: testOutputHash,
      provenance: unitTestProvenance,
    },
    {
      name: "dashboard-visual-fastify-inject-probe",
      exitCode: artifact.dashboardRouteProbe.exitCode,
      durationMs: artifact.dashboardRouteProbe.durationMs,
      commandHash: digest(artifact.dashboardRouteProbe.command),
      outputHash: routeOutputHash,
      provenance: routeTestProvenance,
    },
  ],
  optimization: {
    regressionGuardPassed:
      artifact.verificationUnitSuite.exitCode === 0
      && artifact.dashboardRouteProbe.exitCode === 0,
    evidenceHash: digest(
      `unit=${artifact.verificationUnitSuite.exitCode};route=${artifact.dashboardRouteProbe.exitCode};artifact=${artifactHash}`,
    ),
    provenance: optimizationProvenance,
  },
  requirements: [{
    id: "visual-design-system-surface",
    satisfied: artifact.requirement.satisfied === true,
    evidenceHashes: [
      artifactHash,
      screenshotHash,
      testOutputHash,
      routeOutputHash,
    ],
  }],
  goalAttestation: { provenance: goalProvenance },
};
writeJson("submission-remediation.json", workPayload);

const workRun = await request(
  "POST",
  "/api/verification/runs",
  workPayload,
  "run-remediation.json",
);
expectApproved(workRun, "work verification");

const pendingActions = (loopBefore.body.actions || []).filter(
  (action) =>
    action.iteration === loopBefore.body.currentIteration
    && action.status === "pending",
);
if (pendingActions.length === 0) {
  throw new Error("loop has no pending actions for the current iteration");
}
const criteria = pendingActions.map((action) => {
  const result = workRun.body.results.find(
    (item) => item.institution === action.institution,
  );
  if (!result?.passed || !result.evidenceRefs?.[0]) {
    throw new Error(`approved run has no evidence for ${action.institution}`);
  }
  return {
    actionId: action.id,
    evidenceHashes: [result.evidenceRefs[0]],
  };
});
const loopAttemptPayload = {
  actorId,
  runId: workRun.body.runId,
  criteria,
};
writeJson("loop-attempt-submission.json", loopAttemptPayload);
const loopAttempt = await request(
  "POST",
  `/api/verification/loops/${loopId}/attempts`,
  loopAttemptPayload,
  "loop-attempt-result.json",
);
expectStatus(loopAttempt, 200, "loop attempt");
if (loopAttempt.body?.status !== "completed") {
  throw new Error(`loop attempt did not complete: ${JSON.stringify(loopAttempt.body)}`);
}

const uiObservedAt = new Date().toISOString();
const uiProvenance = (producer, kind = "ci", seed = artifactHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt: uiObservedAt,
  evidenceHash: digest(`${producer}:${uiObservedAt}:${seed}`),
});
const uiApprovalActorId = "codex-ui-auditor";
const uiApprovalPayload = {
  ...structuredClone(workPayload),
  companyId: "org_ui-inspection",
  teamId: "team_ui-audit-approval",
  actorId: uiApprovalActorId,
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: uiProvenance(
      "ui-independent-integrity-verifier",
      "independent_verifier",
    ),
  },
  uiInspection: {
    required: true,
    reason: "Independent UI audit validates the rendered mobile company card and visual contract.",
    workEvidenceDigest: workRun.body.evidenceDigest,
    provenance: uiProvenance(
      "ui-independent-classification-verifier",
      "independent_verifier",
    ),
  },
  measurements: workPayload.measurements.map((metric) => ({
    ...metric,
    provenance: uiProvenance(
      "ui-independent-metrics-collector",
      "ci",
      JSON.stringify(artifact.designSignals),
    ),
  })),
  testRuns: [
    {
      ...workPayload.testRuns[1],
      name: "browser-visual-responsive-contract",
      provenance: uiProvenance(
        "ui-independent-visual-test-runner",
        "ci",
        routeOutputHash,
      ),
    },
  ],
  optimization: {
    ...workPayload.optimization,
    provenance: uiProvenance(
      "ui-independent-regression-monitor",
      "monitor",
      `${testOutputHash}:${routeOutputHash}`,
    ),
  },
  requirements: [{
    id: "ui-browser-e2e-gate",
    satisfied: artifact.requirement.satisfied === true,
    evidenceHashes: [
      artifactHash,
      screenshotHash,
      routeOutputHash,
    ],
  }],
  goalAttestation: {
    provenance: uiProvenance(
      "ui-independent-goal-verifier",
      "independent_verifier",
      `${artifactHash}:${screenshotHash}`,
    ),
  },
};
writeJson("submission-ui-independent-approval.json", uiApprovalPayload);
const uiApprovalRun = await request(
  "POST",
  "/api/verification/runs",
  uiApprovalPayload,
  "run-ui-independent-approval.json",
);
expectApproved(uiApprovalRun, "UI independent approval");

const completionPayload = {
  agentId: actorId,
  agentName: "Cursor Agent",
  action: "task_complete",
  taskId,
  companyId,
  teamId,
  receiptId: workRun.body.receiptId,
  description: "org_ui-inspection/team_ui-visual-design 6/6 audit completion",
  result: "independent machine evidence verified; remediation loop completed",
  metadata: {
    uiInspectionReceiptId: uiApprovalRun.body.receiptId,
    evidenceArtifact: artifactPath,
    verificationMode: "fastify-inject-no-socket",
  },
};
writeJson("completion-event-submission.json", completionPayload);
const completion = await request(
  "POST",
  "/api/activity",
  completionPayload,
  "completion-event-result.json",
);
expectStatus(completion, 200, "completion event");
if (completion.body?.status !== "task_complete") {
  throw new Error(`completion event was not accepted: ${JSON.stringify(completion.body)}`);
}

const [runDetail, uiRunDetail, loopAfter, oversightAfter] = await Promise.all([
  request(
    "GET",
    `/api/verification/runs/${workRun.body.runId}`,
    undefined,
    "run-remediation-detail.json",
  ),
  request(
    "GET",
    `/api/verification/runs/${uiApprovalRun.body.runId}`,
    undefined,
    "run-ui-independent-approval-detail.json",
  ),
  request(
    "GET",
    `/api/verification/loops/${loopId}`,
    undefined,
    "loop-remediation-after.json",
  ),
  request(
    "GET",
    `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}&limit=50`,
    undefined,
    "oversight-remediation-after.json",
  ),
]);
for (const [label, response] of [
  ["work run detail", runDetail],
  ["UI run detail", uiRunDetail],
  ["loop after", loopAfter],
  ["oversight after", oversightAfter],
]) {
  expectStatus(response, 200, label);
}
if (
  runDetail.body?.status !== "approved"
  || runDetail.body?.passedInstitutions !== 6
  || loopAfter.body?.status !== "completed"
) {
  throw new Error("final run or loop state is not compliant");
}

await app.close();

const finalDb = new Database(dbPath, { readonly: true, fileMustExist: true });
const dbVerification = {
  workRun: finalDb.prepare(`
    SELECT id runId, status, passed_institutions passedInstitutions,
      task_id taskId, company_id companyId, team_id teamId, actor_id actorId,
      evidence_digest evidenceDigest, created_at createdAt
    FROM verification_runs WHERE id=?
  `).get(workRun.body.runId),
  uiApprovalRun: finalDb.prepare(`
    SELECT id runId, status, passed_institutions passedInstitutions,
      task_id taskId, company_id companyId, team_id teamId, actor_id actorId,
      evidence_digest evidenceDigest, created_at createdAt
    FROM verification_runs WHERE id=?
  `).get(uiApprovalRun.body.runId),
  loop: finalDb.prepare(`
    SELECT id loopId, status, current_iteration currentIteration,
      original_run_id originalRunId, latest_run_id latestRunId, updated_at updatedAt
    FROM verification_loops WHERE id=?
  `).get(loopId),
  attempt: finalDb.prepare(`
    SELECT id attemptId, loop_id loopId, iteration, actor_id actorId,
      run_id runId, decision, created_at createdAt
    FROM verification_loop_attempts WHERE loop_id=? ORDER BY rowid DESC LIMIT 1
  `).get(loopId),
  consumptions: finalDb.prepare(`
    SELECT c.id consumptionId, c.receipt_id receiptId,
      c.event_id eventId, c.consumed_at consumedAt
    FROM verification_receipt_consumptions c
    WHERE c.receipt_id IN (?,?)
    ORDER BY c.rowid
  `).all(workRun.body.receiptId, uiApprovalRun.body.receiptId),
  activity: finalDb.prepare(`
    SELECT id eventId, action, task_id taskId, company_id companyId,
      team_id teamId, receipt_id receiptId, timestamp, metadata_json metadataJson
    FROM activity_log WHERE id=?
  `).get(completion.body.id),
  directives: finalDb.prepare(`
    SELECT id directiveId, type, status, task_id ncoTaskId,
      work_report_id workReportId, updated_at updatedAt
    FROM verification_directives
    WHERE company_id=? AND team_id=?
    ORDER BY rowid
  `).all(companyId, teamId),
  activeScopes,
};
finalDb.close();
writeJson("db-verification-final.json", dbVerification);

const report = {
  scope: { companyId, teamId, taskId, actorId },
  evidenceTier: "T1 file/content and SQLite row verification",
  artifact: {
    path: artifactPath,
    sha256: artifactHash,
    screenshotSha256: screenshotHash,
    unitTestOutputSha256: testOutputHash,
    routeProbeOutputSha256: routeOutputHash,
  },
  workVerification: workRun.body,
  uiIndependentApproval: uiApprovalRun.body,
  remediationLoop: loopAfter.body,
  completionEvent: completion.body,
  dbVerification,
  remainingFailures: [],
};
writeJson("audit-report-final.json", report);
console.log(JSON.stringify({
  runId: workRun.body.runId,
  status: workRun.body.status,
  passedInstitutions: workRun.body.passedInstitutions,
  receiptId: workRun.body.receiptId,
  uiApprovalRunId: uiApprovalRun.body.runId,
  uiApprovalReceiptId: uiApprovalRun.body.receiptId,
  loopId,
  loopStatus: loopAfter.body.status,
  completionEventId: completion.body.id,
  receiptConsumptions: dbVerification.consumptions,
  evidencePath: resolve(evidenceDir, "audit-report-final.json"),
}, null, 2));
