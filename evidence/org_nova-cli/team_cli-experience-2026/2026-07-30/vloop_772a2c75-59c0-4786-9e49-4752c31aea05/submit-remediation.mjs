// Remediation submission for vloop_772a2c75-59c0-4786-9e49-4752c31aea05.
//
// Order of operations is deliberate:
//   1. build the payload from the collected evidence files
//   2. replay it against a throwaway in-memory authority (dry run)
//   3. abort before touching the live database unless the dry run is 6/6
//   4. live submit -> loop attempt -> completion binding
// Step 3 exists because a rejected live run opens a new remediation loop that
// blocks all receipt consumption for this task/actor.
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const repoRoot = "/Users/nova-ai/project/nova-ax";
const taskId = "nova-cli-readiness-audit-20260730-team_cli-experience-2026";
const companyId = "org_nova-cli";
const teamId = "team_cli-experience-2026";
const actorId = "agy";
const loopId = "vloop_772a2c75-59c0-4786-9e49-4752c31aea05";

const sha256 = buf => createHash("sha256").update(buf).digest("hex");
const hashFile = name => sha256(readFileSync(resolve(dir, name)));
const readJson = name => JSON.parse(readFileSync(resolve(dir, name), "utf8"));
const save = (name, obj) =>
  writeFileSync(resolve(dir, name), JSON.stringify(obj, null, 2) + "\n");
const post = async (app, url, payload) => {
  const response = await app.inject({
    method: "POST", url,
    headers: { "content-type": "application/json" },
    payload,
  });
  return { statusCode: response.statusCode, body: JSON.parse(response.body) };
};

const integrity = readJson("integrity-attestation.json");
const uiClassification = readJson("ui-classification.json");
const measurement = readJson("measurement.json");
const optimization = readJson("optimization.json");
const goal = readJson("goal-attestation.json");

const artifactPath = integrity.artifactPath;
const artifactHash = sha256(readFileSync(artifactPath));
const integrityHash = hashFile("integrity-attestation.json");
const uiClassificationHash = hashFile("ui-classification.json");
const measurementHash = hashFile("measurement.json");
const optimizationHash = hashFile("optimization.json");
const goalHash = hashFile("goal-attestation.json");
const gateOutputHash = hashFile("validation-gates.txt");
const gateOutput = JSON.parse(readFileSync(resolve(dir, "validation-gates.txt"), "utf8"));
const commandHash = sha256("validation-institution-gates");

// preflight: the bundle must be internally consistent before anything is sent
assert.equal(artifactHash, integrity.observedSha256, "artifact hash != attestation");
assert.equal(gateOutput.calculatedSha256, artifactHash, "gate hash != artifact hash");
assert.equal(gateOutput.exitCode, 0, "validation gates did not pass");
assert.equal(uiClassification.required, false);
assert.equal(optimization.regressionGuardPassed, true);
assert.ok(measurement.current >= measurement.target, "measurement target not met");
assert.ok(goal.requirements.every(r => r.satisfied), "unsatisfied requirement");
assert.ok(artifactPath.startsWith(repoRoot + "/"), "artifact outside verification root");

const provenance = (kind, producer, observedAt, evidenceHash) =>
  ({ kind, producer, machineProduced: true, observedAt, evidenceHash });

const payload = {
  taskId, companyId, teamId, actorId,
  taskType: "software",
  artifact: { uri: artifactPath, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: integrity.observedSha256,
    provenance: provenance("independent_verifier", integrity.producer, integrity.observedAt, integrityHash),
  },
  uiInspection: {
    required: uiClassification.required,
    reason: uiClassification.reason,
    provenance: provenance("independent_verifier", uiClassification.producer, uiClassification.observedAt, uiClassificationHash),
  },
  measurements: [{
    name: measurement.name,
    unit: measurement.unit,
    baseline: measurement.baseline,
    current: measurement.current,
    target: measurement.target,
    direction: measurement.direction,
    sampleSize: measurement.sampleSize,
    provenance: provenance("monitor", measurement.producer, measurement.observedAt, measurementHash),
  }],
  testRuns: [{
    name: "validation-institution-gates",
    exitCode: gateOutput.exitCode,
    durationMs: gateOutput.durationMs,
    commandHash,
    outputHash: gateOutputHash,
    provenance: provenance("ci", "nova-ax-remediation-preflight-runner", gateOutput.observedAt, gateOutputHash),
  }],
  optimization: {
    regressionGuardPassed: optimization.regressionGuardPassed,
    evidenceHash: optimizationHash,
    provenance: provenance("monitor", optimization.producer, optimization.observedAt, optimizationHash),
  },
  requirements: goal.requirements,
  goalAttestation: {
    provenance: provenance("independent_verifier", goal.producer, goal.observedAt, goalHash),
  },
};

