/**
 * Verification remediation loop — HTTP route coverage with auto-start disabled.
 *
 * The default-configuration HTTP test (src/test-verification-http.ts) can only
 * observe POST /api/verification/loops on its 409 duplicate path, because a
 * rejected run always auto-starts its loop. This suite disables auto-start so
 * the manual start route is exercised for real 200/400/404/409 responses, and
 * drives a full action_required -> action_required -> exhausted progression
 * over HTTP.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

process.env.AX_API_TOKEN ||= "verification-loop-http-test-token";
process.env.AX_VERIFICATION_SECRET ||= "verification-loop-http-test-secret-32-bytes";
process.env.AX_DB_PATH = ":memory:";
process.env.AX_NO_LISTEN = "1";
process.env.AX_REMEDIATION_AUTO_START = "0";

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
const companyId = "nova-ax-loop-http-test";
const teamId = "loop-http-integration";
const actorId = "verification-loop-http-runner";

const metricSource = source("loop-http-metrics-collector");
const testSource = source("loop-http-ci-runner");
const approvedPayload = (taskId: string) => ({
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "software",
  artifact: { uri: artifactPath, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: { ...source("loop-http-integrity-verifier"), kind: "independent_verifier" },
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
    outputHash: digest("loop http suite passed"),
    provenance: testSource,
  }],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: digest("baseline=17,current=26,no-regression"),
    provenance: source("loop-http-optimization-monitor"),
  },
  requirements: [{
    id: "loop-http-completion-gate",
    satisfied: true,
    evidenceHashes: [artifactHash, metricSource.evidenceHash, testSource.evidenceHash],
  }],
  goalAttestation: {
    provenance: { ...source("loop-http-goal-verifier"), kind: "independent_verifier" },
  },
  uiInspection: {
    required: false,
    reason: "The loop HTTP package fixture has no user interface.",
    provenance: {
      ...source("loop-http-ui-presence-classifier"),
      kind: "independent_verifier",
    },
  },
  selfReportedScore: 100,
  workJournal: "Ignored by policy.",
});
const rejectedPayload = (taskId: string) => {
  const payload = structuredClone(approvedPayload(taskId));
  payload.measurements[0].current = 0;
  payload.testRuns[0].exitCode = 1;
  payload.requirements[0].satisfied = false;
  return payload;
};
const criteriaFor = (actions: any[], run: any) => actions.map(action => {
  const result = run.results.find((item: any) => item.institution === action.institution);
  assert.ok(result?.evidenceRefs[0], `${action.institution} must expose attempt evidence`);
  return { actionId: action.id, evidenceHashes: [result.evidenceRefs[0]] };
});
const pendingActions = (loop: any) => loop.actions.filter(
  (action: any) => action.iteration === loop.currentIteration && action.status === "pending"
);

// Auto-start is off, so a rejected run carries no loop and the manual route owns start.
const loopTaskId = `loop-http-manual-${stamp}`;
const sourceRun = await post("/api/verification/runs", rejectedPayload(loopTaskId));
assert.equal(sourceRun.status, 200);
assert.equal(sourceRun.body.status, "rejected");
assert.equal(sourceRun.body.passedInstitutions, 2);
assert.equal(sourceRun.body.remediationLoop, undefined);
const listedBeforeStart = await request(`/api/verification/loops?companyId=${companyId}&teamId=${teamId}`);
assert.equal(listedBeforeStart.status, 200);
assert.deepEqual(listedBeforeStart.body, []);

// 400 — maxIterations outside 1..20.
const overflowStart = await post("/api/verification/loops", {
  runId: sourceRun.body.runId,
  maxIterations: 21,
});
assert.equal(overflowStart.status, 400);
assert.equal(overflowStart.body.code, "INVALID_MAX_ITERATIONS");

// 404 — unknown run.
const missingStart = await post("/api/verification/loops", { runId: `vrun_missing-${stamp}` });
assert.equal(missingStart.status, 404);
assert.equal(missingStart.body.code, "RUN_NOT_FOUND");

// 409 — an approved run can never source a remediation loop.
const approvedSourceRun = await post("/api/verification/runs", approvedPayload(`loop-http-approved-${stamp}`));
assert.equal(approvedSourceRun.status, 200);
assert.equal(approvedSourceRun.body.status, "approved");
const approvedStart = await post("/api/verification/loops", { runId: approvedSourceRun.body.runId });
assert.equal(approvedStart.status, 409);
assert.equal(approvedStart.body.code, "SOURCE_RUN_APPROVED");

// 200 — manual start returns the full action_required loop body.
const started = await post("/api/verification/loops", {
  runId: sourceRun.body.runId,
  maxIterations: 2,
});
assert.equal(started.status, 200);
assert.equal(started.body.status, "action_required");
assert.equal(started.body.originalRunId, sourceRun.body.runId);
assert.equal(started.body.taskId, loopTaskId);
assert.equal(started.body.ownerCompanyId, companyId);
assert.equal(started.body.ownerTeamId, teamId);
assert.equal(started.body.actorId, actorId);
assert.equal(started.body.currentIteration, 1);
assert.equal(started.body.maxIterations, 2);
assert.equal(started.body.latestRunId, undefined);
assert.deepEqual(started.body.attempts, []);
assert.ok(started.body.actions.length >= 4);
for (const action of started.body.actions) {
  assert.equal(action.loopId, started.body.loopId);
  assert.equal(action.iteration, 1);
  assert.equal(action.ownerCompanyId, companyId);
  assert.equal(action.ownerTeamId, teamId);
  assert.equal(action.status, "pending");
  assert.ok(action.failure.length > 0);
  assert.match(action.action, /Reported failure:/);
  assert.match(action.passCriteria, /later verification run/);
  assert.ok(action.evidenceRequired.length >= 2);
}
const loopId = started.body.loopId;

// 409 — the same rejected run cannot start a second loop.
const duplicateStart = await post("/api/verification/loops", { runId: sourceRun.body.runId });
assert.equal(duplicateStart.status, 409);
assert.equal(duplicateStart.body.code, "LOOP_ALREADY_EXISTS");

// GET detail + list.
const fetched = await request(`/api/verification/loops/${loopId}`);
assert.equal(fetched.status, 200);
assert.equal(fetched.body.loopId, loopId);
assert.equal(fetched.body.actions.length, started.body.actions.length);
const missingLoop = await request(`/api/verification/loops/vloop_missing-${stamp}`);
assert.equal(missingLoop.status, 404);
const listed = await request(`/api/verification/loops?companyId=${companyId}&teamId=${teamId}`);
assert.equal(listed.status, 200);
assert.ok(listed.body.some((loop: any) => loop.loopId === loopId));

// Attempt 1 — a still-rejected run advances the loop to iteration 2 over HTTP.
const secondRun = await post("/api/verification/runs", rejectedPayload(loopTaskId));
assert.equal(secondRun.status, 200);
assert.equal(secondRun.body.status, "rejected");
const firstAttempt = await post(`/api/verification/loops/${loopId}/attempts`, {
  actorId,
  runId: secondRun.body.runId,
  criteria: criteriaFor(pendingActions(started.body), secondRun.body),
});
assert.equal(firstAttempt.status, 200);
assert.equal(firstAttempt.body.status, "action_required");
assert.equal(firstAttempt.body.currentIteration, 2);
assert.equal(firstAttempt.body.latestRunId, secondRun.body.runId);
assert.equal(firstAttempt.body.attempts.length, 1);
assert.equal(firstAttempt.body.attempts[0].iteration, 1);
assert.equal(firstAttempt.body.attempts[0].decision, "rejected");
assert.ok(pendingActions(firstAttempt.body).length >= 4);
assert.ok(firstAttempt.body.actions.every(
  (action: any) => action.iteration !== 1 || action.status !== "pending"
));

// 409 — a run already consumed by this loop cannot be replayed.
const replayAttempt = await post(`/api/verification/loops/${loopId}/attempts`, {
  actorId,
  runId: secondRun.body.runId,
  criteria: criteriaFor(pendingActions(firstAttempt.body), secondRun.body),
});
assert.equal(replayAttempt.status, 409);
assert.equal(replayAttempt.body.code, "DUPLICATE_ATTEMPT");

// Attempt 2 — maxIterations=2 is reached, so a rejected run exhausts the loop.
const thirdRun = await post("/api/verification/runs", rejectedPayload(loopTaskId));
assert.equal(thirdRun.status, 200);
assert.equal(thirdRun.body.status, "rejected");
const exhaustingAttempt = await post(`/api/verification/loops/${loopId}/attempts`, {
  actorId,
  runId: thirdRun.body.runId,
  criteria: criteriaFor(pendingActions(firstAttempt.body), thirdRun.body),
});
assert.equal(exhaustingAttempt.status, 200);
assert.equal(exhaustingAttempt.body.status, "exhausted");
assert.equal(exhaustingAttempt.body.currentIteration, 2);
assert.equal(exhaustingAttempt.body.attempts.length, 2);
assert.ok(exhaustingAttempt.body.actions.every((action: any) => action.status !== "pending"));

// 409 — an exhausted loop cannot be reused.
const fourthRun = await post("/api/verification/runs", approvedPayload(loopTaskId));
assert.equal(fourthRun.status, 200);
const terminalAttempt = await post(`/api/verification/loops/${loopId}/attempts`, {
  actorId,
  runId: fourthRun.body.runId,
  criteria: [{ actionId: started.body.actions[0].id, evidenceHashes: [artifactHash] }],
});
assert.equal(terminalAttempt.status, 409);
assert.equal(terminalAttempt.body.code, "LOOP_TERMINAL");

// Oversight must expose the exhausted loop and its totals; receipts stay untouched.
const oversight = await request(`/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`);
assert.equal(oversight.status, 200);
assert.equal(oversight.body.totals.exhaustedRemediationLoops, 1);
assert.equal(oversight.body.totals.activeRemediationLoops, 0);
assert.ok(oversight.body.remediationLoops.some(
  (loop: any) => loop.loopId === loopId && loop.status === "exhausted"
));
assert.ok(oversight.body.nextActions.every((action: any) => action.loopId !== loopId));

const policies = await request("/api/verification/policies");
assert.equal(policies.status, 200);
assert.equal(policies.body.remediationLoop.autoStartOnRejectedAudit, false);
assert.equal(
  policies.body.remediationLoop.receiptBoundary,
  "loops never issue, replace, or consume completion receipts"
);

console.log(
  "verification-loop-http(auto-start off): start=200, overflow=400, unknown-run=404, "
  + "approved-source=409, duplicate-start=409, get=200/404, attempt=200/iteration-2, "
  + "replay=409, exhausted=200, terminal-reuse=409"
);
console.log(JSON.stringify({
  loopId,
  startedActions: started.body.actions.length,
  iterationAfterFirstAttempt: firstAttempt.body.currentIteration,
  finalStatus: exhaustingAttempt.body.status,
  exhaustedRemediationLoops: oversight.body.totals.exhaustedRemediationLoops,
}));

await app.close();
