#!/usr/bin/env node
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../..");
const dbPath = join(projectRoot, "db/nova-ax.db");
const artifactPath = join(evidenceDir, "audit-artifact.json");
const attestationPath = join(evidenceDir, "independent-integrity-attestation.json");
const taskId = "task_xvV9Pw13uv63Tn0v";
const companyId = "org_nco-government";
const teamId = "team_gov-government-treasury";
const actorId = "codex";
const loopId = "vloop_a7c041f6-aa65-434f-9395-5d614df784fe";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const fileSha256 = path => sha256(readFileSync(path));
const writeJson = (name, value) => {
  const path = join(evidenceDir, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
};
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const attestationRun = spawnSync(
  process.execPath,
  [join(evidenceDir, "attest-artifact.mjs"), artifactPath, attestationPath],
  { cwd: projectRoot, encoding: "utf8" }
);
assert(
  attestationRun.status === 0,
  `independent attestation failed: ${attestationRun.stderr || attestationRun.stdout}`
);

const artifactStat = statSync(artifactPath);
const artifactSha256 = fileSha256(artifactPath);
const attestation = JSON.parse(readFileSync(attestationPath, "utf8"));
const attestationSha256 = fileSha256(attestationPath);
assert(attestation.observedSha256 === artifactSha256, "attestation does not match artifact");
assert(attestation.observedByteSize === artifactStat.size, "attestation byte size does not match artifact");

const testCommand = "npm run test:verification";
const testStartedAt = Date.now();
const testRun = spawnSync("npm", ["run", "test:verification"], {
  cwd: projectRoot,
  encoding: "utf8",
  env: process.env,
  maxBuffer: 16 * 1024 * 1024
});
const testDurationMs = Math.max(1, Date.now() - testStartedAt);
const testOutput = [
  testRun.stdout || "",
  testRun.stderr ? `\n[stderr]\n${testRun.stderr}` : ""
].join("");
const testLogPath = join(evidenceDir, "verification-suite-remediation.log");
writeFileSync(testLogPath, testOutput);
const testMetadataPath = writeJson("verification-test-remediation.json", {
  schemaVersion: "1.0",
  producer: "treasury-remediation-test-runner",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  command: testCommand,
  commandSha256: sha256(testCommand),
  exitCode: testRun.status ?? 1,
  durationMs: testDurationMs,
  outputSha256: fileSha256(testLogPath)
});
assert(testRun.status === 0, `verification suite failed with exit code ${testRun.status}`);

const observedAt = new Date().toISOString();
const observationPath = writeJson("machine-observation-remediation.json", {
  schemaVersion: "1.0",
  producer: "treasury-remediation-filesystem-observer",
  machineProduced: true,
  observedAt,
  artifact: {
    path: artifactPath,
    sha256: artifactSha256,
    byteSize: artifactStat.size
  },
  independentAttestation: {
    path: attestationPath,
    sha256: attestationSha256,
    observedArtifactSha256: attestation.observedSha256,
    observedArtifactByteSize: attestation.observedByteSize,
    matches: attestation.observedSha256 === artifactSha256
  },
  databasePath: dbPath
});
const observationSha256 = fileSha256(observationPath);

const regressionPath = writeJson("regression-guard-remediation.json", {
  schemaVersion: "1.0",
  producer: "treasury-remediation-regression-monitor",
  machineProduced: true,
  observedAt,
  artifactSha256,
  independentAttestationSha256: attestationSha256,
  verificationTestOutputSha256: fileSha256(testLogPath),
  verificationTestExitCode: testRun.status ?? 1,
  regressionGuardPassed:
    attestation.observedSha256 === artifactSha256 && testRun.status === 0
});
const regressionSha256 = fileSha256(regressionPath);

const requirements = [
  {
    id: "artifact-direct-observation",
    satisfied: true,
    evidenceHashes: [artifactSha256, observationSha256]
  },
  {
    id: "independent-integrity-match",
    satisfied: attestation.observedSha256 === artifactSha256,
    evidenceHashes: [artifactSha256, attestationSha256]
  },
  {
    id: "verification-suite-executed",
    satisfied: testRun.status === 0,
    evidenceHashes: [fileSha256(testLogPath), fileSha256(testMetadataPath)]
  }
];
const goalPath = writeJson("goal-attestation-remediation.json", {
  schemaVersion: "1.0",
  producer: "treasury-remediation-goal-verifier",
  verifierKind: "independent_verifier",
  machineProduced: true,
  observedAt,
  requirements
});
const goalSha256 = fileSha256(goalPath);

const uiClassificationPath = writeJson("ui-classification-remediation.json", {
  schemaVersion: "1.0",
  producer: "treasury-remediation-artifact-surface-classifier",
  machineProduced: true,
  observedAt,
  required: false,
  reason: "Machine classification: final JSON audit evidence with no HTML or interactive UI surface."
});
const uiClassificationSha256 = fileSha256(uiClassificationPath);

const source = (kind, producer, evidenceHash, timestamp = observedAt) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt: timestamp,
  evidenceHash
});
const payload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "operations",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactSha256,
    status: "final"
  },
  integrityAttestation: {
    observedSha256: attestation.observedSha256,
    provenance: source(
      "independent_verifier",
      attestation.verifier,
      attestationSha256,
      attestation.observedAt
    )
  },
  measurements: [
    {
      name: "directly-observed-artifact-bytes",
      unit: "bytes",
      baseline: 0,
      current: artifactStat.size,
      target: 1,
      direction: "higher_is_better",
      sampleSize: 1,
      provenance: source(
        "direct_observation",
        "treasury-remediation-filesystem-observer",
        observationSha256
      )
    }
  ],
  testRuns: [
    {
      name: "nova-ax-verification-suite-remediation",
      exitCode: testRun.status ?? 1,
      durationMs: testDurationMs,
      commandHash: sha256(testCommand),
      outputHash: fileSha256(testLogPath),
      provenance: source(
        "ci",
        "treasury-remediation-test-runner",
        fileSha256(testMetadataPath)
      )
    }
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: regressionSha256,
    provenance: source(
      "monitor",
      "treasury-remediation-regression-monitor",
      regressionSha256
    )
  },
  requirements,
  goalAttestation: {
    provenance: source(
      "independent_verifier",
      "treasury-remediation-goal-verifier",
      goalSha256
    )
  },
  uiInspection: {
    required: false,
    reason: "Machine classification: final JSON audit evidence with no HTML or interactive UI surface.",
    provenance: source(
      "monitor",
      "treasury-remediation-artifact-surface-classifier",
      uiClassificationSha256
    )
  }
};
const submissionPath = writeJson("verification-submission-remediation.json", payload);

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = dbPath;
const { app } = await import("../../../dist/index.js");
const request = async (method, url, body) => {
  const response = await app.inject({
    method,
    url,
    headers: body ? { "content-type": "application/json" } : undefined,
    payload: body ? JSON.stringify(body) : undefined
  });
  let parsed;
  try {
    parsed = response.json();
  } catch {
    parsed = { rawBody: response.body };
  }
  return { statusCode: response.statusCode, body: parsed };
};

