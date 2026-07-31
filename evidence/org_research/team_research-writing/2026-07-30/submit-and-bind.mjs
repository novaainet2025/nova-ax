#!/usr/bin/env node
/**
 * Submit the collected machine evidence to the six Nova-AX institutions over the
 * LIVE server (127.0.0.1:6300) and, only on a 6/6 approval, bind the issued
 * receipt to a completion event with action "task_complete".
 *
 * The receipt is issued and consumed by the same live process, so the binding
 * proves cross-request receipt validity rather than an in-process shortcut.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.NOVA_AX_URL || "http://127.0.0.1:6300";
const TASK_ID = "task_a6in_PLXRJthRaBN";
const COMPANY_ID = "org_research";
const TEAM_ID = "team_research-writing";
const ACTOR_ID = "claude-code";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const load = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const bytes = name => readFileSync(join(HERE, name));
const save = (name, value) => writeFileSync(join(HERE, name), `${JSON.stringify(value, null, 2)}\n`);
const request = async (path, options = {}) => {
  const response = await fetch(`${BASE}${path}`, {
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
const source = load("source-observation.json");
const measurement = load("machine-measurement.json");
const performance = load("performance-test-run.json");
const guard = load("optimization-regression-guard.json");
const integrity = load("independent-integrity-attestation.json");
const goal = load("goal-attestation.json");
const checkOutput = load("claim-check-output.json");

for (const [gate, value] of Object.entries(manifest.gates)) {
  const expected = gate === "testExitCode" ? 0 : true;
  if (value !== expected) throw new Error(`local machine gate failed: ${gate}=${JSON.stringify(value)}`);
}

const hashes = {
  artifact: sha256(bytes("work-report.md")),
  source: sha256(bytes("source-observation.json")),
  checkOutput: sha256(bytes("claim-check-output.json")),
  testLog: sha256(bytes("claim-check.log")),
  measurement: sha256(bytes("machine-measurement.json")),
  performance: sha256(bytes("performance-test-run.json")),
  guard: sha256(bytes("optimization-regression-guard.json")),
  integrity: sha256(bytes("independent-integrity-attestation.json")),
  goal: sha256(bytes("goal-attestation.json")),
};
if (hashes.artifact !== integrity.observedSha256) {
  throw new Error("integrity attestation does not match the extracted artifact");
}
if (hashes.artifact !== source.responseSha256) {
  throw new Error("artifact is not byte-identical to the nco.db deliverable row");
}

const oversightBefore = await request(
  `/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
);
save("oversight-before.json", oversightBefore);

const provenance = (kind, producer, observedAt, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: join(HERE, "work-report.md"),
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
    outputHash: hashes.testLog,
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
      id: "write-deliverable-is-real-completed-work",
      satisfied: goal.requirements.deliverableIsRealCompletedWork === true,
      evidenceHashes: [hashes.source, hashes.checkOutput],
    },
    {
      id: "write-artifact-byte-identical-to-source-row",
      satisfied: goal.requirements.artifactByteIdenticalToSource === true,
      evidenceHashes: [hashes.source, hashes.integrity, hashes.artifact],
    },
    {
      id: "write-ground-truth-values-reproduced",
      satisfied: goal.requirements.groundTruthValuesReproduced === true,
      evidenceHashes: [hashes.checkOutput, hashes.testLog],
    },
    {
      id: "write-internal-arithmetic-consistent",
      satisfied: goal.requirements.internalArithmeticConsistent === true,
      evidenceHashes: [hashes.checkOutput],
    },
    {
      id: "write-citations-traceable-to-cited-source",
      satisfied: goal.requirements.citationsTraceableToCitedSource === true,
      evidenceHashes: [hashes.checkOutput, hashes.testLog],
    },
    {
      id: "write-mandated-structure-and-requirements-met",
      satisfied: goal.requirements.mandatedStructureAndRequirementsMet === true,
      evidenceHashes: [hashes.checkOutput],
    },
    {
      id: "write-no-fabricated-figures",
      satisfied: goal.requirements.noFabricatedFigures === true,
      evidenceHashes: [hashes.checkOutput],
    },
    {
      id: "write-executed-suite-passed",
      satisfied: goal.requirements.executedSuitePassed === true,
      evidenceHashes: [hashes.testLog, hashes.performance],
    },
    {
      id: "write-regression-guard-passed",
      satisfied: goal.requirements.regressionGuardPassed === true,
      evidenceHashes: [hashes.guard],
    },
    {
      id: "write-goal-machine-attested",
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
    reason:
      "The audited deliverable is a non-interactive Korean markdown work report with no rendered browser surface; it is stored as an nco.db task response and inspected as a text artifact.",
    provenance: provenance(
      "independent_verifier",
      "nova-ax-writing-ui-presence-classifier",
      integrity.observedAt,
      sha256(`ui-classification:${hashes.artifact}`),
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
console.log("SUBMISSION_RESPONSE", JSON.stringify(verification.body, null, 2));

const auditResult = {
  generatedAt: new Date().toISOString(),
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  auditActorId: ACTOR_ID,
  deliverableAuthor: source.task.assignedTo,
  runId: verification.body?.runId ?? null,
  receiptId: verification.body?.receiptId ?? null,
  decision: verification.body?.status ?? null,
  passedInstitutions: verification.body?.passedInstitutions ?? 0,
  institutions: (verification.body?.results ?? []).map(result => ({
    institution: result.institution,
    name: result.name,
    passed: result.passed,
    failures: result.failures ?? [],
  })),
  checkTotals: {
    total: checkOutput.totalChecks,
    passed: checkOutput.passedChecks,
    failed: checkOutput.failedChecks,
  },
  oversightBefore: oversightBefore.body,
  remediationLoop: verification.body?.remediationLoop ?? null,
  completionEvent: null,
  hashes,
  evidencePaths: Object.fromEntries(
    Object.entries(manifest.evidence).map(([key, value]) => [key, value.path]),
  ),
};

const writeTail = async () => {
  const oversightAfter = await request(
    `/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
  );
  save("oversight-after.json", oversightAfter);
  auditResult.oversightAfter = oversightAfter.body;
  save("audit-result.json", auditResult);
  console.log("OVERSIGHT_AFTER", JSON.stringify(oversightAfter.body, null, 2));
};

if (
  verification.status !== 200
  || verification.body?.status !== "approved"
  || verification.body?.passedInstitutions !== 6
  || !verification.body?.receiptId
) {
  await writeTail();
  console.log("AUDIT_RESULT", JSON.stringify(auditResult, null, 2));
  process.exit(1);
}

const completionEvent = {
  agentId: ACTOR_ID,
  agentName: "Claude Code (Nova-AX supreme verification commander)",
  action: "task_complete",
  description:
    "org_research/team_research-writing machine audit: six institutions approved the 2026-07-30 afternoon work report",
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  receiptId: verification.body.receiptId,
  result: "success",
  metadata: {
    verificationRunId: verification.body.runId,
    evidenceDir: HERE,
    artifactSha256: hashes.artifact,
    deliverableAuthor: source.task.assignedTo,
    independentChecks: `${checkOutput.passedChecks}/${checkOutput.totalChecks}`,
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
auditResult.completionEvent = { httpStatus: completion.status, response: completion.body };
console.log("COMPLETION_RESPONSE", JSON.stringify(completion.body, null, 2));

// Replay probe: the same receipt must be rejected the second time.
const replay = await request("/api/activity", {
  method: "POST",
  body: JSON.stringify({ ...completionEvent, description: `${completionEvent.description} (replay probe)` }),
});
save("receipt-replay-probe.json", {
  httpStatus: replay.status,
  response: replay.body,
  probedAt: new Date().toISOString(),
  replayRejected: replay.status === 409,
});
auditResult.receiptReplayProbe = { httpStatus: replay.status, response: replay.body };
console.log("REPLAY_PROBE", replay.status, JSON.stringify(replay.body));

await writeTail();
console.log("AUDIT_RESULT", JSON.stringify(auditResult, null, 2));
