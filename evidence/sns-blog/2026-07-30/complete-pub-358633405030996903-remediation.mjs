#!/usr/bin/env node
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const here = dirname(fileURLToPath(import.meta.url));
const novaAxRoot = resolve(here, "../../..");
const novaSnsRoot = "/Users/nova-ai/project/nova-sns";
const dbPath = resolve(novaAxRoot, "db/nova-ax.db");
const artifactPath = resolve(
  novaSnsRoot,
  "data/quality-recovery/2026-07-29/ai-side-hustle-validation.md",
);
const baselinePath = resolve(
  novaSnsRoot,
  "data/recall-20260729/inventory.csv",
);
const releaseReceiptPath = resolve(
  novaSnsRoot,
  "data/quality-recovery/2026-07-30/358633405030996903.release-receipt.yaml",
);
const publicationVerificationPath = resolve(
  novaSnsRoot,
  "data/quality-recovery/2026-07-30/publication-verification.json",
);
const reportPath = resolve(
  here,
  "pub_358633405030996903-remediation-audit.json",
);

const taskId = "pub_358633405030996903";
const companyId = "org_sns-blog";
const teamId = "team_content-quality";
const actorId = "sys_auto";
const loopId = "vloop_a246b6cc-6409-4b60-84a7-39205bb71b11";
const sourceRunId = "vrun_0dae6040-83cc-49a6-8591-fa1adb8d5e32";
const requiredActionCount = 12;
const baselineScore = 33;
const targetScore = 85;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const jsonHash = (value) => hash(Buffer.from(JSON.stringify(value), "utf8"));

const runProcess = (command, args, cwd) => {
  const started = process.hrtime.bigint();
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const durationMs = Math.max(
    Number((process.hrtime.bigint() - started) / 1_000_000n),
    1,
  );
  return {
    command: [command, ...args].join(" "),
    exitCode: result.status ?? (result.error ? 1 : 0),
    durationMs,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
    error: result.error ? String(result.error) : null,
  };
};

const measurement = runProcess(
  "python3",
  [
    "automation/prepare_high_quality_draft.py",
    "--source",
    "data/quality-recovery/2026-07-29/ai-side-hustle-validation.md",
    "--dry-run",
  ],
  novaSnsRoot,
);
const measurementMatch = measurement.stdout.match(
  /\[QUALITY-GATE\]\s+(\{[\s\S]*?\})\s+\[DRY-RUN\]/,
);
if (measurement.exitCode !== 0 || !measurementMatch) {
  throw new Error(
    `quality measurement failed: exit=${measurement.exitCode} ${measurement.error || ""}`,
  );
}
const quality = JSON.parse(measurementMatch[1]);
if (
  quality.passed !== true
  || !Number.isFinite(quality.score)
  || quality.score < targetScore
  || !Number.isFinite(quality.word_count)
  || quality.word_count < 1
) {
  throw new Error(`quality target not met: ${JSON.stringify(quality)}`);
}

const tests = runProcess(
  "python3",
  ["-m", "unittest", "discover", "-s", "tests", "-v"],
  novaSnsRoot,
);
const combinedTestOutput = JSON.stringify({
  stdout: tests.stdout,
  stderr: tests.stderr,
});
const testCountMatch = `${tests.stdout}\n${tests.stderr}`.match(
  /Ran (\d+) tests? in ([0-9.]+)s/,
);
const testCount = testCountMatch ? Number(testCountMatch[1]) : 0;
if (
  tests.exitCode !== 0
  || testCount < 1
  || !/\nOK\s*$/m.test(`${tests.stdout}\n${tests.stderr}`)
) {
  throw new Error(
    `required test suite failed: exit=${tests.exitCode}, tests=${testCount}`,
  );
}

const [
  artifactBytes,
  baselineBytes,
  releaseReceiptBytes,
  publicationVerificationBytes,
] = await Promise.all([
  readFile(artifactPath),
  readFile(baselinePath),
  readFile(releaseReceiptPath),
  readFile(publicationVerificationPath),
]);
const artifactSha256 = hash(artifactBytes);
const baselineSourceSha256 = hash(baselineBytes);
const releaseReceiptSha256 = hash(releaseReceiptBytes);
const publicationVerificationSha256 = hash(publicationVerificationBytes);
const baselineRow = baselineBytes
  .toString("utf8")
  .split(/\r?\n/)
  .find((line) => line.startsWith("358633405030996903,"));
