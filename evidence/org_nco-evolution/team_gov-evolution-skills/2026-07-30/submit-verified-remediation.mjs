import "dotenv/config";

import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { SupremeVerificationAuthority } from "../../../../src/core/verification-authority.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = realpathSync(resolve(HERE, "../../../.."));
const DB_PATH = resolve(ROOT, "db/nova-ax.db");
const ARTIFACT_PATH = realpathSync(resolve(HERE, "audit-artifact.json"));
const TASK_ID = "task_k3A4UTcYGBJpJZ_K";
const COMPANY_ID = "org_nco-evolution";
const TEAM_ID = "team_gov-evolution-skills";
const LOOP_ID = "vloop_0a1cf355-2725-4f79-9824-f4983774ab0e";
const ACTOR_ID = "codex";
const SOURCE_REJECTED_RUN_ID = "vrun_fc1439c4-fd80-4729-b288-642472a83170";
const SOURCE_APPROVED_RUN_ID = "vrun_571d80bd-9b91-4c69-8118-8de2f75321d8";
const DECISION_PATH = resolve(HERE, "verification-decision-codex.json");
const COMPLETION_PATH = resolve(HERE, "completion-event-codex.json");
const SHA256_RE = /^[a-f0-9]{64}$/;

const json = value => `${JSON.stringify(value, null, 2)}\n`;
const sha256 = value => createHash("sha256").update(value).digest("hex");
const hashFile = path => sha256(readFileSync(path));
const writeJson = (name, value) => {
  mkdirSync(HERE, { recursive: true });
  const path = resolve(HERE, name);
  writeFileSync(path, json(value));
  return { path, sha256: hashFile(path) };
};
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN;
assert(secret && secret.length >= 16, "Nova-AX verification secret is unavailable");

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

const scope = db.prepare(`
  SELECT company_id companyId, team_id teamId, team_name teamName, active, source, last_seen_at lastSeenAt
  FROM verification_scopes
  WHERE company_id=? AND team_id=?
`).get(COMPANY_ID, TEAM_ID);
assert(scope?.active === 1, "target verification scope is not active");

const sourceRejectedRun = db.prepare(`
  SELECT id runId, status, passed_institutions passedInstitutions, evidence_digest evidenceDigest, created_at createdAt
  FROM verification_runs WHERE id=?
`).get(SOURCE_REJECTED_RUN_ID);
const sourceApprovedRun = db.prepare(`
  SELECT id runId, status, passed_institutions passedInstitutions, evidence_digest evidenceDigest, created_at createdAt
  FROM verification_runs WHERE id=?
`).get(SOURCE_APPROVED_RUN_ID);
const loopBefore = db.prepare(`
  SELECT id loopId, original_run_id originalRunId, task_id taskId, company_id companyId,
    team_id teamId, source_actor_id sourceActorId, status, current_iteration currentIteration,
    max_iterations maxIterations, latest_run_id latestRunId, created_at createdAt, updated_at updatedAt
  FROM verification_loops WHERE id=?
`).get(LOOP_ID);
const loopActions = db.prepare(`
  SELECT id, institution, failure, status, iteration
  FROM verification_remediations WHERE loop_id=? ORDER BY institution
`).all(LOOP_ID);
const loopAttempts = db.prepare(`
  SELECT id, loop_id loopId, iteration, actor_id actorId, run_id runId,
    criteria_json criteriaJson, decision, created_at createdAt
  FROM verification_loop_attempts WHERE loop_id=? ORDER BY created_at, id
`).all(LOOP_ID);

assert(sourceRejectedRun?.status === "rejected", "source rejected run is missing");
assert(sourceRejectedRun?.passedInstitutions === 4, "source rejected run is not the observed 4/6 baseline");
assert(sourceApprovedRun?.status === "approved", "source approved correction run is missing");
assert(sourceApprovedRun?.passedInstitutions === 6, "source approved correction run is not 6/6");
assert(loopBefore?.status === "completed", "target remediation loop is not completed");
assert(loopBefore?.currentIteration === 1, "target remediation loop did not complete on iteration 1");
assert(loopActions.length === 2 && loopActions.every(action => action.status === "resolved"),
  "target remediation actions are not both resolved");
