import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

process.env.AX_API_TOKEN ||= "verification-http-test-token";
process.env.AX_VERIFICATION_SECRET ||= "verification-http-test-secret-32-bytes";
process.env.AX_DB_PATH = ":memory:";
process.env.AX_NO_LISTEN = "1";

const { app } = await import("./index.js");
const request = async (path: string, init?: RequestInit) => {
  const response = await app.inject({
    method: (init?.method || "GET") as any,
    url: path,
    headers: init?.headers as Record<string, string> | undefined,
    payload: init?.body as string | undefined,
  });
  return { status: response.statusCode, body: JSON.parse(response.body) as any };
};
const post = (path: string, body: unknown) => request(path, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const digest = (value: string | Buffer) => createHash("sha256").update(value as any).digest("hex");
const stamp = Date.now().toString(36);
const observedAt = new Date().toISOString();
const artifactPath = resolve("package.json");
const artifactHash = digest(await readFile(artifactPath));
const source = (producer: string) => ({
  kind: "ci",
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash: digest(`${producer}:${observedAt}`),
});
const taskId = `http-verification-${stamp}`;
const companyId = "nova-ax-verification-test";
const teamId = "http-integration";
const actorId = "codex";

const healthResponse = await app.inject({ method: "GET", url: "/api/health" });
assert.equal(healthResponse.statusCode, 200);
assert.ok(Buffer.byteLength(healthResponse.body) < 64 * 1024, "health response must remain bounded");
const healthBody = JSON.parse(healthResponse.body) as any;
assert.equal(healthBody.engines.verification.runtime.scopeRegistryReady, true);
assert.equal(healthBody.engines.verification.scopes, undefined);
assert.equal(healthBody.engines.verification.remediationLoops, undefined);

const before = await request("/api/dashboard");
assert.equal(before.status, 200);
const beforeCompleted = before.body.metrics.completedToday;

const unverified = await post("/api/activity", {
  agentId: actorId,
  agentName: "Codex",
  action: "task_complete",
  taskId: `${taskId}-unverified`,
  companyId,
  teamId,
  description: "unverified completion must be quarantined",
});
assert.equal(unverified.status, 409);
assert.equal(unverified.body.status, "verification_rejected");

const afterRejected = await request("/api/dashboard");
assert.equal(afterRejected.body.metrics.completedToday, beforeCompleted);

const metricSource = source("http-metrics-collector");
const testSource = source("http-ci-runner");
const verificationPayload = {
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
    provenance: { ...source("http-integrity-verifier"), kind: "independent_verifier" },
  },
  measurements: [{
    name: "verification-tests",
    unit: "assertions",
    baseline: 17,
    current: 26,
    target: 26,
    direction: "higher_is_better",
    sampleSize: 26,
    provenance: metricSource,
  }],
  testRuns: [{
    name: "build-and-verification-suite",
    exitCode: 0,
    durationMs: 2100,
    commandHash: digest("npm run build && npm run test:verification"),
    outputHash: digest("8 node tests plus 18 assertions passed"),
    provenance: testSource,
  }],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: digest("baseline=17,current=26,no-regression"),
    provenance: source("http-optimization-monitor"),
  },
  requirements: [{
    id: "http-completion-gate",
    satisfied: true,
    evidenceHashes: [artifactHash, metricSource.evidenceHash, testSource.evidenceHash],
  }],
  goalAttestation: {
    provenance: { ...source("http-goal-verifier"), kind: "independent_verifier" },
  },
  uiInspection: {
    required: false,
    reason: "The package manifest verification artifact has no user interface.",
    provenance: {
      ...source("http-ui-presence-classifier"),
      kind: "independent_verifier",
    },
  },
  selfReportedScore: 100,
  workJournal: "Ignored by policy.",
};
const verification = await post("/api/verification/runs", verificationPayload);
assert.equal(verification.status, 200);
assert.equal(verification.body.status, "approved");
assert.equal(verification.body.passedInstitutions, 6);
assert.ok(verification.body.receiptId);
const scoreBeforeCompletion = await request(`/api/agents/${actorId}`);
assert.equal(scoreBeforeCompletion.body.verifiedScore, 0);
assert.equal(scoreBeforeCompletion.body.totalTasks, 0);

const accepted = await post("/api/activity", {
  agentId: actorId,
  agentName: "Codex",
  action: "task_completed",
  taskId,
  companyId,
  teamId,
  receiptId: verification.body.receiptId,
  description: "verified completion HTTP integration test",
  result: "actual artifact and verification suite observed",
});
assert.equal(accepted.status, 200);
assert.equal(accepted.body.status, "task_complete");
const scoreAfterCompletion = await request(`/api/agents/${actorId}`);
assert.equal(scoreAfterCompletion.body.verifiedScore, 100);
assert.equal(scoreAfterCompletion.body.totalTasks, 1);