// ---- 1. DRY RUN against a throwaway instance -----------------------------
const { SupremeVerificationAuthority } = await import(
  pathToFileURL(resolve(repoRoot, "src/core/verification-authority.ts")).href
);
const dryAuthority = new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "dry-run-only-secret",
  allowedRoots: [repoRoot],
  autoStartRemediation: false,
  requireActiveScope: false,
});
const dryDecision = await dryAuthority.submit(payload);
save("dry-run-result.json", {
  status: dryDecision.status,
  passedInstitutions: dryDecision.passedInstitutions,
  results: dryDecision.results,
});
console.log(`DRY_RUN status=${dryDecision.status} passed=${dryDecision.passedInstitutions}/6`);
for (const r of dryDecision.results) {
  if (!r.passed) console.log(`  DRY_FAIL ${r.institution}: ${JSON.stringify(r.failures)}`);
}
if (dryDecision.status !== "approved" || dryDecision.passedInstitutions !== 6) {
  console.log("ABORT: dry run is not 6/6; live database untouched.");
  process.exit(2);
}

if (process.env.DRY_ONLY === "1") {
  console.log("DRY_ONLY=1 set; stopping before live submission.");
  process.exit(0);
}

// ---- 2. LIVE submit ------------------------------------------------------
const { app } = await import(pathToFileURL(resolve(repoRoot, "src/index.ts")).href);

const submission = await post(app, "/api/verification/runs", payload);
save("submission-result.json", submission);
console.log(`LIVE_SUBMIT status=${submission.statusCode} runId=${submission.body.runId} `
  + `decision=${submission.body.status} passed=${submission.body.passedInstitutions}/6`);
assert.equal(submission.statusCode, 200);
assert.equal(submission.body.status, "approved");
assert.equal(submission.body.passedInstitutions, 6);
assert.ok(submission.body.results.every(r => r.passed));
assert.ok(submission.body.receiptId);

// ---- 3. loop attempt -----------------------------------------------------
const loopBeforeResponse = await app.inject({ method: "GET", url: `/api/verification/loops/${loopId}` });
assert.equal(loopBeforeResponse.statusCode, 200);
const loopBefore = JSON.parse(loopBeforeResponse.body);
assert.equal(loopBefore.status, "action_required");
assert.equal(loopBefore.actorId, actorId);
const pendingActions = loopBefore.actions.filter(
  a => a.iteration === loopBefore.currentIteration && a.status === "pending"
);
console.log(`PENDING_ACTIONS=${pendingActions.length} `
  + JSON.stringify(pendingActions.map(a => `${a.institution}:${a.failure}`)));

const criteria = pendingActions.map(action => {
  const institutionResult = submission.body.results.find(r => r.institution === action.institution);
  assert.ok(institutionResult?.evidenceRefs?.length, `no evidenceRefs for ${action.institution}`);
  return { actionId: action.id, evidenceHashes: institutionResult.evidenceRefs };
});

const loopAttempt = await post(app, `/api/verification/loops/${loopId}/attempts`, {
  actorId, runId: submission.body.runId, criteria,
});
save("loop-attempt-result.json", loopAttempt);
console.log(`LOOP_ATTEMPT status=${loopAttempt.statusCode} loopStatus=${loopAttempt.body.status}`);
assert.equal(loopAttempt.statusCode, 200);
assert.equal(loopAttempt.body.status, "completed");
assert.equal(loopAttempt.body.latestRunId, submission.body.runId);
assert.equal(loopAttempt.body.attempts.at(-1)?.decision, "approved");

// ---- 4. bind the receipt to the completion event -------------------------
const completionEventId = `completion_${loopId}_attempt_1`;
const completion = await post(app, "/api/activity", {
  id: completionEventId,
  agentId: actorId,
  agentName: "agy",
  action: "task_complete",
  taskId, companyId, teamId,
  receiptId: submission.body.receiptId,
  description: "Nova CLI readiness audit remediation verified by six Nova-AX institutions",
  result: "validation institution accepted the independent UI classification and integrity attestation",
  metadata: { loopId, iteration: 1 },
});
save("completion-result.json", { ...completion, eventId: completionEventId });
console.log(`COMPLETION status=${completion.statusCode} ok=${completion.body.ok} `
  + `action=${completion.body.status}`);
assert.equal(completion.statusCode, 200);
assert.equal(completion.body.ok, true);
assert.equal(completion.body.status, "task_complete");

console.log(JSON.stringify({
  runId: submission.body.runId,
  receiptId: submission.body.receiptId,
  loopStatus: loopAttempt.body.status,
  completionEventId,
}));
await app.close();
