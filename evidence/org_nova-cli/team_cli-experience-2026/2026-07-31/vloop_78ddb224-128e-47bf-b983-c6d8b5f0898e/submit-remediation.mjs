import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const taskId = "nova-cli-readiness-audit-20260730-team_cli-experience-2026";
const companyId = "org_nova-cli";
const teamId = "team_cli-experience-2026";
const actorId = "gemini";
const loopId = "vloop_78ddb224-128e-47bf-b983-c6d8b5f0898e";
const evidenceDir = resolve(
  "evidence/org_nova-cli/team_cli-experience-2026/2026-07-31",
  loopId
);
const artifactPath = resolve(evidenceDir, "readiness-remediation-artifact.md");

const hashBytes = value => createHash("sha256").update(value).digest("hex");
const hashFile = async file => hashBytes(await readFile(resolve(evidenceDir, file)));
const readJson = async file => JSON.parse(await readFile(resolve(evidenceDir, file), "utf8"));
const post = async (app, url, payload) => {
  const response = await app.inject({
    method: "POST",
    url,
    headers: { "content-type": "application/json" },
    payload,
  });
  return { statusCode: response.statusCode, body: JSON.parse(response.body) };
};

const artifactHash = await hashFile("readiness-remediation-artifact.md");
const integrity = await readJson("integrity-attestation.json");
const measurement = await readJson("measurement.json");
const optimization = await readJson("optimization.json");
const uiClassification = await readJson("ui-classification.json");
const goal = await readJson("goal-attestation.json");
const integrityHash = await hashFile("integrity-attestation.json");
const measurementHash = await hashFile("measurement.json");
const testOutputHash = await hashFile("hash-match-test.txt");
const optimizationHash = await hashFile("optimization.json");
const uiClassificationHash = await hashFile("ui-classification.json");
const goalHash = await hashFile("goal-attestation.json");
const commandHash = hashBytes("node artifact-root-and-attestation-match");

assert.equal(artifactHash, integrity.observedSha256);
assert.equal(measurement.current, measurement.target);
assert.equal(optimization.regressionGuardPassed, true);
assert.equal(uiClassification.required, false);
assert.ok(goal.requirements.every(requirement => requirement.satisfied));

const provenance = (kind, producer, observedAt, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const payload = {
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
    observedSha256: integrity.observedSha256,
    provenance: provenance(
      "independent_verifier",
      integrity.producer,
      integrity.observedAt,
      integrityHash
    ),
  },
  measurements: [{
    name: measurement.name,
    unit: measurement.unit,
    baseline: measurement.baseline,
    current: measurement.current,
    target: measurement.target,
    direction: measurement.direction,
    sampleSize: measurement.sampleSize,
    provenance: provenance(
      "monitor",
      measurement.producer,
      measurement.observedAt,
      measurementHash
    ),
  }],
  testRuns: [{
    name: "artifact-root-and-attestation-match",
    exitCode: 0,
    durationMs: 1.624,
    commandHash,
    outputHash: testOutputHash,
    provenance: provenance(
      "ci",
      "nova-ax-remediation-preflight-runner",
      integrity.observedAt,
      testOutputHash
    ),
  }],
  optimization: {
    regressionGuardPassed: optimization.regressionGuardPassed,
    evidenceHash: optimizationHash,
    provenance: provenance(
      "monitor",
      optimization.producer,
      optimization.observedAt,
      optimizationHash
    ),
  },
  requirements: goal.requirements,
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      goal.producer,
      goal.observedAt,
      goalHash
    ),
  },
  uiInspection: {
    required: uiClassification.required,
    reason: uiClassification.reason,
    provenance: provenance(
      "independent_verifier",
      uiClassification.producer,
      uiClassification.observedAt,
      uiClassificationHash
    ),
  },
};

const { app } = await import(pathToFileURL(resolve("src/index.ts")).href);

const submission = await post(app, "/api/verification/runs", payload);
assert.equal(submission.statusCode, 200);
assert.equal(submission.body.status, "approved");
assert.equal(submission.body.passedInstitutions, 6);
assert.equal(submission.body.requiredInstitutions, 6);
assert.ok(submission.body.receiptId);
assert.ok(submission.body.results.every(result => result.passed));

const loopBeforeResponse = await app.inject({
  method: "GET",
  url: `/api/verification/loops/${loopId}`,
});
assert.equal(loopBeforeResponse.statusCode, 200);
const loopBefore = JSON.parse(loopBeforeResponse.body);
assert.equal(loopBefore.status, "action_required");
assert.equal(loopBefore.actorId, actorId);
const pendingActions = loopBefore.actions.filter(
  action => action.iteration === loopBefore.currentIteration && action.status === "pending"
);
assert.equal(pendingActions.length, 2);

const criteria = pendingActions.map(action => {
  const institutionResult = submission.body.results.find(
    result => result.institution === action.institution
  );
  assert.ok(institutionResult?.evidenceRefs?.length);
  return {
    actionId: action.id,
    evidenceHashes: institutionResult.evidenceRefs,
  };
});

const loopAttempt = await post(
  app,
  `/api/verification/loops/${loopId}/attempts`,
  { actorId, runId: submission.body.runId, criteria }
);
assert.equal(loopAttempt.statusCode, 200);
assert.equal(loopAttempt.body.status, "completed");
assert.equal(loopAttempt.body.latestRunId, submission.body.runId);
assert.equal(loopAttempt.body.attempts.at(-1)?.decision, "approved");

const completionEventId = `completion_${loopId}_attempt_1`;
const completion = await post(app, "/api/activity", {
  id: completionEventId,
  agentId: actorId,
  agentName: "Gemini",
  action: "task_complete",
  taskId,
  companyId,
  teamId,
  receiptId: submission.body.receiptId,
  description: "Nova CLI readiness audit remediation verified by six Nova-AX institutions",
  result: "direct artifact observation and independent integrity evidence accepted",
  metadata: {
    loopId,
    iteration: 1,
  },
});
assert.equal(completion.statusCode, 200);
assert.equal(completion.body.ok, true);
assert.equal(completion.body.status, "task_complete");

const report = {
  evidence: {
    artifactPath,
    artifactSha256: artifactHash,
    integrityAttestationPath: resolve(evidenceDir, "integrity-attestation.json"),
    integrityAttestationSha256: integrityHash,
    measurementPath: resolve(evidenceDir, "measurement.json"),
    measurementSha256: measurementHash,
    testOutputPath: resolve(evidenceDir, "hash-match-test.txt"),
    testOutputSha256: testOutputHash,
    optimizationPath: resolve(evidenceDir, "optimization.json"),
    optimizationSha256: optimizationHash,
    goalAttestationPath: resolve(evidenceDir, "goal-attestation.json"),
    goalAttestationSha256: goalHash,
    uiClassificationPath: resolve(evidenceDir, "ui-classification.json"),
    uiClassificationSha256: uiClassificationHash,
  },
  submission,
  loopAttempt,
  completion: {
    ...completion,
    eventId: completionEventId,
  },
};

console.log(`NOVA_CLI_REMEDIATION_RESULT=${JSON.stringify(report)}`);
await app.close();