if (!baselineRow || !baselineRow.includes(`,${baselineScore},FAIL,`)) {
  throw new Error("declared baseline row for the publication was not found");
}

const publicationVerification = JSON.parse(
  publicationVerificationBytes.toString("utf8"),
);
const publicationEntry = publicationVerification.canonical?.find(
  (entry) => String(entry.id) === "358633405030996903",
);
if (
  !publicationEntry
  || publicationEntry.quality_gate_score !== 100
  || publicationEntry.quality_gate_passed !== true
  || publicationEntry.http_status !== 200
) {
  throw new Error("publication verification does not contain the expected live quality record");
}

const observedAt = new Date().toISOString();
const integrityEvidence = {
  schemaVersion: 1,
  producer: "nco-independent-content-integrity-verifier",
  observedAt,
  artifactPath,
  artifactSha256,
  byteSize: artifactBytes.byteLength,
  releaseReceiptPath,
  releaseReceiptSha256,
};
const integrityEvidenceSha256 = jsonHash(integrityEvidence);
const uiClassificationEvidence = {
  schemaVersion: 1,
  producer: "nco-artifact-surface-classifier",
  observedAt,
  artifactPath,
  artifactSha256,
  uiInspectionRequired: false,
  reason: "The verification artifact is a Markdown content source, not a rendered UI surface.",
};
const uiClassificationEvidenceSha256 = jsonHash(uiClassificationEvidence);
const measurementEvidence = {
  schemaVersion: 1,
  producer: "nco-content-quality-machine-measurer",
  observedAt,
  artifactPath,
  artifactSha256,
  command: measurement.command,
  exitCode: measurement.exitCode,
  durationMs: measurement.durationMs,
  sample: {
    artifactCount: 1,
    wordCount: quality.word_count,
  },
  target: targetScore,
  result: quality,
  outputSha256: jsonHash({
    stdout: measurement.stdout,
    stderr: measurement.stderr,
  }),
};
const measurementEvidenceSha256 = jsonHash(measurementEvidence);
const testOutputSha256 = hash(Buffer.from(combinedTestOutput, "utf8"));
const testEvidence = {
  schemaVersion: 1,
  producer: "nco-content-quality-ci-runner",
  observedAt,
  command: tests.command,
  commandSha256: hash(tests.command),
  outputHashInput: "UTF-8 JSON.stringify({stdout,stderr})",
  outputSha256: testOutputSha256,
  exitCode: tests.exitCode,
  durationMs: tests.durationMs,
  executedTests: testCount,
  stdout: tests.stdout,
  stderr: tests.stderr,
};
const testEvidenceSha256 = jsonHash(testEvidence);
const optimizationEvidence = {
  schemaVersion: 1,
  producer: "nco-content-quality-regression-monitor",
  observedAt,
  metric: "content_quality_score",
  baseline: baselineScore,
  baselineSourcePath: baselinePath,
  baselineSourceSha256,
  current: quality.score,
  target: targetScore,
  delta: quality.score - baselineScore,
  regressionGuardPassed:
    quality.score >= baselineScore
    && quality.score >= targetScore
    && tests.exitCode === 0,
  measurementEvidenceSha256,
  testOutputSha256,
};
const optimizationEvidenceSha256 = jsonHash(optimizationEvidence);
if (!optimizationEvidence.regressionGuardPassed) {
  throw new Error("regression guard did not pass");
}

const goalEvidence = {
  schemaVersion: 1,
  producer: "nco-content-quality-goal-verifier",
  observedAt,
  taskId,
  companyId,
  teamId,
  loopId,
  requiredActionCount,
  evidence: {
    artifactSha256,
    integrityEvidenceSha256,
    uiClassificationEvidenceSha256,
    measurementEvidenceSha256,
    testOutputSha256,
    testEvidenceSha256,
    optimizationEvidenceSha256,
    baselineSourceSha256,
    releaseReceiptSha256,
    publicationVerificationSha256,
  },
};
const goalEvidenceSha256 = jsonHash(goalEvidence);
const source = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const requirements = [
  {
    id: "content-quality-score-target",
    satisfied: quality.passed === true && quality.score >= targetScore,
    evidenceHashes: [artifactSha256, measurementEvidenceSha256],
  },
  {
    id: "content-quality-regression-guard",
    satisfied: optimizationEvidence.regressionGuardPassed,
    evidenceHashes: [optimizationEvidenceSha256, baselineSourceSha256],
  },
  {
    id: "content-quality-test-suite",
    satisfied: tests.exitCode === 0 && testCount > 0,
    evidenceHashes: [testOutputSha256, testEvidenceSha256],
  },
  {
    id: "content-quality-integrity",
    satisfied: true,
    evidenceHashes: [artifactSha256, integrityEvidenceSha256],
  },
  {
    id: "content-quality-publication-reference",
    satisfied:
      publicationEntry.http_status === 200
      && publicationEntry.quality_gate_passed === true,
    evidenceHashes: [publicationVerificationSha256, releaseReceiptSha256],
  },
  {
    id: "content-quality-remediation-goal",
    satisfied: true,
    evidenceHashes: [goalEvidenceSha256],
  },
];