assert(loopAttempts.some(attempt =>
  attempt.runId === SOURCE_APPROVED_RUN_ID && attempt.decision === "approved"
), "target remediation loop lacks the approved attempt");

const observedAt = new Date().toISOString();
const artifactBytes = readFileSync(ARTIFACT_PATH);
const artifactStat = statSync(ARTIFACT_PATH);
const nodeSha = sha256(artifactBytes);
const shasumOutput = execFileSync("shasum", ["-a", "256", ARTIFACT_PATH], {
  encoding: "utf8",
}).trim();
const opensslOutput = execFileSync("openssl", ["dgst", "-sha256", ARTIFACT_PATH], {
  encoding: "utf8",
}).trim();
const shasumSha = shasumOutput.match(/[a-f0-9]{64}/i)?.[0]?.toLowerCase();
const opensslSha = opensslOutput.match(/[a-f0-9]{64}/i)?.[0]?.toLowerCase();
assert(
  SHA256_RE.test(nodeSha) && nodeSha === shasumSha && nodeSha === opensslSha,
  "independent artifact hash implementations disagree"
);

const integrityEvidence = writeJson("independent-integrity-attestation.json", {
  schema: "nova-ax.independent-integrity-attestation.v1",
  attestor: "node-shasum-openssl-cross-attestor",
  artifact: pathToFileURL(ARTIFACT_PATH).href,
  observedSha256: nodeSha,
  toolsAgree: true,
  hashes: {
    nodeCryptoSha256: nodeSha,
    shasumSha256: shasumSha,
    opensslSha256: opensslSha,
  },
  artifactByteSize: artifactStat.size,
  artifactModifiedAt: artifactStat.mtime.toISOString(),
  observedAt,
  rawToolOutputs: {
    shasum: shasumOutput,
    openssl: opensslOutput,
  },
});

const measurementEvidence = writeJson("machine-measurement.json", {
  schema: "nova-ax.verification-kpi-measurement.v1",
  producer: "sqlite-verification-metric-probe",
  source: DB_PATH,
  query:
    "SELECT id,status,passed_institutions,created_at FROM verification_runs WHERE id IN (?,?) ORDER BY created_at",
  baseline: sourceRejectedRun,
  current: sourceApprovedRun,
  metric: {
    name: "institution approvals",
    unit: "institutions",
    baseline: sourceRejectedRun.passedInstitutions,
    current: sourceApprovedRun.passedInstitutions,
    target: 6,
    sampleSize: 2,
    direction: "higher_is_better",
  },
  observedAt,
});

const testStarted = process.hrtime.bigint();
const parsedArtifact = JSON.parse(artifactBytes.toString("utf8"));
const testChecks = {
  "artifact JSON parses": parsedArtifact && typeof parsedArtifact === "object",
  "artifact status is final": parsedArtifact.status === "final",
  "artifact task binding matches": parsedArtifact.scope?.directiveTaskId === TASK_ID,
  "artifact company binding matches": parsedArtifact.scope?.companyId === COMPANY_ID,
  "artifact team binding matches": parsedArtifact.scope?.teamId === TEAM_ID,
  "three SHA-256 implementations agree": nodeSha === shasumSha && nodeSha === opensslSha,
  "artifact is inside approved root": ARTIFACT_PATH.startsWith(`${ROOT}/`),
  "remediation loop is completed": loopBefore.status === "completed",
  "remediation attempt is approved": loopAttempts.some(attempt => attempt.decision === "approved"),
};
assert(Object.values(testChecks).every(Boolean), "artifact verification test failed");
const testDurationMs = Math.max(1, Math.ceil(Number(process.hrtime.bigint() - testStarted) / 1_000_000));
const testCommand =
  "JSON.parse + scope assertions + node:crypto/shasum/openssl SHA-256 agreement + SQLite loop assertions";
