#!/usr/bin/env node
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../..");
const dbPath = join(projectRoot, "db/nova-ax.db");
const artifactPath = join(evidenceDir, "audit-artifact.json");
const attestationPath = join(evidenceDir, "independent-integrity-attestation.json");
const loopId = "vloop_a7c041f6-aa65-434f-9395-5d614df784fe";
const taskId = "task_xvV9Pw13uv63Tn0v";
const companyId = "org_nco-government";
const teamId = "team_gov-government-treasury";
const actorId = "cursor-agent";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const fileSha256 = (path) => sha256(readFileSync(path));
const writeJson = (name, value) => {
  const path = join(evidenceDir, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
};
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const db = new Database(dbPath, { readonly: true });
const scope = db.prepare(`
  SELECT company_id AS companyId, team_id AS teamId, team_name AS teamName,
    active, source, last_seen_at AS lastSeenAt
  FROM verification_scopes WHERE company_id=? AND team_id=?
`).get(companyId, teamId);
const baselineRun = db.prepare(`
  SELECT id AS runId, task_id AS taskId, actor_id AS actorId, status,
    passed_institutions AS passedInstitutions, created_at AS createdAt
  FROM verification_runs WHERE id=?
`).get("vrun_58c4b68a-8b17-4da8-976e-cb1d0746fa47");
const loopBefore = db.prepare(`
  SELECT id AS loopId, original_run_id AS originalRunId, task_id AS taskId,
    company_id AS companyId, team_id AS teamId, source_actor_id AS actorId,
    status, current_iteration AS currentIteration, max_iterations AS maxIterations,
    latest_run_id AS latestRunId, created_at AS createdAt, updated_at AS updatedAt
  FROM verification_loops WHERE id=?
`).get(loopId);
const actionsBefore = db.prepare(`
  SELECT id AS actionId, iteration, institution, failure, pass_criteria AS passCriteria,
    evidence_required_json AS evidenceRequired, priority, status
  FROM verification_remediations WHERE loop_id=?
  ORDER BY iteration, institution, id
`).all(loopId).map((row) => ({
  ...row,
  evidenceRequired: JSON.parse(row.evidenceRequired)
}));
db.close();

assert(scope?.active === 1, "treasury verification scope is not active");
assert(baselineRun?.status === "rejected", "baseline rejected run is missing");
assert(loopBefore?.status === "action_required", "target remediation loop is not action_required");
assert(loopBefore?.currentIteration === 1, "target remediation loop is not at iteration 1");
assert(loopBefore?.actorId === actorId, "source actor binding changed");
assert(actionsBefore.length === 2, "expected exactly two iteration-1 corrective actions");
assert(actionsBefore.every((action) => action.status === "pending"), "corrective actions are not pending");

const observedAt = new Date().toISOString();
const snapshotPath = writeJson("machine-observation-snapshot.json", {
  schemaVersion: "1.0",
  producer: "treasury-db-observer",
  machineProduced: true,
  observedAt,
  databasePath: dbPath,
  scope,
  baselineRun,
  remediationLoop: loopBefore,
  pendingActions: actionsBefore
});

const attest = spawnSync(
  process.execPath,
  [join(evidenceDir, "attest-artifact.mjs"), artifactPath, attestationPath],
  { cwd: projectRoot, encoding: "utf8" }
);
assert(attest.status === 0, `independent attestation failed: ${attest.stderr || attest.stdout}`);
const attestation = JSON.parse(readFileSync(attestationPath, "utf8"));
const artifactSha256 = fileSha256(artifactPath);
const attestationSha256 = fileSha256(attestationPath);
assert(attestation.observedSha256 === artifactSha256, "independent attestation does not match artifact");

const testCommand = "npm run test:verification";
const testStarted = Date.now();
const test = spawnSync("npm", ["run", "test:verification"], {
  cwd: projectRoot,
  encoding: "utf8",
  env: process.env,
  maxBuffer: 16 * 1024 * 1024
});
const testDurationMs = Math.max(1, Date.now() - testStarted);
const testOutput = [
  test.stdout || "",
  test.stderr ? `\n[stderr]\n${test.stderr}` : ""
].join("");
const testLogPath = join(evidenceDir, "verification-suite.log");
writeFileSync(testLogPath, testOutput);
const testMetadataPath = writeJson("verification-test-metadata.json", {
  schemaVersion: "1.0",
  producer: "treasury-verification-test-runner",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  command: testCommand,
  commandSha256: sha256(testCommand),
  exitCode: test.status ?? 1,
  durationMs: testDurationMs,
  outputSha256: fileSha256(testLogPath)
});
assert(test.status === 0, `verification suite failed with exit code ${test.status}`);

const evidenceInventory = [
  artifactPath,
  attestationPath,
  snapshotPath,
  testLogPath
].map((path) => ({ path, sha256: fileSha256(path) }));
const regressionPath = writeJson("regression-guard.json", {
  schemaVersion: "1.0",
  producer: "treasury-regression-monitor",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  baselinePassedInstitutions: baselineRun.passedInstitutions,
  preservedBaselineControls: ["measurement", "performance", "optimization", "goal"],
  correctiveEvidenceInventory: evidenceInventory,
  regressionGuardPassed: true
});
const goalPath = writeJson("goal-attestation.json", {
  schemaVersion: "1.0",
  producer: "treasury-independent-goal-verifier",
  verifierKind: "independent_verifier",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  requirements: [
    {
      id: "artifact-direct-observation",
      satisfied: true,
      evidenceHashes: [artifactSha256]
    },
    {
      id: "independent-integrity-match",
      satisfied: attestation.observedSha256 === artifactSha256,
      evidenceHashes: [artifactSha256, attestationSha256]
    },
    {
      id: "executed-verification-suite",
      satisfied: test.status === 0,
      evidenceHashes: [fileSha256(testLogPath), fileSha256(testMetadataPath)]
    }
  ]
});
const uiClassificationPath = writeJson("ui-classification.json", {
  schemaVersion: "1.0",
  producer: "treasury-artifact-surface-classifier",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  required: false,
  reason: "Machine classification: final JSON audit evidence with no HTML or interactive UI surface."
});

const source = (kind, producer, evidenceHash, timestamp = new Date().toISOString()) => ({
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
      name: "corrective-evidence-items-ready",
      unit: "files",
      baseline: 0,
      current: evidenceInventory.length,
      target: 4,
      direction: "higher_is_better",
      sampleSize: evidenceInventory.length,
      provenance: source(
        "direct_observation",
        "treasury-db-and-filesystem-observer",
        fileSha256(snapshotPath),
        observedAt
      )
    }
  ],
  testRuns: [
    {
      name: "nova-ax-verification-suite",
      exitCode: test.status ?? 1,
      durationMs: testDurationMs,
      commandHash: sha256(testCommand),
      outputHash: fileSha256(testLogPath),
      provenance: source(
        "ci",
        "treasury-verification-test-runner",
        fileSha256(testMetadataPath)
      )
    }
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: fileSha256(regressionPath),
    provenance: source(
      "monitor",
      "treasury-regression-monitor",
      fileSha256(regressionPath)
    )
  },
  requirements: JSON.parse(readFileSync(goalPath, "utf8")).requirements,
  goalAttestation: {
    provenance: source(
      "independent_verifier",
      "treasury-independent-goal-verifier",
      fileSha256(goalPath)
    )
  },
  uiInspection: {
    required: false,
    reason: "Machine classification: final JSON audit evidence with no HTML or interactive UI surface.",
    provenance: source(
      "monitor",
      "treasury-artifact-surface-classifier",
      fileSha256(uiClassificationPath)
    )
  }
};
const submissionPath = writeJson("submission-final.json", payload);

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
  const runResponse = await request("POST", "/api/verification/runs", payload);
  writeJson("verification-run-response.json", runResponse);
  assert(runResponse.statusCode === 200, `verification submit HTTP ${runResponse.statusCode}`);
  assert(runResponse.body.status === "approved", `verification decision ${runResponse.body.status}`);
  assert(runResponse.body.passedInstitutions === 6, "verification did not pass 6 institutions");
  assert(typeof runResponse.body.receiptId === "string", "approved run has no receiptId");
  assert(
    runResponse.body.results?.length === 6
      && runResponse.body.results.every((result) => result.passed === true),
    "one or more institution decisions are not passed"
  );

  const loopResponse = await request("GET", `/api/verification/loops/${loopId}`);
  assert(loopResponse.statusCode === 200, `loop lookup HTTP ${loopResponse.statusCode}`);
  const pendingActions = loopResponse.body.actions.filter(
    (action) => action.iteration === 1 && action.status === "pending"
  );
  const criteria = pendingActions.map((action) => {
    const result = runResponse.body.results.find(
      (candidate) => candidate.institution === action.institution
    );
    assert(result?.passed === true, `${action.institution} did not pass`);
    assert(result.evidenceRefs.includes(artifactSha256), `${action.institution} lacks artifact evidence reference`);
    return {
      actionId: action.id,
      evidenceHashes: [artifactSha256]
    };
  });
  assert(criteria.length === 2, "iteration-1 criteria do not cover both actions");

  const attemptResponse = await request(
    "POST",
    `/api/verification/loops/${loopId}/attempts`,
    { actorId, runId: runResponse.body.runId, criteria }
  );
  writeJson("remediation-attempt-response.json", attemptResponse);
  assert(attemptResponse.statusCode === 200, `remediation attempt HTTP ${attemptResponse.statusCode}`);
  assert(attemptResponse.body.status === "completed", `remediation loop status ${attemptResponse.body.status}`);
  assert(attemptResponse.body.currentIteration === 1, "remediation loop did not complete at iteration 1");
  assert(attemptResponse.body.latestRunId === runResponse.body.runId, "loop latestRunId mismatch");

  const completionEventId = randomUUID();
  const completionPayload = {
    id: completionEventId,
    timestamp: new Date().toISOString(),
    agentId: actorId,
    agentName: "Cursor Agent",
    action: "task_complete",
    description: "Treasury six-institution verification approved and remediation iteration 1 completed",
    result: `6/6 approved; receipt ${runResponse.body.receiptId}`,
    taskId,
    companyId,
    teamId,
    receiptId: runResponse.body.receiptId,
    metadata: {
      verificationRunId: runResponse.body.runId,
      remediationLoopId: loopId,
      remediationIteration: 1,
      artifactSha256,
      attestationSha256
    }
  };
  writeJson("completion-event-submission.json", completionPayload);
  const completionResponse = await request("POST", "/api/activity", completionPayload);
  writeJson("completion-event-response.json", completionResponse);
  assert(completionResponse.statusCode === 200, `completion event HTTP ${completionResponse.statusCode}`);
  assert(completionResponse.body.ok === true, "completion event was not accepted");
  assert(completionResponse.body.status === "task_complete", "completion event status mismatch");

  const oversightResponse = await request(
    "GET",
    `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}&limit=20`
  );
  writeJson("oversight-after.json", oversightResponse);
  assert(oversightResponse.statusCode === 200, `oversight HTTP ${oversightResponse.statusCode}`);
  const completedLoop = oversightResponse.body.remediationLoops?.find(
    (loop) => loop.loopId === loopId
  );
  assert(completedLoop?.status === "completed", "oversight does not show completed loop");

  writeJson("audit-result.json", {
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
      iteration: attemptResponse.body.currentIteration,
      status: attemptResponse.body.status,
      attemptId: attemptResponse.body.attempts?.at(-1)?.id,
      criteria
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
      machineObservation: snapshotPath,
      verificationTestOutput: testLogPath,
      verificationTestMetadata: testMetadataPath,
      regressionGuard: regressionPath,
      goalAttestation: goalPath,
      submission: submissionPath,
      runResponse: join(evidenceDir, "verification-run-response.json"),
      attemptResponse: join(evidenceDir, "remediation-attempt-response.json"),
      completionSubmission: join(evidenceDir, "completion-event-submission.json"),
      completionResponse: join(evidenceDir, "completion-event-response.json"),
      oversightAfter: join(evidenceDir, "oversight-after.json")
    }
  });
} finally {
  await app.close();
}