const reused = await post("/api/activity", {
  agentId: actorId,
  agentName: "Codex",
  action: "task_complete",
  taskId,
  companyId,
  teamId,
  receiptId: verification.body.receiptId,
  description: "receipt replay attempt",
});
assert.equal(reused.status, 409);
assert.match(reused.body.error, /already been consumed/);

const uiTaskId = `${taskId}-ui`;
const uiWorkPayload = structuredClone(verificationPayload);
uiWorkPayload.taskId = uiTaskId;
uiWorkPayload.uiInspection = {
  required: true,
  reason: "The tested software exposes an interactive browser user interface.",
  provenance: {
    ...source("http-ui-work-classifier"),
    kind: "independent_verifier",
  },
};
const uiWorkRun = await post("/api/verification/runs", uiWorkPayload);
assert.equal(uiWorkRun.status, 200);
assert.equal(uiWorkRun.body.status, "approved");

const beforeMissingUi = await request(`/api/agents/${actorId}`);
const missingUiReceipt = await post("/api/activity", {
  agentId: actorId,
  agentName: "Codex",
  action: "task_complete",
  taskId: uiTaskId,
  companyId,
  teamId,
  receiptId: uiWorkRun.body.receiptId,
  description: "UI completion without UI company approval must be quarantined",
});
assert.equal(missingUiReceipt.status, 409);
assert.match(missingUiReceipt.body.error, /independent UI inspection receipt/);
const afterMissingUi = await request(`/api/agents/${actorId}`);
assert.equal(afterMissingUi.body.totalTasks, beforeMissingUi.body.totalTasks);

const uiApprovalPayload = structuredClone(uiWorkPayload);
uiApprovalPayload.companyId = "org_ui-inspection";
uiApprovalPayload.teamId = "team_ui-audit-approval";
uiApprovalPayload.actorId = "cursor-agent";
uiApprovalPayload.uiInspection.provenance = {
  ...source("http-ui-approval-classifier"),
  kind: "independent_verifier",
};
Object.assign(uiApprovalPayload.uiInspection, {
  workEvidenceDigest: uiWorkRun.body.evidenceDigest,
});
uiApprovalPayload.testRuns[0].name = "playwright-browser-visual-e2e";
uiApprovalPayload.requirements[0].id = "ui_browser_e2e_gate";
const uiApprovalRun = await post("/api/verification/runs", uiApprovalPayload);
assert.equal(uiApprovalRun.status, 200);
assert.equal(uiApprovalRun.body.status, "approved");

const acceptedUi = await post("/api/activity", {
  agentId: actorId,
  agentName: "Codex",
  action: "task_complete",
  taskId: uiTaskId,
  companyId,
  teamId,
  receiptId: uiWorkRun.body.receiptId,
  description: "UI completion with independent UI company approval",
  metadata: {
    uiInspectionReceiptId: uiApprovalRun.body.receiptId,
    hasUi: false,
  },
});
assert.equal(acceptedUi.status, 200);
assert.equal(acceptedUi.body.status, "task_complete");
const afterAcceptedUi = await request(`/api/agents/${actorId}`);
assert.equal(afterAcceptedUi.body.totalTasks, beforeMissingUi.body.totalTasks + 1);

const after = await request("/api/dashboard");
assert.equal(after.body.metrics.completedToday, beforeCompleted + 2);

const rejectedPayload = structuredClone(verificationPayload);
rejectedPayload.measurements[0].current = 0;
rejectedPayload.testRuns[0].exitCode = 1;
rejectedPayload.requirements[0].satisfied = false;
const rejectedRun = await post("/api/verification/runs", rejectedPayload);
assert.equal(rejectedRun.status, 200);
assert.equal(rejectedRun.body.status, "rejected");
assert.equal(rejectedRun.body.passedInstitutions, 2);
assert.equal(rejectedRun.body.remediationLoop.status, "action_required");
assert.equal(rejectedRun.body.remediationLoop.currentIteration, 1);
assert.ok(rejectedRun.body.remediationLoop.actions.length >= 4);

const startedLoop = await post("/api/verification/loops", {
  runId: rejectedRun.body.runId,
  maxIterations: 3,
});
assert.equal(startedLoop.status, 409);
assert.equal(startedLoop.body.code, "LOOP_ALREADY_EXISTS");
const remediationLoop = rejectedRun.body.remediationLoop;

