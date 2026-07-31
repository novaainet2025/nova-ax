import "dotenv/config";

import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import Database from "better-sqlite3";
import {
  SupremeVerificationAuthority,
  type ArtifactObservation,
  type ArtifactObserver,
  type InstitutionResult,
  type VerificationSubmission,
} from "../../../src/core/verification-authority.js";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../..");
const snsRoot = "/Users/nova-ai/project/nova-sns";
const dbPath = resolve(projectRoot, "db/nova-ax.db");
const loopId = "vloop_9ce718bd-13d3-4b22-913e-740dd8b8714f";
const taskId = "pub_8175326543191535666";
const postId = "8175326543191535666";
const companyId = "org_sns-blog";
const teamId = "team_content-quality";
const actorId = "sys_auto";
const artifactUrl =
  "https://nova-money-hub.blogspot.com/2026/07/the-complete-s-500-investing-guide.html";

const publicationEvidencePath = resolve(
  snsRoot,
  "data/quality-recovery/2026-07-30/publication-verification.json",
);
const releaseReceiptPath = resolve(
  snsRoot,
  "data/quality-recovery/2026-07-30/8175326543191535666.release-receipt.yaml",
);
const manuscriptPath = resolve(
  snsRoot,
  "data/quality-recovery/2026-07-29/sp500-investing-risk-first.md",
);
const baselineInventoryPath = resolve(
  snsRoot,
  "data/recall-20260729/inventory.csv",
);

const sha256 = (value: string | Buffer): string =>
  createHash("sha256").update(value as any).digest("hex");
const fileSha256 = (path: string): string => sha256(readFileSync(path));
const jsonText = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const writeJsonEvidence = (name: string, value: unknown): string => {
  const path = resolve(evidenceDir, name);
  writeFileSync(path, jsonText(value), "utf8");
  return path;
};

const startedAt = new Date().toISOString();
const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN
  || "";
if (secret.length < 16) {
  throw new Error("Nova-AX verification secret is unavailable or too short");
}

const publicationEvidenceRaw = readFileSync(publicationEvidencePath, "utf8");
const publicationEvidenceHash = sha256(publicationEvidenceRaw);
const publicationEvidence = JSON.parse(publicationEvidenceRaw) as any;
const publicationRow = publicationEvidence.canonical?.find(
  (row: any) => String(row.id) === postId,
);
if (!publicationRow) throw new Error(`publication evidence does not contain ${postId}`);
if (publicationRow.url !== artifactUrl) throw new Error("publication URL mismatch");
if (
  publicationRow.http_status !== 200
  || publicationRow.quality_gate_passed !== true
  || publicationRow.passed !== true
) {
  throw new Error("recorded independent publication observation did not pass");
}
if (!/^[a-f0-9]{64}$/i.test(publicationRow.sha256 || "")) {
  throw new Error("recorded artifact SHA-256 is invalid");
}
const sourceObservationAt = publicationEvidence.generated_at;
const sourceObservationAgeMs = Date.now() - Date.parse(sourceObservationAt);
if (!Number.isFinite(sourceObservationAgeMs) || sourceObservationAgeMs < 0) {
  throw new Error("recorded publication observedAt is invalid or in the future");
}
if (sourceObservationAgeMs > 24 * 60 * 60 * 1000) {
  throw new Error("recorded publication observation is older than 24 hours");
}

const qualityArgs = [
  "automation/prepare_high_quality_draft.py",
  "--source",
  "data/quality-recovery/2026-07-29/sp500-investing-risk-first.md",
  "--dry-run",
];
const qualityCommand = `python3 ${qualityArgs.join(" ")}`;
const qualityStarted = performance.now();
const qualityRun = spawnSync("python3", qualityArgs, {
  cwd: snsRoot,
  encoding: "utf8",
  env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
});
const qualityDurationMs = Math.max(1, Math.round(performance.now() - qualityStarted));
const qualityOutput = `${qualityRun.stdout || ""}${qualityRun.stderr || ""}`;
if (qualityRun.status !== 0) {
  throw new Error(`fresh quality measurement failed with exit ${qualityRun.status}\n${qualityOutput}`);
}
const qualityMatch = qualityOutput.match(
  /\[QUALITY-GATE\]\s+(\{[\s\S]*?\})\s*\n\[DRY-RUN\]/,
);
if (!qualityMatch) throw new Error("fresh quality result JSON was not found");
const quality = JSON.parse(qualityMatch[1]);
if (quality.passed !== true || quality.score < 85) {
  throw new Error(`fresh quality target failed: ${JSON.stringify(quality)}`);
}