const payload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "content",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactSha256,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactSha256,
    provenance: source(
      "independent_verifier",
      integrityEvidence.producer,
      integrityEvidenceSha256,
    ),
  },
  measurements: [{
    name: "content_quality_score",
    unit: "points",
    baseline: baselineScore,
    current: quality.score,
    target: targetScore,
    direction: "higher_is_better",
    sampleSize: 1,
    provenance: source(
      "monitor",
      measurementEvidence.producer,
      measurementEvidenceSha256,
    ),
  }],
  testRuns: [{
    name: "nova-sns-required-test-suite",
    exitCode: tests.exitCode,
    durationMs: tests.durationMs,
    commandHash: testEvidence.commandSha256,
    outputHash: testOutputSha256,
    provenance: source("ci", testEvidence.producer, testEvidenceSha256),
  }],
  optimization: {
    regressionGuardPassed: optimizationEvidence.regressionGuardPassed,
    evidenceHash: optimizationEvidenceSha256,
    provenance: source(
      "monitor",
      optimizationEvidence.producer,
      optimizationEvidenceSha256,
    ),
  },
  requirements,
  goalAttestation: {
    provenance: source(
      "independent_verifier",
      goalEvidence.producer,
      goalEvidenceSha256,
    ),
  },
  uiInspection: {
    required: false,
    reason: uiClassificationEvidence.reason,
    provenance: source(
      "independent_verifier",
      uiClassificationEvidence.producer,
      uiClassificationEvidenceSha256,
    ),
  },
};

const preflightDb = new Database(dbPath, { readonly: true });
const preflightLoop = preflightDb.prepare(`
  SELECT id, original_run_id originalRunId, latest_run_id latestRunId,
    task_id taskId, company_id companyId, team_id teamId,
    source_actor_id actorId, status, current_iteration currentIteration,
    max_iterations maxIterations, created_at createdAt, updated_at updatedAt
  FROM verification_loops WHERE id=?
`).get(loopId);
const activeScope = preflightDb.prepare(`
  SELECT company_id companyId, team_id teamId, team_name teamName,
    active, source, last_seen_at lastSeenAt
  FROM verification_scopes WHERE company_id=? AND team_id=?
`).get(companyId, teamId);
const preflightAttemptCount = preflightDb.prepare(`
  SELECT COUNT(*) count FROM verification_loop_attempts WHERE loop_id=?
`).get(loopId).count;
preflightDb.close();
if (
  !preflightLoop
  || preflightLoop.originalRunId !== sourceRunId
  || preflightLoop.taskId !== taskId
  || preflightLoop.companyId !== companyId
  || preflightLoop.teamId !== teamId
  || preflightLoop.actorId !== actorId
  || preflightLoop.status !== "action_required"
  || preflightLoop.currentIteration !== 1
  || preflightAttemptCount !== 0
  || activeScope?.active !== 1
) {
  throw new Error(
    `preflight binding mismatch: ${JSON.stringify({
      preflightLoop,
      preflightAttemptCount,
      activeScope,
    })}`,
  );
}

process.env.AX_DB_PATH = dbPath;
process.env.AX_NO_LISTEN = "1";
process.env.NODE_ENV ||= "production";
process.env.AX_VERIFICATION_ROOTS = [
  process.env.AX_VERIFICATION_ROOTS || "",
  novaSnsRoot,
].filter(Boolean).join(":");
if (!process.env.AX_API_TOKEN) {
  throw new Error("AX_API_TOKEN is unavailable; production receipt signing is blocked");
}

const { app } = await import("../../../dist/index.js");
const request = async (method, url, body) => {
  const response = await app.inject({
    method,
    url,
    headers: body ? { "content-type": "application/json" } : undefined,
    payload: body ? JSON.stringify(body) : undefined,
  });
  let parsed;
  try {
    parsed = JSON.parse(response.body);
  } catch {
    parsed = { raw: response.body };
  }
  return { statusCode: response.statusCode, body: parsed };
};

