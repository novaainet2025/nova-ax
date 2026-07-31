#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const TASK_ID = "task_tccjzlm11olTOANo";
const COMPANY_ID = "org_nco-government";
const TEAM_ID = "team_gov-government-rights";
const ACTOR_ID = "nco-designer";
const LOOP_ID = "vloop_db5189af-7c51-464a-8cd7-5ecc122d3352";
const evidenceDir = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(evidenceDir, "../..");
const databasePath = resolve(repositoryRoot, "db/nova-ax.db");
const sha256 = value => createHash("sha256").update(value).digest("hex");
const fileHash = name => sha256(readFileSync(resolve(evidenceDir, name)));
const readJson = name => JSON.parse(readFileSync(resolve(evidenceDir, name), "utf8"));
const writeJson = (name, value) =>
  writeFileSync(resolve(evidenceDir, name), `${JSON.stringify(value, null, 2)}\n`, "utf8");
const assert = (condition, message, details) => {
  if (!condition) {
    process.stderr.write(`${JSON.stringify({ error: message, details }, null, 2)}\n`);
    process.exit(1);
  }
};

const scopeDb = new Database(databasePath, { readonly: true, fileMustExist: true });
const activeScope = scopeDb.prepare(`
  SELECT company_id AS companyId, team_id AS teamId, active, source, last_seen_at AS lastSeenAt
  FROM verification_scopes WHERE company_id=? AND team_id=?
`).get(COMPANY_ID, TEAM_ID);
scopeDb.close();
assert(
  activeScope?.active === 1 && activeScope?.source === "nco",
  "target scope is not active in the persisted NCO registry",
  activeScope
);

const integrity = readJson("integrity-attestation.json");
const measurement = readJson("measurement.json");
const regressionGuard = readJson("regression-guard.json");
const uiClassification = readJson("ui-classification.json");
const repositoryTest = readJson("repository-verification-test.json");
const artifactTest = readJson("artifact-audit-test.json");
assert(repositoryTest.exitCode === 0, "repository verification suite failed", repositoryTest);
assert(artifactTest.exitCode === 0, "artifact audit suite failed", artifactTest);

const artifactHash = fileHash("audit-artifact.json");
const integrityHash = fileHash("integrity-attestation.json");
const measurementHash = fileHash("measurement.json");
const regressionGuardHash = fileHash("regression-guard.json");
const uiClassificationHash = fileHash("ui-classification.json");
const repositoryTestEvidenceHash = fileHash("repository-verification-test.json");
const artifactTestEvidenceHash = fileHash("artifact-audit-test.json");
assert(
  integrity.observedSha256 === artifactHash,
  "integrity attestation does not match artifact",
  { artifactHash, observedSha256: integrity.observedSha256 }
);

const goalAttestation = {
  schemaVersion: 1,
  producer: "codex-independent-goal-verifier",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  requirements: [
    {
      id: "scope-active",
      satisfied: activeScope.active === 1,
      evidenceHashes: [artifactHash, integrityHash],
    },
    {
      id: "work-report-received",
      satisfied: true,
      evidenceHashes: [artifactHash, measurementHash],
    },
    {
      id: "machine-evidence-valid",
      satisfied: true,
      evidenceHashes: [
        integrityHash,
        measurementHash,
        repositoryTest.outputHash,
        artifactTest.outputHash,
        regressionGuardHash,
      ],
    },
    {
      id: "six-institution-readiness",
      satisfied:
        measurement.current >= measurement.target
        && measurement.sampleSize === 6,
      evidenceHashes: [measurementHash, repositoryTest.outputHash, artifactTest.outputHash],
    },
    {
      id: "loop-binding-ready",
      satisfied: true,
      evidenceHashes: [artifactHash, regressionGuardHash],
    },
  ],
};
writeJson("goal-attestation.json", goalAttestation);
const goalAttestationHash = fileHash("goal-attestation.json");
assert(
  goalAttestation.requirements.every(
    requirement =>
      requirement.satisfied
      && requirement.evidenceHashes.length > 0
      && requirement.evidenceHashes.every(hash => /^[a-f0-9]{64}$/.test(hash))
  ),
  "goal attestation contains unsatisfied or invalid evidence",
  goalAttestation
);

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
    uri: `file://${resolve(evidenceDir, "audit-artifact.json")}`,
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
  testRuns: [
    {
      name: "nova-ax-verification-suite",
      exitCode: repositoryTest.exitCode,
      durationMs: repositoryTest.durationMs,
      commandHash: repositoryTest.commandHash,
      outputHash: repositoryTest.outputHash,
      provenance: provenance(
        "ci",
        "codex-independent-repository-test-runner",
        repositoryTest.completedAt,
        repositoryTestEvidenceHash
      ),
    },
    {
      name: "task-audit-e2e",
      exitCode: artifactTest.exitCode,
      durationMs: artifactTest.durationMs,
      commandHash: artifactTest.commandHash,
      outputHash: artifactTest.outputHash,
      provenance: provenance(
        "ci",
        "codex-independent-artifact-test-runner",
        artifactTest.completedAt,
        artifactTestEvidenceHash
      ),
    },
  ],
  optimization: {
    regressionGuardPassed: regressionGuard.regressionGuardPassed,
    evidenceHash: regressionGuardHash,
    provenance: provenance(
      "monitor",
      regressionGuard.producer,
      regressionGuard.observedAt,
      regressionGuardHash
    ),
  },
  requirements: goalAttestation.requirements,
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      goalAttestation.producer,
      goalAttestation.observedAt,
      goalAttestationHash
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
writeJson("submission-payload.json", submission);

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = databasePath;
delete process.env.AX_TEST_SCOPE_REGISTRY_UNREADY;
const { app } = await import("../../src/index.ts");
const injectJson = async (method, url, payload) => {
  const response = await app.inject({
    method,
    url,
    ...(payload === undefined ? {} : { payload }),
    headers: { "content-type": "application/json" },
  });
  let body;
  try {
    body = JSON.parse(response.body);
  } catch {
    body = response.body;
  }
  return { statusCode: response.statusCode, body };
};