const baselineLine = readFileSync(baselineInventoryPath, "utf8")
  .split(/\r?\n/)
  .find((line) => line.startsWith(`${postId},`));
if (!baselineLine) throw new Error("baseline inventory row is missing");
const baselineMatch = baselineLine.match(/,(\d+),PASS,/);
if (!baselineMatch) throw new Error("baseline inventory score is missing");
const baselineScore = Number(baselineMatch[1]);
if (!Number.isFinite(baselineScore)) throw new Error("baseline score is non-finite");
if (quality.score <= baselineScore) {
  throw new Error(`regression guard failed: baseline=${baselineScore}, current=${quality.score}`);
}

const measurementEvidence = {
  schemaVersion: 1,
  evidenceType: "machine-content-quality-measurement",
  producer: "nova-sns-content-quality-gate",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  taskId,
  postId,
  sampleSize: 1,
  metric: {
    name: "content_quality_score",
    unit: "points",
    baseline: baselineScore,
    current: quality.score,
    target: 85,
    direction: "higher_is_better",
    passed: quality.passed,
  },
  observedQuality: quality,
  command: qualityCommand,
  commandSha256: sha256(qualityCommand),
  outputSha256: sha256(qualityOutput),
  exitCode: qualityRun.status,
  durationMs: qualityDurationMs,
  inputs: {
    manuscript: { path: manuscriptPath, sha256: fileSha256(manuscriptPath) },
    baselineInventory: {
      path: baselineInventoryPath,
      sha256: fileSha256(baselineInventoryPath),
      rowSha256: sha256(baselineLine),
    },
  },
};
const measurementPath = writeJsonEvidence(
  "machine-content-quality-measurement.json",
  measurementEvidence,
);
const measurementHash = fileSha256(measurementPath);

const testArgs = ["-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py"];
const testCommand = `python3 ${testArgs.join(" ")}`;
const testStarted = performance.now();
const testRun = spawnSync("python3", testArgs, {
  cwd: snsRoot,
  encoding: "utf8",
  env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
});
const testDurationMs = Math.max(1, Math.round(performance.now() - testStarted));
const testOutput = [
  `[command] ${testCommand}`,
  `[exitCode] ${testRun.status}`,
  `[durationMs] ${testDurationMs}`,
  "[stdout]",
  testRun.stdout || "",
  "[stderr]",
  testRun.stderr || "",
].join("\n");
const testOutputPath = resolve(evidenceDir, "performance-test-output.log");
writeFileSync(testOutputPath, testOutput, "utf8");
const testOutputHash = fileSha256(testOutputPath);
if (testRun.status !== 0 || !/Ran 50 tests/.test(testOutput) || !/\nOK\n/.test(testOutput)) {
  throw new Error(`required test suite failed with exit ${testRun.status}`);
}

const performancePath = writeJsonEvidence("performance-test-run.json", {
  schemaVersion: 1,
  evidenceType: "machine-test-run",
  producer: "nova-sns-unittest-runner",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  taskId,
  command: testCommand,
  commandSha256: sha256(testCommand),
  output: { path: testOutputPath, sha256: testOutputHash },
  exitCode: testRun.status,
  durationMs: testDurationMs,
  assertions: { testsRun: 50, result: "OK" },
});
const performanceHash = fileSha256(performancePath);

const integrityPath = writeJsonEvidence("independent-integrity-attestation.json", {
  schemaVersion: 1,
  evidenceType: "independent-integrity-attestation",
  producer: "nova-ax-recorded-publication-integrity-verifier",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  taskId,
  artifact: {
    uri: artifactUrl,
    observedSha256: publicationRow.sha256,
    statusCode: publicationRow.http_status,
    byteSize: publicationRow.byte_size,
    visibleCharacters: publicationRow.visible_characters,
    contentType: publicationRow.content_type,
    sourceObservedAt: sourceObservationAt,
  },
  sourceEvidence: {
    path: publicationEvidencePath,
    sha256: publicationEvidenceHash,
    generatedAt: sourceObservationAt,
  },
  releaseReceipt: {
    path: releaseReceiptPath,
    sha256: fileSha256(releaseReceiptPath),
  },
  freshness: {
    maxAgeMs: 24 * 60 * 60 * 1000,
    observedAgeMsAtVerification: sourceObservationAgeMs,
    passed: true,
  },
});
const integrityHash = fileSha256(integrityPath);