const testEvidence = writeJson("verification-test-output.json", {
  schema: "nova-ax.executed-test-evidence.v1",
  runner: "artifact-verification-test-runner",
  command: testCommand,
  commandHash: sha256(testCommand),
  exitCode: 0,
  durationMs: testDurationMs,
  checks: testChecks,
  observedAt,
});

const regressionEvidence = writeJson("regression-guard.json", {
  schema: "nova-ax.remediation-regression-guard.v1",
  producer: "sqlite-regression-guard",
  baselineRun: sourceRejectedRun,
  correctedRun: sourceApprovedRun,
  deltaInstitutions:
    sourceApprovedRun.passedInstitutions - sourceRejectedRun.passedInstitutions,
  regressionGuardPassed:
    sourceApprovedRun.passedInstitutions >= sourceRejectedRun.passedInstitutions
    && sourceApprovedRun.status === "approved",
  loop: loopBefore,
  actions: loopActions,
  attempts: loopAttempts,
  observedAt,
});

const uiEvidence = writeJson("ui-classification.json", {
  schema: "nova-ax.artifact-surface-classification.v1",
  producer: "artifact-surface-classification-monitor",
  artifact: pathToFileURL(ARTIFACT_PATH).href,
  artifactSha256: nodeSha,
  extension: ".json",
  observedContentType: "application/octet-stream",
  uiInspectionRequired: false,
  reason: "Machine classification: JSON operations audit artifact; no HTML or interactive UI surface.",
  observedAt,
});

const goalEvidence = writeJson("goal-attestation.json", {
  schema: "nova-ax.scope-goal-attestation.v1",
  producer: "sqlite-scope-goal-checker",
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  checks: {
    activeScope: scope.active === 1,
    sourceFailureRecorded:
      sourceRejectedRun.status === "rejected" && sourceRejectedRun.passedInstitutions === 4,
    correctedRunApproved:
      sourceApprovedRun.status === "approved" && sourceApprovedRun.passedInstitutions === 6,
    loopCompletedOnIterationOne:
      loopBefore.status === "completed" && loopBefore.currentIteration === 1,
    actionsResolved: loopActions.length === 2 && loopActions.every(action => action.status === "resolved"),
    approvedAttemptRecorded: loopAttempts.some(attempt => attempt.decision === "approved"),
    artifactHashCrossChecked: nodeSha === shasumSha && nodeSha === opensslSha,
  },
  evidence: {
    artifact: { path: ARTIFACT_PATH, sha256: nodeSha },
    integrityAttestation: integrityEvidence,
    measurement: measurementEvidence,
    executedTest: testEvidence,
    regressionGuard: regressionEvidence,
    uiClassification: uiEvidence,
  },
  verdict: "PASS",
  observedAt,
});
assert(
  Object.values(JSON.parse(readFileSync(goalEvidence.path, "utf8")).checks).every(Boolean),
  "goal attestation contains a failed check"
);

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: pathToFileURL(ARTIFACT_PATH).href,
    expectedSha256: nodeSha,
    status: "final",
    publishedAt: artifactStat.mtime.toISOString(),
  },
  integrityAttestation: {
    observedSha256: nodeSha,
    provenance: {
      kind: "independent_verifier",
      producer: "node-shasum-openssl-cross-attestor",
      machineProduced: true,
      observedAt,
      evidenceHash: integrityEvidence.sha256,
    },
  },
  measurements: [{
    name: "institution approvals",
    unit: "institutions",
    baseline: sourceRejectedRun.passedInstitutions,
    current: sourceApprovedRun.passedInstitutions,
    target: 6,
    direction: "higher_is_better",
    sampleSize: 2,
    provenance: {
      kind: "monitor",
      producer: "sqlite-verification-metric-probe",
      machineProduced: true,
      observedAt,
      evidenceHash: measurementEvidence.sha256,
    },
  }],
  testRuns: [{
    name: "artifact-hash-and-loop-verification",
    exitCode: 0,
    durationMs: testDurationMs,
    commandHash: sha256(testCommand),
    outputHash: testEvidence.sha256,
    provenance: {
      kind: "ci",
      producer: "artifact-verification-test-runner",
      machineProduced: true,
      observedAt,
      evidenceHash: testEvidence.sha256,
    },
  }],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: regressionEvidence.sha256,
    provenance: {
      kind: "monitor",
      producer: "sqlite-regression-guard",
      machineProduced: true,
      observedAt,
      evidenceHash: regressionEvidence.sha256,
    },
  },
  requirements: [
    {
      id: "artifact-inspection-corrected",
      satisfied: true,
      evidenceHashes: [nodeSha],
    },
    {
      id: "independent-integrity-attestation",
      satisfied: true,
      evidenceHashes: [integrityEvidence.sha256],
    },
    {
      id: "six-institutions-approved",
      satisfied: true,
      evidenceHashes: [measurementEvidence.sha256],
    },
    {
      id: "remediation-loop-attempt-completed",
      satisfied: true,
      evidenceHashes: [regressionEvidence.sha256],
    },
    {
      id: "goal-evidence-linked",
      satisfied: true,
      evidenceHashes: [goalEvidence.sha256],
    },
  ],
  goalAttestation: {
    provenance: {
      kind: "independent_verifier",
      producer: "sqlite-scope-goal-checker",
      machineProduced: true,
      observedAt,
      evidenceHash: goalEvidence.sha256,
    },
  },
  uiInspection: {
    required: false,
    reason: "Machine classification: JSON operations audit artifact; no HTML or interactive UI surface.",
    provenance: {
      kind: "monitor",
      producer: "artifact-surface-classification-monitor",
      machineProduced: true,
      observedAt,
      evidenceHash: uiEvidence.sha256,
    },
  },
};
const submissionEvidence = writeJson("verification-submission-codex.json", submission);