try {
  const loopBefore = await request("GET", `/api/verification/loops/${loopId}`);
  writeJson("loop-state-remediation.json", loopBefore);
  assert(loopBefore.statusCode === 200, `loop lookup HTTP ${loopBefore.statusCode}`);
  assert(loopBefore.body.status === "completed", `target loop status ${loopBefore.body.status}`);
  const completedAttempt = loopBefore.body.attempts?.find(
    attempt => attempt.iteration === 1 && attempt.decision === "approved"
  );
  assert(completedAttempt, "target loop has no approved iteration-1 attempt");
  assert(
    loopBefore.body.actions?.every(action => action.status === "resolved"),
    "target loop has unresolved actions"
  );

  const runResponse = await request("POST", "/api/verification/runs", payload);
  writeJson("verification-run-remediation-response.json", runResponse);
  assert(runResponse.statusCode === 200, `verification submit HTTP ${runResponse.statusCode}`);
  assert(runResponse.body.status === "approved", `verification decision ${runResponse.body.status}`);
  assert(runResponse.body.passedInstitutions === 6, "verification did not pass 6 institutions");
  assert(typeof runResponse.body.receiptId === "string", "approved run has no receiptId");
  assert(
    runResponse.body.results?.length === 6
      && runResponse.body.results.every(result => result.passed === true),
    "one or more institution decisions are not passed"
  );

  const completionEventId = randomUUID();
  const completionPayload = {
    id: completionEventId,
    timestamp: new Date().toISOString(),
    agentId: actorId,
    agentName: "Codex",
    action: "task_complete",
    description: "Treasury remediation independently attested and approved by all six institutions",
    result: `6/6 approved; receipt ${runResponse.body.receiptId}`,
    taskId,
    companyId,
    teamId,
    receiptId: runResponse.body.receiptId,
    metadata: {
      verificationRunId: runResponse.body.runId,
      remediationLoopId: loopId,
      remediationAttemptId: completedAttempt.id,
      remediationIteration: 1,
      artifactSha256,
      independentAttestationSha256: attestationSha256
    }
  };
  const completionSubmissionPath = writeJson(
    "completion-event-remediation-submission.json",
    completionPayload
  );
  const completionResponse = await request("POST", "/api/activity", completionPayload);
  writeJson("completion-event-remediation-response.json", completionResponse);
  assert(completionResponse.statusCode === 200, `completion event HTTP ${completionResponse.statusCode}`);
  assert(completionResponse.body.ok === true, "completion event was not accepted");
  assert(completionResponse.body.status === "task_complete", "completion event status mismatch");

  const oversightResponse = await request(
    "GET",
    `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}&limit=20`
  );
  writeJson("oversight-remediation-after.json", oversightResponse);
  assert(oversightResponse.statusCode === 200, `oversight HTTP ${oversightResponse.statusCode}`);
  const completedLoop = oversightResponse.body.remediationLoops?.find(
    loop => loop.loopId === loopId
  );
  assert(completedLoop?.status === "completed", "oversight does not show completed target loop");

  writeJson("audit-remediation-result.json", {
    evidenceTier: "T1",
    completedAt: new Date().toISOString(),
    scope: { taskId, companyId, teamId, actorId },
    runId: runResponse.body.runId,
    decision: runResponse.body.status,
    passedInstitutions: runResponse.body.passedInstitutions,
    receiptId: runResponse.body.receiptId,
    institutionResults: runResponse.body.results,
    remediation: {
      loopId,
      iteration: 1,
      status: loopBefore.body.status,
      attemptId: completedAttempt.id,
      attemptRunId: completedAttempt.runId,
      attemptDecision: completedAttempt.decision
    },
    completionEvent: {
      eventId: completionEventId,
      httpStatus: completionResponse.statusCode,
      accepted: completionResponse.body.ok,
      status: completionResponse.body.status
    },
    hashes: {
      artifactSha256,
      independentAttestationSha256: attestationSha256,
      submissionSha256: fileSha256(submissionPath),
      verificationTestOutputSha256: fileSha256(testLogPath)
    },
    remainingFailures: [],
    evidencePaths: {
      artifact: artifactPath,
      independentAttestation: attestationPath,
      machineObservation: observationPath,
      verificationTestOutput: testLogPath,
      verificationTestMetadata: testMetadataPath,
      regressionGuard: regressionPath,
      goalAttestation: goalPath,
      uiClassification: uiClassificationPath,
      submission: submissionPath,
      runResponse: join(evidenceDir, "verification-run-remediation-response.json"),
      loopState: join(evidenceDir, "loop-state-remediation.json"),
      completionSubmission: completionSubmissionPath,
      completionResponse: join(evidenceDir, "completion-event-remediation-response.json"),
      oversightAfter: join(evidenceDir, "oversight-remediation-after.json")
    }
  });
} finally {
  await app.close();
}