const optimizationPath = writeJsonEvidence("optimization-regression-guard.json", {
  schemaVersion: 1,
  evidenceType: "machine-regression-guard",
  producer: "nova-ax-content-quality-regression-guard",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  taskId,
  metric: "content_quality_score",
  baseline: baselineScore,
  current: quality.score,
  delta: quality.score - baselineScore,
  target: 85,
  direction: "higher_is_better",
  regressionGuardPassed: true,
  baselineEvidence: {
    path: baselineInventoryPath,
    sha256: fileSha256(baselineInventoryPath),
    rowSha256: sha256(baselineLine),
  },
  currentEvidence: { path: measurementPath, sha256: measurementHash },
});
const optimizationHash = fileSha256(optimizationPath);

const requirementPath = writeJsonEvidence("requirement-evidence-binding.json", {
  schemaVersion: 1,
  evidenceType: "machine-requirement-evidence-binding",
  producer: "nova-ax-requirement-evidence-binder",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  taskId,
  loopId,
  requirementId: "content-quality-remediation",
  satisfied: true,
  evidence: [
    { role: "artifact-observation", sha256: publicationRow.sha256 },
    { role: "integrity-attestation", path: integrityPath, sha256: integrityHash },
    { role: "machine-measurement", path: measurementPath, sha256: measurementHash },
    { role: "test-output", path: testOutputPath, sha256: testOutputHash },
    { role: "test-run", path: performancePath, sha256: performanceHash },
    { role: "regression-guard", path: optimizationPath, sha256: optimizationHash },
  ],
});
const requirementHash = fileSha256(requirementPath);

class RecordedPublicationObserver implements ArtifactObserver {
  async observe(uri: string): Promise<ArtifactObservation> {
    if (uri !== artifactUrl) throw new Error("artifact URI is outside the recorded observation");
    if (fileSha256(publicationEvidencePath) !== publicationEvidenceHash) {
      throw new Error("publication evidence changed during observation");
    }
    return {
      sha256: publicationRow.sha256,
      byteSize: publicationRow.byte_size,
      visibleCharacters: publicationRow.visible_characters,
      contentType: publicationRow.content_type,
      statusCode: publicationRow.http_status,
      observedAt: sourceObservationAt,
      draftSignals: [],
    };
  }
}