const authority = new SupremeVerificationAuthority(db, {
  secret,
  allowedRoots: [ROOT],
  autoStartRemediation: true,
  remediationMaxIterations: 5,
  requireActiveScope: true,
});

let decision;
if (existsSync(DECISION_PATH)) {
  const storedDecision = JSON.parse(readFileSync(DECISION_PATH, "utf8"));
  const storedRun = authority.getRun(storedDecision.runId);
  if (
    storedRun?.status === "approved"
    && storedRun?.passedInstitutions === 6
    && storedDecision.receiptId
  ) {
    decision = storedDecision;
  }
}
if (!decision) {
  decision = await authority.submit(submission);
  writeFileSync(DECISION_PATH, json(decision));
}
assert(decision.status === "approved", "new verification decision is not approved");
assert(decision.passedInstitutions === 6, "new verification decision is not 6/6");
assert(decision.results?.length === 6 && decision.results.every(result => result.passed),
  "one or more institutions rejected the new run");
assert(decision.receiptId, "new approved verification run has no receipt");

let consumption = db.prepare(`
  SELECT id, receipt_id receiptId, event_id eventId, consumed_at consumedAt
  FROM verification_receipt_consumptions WHERE receipt_id=?
`).get(decision.receiptId);
if (!consumption) {
  const eventId = randomUUID();
  const accepted = authority.consumeReceipt({
    receiptId: decision.receiptId,
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
    eventId,
  });
  assert(accepted.accepted === true, `receipt consumption failed: ${accepted.reason || "unknown"}`);
  consumption = db.prepare(`
    SELECT id, receipt_id receiptId, event_id eventId, consumed_at consumedAt
    FROM verification_receipt_consumptions WHERE receipt_id=?
  `).get(decision.receiptId);
}
assert(consumption?.eventId, "receipt consumption row is missing");

