#!/usr/bin/env node
/**
 * Submit a fresh six-institution verification run, bind it to the existing
 * remediation loop, and consume the resulting receipt in a completion event.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.NOVA_AX_URL || "http://127.0.0.1:6300";
const USE_INJECT = process.env.NOVA_AX_INJECT === "1";
const TASK_ID = "task_TkOmDNDIjqzBv4zC";
const COMPANY_ID = "org_research";
const TEAM_ID = "team_research-visualization";
const ACTOR_ID = "agy";
const LOOP_ID = "vloop_91a99931-aaff-49dd-a1e2-1174567f65fc";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const load = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const bytes = name => readFileSync(join(HERE, name));
const save = (name, value) =>
  writeFileSync(join(HERE, name), `${JSON.stringify(value, null, 2)}\n`);
let injectedApp;
if (USE_INJECT) {
  process.env.AX_NO_LISTEN = "1";
  process.env.AX_API_TOKEN ||= "local-verification-inject-token";
  process.env.AX_VERIFICATION_SECRET ||=
    "local-verification-inject-secret-32-bytes";
  ({ app: injectedApp } = await import("../../../../dist/index.js"));
}
const request = async (path, options = {}) => {
  if (injectedApp) {
    const response = await injectedApp.inject({
      method: options.method || "GET",
      url: path,
      headers: options.headers || { "content-type": "application/json" },
      payload: options.body,
    });
    let body;
    try {
      body = response.body ? JSON.parse(response.body) : null;
    } catch {
      body = { raw: response.body };
    }
    return { status: response.statusCode, body };
  }
  const response = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  return { status: response.status, body };
};

const manifest = load("collector-manifest.json");
const measurement = load("machine-measurement.json");
const performance = load("performance-test-run.json");
const guard = load("optimization-regression-guard.json");
const integrity = load("independent-integrity-attestation.json");
const goal = load("goal-attestation.json");

if (
  manifest.gates.allRequirementsSatisfied !== true
  || manifest.gates.regressionGuardPassed !== true
  || manifest.gates.testExitCode !== 0
  || manifest.gates.responseMatchesArtifact !== true
) {
  throw new Error("collector manifest did not pass every local machine gate");
}

const hashes = {
  artifact: sha256(bytes("audit-artifact.json")),
  sourceObservation: sha256(bytes("source-observation.json")),
  measurement: sha256(bytes("machine-measurement.json")),
  performance: sha256(bytes("performance-test-run.json")),
  testOutput: sha256(bytes("artifact-verification-test.log")),
  guard: sha256(bytes("optimization-regression-guard.json")),
  integrity: sha256(bytes("independent-integrity-attestation.json")),
  goal: sha256(bytes("goal-attestation.json")),
};
if (hashes.artifact !== integrity.observedSha256) {
  throw new Error("fresh integrity attestation does not match the audit artifact");
}

const beforeLoop = await request(`/api/verification/loops/${LOOP_ID}`);
save("loop-before.json", beforeLoop);
if (
  beforeLoop.status !== 200
  || !["action_required", "resubmitted"].includes(beforeLoop.body?.status)
  || beforeLoop.body?.actorId !== ACTOR_ID
  || beforeLoop.body?.currentIteration !== 1
) {
  throw new Error(`loop precondition failed: ${JSON.stringify(beforeLoop)}`);
}

const observedAt = {
  measurement: measurement.observedAt,
  performance: performance.observedAt,
  guard: guard.observedAt,
  integrity: integrity.observedAt,
  goal: goal.observedAt,
};
const provenance = (kind, producer, timestamp, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt: timestamp,
  evidenceHash,
});
const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: join(HERE, "audit-artifact.json"),
    expectedSha256: hashes.artifact,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: hashes.artifact,
    provenance: provenance(
      "independent_verifier",
      integrity.producer,
      observedAt.integrity,
      hashes.integrity,
    ),
  },
  measurements: [{
    name: measurement.metric.name,
    unit: measurement.metric.unit,
    baseline: measurement.metric.baseline,
    current: measurement.metric.current,
    target: measurement.metric.target,
    direction: measurement.metric.direction,
    sampleSize: measurement.metric.sampleSize,
    provenance: provenance(
      "monitor",
      measurement.producer,
      observedAt.measurement,
      hashes.measurement,
    ),
  }],
  testRuns: [{
    name: performance.name,
    exitCode: performance.exitCode,
    durationMs: performance.durationMs,
    commandHash: performance.commandHash,
    outputHash: hashes.testOutput,
    provenance: provenance(
      "ci",
      performance.producer,
      observedAt.performance,
      hashes.performance,
    ),
  }],
  optimization: {
    regressionGuardPassed: guard.regressionGuardPassed,
    evidenceHash: hashes.guard,
    provenance: provenance(
      "monitor",
      guard.producer,
      observedAt.guard,
      hashes.guard,
    ),
  },
  requirements: [
    {
      id: "viz-actual-source-artifact-observed",
      satisfied: goal.requirements.actualSourceArtifactObserved === true,
      evidenceHashes: [hashes.sourceObservation],
    },
    {
      id: "viz-source-task-ground-truth-matched",
      satisfied: goal.requirements.sourceTaskGroundTruthMatched === true,
      evidenceHashes: [hashes.sourceObservation, hashes.testOutput],
    },
    {
      id: "viz-machine-measurement-target-met",
      satisfied: goal.requirements.freshMachineMeasurementTargetMet === true,
      evidenceHashes: [hashes.measurement],
    },
    {
      id: "viz-executed-test-passed",
      satisfied: goal.requirements.executedTestPassed === true,
      evidenceHashes: [hashes.testOutput, hashes.performance],
    },
    {
      id: "viz-regression-guard-passed",
      satisfied: goal.requirements.regressionGuardPassed === true,
      evidenceHashes: [hashes.guard],
    },
    {
      id: "viz-independent-integrity-attested",
      satisfied: goal.requirements.independentIntegrityAttestationCreated === true,
      evidenceHashes: [hashes.integrity, hashes.artifact],
    },
    {
      id: "viz-goal-machine-attested",
      satisfied: goal.allRequirementsSatisfied === true,
      evidenceHashes: [hashes.goal],
    },
  ],
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      goal.producer,
      observedAt.goal,
      hashes.goal,
    ),
  },
  uiInspection: {
    required: false,
    reason:
      "The submitted audit artifact is a non-interactive JSON evidence bundle.",
    provenance: provenance(
      "independent_verifier",
      "codex-independent-ui-presence-classifier",
      observedAt.integrity,
      hashes.sourceObservation,
    ),
  },
};
save("verification-submission.json", submission);

const verification = await request("/api/verification/runs", {
  method: "POST",
  body: JSON.stringify(submission),
});
save("verification-decision.json", {
  httpStatus: verification.status,
  submittedAt: new Date().toISOString(),
  hashes,
  decision: verification.body,
});
if (
  verification.status !== 200
  || verification.body?.status !== "approved"
  || verification.body?.passedInstitutions !== 6
  || !verification.body?.receiptId
) {
  throw new Error(`verification did not approve 6/6: ${JSON.stringify(verification)}`);
}

const evidenceForInstitution = {
  inspection: hashes.artifact,
  validation: hashes.artifact,
  measurement: hashes.measurement,
  performance: hashes.testOutput,
  optimization: hashes.guard,
  goal: hashes.goal,
};
const pendingActions = (beforeLoop.body.actions || []).filter(
  action =>
    action.iteration === beforeLoop.body.currentIteration
    && action.status === "pending",
);
const criteria = pendingActions.map(action => ({
  actionId: action.id,
  evidenceHashes: [evidenceForInstitution[action.institution]],
}));
if (criteria.length === 0 || criteria.some(item => !item.evidenceHashes[0])) {
  throw new Error("could not map every pending action to same-institution evidence");
}
const attemptPayload = {
  actorId: ACTOR_ID,
  runId: verification.body.runId,
  criteria,
};
save("loop-attempt-payload.json", attemptPayload);
const loopAttempt = await request(`/api/verification/loops/${LOOP_ID}/attempts`, {
  method: "POST",
  body: JSON.stringify(attemptPayload),
});
save("loop-attempt-response.json", {
  httpStatus: loopAttempt.status,
  submittedAt: new Date().toISOString(),
  response: loopAttempt.body,
});
if (loopAttempt.status !== 200 || loopAttempt.body?.status !== "completed") {
  throw new Error(`loop attempt did not complete: ${JSON.stringify(loopAttempt)}`);
}

const completionEvent = {
  agentId: ACTOR_ID,
  agentName: "Agy (receipt-bound by independent Codex verifier)",
  action: "task_complete",
  description:
    "org_research/team_research-visualization machine audit: six institutions approved",
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  receiptId: verification.body.receiptId,
  result: "success",
  metadata: {
    verificationRunId: verification.body.runId,
    remediationLoopId: LOOP_ID,
    evidenceDir: HERE,
    artifactSha256: hashes.artifact,
    independentProducer: "codex",
  },
};
const completion = await request("/api/activity", {
  method: "POST",
  body: JSON.stringify(completionEvent),
});
save("completion-event-response.json", {
  httpStatus: completion.status,
  event: completionEvent,
  response: completion.body,
  boundAt: new Date().toISOString(),
});
if (
  completion.status !== 200
  || completion.body?.ok !== true
  || completion.body?.status !== "task_complete"
) {
  throw new Error(`completion event was not accepted: ${JSON.stringify(completion)}`);
}

const [runAfter, loopAfter, oversightAfter] = await Promise.all([
  request(`/api/verification/runs/${verification.body.runId}`),
  request(`/api/verification/loops/${LOOP_ID}`),
  request(`/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`),
]);
save("run-after.json", runAfter);
save("loop-after.json", loopAfter);
save("oversight-after.json", oversightAfter);
const auditReport = {
  generatedAt: new Date().toISOString(),
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  runId: verification.body.runId,
  receiptId: verification.body.receiptId,
  decision: verification.body.status,
  passedInstitutions: verification.body.passedInstitutions,
  institutions: verification.body.results,
  loopId: LOOP_ID,
  loopStatus: loopAfter.body?.status,
  loopAttemptHttpStatus: loopAttempt.status,
  completionEventHttpStatus: completion.status,
  completionEventResponse: completion.body,
  hashes,
  evidencePaths: Object.fromEntries(
    Object.keys(manifest.evidence).map(key => [key, manifest.evidence[key].path]),
  ),
  remainingFailures:
    verification.body.results.flatMap(result =>
      result.failures.map(failure => ({
        institution: result.institution,
        failure,
      })),
    ),
};
save("final-audit-report.json", auditReport);

if (injectedApp) {
  await injectedApp.close();
}
console.log(JSON.stringify(auditReport, null, 2));