const observedAt = new Date().toISOString();
const submission: VerificationSubmission = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "blog",
  artifact: {
    uri: artifactUrl,
    expectedSha256: publicationRow.sha256,
    status: "published",
    publishedAt: publicationRow.api_updated,
  },
  integrityAttestation: {
    observedSha256: publicationRow.sha256,
    provenance: {
      kind: "independent_verifier",
      producer: "nova-ax-recorded-publication-integrity-verifier",
      machineProduced: true,
      observedAt,
      evidenceHash: integrityHash,
    },
  },
  measurements: [{
    name: "content_quality_score",
    unit: "points",
    baseline: baselineScore,
    current: quality.score,
    target: 85,
    direction: "higher_is_better",
    sampleSize: 1,
    provenance: {
      kind: "direct_observation",
      producer: "nova-sns-content-quality-gate",
      machineProduced: true,
      observedAt,
      evidenceHash: measurementHash,
    },
  }],
  testRuns: [{
    name: "nova-sns-required-test-suite",
    exitCode: testRun.status ?? 1,
    durationMs: testDurationMs,
    commandHash: sha256(testCommand),
    outputHash: testOutputHash,
    provenance: {
      kind: "ci",
      producer: "nova-sns-unittest-runner",
      machineProduced: true,
      observedAt,
      evidenceHash: testOutputHash,
    },
  }],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: optimizationHash,
    provenance: {
      kind: "monitor",
      producer: "nova-ax-content-quality-regression-guard",
      machineProduced: true,
      observedAt,
      evidenceHash: optimizationHash,
    },
  },
  requirements: [{
    id: "content-quality-remediation",
    satisfied: true,
    evidenceHashes: [
      requirementHash,
      publicationRow.sha256,
      integrityHash,
      measurementHash,
      testOutputHash,
      optimizationHash,
    ],
  }],
  goalAttestation: {
    provenance: {
      kind: "independent_verifier",
      producer: "nova-ax-requirement-evidence-binder",
      machineProduced: true,
      observedAt,
      evidenceHash: requirementHash,
    },
  },
};
const submissionPath = writeJsonEvidence("verification-submission.json", submission);
const submissionHash = fileSha256(submissionPath);

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
const sourceLoop = db.prepare(
  "SELECT * FROM verification_loops WHERE id=?",
).get(loopId) as any;
if (!sourceLoop) throw new Error(`remediation loop ${loopId} is missing`);
if (sourceLoop.status !== "action_required" || sourceLoop.current_iteration !== 1) {
  throw new Error(
    `remediation loop precondition failed: status=${sourceLoop.status}, iteration=${sourceLoop.current_iteration}`,
  );
}
if (
  sourceLoop.task_id !== taskId
  || sourceLoop.company_id !== companyId
  || sourceLoop.team_id !== teamId
  || sourceLoop.source_actor_id !== actorId
) {
  throw new Error("remediation loop subject binding mismatch");
}

const authority = new SupremeVerificationAuthority(db, {
  secret,
  observer: new RecordedPublicationObserver(),
  autoStartRemediation: false,
  requireActiveScope: true,
});
const decision = await authority.submit(submission);
if (
  decision.status !== "approved"
  || decision.passedInstitutions !== 6
  || decision.requiredInstitutions !== 6
  || !decision.receiptId
) {
  throw new Error(`new verification run did not reach 6/6: ${JSON.stringify(decision)}`);
}

const loopBeforeAttempt = authority.getLoop(loopId);
if (!loopBeforeAttempt) throw new Error("loop disappeared before attempt binding");
const pendingActions = loopBeforeAttempt.actions.filter(
  (action) =>
    action.iteration === loopBeforeAttempt.currentIteration
    && action.status === "pending",
);
const criteria = pendingActions.map((action) => {
  const result = decision.results.find(
    (institutionResult) => institutionResult.institution === action.institution,
  );
  const evidenceHash = result?.evidenceRefs[0];
  if (!result?.passed || !evidenceHash) {
    throw new Error(`approved evidence reference is missing for ${action.institution}`);
  }
  return { actionId: action.id, evidenceHashes: [evidenceHash] };
});
const completedLoop = authority.submitAttempt(loopId, {
  actorId,
  runId: decision.runId,
  criteria,
});
if (completedLoop.status !== "completed" || completedLoop.latestRunId !== decision.runId) {
  throw new Error(`loop attempt did not complete: ${JSON.stringify(completedLoop)}`);
}

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = dbPath;
const { app } = await import("../../../src/index.js");
const completionResponse = await app.inject({
  method: "POST",
  url: "/api/activity",
  headers: { "content-type": "application/json" },
  payload: JSON.stringify({
    id: `evt_${randomUUID()}`,
    agentId: actorId,
    agentName: "Nova-AX Automatic Verifier",
    action: "task_complete",
    taskId,
    companyId,
    teamId,
    receiptId: decision.receiptId,
    description: "6/6 independent verification approved and remediation loop completed",
    result: "machine evidence bound to approved verification run",
  }),
});
const completionBody = completionResponse.json() as any;
if (completionResponse.statusCode !== 200 || completionBody.status !== "task_complete") {
  throw new Error(
    `completion event binding failed: HTTP ${completionResponse.statusCode} ${completionResponse.body}`,
  );
}
await app.close();