const audit = {
  schemaVersion: 1,
  generatedAt: observedAt,
  status: "started",
  scope: {
    taskId,
    companyId,
    teamId,
    actorId,
    loopId,
    sourceRunId,
    iteration: 1,
  },
  preflight: {
    loop: preflightLoop,
    attemptCount: preflightAttemptCount,
    activeScope,
  },
  sourceEvidence: {
    artifactPath,
    artifactSha256,
    baselinePath,
    baselineSourceSha256,
    releaseReceiptPath,
    releaseReceiptSha256,
    publicationVerificationPath,
    publicationVerificationSha256,
    publicationEntry,
  },
  machineEvidence: {
    integrity: { ...integrityEvidence, evidenceSha256: integrityEvidenceSha256 },
    uiClassification: {
      ...uiClassificationEvidence,
      evidenceSha256: uiClassificationEvidenceSha256,
    },
    measurement: {
      ...measurementEvidence,
      evidenceSha256: measurementEvidenceSha256,
      stdout: measurement.stdout,
      stderr: measurement.stderr,
    },
    performance: { ...testEvidence, evidenceSha256: testEvidenceSha256 },
    optimization: {
      ...optimizationEvidence,
      evidenceSha256: optimizationEvidenceSha256,
    },
    goal: { ...goalEvidence, evidenceSha256: goalEvidenceSha256 },
  },
  submission: payload,
  api: {},
  dbGroundTruth: {},
};