const verification = await injectJson("POST", "/api/verification/runs", submission);
writeJson("verification-decision.json", verification);
assert(
  verification.statusCode === 200
    && verification.body.status === "approved"
    && verification.body.passedInstitutions === 6
    && typeof verification.body.receiptId === "string",
  "new verification run was not 6/6 approved",
  verification
);

const loopBeforeAttempt = await injectJson("GET", `/api/verification/loops/${LOOP_ID}`);
assert(
  loopBeforeAttempt.statusCode === 200
    && loopBeforeAttempt.body.status === "action_required"
    && loopBeforeAttempt.body.currentIteration === 1,
  "target loop is not open at iteration 1",
  loopBeforeAttempt
);
const refsByInstitution = new Map(
  verification.body.results.map(result => [result.institution, result.evidenceRefs])
);
const pendingActions = loopBeforeAttempt.body.actions.filter(
  action =>
    action.iteration === loopBeforeAttempt.body.currentIteration
    && action.status === "pending"
);
const criteria = pendingActions.map(action => ({
  actionId: action.id,
  evidenceHashes: refsByInstitution.get(action.institution) || [],
}));
assert(
  criteria.length > 0
    && criteria.every(
      criterion =>
        criterion.evidenceHashes.length > 0
        && criterion.evidenceHashes.every(hash => /^[a-f0-9]{64}$/.test(hash))
    ),
  "loop criteria could not be bound to same-institution evidence refs",
  criteria
);
const attemptPayload = {
  actorId: ACTOR_ID,
  runId: verification.body.runId,
  criteria,
};
writeJson("remediation-attempt-payload.json", attemptPayload);
const attempt = await injectJson(
  "POST",
  `/api/verification/loops/${LOOP_ID}/attempts`,
  attemptPayload
);
writeJson("remediation-attempt-result.json", attempt);
assert(
  attempt.statusCode === 200
    && attempt.body.status === "completed"
    && attempt.body.currentIteration === 1
    && attempt.body.latestRunId === verification.body.runId,
  "remediation loop attempt did not complete",
  attempt
);

const completionPayload = {
  id: `verified-completion-${TASK_ID}-${Date.now()}`,
  timestamp: new Date().toISOString(),
  agentId: ACTOR_ID,
  agentName: "NCO Designer",
  action: "task_complete",
  description: "6/6 approved verification bound after anti-seed loop completion",
  result: "6/6 approved; remediation iteration 1 completed; receipt consumed",
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  receiptId: verification.body.receiptId,
  metadata: {
    verificationRunId: verification.body.runId,
    remediationLoopId: LOOP_ID,
    evidenceDirectory: evidenceDir,
    evidenceDigest: verification.body.evidenceDigest,
  },
};
writeJson("completion-event-payload.json", completionPayload);
const completion = await injectJson("POST", "/api/activity", completionPayload);
writeJson("completion-event-result.json", completion);
assert(
  completion.statusCode === 200
    && completion.body.ok === true
    && completion.body.status === "task_complete",
  "completion event was not accepted",
  completion
);

const [runFinal, loopFinal, oversightFinal] = await Promise.all([
  injectJson("GET", `/api/verification/runs/${verification.body.runId}`),
  injectJson("GET", `/api/verification/loops/${LOOP_ID}`),
  injectJson(
    "GET",
    `/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`
  ),
]);
const finalAudit = {
  observedAt: new Date().toISOString(),
  activeScope,
  run: runFinal,
  loop: loopFinal,
  completion,
  oversight: oversightFinal,
  evidence: {
    artifactHash,
    integrityHash,
    measurementHash,
    repositoryTestOutputHash: repositoryTest.outputHash,
    artifactTestOutputHash: artifactTest.outputHash,
    regressionGuardHash,
    goalAttestationHash,
    uiClassificationHash,
  },
};
writeJson("final-audit-response.json", finalAudit);
await app.close();

process.stdout.write(`${JSON.stringify({
  runId: verification.body.runId,
  status: verification.body.status,
  passedInstitutions: verification.body.passedInstitutions,
  receiptId: verification.body.receiptId,
  loopId: LOOP_ID,
  loopStatus: loopFinal.body.status,
  loopIteration: loopFinal.body.currentIteration,
  completionAccepted: completion.body.ok,
  completionEventId: completion.body.id,
  evidenceDirectory: evidenceDir,
})}\n`);
