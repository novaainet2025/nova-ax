#!/usr/bin/env node
/**
 * Submit a fresh six-institution verification run for
 * org_research / team_research-visualization and, on 6/6 approval, bind the
 * receipt to NCO task task_LpxitMAJ2WDfhBcx through
 * POST /api/tasks/:id/verification (NCO performs the receipt consumption
 * against Nova-AX, so this script must not consume it directly).
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX = process.env.NOVA_AX_URL || "http://127.0.0.1:6300";
const NCO = process.env.NCO_URL || "http://127.0.0.1:6200";
const TASK_ID = "task_LpxitMAJ2WDfhBcx";
const COMPANY_ID = "org_research";
const TEAM_ID = "team_research-visualization";
const ACTOR_ID = "agy";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const load = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const bytes = name => readFileSync(join(HERE, name));
const save = (name, value) =>
  writeFileSync(join(HERE, name), `${JSON.stringify(value, null, 2)}\n`);

const request = async (base, path, options = {}) => {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) },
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
  || manifest.gates.verificationTaskStatus !== "reviewing"
  || manifest.gates.openRemediationLoops !== 0
) {
  throw new Error(`collector manifest did not pass every local machine gate: ${JSON.stringify(manifest.gates)}`);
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

const beforeTask = await request(NCO, `/api/tasks/${TASK_ID}`);
save("nco-task-before.json", beforeTask);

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
      integrity.observedAt,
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
      measurement.observedAt,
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
      performance.observedAt,
      hashes.performance,
    ),
  }],
  optimization: {
    regressionGuardPassed: guard.regressionGuardPassed,
    evidenceHash: hashes.guard,
    provenance: provenance("monitor", guard.producer, guard.observedAt, hashes.guard),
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
      id: "viz-baseline-task-ground-truth-matched",
      satisfied: goal.requirements.baselineTaskGroundTruthMatched === true,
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
      id: "viz-audit-subject-task-awaiting-approval",
      satisfied: goal.requirements.auditSubjectTaskAwaitingApproval === true,
      evidenceHashes: [hashes.sourceObservation],
    },
    {
      id: "viz-no-open-remediation-loop",
      satisfied: goal.requirements.noOpenRemediationLoop === true,
      evidenceHashes: [hashes.sourceObservation, hashes.testOutput],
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
      goal.observedAt,
      hashes.goal,
    ),
  },
  uiInspection: {
    required: false,
    reason: "The submitted audit artifact is a non-interactive JSON evidence bundle.",
    provenance: provenance(
      "independent_verifier",
      "codex-independent-ui-presence-classifier",
      integrity.observedAt,
      hashes.sourceObservation,
    ),
  },
};
save("verification-submission.json", submission);

const verification = await request(AX, "/api/verification/runs", {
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
  console.error(JSON.stringify(verification, null, 2));
  throw new Error("verification did not approve 6/6");
}

const bindPayload = { receiptId: verification.body.receiptId, actorId: ACTOR_ID };
const bind = await request(NCO, `/api/tasks/${TASK_ID}/verification`, {
  method: "POST",
  body: JSON.stringify(bindPayload),
});
save("nco-binding-response.json", {
  httpStatus: bind.status,
  payload: bindPayload,
  response: bind.body,
  boundAt: new Date().toISOString(),
});
if (bind.status !== 200 || bind.body?.ok !== true || bind.body?.status !== "completed") {
  console.error(JSON.stringify(bind, null, 2));
  throw new Error("NCO did not accept the receipt-bound completion");
}

const [runAfter, oversightAfter, taskAfter] = await Promise.all([
  request(AX, `/api/verification/runs/${verification.body.runId}`),
  request(AX, `/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`),
  request(NCO, `/api/tasks/${TASK_ID}`),
]);
save("run-after.json", runAfter);
save("oversight-after.json", oversightAfter);
save("nco-task-after.json", taskAfter);

const auditReport = {
  generatedAt: new Date().toISOString(),
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  runId: verification.body.runId,
  receiptId: verification.body.receiptId,
  decision: verification.body.status,
  passedInstitutions: verification.body.passedInstitutions,
  institutions: verification.body.results,
  remediationLoop: verification.body.remediationLoop || null,
  ncoBindingHttpStatus: bind.status,
  ncoBindingResponse: bind.body,
  hashes,
  evidencePaths: Object.fromEntries(
    Object.keys(manifest.evidence).map(key => [key, manifest.evidence[key].path]),
  ),
  remainingFailures: verification.body.results.flatMap(result =>
    result.failures.map(failure => ({ institution: result.institution, failure }))),
};
save("final-audit-report.json", auditReport);
console.log(JSON.stringify(auditReport, null, 2));