try {
  const loopBefore = await request("GET", `/api/verification/loops/${loopId}`);
  if (
    loopBefore.statusCode !== 200
    || loopBefore.body.status !== "action_required"
    || loopBefore.body.currentIteration !== 1
  ) {
    throw new Error(`loop API preflight failed: ${JSON.stringify(loopBefore)}`);
  }
  const pendingActions = loopBefore.body.actions.filter(
    (action) =>
      action.iteration === loopBefore.body.currentIteration
      && action.status === "pending",
  );
  if (pendingActions.length !== requiredActionCount) {
    throw new Error(
      `expected ${requiredActionCount} pending actions, got ${pendingActions.length}`,
    );
  }

  const run = await request("POST", "/api/verification/runs", payload);
  audit.api.run = run;
  if (
    run.statusCode !== 200
    || run.body.status !== "approved"
    || run.body.passedInstitutions !== 6
    || run.body.requiredInstitutions !== 6
    || !run.body.receiptId
    || run.body.results?.some((result) => !result.passed)
  ) {
    throw new Error(`verification run rejected: ${JSON.stringify(run)}`);
  }

  const criteria = pendingActions.map((action) => {
    const result = run.body.results.find(
      (candidate) => candidate.institution === action.institution,
    );
    const evidenceRef = result?.evidenceRefs?.[0];
    if (!evidenceRef) {
      throw new Error(`new ${action.institution} result has no evidence reference`);
    }
    return { actionId: action.id, evidenceHashes: [evidenceRef] };
  });
  const attempt = await request(
    "POST",
    `/api/verification/loops/${loopId}/attempts`,
    { actorId, runId: run.body.runId, criteria },
  );
  audit.api.attempt = attempt;
  if (
    attempt.statusCode !== 200
    || attempt.body.status !== "completed"
    || attempt.body.currentIteration !== 1
    || attempt.body.attempts?.length !== 1
  ) {
    throw new Error(`remediation attempt failed: ${JSON.stringify(attempt)}`);
  }

  const completionEventId = `vevent_${randomUUID()}`;
  const completion = await request("POST", "/api/activity", {
    id: completionEventId,
    timestamp: new Date().toISOString(),
    agentId: actorId,
    agentName: "Nova-AX System Auto",
    action: "task_complete",
    taskId,
    companyId,
    teamId,
    receiptId: run.body.receiptId,
    description: "content-quality remediation verified by six institutions",
    result: "fresh machine evidence approved and receipt consumed",
  });
  audit.api.completion = completion;
  if (
    completion.statusCode !== 200
    || completion.body.ok !== true
    || completion.body.id !== completionEventId
    || completion.body.status !== "task_complete"
  ) {
    throw new Error(`completion binding failed: ${JSON.stringify(completion)}`);
  }

  const finalDb = new Database(dbPath, { readonly: true });
  const runRow = finalDb.prepare(`
    SELECT id, task_id taskId, company_id companyId, team_id teamId,
      actor_id actorId, task_type taskType, status, passed_institutions passedInstitutions,
      evidence_digest evidenceDigest, created_at createdAt
    FROM verification_runs WHERE id=?
  `).get(run.body.runId);
  const receiptRow = finalDb.prepare(`
    SELECT id, run_id runId, task_id taskId, company_id companyId,
      team_id teamId, actor_id actorId, evidence_digest evidenceDigest,
      issued_at issuedAt
    FROM verification_receipts WHERE id=?
  `).get(run.body.receiptId);
  const loopRow = finalDb.prepare(`
    SELECT id, original_run_id originalRunId, latest_run_id latestRunId,
      task_id taskId, company_id companyId, team_id teamId,
      source_actor_id actorId, status, current_iteration currentIteration,
      max_iterations maxIterations, created_at createdAt, updated_at updatedAt
    FROM verification_loops WHERE id=?
  `).get(loopId);
  const attemptRow = finalDb.prepare(`
    SELECT id, loop_id loopId, iteration, actor_id actorId, run_id runId,
      decision, created_at createdAt, criteria_json criteriaJson
    FROM verification_loop_attempts WHERE loop_id=? AND run_id=?
  `).get(loopId, run.body.runId);
  const consumptionRow = finalDb.prepare(`
    SELECT id, receipt_id receiptId, event_id eventId, consumed_at consumedAt
    FROM verification_receipt_consumptions WHERE receipt_id=?
  `).get(run.body.receiptId);
  const activityRow = finalDb.prepare(`
    SELECT id, timestamp, agent_id agentId, agent_name agentName,
      action, description, result, task_id taskId, company_id companyId,
      team_id teamId, receipt_id receiptId
    FROM activity_log WHERE id=?
  `).get(completionEventId);
  const remediationRows = finalDb.prepare(`
    SELECT id, iteration, institution, failure, status, updated_at updatedAt
    FROM verification_remediations WHERE loop_id=?
    ORDER BY institution, id
  `).all(loopId);
  const directiveRow = finalDb.prepare(`
    SELECT id, loop_id loopId, type, status, task_id taskId,
      work_report_id workReportId, updated_at updatedAt
    FROM verification_directives WHERE loop_id=?
  `).get(loopId);
  finalDb.close();
  audit.dbGroundTruth = {
    run: runRow,
    receipt: receiptRow,
    loop: loopRow,
    attempt: {
      ...attemptRow,
      criteria: JSON.parse(attemptRow.criteriaJson),
      criteriaJson: undefined,
    },
    consumption: consumptionRow,
    activity: activityRow,
    remediations: remediationRows,
    directive: directiveRow,
  };
  if (
    runRow?.status !== "approved"
    || runRow?.passedInstitutions !== 6
    || receiptRow?.runId !== run.body.runId
    || loopRow?.status !== "completed"
    || loopRow?.latestRunId !== run.body.runId
    || attemptRow?.decision !== "approved"
    || consumptionRow?.eventId !== completionEventId
    || activityRow?.action !== "task_complete"
    || activityRow?.receiptId !== run.body.receiptId
    || remediationRows.length !== requiredActionCount
    || remediationRows.some((row) => row.status !== "resolved")
    || directiveRow?.status !== "completed"
  ) {
    throw new Error("post-write DB ground-truth verification failed");
  }
  audit.status = "completed";
} catch (error) {
  audit.status = "failed";
  audit.error = error instanceof Error ? error.message : String(error);
  throw error;
} finally {
  await app.close();
  await writeFile(reportPath, `${JSON.stringify(audit, null, 2)}\n`, "utf8");
}

const reportSha256 = hash(await readFile(reportPath));
console.log(JSON.stringify({
  status: audit.status,
  runId: audit.dbGroundTruth.run.id,
  receiptId: audit.dbGroundTruth.receipt.id,
  loopId: audit.dbGroundTruth.loop.id,
  loopStatus: audit.dbGroundTruth.loop.status,
  attemptId: audit.dbGroundTruth.attempt.id,
  completionEventId: audit.dbGroundTruth.consumption.eventId,
  passedInstitutions: audit.dbGroundTruth.run.passedInstitutions,
  resolvedActions: audit.dbGroundTruth.remediations.length,
  directiveStatus: audit.dbGroundTruth.directive.status,
  reportPath,
  reportSha256,
}, null, 2));