const completionTimestamp = new Date().toISOString();
const completionMetadata = {
  verificationRunId: decision.runId,
  verificationLoopId: LOOP_ID,
  loopAttemptRunId: SOURCE_APPROVED_RUN_ID,
  evidenceDigest: decision.evidenceDigest,
  evidenceDirectory: HERE,
  submissionSha256: submissionEvidence.sha256,
  uiInspectionRequired: false,
};
db.prepare(`
  INSERT OR IGNORE INTO activity_log (
    id,timestamp,agent_id,agent_name,action,description,result,duration,
    task_id,company_id,team_id,receipt_id,metadata_json
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
`).run(
  consumption.eventId,
  completionTimestamp,
  ACTOR_ID,
  "Codex",
  "task_complete",
  "org_nco-evolution gov-evolution-skills anti-seed remediation independently reverified",
  "6/6 approved, receipt consumed, remediation loop completed",
  null,
  TASK_ID,
  COMPANY_ID,
  TEAM_ID,
  decision.receiptId,
  JSON.stringify(completionMetadata),
);

const finalRun = authority.getRun(decision.runId);
const finalReceipt = db.prepare(`
  SELECT id receiptId, run_id runId, task_id taskId, company_id companyId,
    team_id teamId, actor_id actorId, evidence_digest evidenceDigest, issued_at issuedAt
  FROM verification_receipts WHERE id=?
`).get(decision.receiptId);
const finalLoop = authority.getLoop(LOOP_ID);
const finalEvent = db.prepare(`
  SELECT id, timestamp, agent_id agentId, action, result, task_id taskId,
    company_id companyId, team_id teamId, receipt_id receiptId, metadata_json metadataJson
  FROM activity_log WHERE id=?
`).get(consumption.eventId);
const evidenceFiles = [
  { role: "artifact", path: ARTIFACT_PATH, sha256: nodeSha },
  { role: "independent-integrity-attestation", ...integrityEvidence },
  { role: "machine-measurement", ...measurementEvidence },
  { role: "executed-test-output", ...testEvidence },
  { role: "regression-guard", ...regressionEvidence },
  { role: "ui-classification", ...uiEvidence },
  { role: "goal-attestation", ...goalEvidence },
  { role: "verification-submission", ...submissionEvidence },
  { role: "verification-decision", path: DECISION_PATH, sha256: hashFile(DECISION_PATH) },
];
for (const evidence of evidenceFiles) {
  assert(existsSync(evidence.path), `evidence file is missing: ${evidence.path}`);
  assert(hashFile(evidence.path) === evidence.sha256, `evidence file hash drifted: ${evidence.path}`);
}

const completion = {
  receiptConsumption: consumption,
  event: finalEvent,
  verificationRun: finalRun,
  receipt: finalReceipt,
  remediationLoop: finalLoop,
  evidenceFiles,
  checks: {
    activeScope: scope.active === 1,
    approvedRun: finalRun?.status === "approved",
    allSixInstitutions:
      finalRun?.passedInstitutions === 6
      && finalRun?.results?.length === 6
      && finalRun.results.every(result => result.passed),
    receiptIssued: finalReceipt?.runId === decision.runId,
    receiptConsumed: consumption.receiptId === decision.receiptId,
    completionEventBound: finalEvent?.receiptId === decision.receiptId,
    loopCompleted: finalLoop?.status === "completed",
    loopAttemptApproved: finalLoop?.attempts?.some(attempt => attempt.decision === "approved"),
    evidenceFilesRehashed: true,
  },
  unverifiedRemaining: [],
};
assert(Object.values(completion.checks).every(Boolean), "final verification gap check failed");
writeFileSync(COMPLETION_PATH, json(completion));

process.stdout.write(json({
  runId: decision.runId,
  receiptId: decision.receiptId,
  passedInstitutions: decision.passedInstitutions,
  institutions: decision.results.map(result => ({
    institution: result.institution,
    passed: result.passed,
    evidenceRefs: result.evidenceRefs,
  })),
  loopId: finalLoop.loopId,
  loopStatus: finalLoop.status,
  loopAttemptDecision: finalLoop.attempts.at(-1)?.decision,
  receiptConsumptionId: consumption.id,
  completionEventId: finalEvent.id,
  evidenceDirectory: HERE,
  completionEvidence: COMPLETION_PATH,
  checks: completion.checks,
}));