const fetchedLoop = await request(`/api/verification/loops/${remediationLoop.loopId}`);
assert.equal(fetchedLoop.status, 200);
assert.equal(fetchedLoop.body.loopId, remediationLoop.loopId);
const listedLoops = await request(`/api/verification/loops?companyId=${companyId}&teamId=${teamId}`);
assert.equal(listedLoops.status, 200);
assert.ok(listedLoops.body.some((loop: any) => loop.loopId === remediationLoop.loopId));

const approvedLoopRun = await post("/api/verification/runs", verificationPayload);
assert.equal(approvedLoopRun.status, 200);
assert.equal(approvedLoopRun.body.status, "approved");
const attemptCriteria = remediationLoop.actions.map((action: any) => {
  const result = approvedLoopRun.body.results.find(
    (item: any) => item.institution === action.institution
  );
  assert.ok(result?.evidenceRefs[0]);
  return { actionId: action.id, evidenceHashes: [result.evidenceRefs[0]] };
});
const wrongActorAttempt = await post(`/api/verification/loops/${remediationLoop.loopId}/attempts`, {
  actorId: "wrong-http-actor",
  runId: approvedLoopRun.body.runId,
  criteria: attemptCriteria,
});
assert.equal(wrongActorAttempt.status, 409);
assert.equal(wrongActorAttempt.body.code, "ACTOR_MISMATCH");

const completedLoop = await post(`/api/verification/loops/${remediationLoop.loopId}/attempts`, {
  actorId,
  runId: approvedLoopRun.body.runId,
  criteria: attemptCriteria,
});
assert.equal(completedLoop.status, 200);
assert.equal(completedLoop.body.status, "completed");
assert.equal(completedLoop.body.latestRunId, approvedLoopRun.body.runId);
const reusedLoop = await post(`/api/verification/loops/${remediationLoop.loopId}/attempts`, {
  actorId,
  runId: approvedLoopRun.body.runId,
  criteria: attemptCriteria,
});
assert.equal(reusedLoop.status, 409);
assert.equal(reusedLoop.body.code, "LOOP_TERMINAL");

const oversight = await request(`/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`);
assert.equal(oversight.status, 200);
assert.equal(oversight.body.commander, "Supreme Verification Commander");
assert.equal(oversight.body.institutions.length, 6);
assert.ok(oversight.body.totals.approved >= 1);
assert.ok(oversight.body.totals.consumedReceipts >= 1);
assert.ok(oversight.body.totals.completedRemediationLoops >= 1);
assert.ok(oversight.body.remediationLoops.some(
  (loop: any) => loop.loopId === remediationLoop.loopId && loop.status === "completed"
));

const policiesRes = await request("/api/verification/policies");
assert.equal(policiesRes.status, 200);
assert.deepEqual(policiesRes.body.topPriority, {
  rank: 1,
  absolute: true,
  mission: "전 조직 감사 준수는 절대 최우선 규정이다. 모든 현재·미래 활성 회사와 팀의 모든 작업 보고를 수신하고 의무 감사하여 6/6 통과시킨다.",
  allActiveCompanyAndTeamWorkReportsRequired: true,
  auditMandatory: true,
  sixOfSixPassIsPrimaryGoal: true,
  noCompletionOrScoreBeforePass: true,
  uiWorkRequiresUiInspectionCompanyPass: true,
  uiCompanyName: "UI회사",
  ncoPriority: 10,
});
assert.ok(policiesRes.body.topPriority.mission.includes("작업 보고를 수신"));
assert.ok(policiesRes.body.topPriority.mission.includes("의무 감사"));
assert.ok(policiesRes.body.topPriority.mission.includes("6/6 통과"));
assert.equal(policiesRes.body.topPriority.noCompletionOrScoreBeforePass, true);
assert.equal(policiesRes.body.completion.uiCompanyName, "UI회사");
assert.equal(policiesRes.body.completion.uiCompanyRequiredTeams.length, 9);
assert.equal(policiesRes.body.directiveDelivery.ncoPriority, 10);
assert.deepEqual(policiesRes.body.directiveDelivery.directiveOrder, ["remediation", "audit_required"]);

console.log("verification-http: unverified=409, six-of-six=approved, completion=200, replay=409, UI-missing=409, UI-bundle=200");
console.log("verification-loop-http: auto-start=200, duplicate-start=409, get=200, wrong-actor=409, attempt=200/completed, reuse=409");
console.log(JSON.stringify({
  runId: verification.body.runId,
  receiptId: verification.body.receiptId,
  remediationLoopId: remediationLoop.loopId,
  completedDelta: after.body.metrics.completedToday - beforeCompleted,
  consumedReceipts: oversight.body.totals.consumedReceipts,
  completedRemediationLoops: oversight.body.totals.completedRemediationLoops,
}));

await app.close();