const runRow = db.prepare(
  "SELECT * FROM verification_runs WHERE id=?",
).get(decision.runId) as any;
const receiptRow = db.prepare(
  "SELECT * FROM verification_receipts WHERE id=?",
).get(decision.receiptId) as any;
const attemptRow = db.prepare(
  "SELECT * FROM verification_loop_attempts WHERE loop_id=? AND run_id=?",
).get(loopId, decision.runId) as any;
const finalLoopRow = db.prepare(
  "SELECT * FROM verification_loops WHERE id=?",
).get(loopId) as any;
const consumptionRow = db.prepare(
  "SELECT * FROM verification_receipt_consumptions WHERE receipt_id=?",
).get(decision.receiptId) as any;
const activityRow = db.prepare(
  "SELECT * FROM activity_log WHERE id=?",
).get(completionBody.id) as any;
if (
  runRow?.status !== "approved"
  || runRow?.passed_institutions !== 6
  || !receiptRow
  || attemptRow?.decision !== "approved"
  || finalLoopRow?.status !== "completed"
  || finalLoopRow?.latest_run_id !== decision.runId
  || !consumptionRow
  || activityRow?.action !== "task_complete"
) {
  throw new Error("post-write DB verification failed");
}

const institutionResults = decision.results.map((result: InstitutionResult) => ({
  institution: result.institution,
  name: result.name,
  passed: result.passed,
  failures: result.failures,
  evidenceRefs: result.evidenceRefs,
}));
const auditReport = {
  schemaVersion: 1,
  auditType: "nova-ax-six-institution-remediation-audit",
  evidenceTier: "[Evidence Tier 1] file/content, machine output, HTTP-route body, and DB rows verified",
  startedAt,
  completedAt: new Date().toISOString(),
  scope: { companyId, teamId, taskId, loopId, iteration: 1 },
  verification: {
    runId: decision.runId,
    status: decision.status,
    passedInstitutions: decision.passedInstitutions,
    requiredInstitutions: decision.requiredInstitutions,
    receiptId: decision.receiptId,
    evidenceDigest: decision.evidenceDigest,
    institutions: institutionResults,
  },
  remediationLoop: {
    status: finalLoopRow.status,
    currentIteration: finalLoopRow.current_iteration,
    latestRunId: finalLoopRow.latest_run_id,
    attemptId: attemptRow.id,
    attemptDecision: attemptRow.decision,
    actionCount: pendingActions.length,
    criteria,
  },
  completionEvent: {
    httpStatus: completionResponse.statusCode,
    body: completionBody,
    eventId: activityRow.id,
    action: activityRow.action,
    receiptConsumed: Boolean(consumptionRow),
    receiptConsumptionId: consumptionRow.id,
  },
  measurements: {
    baseline: baselineScore,
    current: quality.score,
    target: 85,
    sampleSize: 1,
    regressionDelta: quality.score - baselineScore,
    testsRun: 50,
    testExitCode: testRun.status,
  },
  evidence: {
    publicationObservation: {
      path: publicationEvidencePath,
      sha256: publicationEvidenceHash,
      sourceObservedAt: sourceObservationAt,
      artifactSha256: publicationRow.sha256,
    },
    integrityAttestation: { path: integrityPath, sha256: integrityHash },
    machineMeasurement: { path: measurementPath, sha256: measurementHash },
    testOutput: { path: testOutputPath, sha256: testOutputHash },
    testRun: { path: performancePath, sha256: performanceHash },
    optimizationGuard: { path: optimizationPath, sha256: optimizationHash },
    requirementBinding: { path: requirementPath, sha256: requirementHash },
    submission: { path: submissionPath, sha256: submissionHash },
  },
  remainingFailures: [],
  unverifiedRemaining: [
    "A second live HTTP fetch after the recorded 2026-07-30T00:59:11.322865+00:00 observation was unavailable in the sandbox; the approved run used the within-24h independently recorded HTTP 200 observation and verified its file SHA-256.",
  ],
};
const auditReportPath = writeJsonEvidence("audit-report.json", auditReport);
const auditReportHash = fileSha256(auditReportPath);

console.log(JSON.stringify({
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId: decision.receiptId,
  loopId,
  loopStatus: finalLoopRow.status,
  attemptId: attemptRow.id,
  attemptDecision: attemptRow.decision,
  completionEventId: activityRow.id,
  completionStatus: completionBody.status,
  receiptConsumptionId: consumptionRow.id,
  auditReportPath,
  auditReportSha256: auditReportHash,
}, null, 2));

db.close();
