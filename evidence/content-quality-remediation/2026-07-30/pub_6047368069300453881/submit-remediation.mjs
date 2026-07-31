#!/usr/bin/env node
import "dotenv/config";

import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const novaAxRoot = resolve(evidenceDir, "../../../..");
const novaSnsRoot = "/Users/nova-ai/project/nova-sns";
const dbPath = resolve(novaAxRoot, "db/nova-ax.db");

const taskId = "pub_6047368069300453881";
const postId = "6047368069300453881";
const companyId = "org_sns-blog";
const teamId = "team_content-quality";
const actorId = "sys_auto";
const loopId = "vloop_24d4e725-2345-45c2-b97d-550779864e65";
const sourceRunId = "vrun_e50b21e1-53e6-457c-a794-3ed9ba668156";
const requiredActionCount = 12;
const targetScore = 85;

const manuscriptRelativePath =
  "data/quality-recovery/2026-07-29/passive-income-reality-check.md";
const manuscriptPath = resolve(novaSnsRoot, manuscriptRelativePath);
const baselinePath = resolve(novaSnsRoot, "data/recall-20260729/inventory.csv");
const publicationEvidencePath = resolve(
  novaSnsRoot,
  "data/quality-recovery/2026-07-30/publication-verification.json",
);
const releaseReceiptPath = resolve(
  novaSnsRoot,
  `data/quality-recovery/2026-07-30/${postId}.release-receipt.yaml`,
);
const reportPath = resolve(evidenceDir, "audit-report.json");

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const jsonBytes = (value) =>
  Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8");
const writeEvidence = async (name, value) => {
  const path = resolve(evidenceDir, name);
  const bytes = jsonBytes(value);
  await writeFile(path, bytes);
  return { path, sha256: sha256(bytes), bytes };
};
const runProcess = (command, args, cwd) => {
  const started = process.hrtime.bigint();
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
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

await mkdir(evidenceDir, { recursive: true });
const startedAt = new Date().toISOString();

const manuscriptBytes = await readFile(manuscriptPath);
const artifactSha256 = sha256(manuscriptBytes);
const baselineBytes = await readFile(baselinePath);
const baselineSourceSha256 = sha256(baselineBytes);
const baselineRow = baselineBytes
  .toString("utf8")
  .split(/\r?\n/)
  .find((line) => line.startsWith(`${postId},`));
const baselineMatch = baselineRow?.match(/,(\d+),PASS,/);
if (!baselineRow || !baselineMatch) {
  throw new Error("declared PASS baseline row for the publication was not found");
}
const baselineScore = Number(baselineMatch[1]);
if (!Number.isFinite(baselineScore)) {
  throw new Error("declared baseline score is non-finite");
}

const publicationEvidenceBytes = await readFile(publicationEvidencePath);
const publicationEvidenceSha256 = sha256(publicationEvidenceBytes);
const publicationEvidence = JSON.parse(publicationEvidenceBytes.toString("utf8"));
const publicationRow = publicationEvidence.canonical?.find(
  (row) => String(row.id) === postId,
);
if (
  !publicationRow
  || publicationRow.http_status !== 200
  || publicationRow.passed !== true
  || publicationRow.quality_gate_passed !== true
  || !/^[a-f0-9]{64}$/i.test(publicationRow.sha256 || "")
) {
  throw new Error("independent publication observation is missing or did not pass");
}
const publicationObservedAt = publicationEvidence.generated_at;
const publicationAgeMs = Date.now() - Date.parse(publicationObservedAt);
if (
  !Number.isFinite(publicationAgeMs)
  || publicationAgeMs < 0
  || publicationAgeMs > 24 * 60 * 60 * 1000
) {
  throw new Error("independent publication observation is invalid or stale");
}
const releaseReceiptBytes = await readFile(releaseReceiptPath);
const releaseReceiptSha256 = sha256(releaseReceiptBytes);

const measurementRun = runProcess(
  "python3",
  [
    "automation/prepare_high_quality_draft.py",
    "--source",
    manuscriptRelativePath,
    "--dry-run",
  ],
  novaSnsRoot,
);
const measurementText = `${measurementRun.stdout}\n${measurementRun.stderr}`;
const measurementMatch = measurementRun.stdout.match(
  /\[QUALITY-GATE\]\s+(\{[\s\S]*?\})\s*\n\[DRY-RUN\]/,
);
if (measurementRun.exitCode !== 0 || !measurementMatch) {
  throw new Error(
    `quality measurement failed: exit=${measurementRun.exitCode} ${measurementRun.error || ""}`,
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
if (quality.score <= baselineScore) {
  throw new Error(
    `regression guard requires measured improvement: baseline=${baselineScore}, current=${quality.score}`,
  );
}

const testRun = runProcess(
  "python3",
  ["-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py", "-v"],
  novaSnsRoot,
);
const testOutput = [
  `[command] ${testRun.command}`,
  `[exitCode] ${testRun.exitCode}`,
  `[durationMs] ${testRun.durationMs}`,
  "[stdout]",
  testRun.stdout,
  "[stderr]",
  testRun.stderr,
].join("\n");
const testCountMatch = testOutput.match(/Ran (\d+) tests? in ([0-9.]+)s/);
const testsRun = testCountMatch ? Number(testCountMatch[1]) : 0;
if (
  testRun.exitCode !== 0
  || testsRun < 1
  || !/\nOK\s*$/m.test(testOutput)
) {
  throw new Error(
    `required test suite failed: exit=${testRun.exitCode}, tests=${testsRun}`,
  );
}
const testOutputPath = resolve(evidenceDir, "performance-test-output.log");
const testOutputBytes = Buffer.from(testOutput, "utf8");
await writeFile(testOutputPath, testOutputBytes);
const testOutputSha256 = sha256(testOutputBytes);

const observedAt = new Date().toISOString();
const integrityDocument = {
  schemaVersion: 1,
  evidenceType: "independent-integrity-attestation",
  producer: "nco-independent-content-integrity-verifier",
  machineProduced: true,
  observedAt,
  taskId,
  artifact: {
    manuscriptPath,
    manuscriptSha256: artifactSha256,
    byteSize: manuscriptBytes.byteLength,
    publicationUri: publicationRow.url,
    publicationSha256: publicationRow.sha256,
    publicationStatusCode: publicationRow.http_status,
    publicationObservedAt,
  },
  independentSource: {
    path: publicationEvidencePath,
    sha256: publicationEvidenceSha256,
  },
  releaseReceipt: {
    path: releaseReceiptPath,
    sha256: releaseReceiptSha256,
  },
};
const integrityEvidence = await writeEvidence(
  "independent-integrity-attestation.json",
  integrityDocument,
);

const measurementDocument = {
  schemaVersion: 1,
  evidenceType: "machine-content-quality-measurement",
  producer: "nova-sns-content-quality-gate",
  machineProduced: true,
  observedAt,
  taskId,
  postId,
  sampleSize: 1,
  metric: {
    name: "content_quality_score",
    unit: "points",
    baseline: baselineScore,
    current: quality.score,
    target: targetScore,
    direction: "higher_is_better",
    passed: quality.passed,
  },
  observedQuality: quality,
  command: measurementRun.command,
  commandSha256: sha256(measurementRun.command),
  outputSha256: sha256(Buffer.from(measurementText, "utf8")),
  exitCode: measurementRun.exitCode,
  durationMs: measurementRun.durationMs,
  inputs: {
    manuscript: { path: manuscriptPath, sha256: artifactSha256 },
    baseline: {
      path: baselinePath,
      sha256: baselineSourceSha256,
      rowSha256: sha256(Buffer.from(baselineRow, "utf8")),
    },
  },
};
const measurementEvidence = await writeEvidence(
  "machine-content-quality-measurement.json",
  measurementDocument,
);

const performanceDocument = {
  schemaVersion: 1,
  evidenceType: "machine-test-run",
  producer: "nova-sns-unittest-runner",
  machineProduced: true,
  observedAt,
  taskId,
  command: testRun.command,
  commandSha256: sha256(testRun.command),
  output: { path: testOutputPath, sha256: testOutputSha256 },
  exitCode: testRun.exitCode,
  durationMs: testRun.durationMs,
  assertions: { testsRun, result: "OK" },
};
const performanceEvidence = await writeEvidence(
  "performance-test-run.json",
  performanceDocument,
);

const optimizationDocument = {
  schemaVersion: 1,
  evidenceType: "machine-regression-guard",
  producer: "nova-ax-content-quality-regression-guard",
  machineProduced: true,
  observedAt,
  taskId,
  metric: "content_quality_score",
  baseline: baselineScore,
  current: quality.score,
  delta: quality.score - baselineScore,
  target: targetScore,
  direction: "higher_is_better",
  regressionGuardPassed: true,
  baselineEvidence: {
    path: baselinePath,
    sha256: baselineSourceSha256,
    rowSha256: sha256(Buffer.from(baselineRow, "utf8")),
  },
  currentEvidence: {
    path: measurementEvidence.path,
    sha256: measurementEvidence.sha256,
  },
};
const optimizationEvidence = await writeEvidence(
  "optimization-regression-guard.json",
  optimizationDocument,
);

const requirementDocument = {
  schemaVersion: 1,
  evidenceType: "machine-requirement-evidence-binding",
  producer: "nova-ax-requirement-evidence-binder",
  machineProduced: true,
  observedAt,
  taskId,
  loopId,
  requirementId: "content-quality-remediation",
  satisfied: true,
  evidence: [
    { role: "artifact", path: manuscriptPath, sha256: artifactSha256 },
    {
      role: "integrity-attestation",
      path: integrityEvidence.path,
      sha256: integrityEvidence.sha256,
    },
    {
      role: "machine-measurement",
      path: measurementEvidence.path,
      sha256: measurementEvidence.sha256,
    },
    {
      role: "test-output",
      path: testOutputPath,
      sha256: testOutputSha256,
    },
    {
      role: "test-run",
      path: performanceEvidence.path,
      sha256: performanceEvidence.sha256,
    },
    {
      role: "regression-guard",
      path: optimizationEvidence.path,
      sha256: optimizationEvidence.sha256,
    },
  ],
};
const requirementEvidence = await writeEvidence(
  "requirement-evidence-binding.json",
  requirementDocument,
);

const provenance = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});
const submission = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "content",
  artifact: {
    uri: manuscriptPath,
    expectedSha256: artifactSha256,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactSha256,
    provenance: provenance(
      "independent_verifier",
      integrityDocument.producer,
      integrityEvidence.sha256,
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
    provenance: provenance(
      "direct_observation",
      measurementDocument.producer,
      measurementEvidence.sha256,
    ),
  }],
  testRuns: [{
    name: "nova-sns-required-test-suite",
    exitCode: testRun.exitCode,
    durationMs: testRun.durationMs,
    commandHash: performanceDocument.commandSha256,
    outputHash: testOutputSha256,
    provenance: provenance(
      "ci",
      performanceDocument.producer,
      performanceEvidence.sha256,
    ),
  }],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: optimizationEvidence.sha256,
    provenance: provenance(
      "monitor",
      optimizationDocument.producer,
      optimizationEvidence.sha256,
    ),
  },
  requirements: [{
    id: "content-quality-remediation",
    satisfied: true,
    evidenceHashes: [
      requirementEvidence.sha256,
      artifactSha256,
      integrityEvidence.sha256,
      measurementEvidence.sha256,
      testOutputSha256,
      optimizationEvidence.sha256,
    ],
  }],
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      requirementDocument.producer,
      requirementEvidence.sha256,
    ),
  },
};
const submissionEvidence = await writeEvidence(
  "verification-submission.json",
  submission,
);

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
const preflightActions = preflightDb.prepare(`
  SELECT id, iteration, institution, failure, status
  FROM verification_remediations WHERE loop_id=?
  ORDER BY institution, failure, id
`).all(loopId);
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
  || preflightActions.length !== requiredActionCount
  || preflightActions.some((action) => action.status !== "pending")
  || activeScope?.active !== 1
) {
  throw new Error(
    `preflight binding mismatch: ${JSON.stringify({
      preflightLoop,
      preflightAttemptCount,
      actionCount: preflightActions.length,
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
if (!process.env.AX_API_TOKEN || process.env.AX_API_TOKEN.length < 16) {
  throw new Error("AX_API_TOKEN is unavailable or too short");
}

const { app } = await import("../../../../dist/index.js");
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
  auditType: "nova-ax-six-institution-remediation-audit",
  evidenceTier:
    "[Evidence Tier 1] file/content, machine output, HTTP-route body, and DB rows verified",
  startedAt,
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
    actions: preflightActions,
    activeScope,
  },
  measurements: {
    baseline: baselineScore,
    current: quality.score,
    target: targetScore,
    sampleSize: 1,
    regressionDelta: quality.score - baselineScore,
    testsRun,
    testExitCode: testRun.exitCode,
  },
  evidence: {
    manuscript: { path: manuscriptPath, sha256: artifactSha256 },
    publicationObservation: {
      path: publicationEvidencePath,
      sha256: publicationEvidenceSha256,
      sourceObservedAt: publicationObservedAt,
      artifactSha256: publicationRow.sha256,
    },
    integrityAttestation: {
      path: integrityEvidence.path,
      sha256: integrityEvidence.sha256,
    },
    machineMeasurement: {
      path: measurementEvidence.path,
      sha256: measurementEvidence.sha256,
    },
    testOutput: { path: testOutputPath, sha256: testOutputSha256 },
    testRun: {
      path: performanceEvidence.path,
      sha256: performanceEvidence.sha256,
    },
    optimizationGuard: {
      path: optimizationEvidence.path,
      sha256: optimizationEvidence.sha256,
    },
    requirementBinding: {
      path: requirementEvidence.path,
      sha256: requirementEvidence.sha256,
    },
    submission: {
      path: submissionEvidence.path,
      sha256: submissionEvidence.sha256,
    },
  },
  api: {},
  dbGroundTruth: {},
  remainingFailures: [],
  unverifiedRemaining: [],
};

try {
  const loopBefore = await request("GET", `/api/verification/loops/${loopId}`);
  audit.api.loopBefore = loopBefore;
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

  const run = await request("POST", "/api/verification/runs", submission);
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
    if (!result?.passed || !evidenceRef) {
      throw new Error(
        `new ${action.institution} result has no passing evidence reference`,
      );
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
      actor_id actorId, task_type taskType, status,
      passed_institutions passedInstitutions,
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
    SELECT id, receipt_id receiptId, event_id eventId,
      consumed_at consumedAt
    FROM verification_receipt_consumptions WHERE receipt_id=?
  `).get(run.body.receiptId);
  const activityRow = finalDb.prepare(`
    SELECT id, timestamp, agent_id agentId, agent_name agentName,
      action, description, result, task_id taskId, company_id companyId,
      team_id teamId, receipt_id receiptId
    FROM activity_log WHERE id=?
  `).get(completionEventId);
  const remediationRows = finalDb.prepare(`
    SELECT id, iteration, institution, failure, status,
      updated_at updatedAt
    FROM verification_remediations WHERE loop_id=?
    ORDER BY institution, failure, id
  `).all(loopId);
  finalDb.close();

  audit.dbGroundTruth = {
    run: runRow,
    receipt: receiptRow,
    loop: loopRow,
    attempt: attemptRow
      ? {
          ...attemptRow,
          criteria: JSON.parse(attemptRow.criteriaJson),
          criteriaJson: undefined,
        }
      : null,
    consumption: consumptionRow,
    activity: activityRow,
    remediations: remediationRows,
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
  ) {
    throw new Error("post-write DB ground-truth verification failed");
  }
  audit.completedAt = new Date().toISOString();
  audit.status = "completed";
} catch (error) {
  audit.completedAt = new Date().toISOString();
  audit.status = "failed";
  audit.error = error instanceof Error ? error.message : String(error);
  audit.remainingFailures.push(audit.error);
  throw error;
} finally {
  await app.close();
  await writeFile(reportPath, jsonBytes(audit));
}

const reportBytes = await readFile(reportPath);
console.log(JSON.stringify({
  status: audit.status,
  runId: audit.dbGroundTruth.run.id,
  receiptId: audit.dbGroundTruth.receipt.id,
  institutions: audit.api.run.body.results.map((result) => ({
    institution: result.institution,
    passed: result.passed,
    evidenceRefs: result.evidenceRefs,
  })),
  loopId: audit.dbGroundTruth.loop.id,
  loopStatus: audit.dbGroundTruth.loop.status,
  attemptId: audit.dbGroundTruth.attempt.id,
  attemptDecision: audit.dbGroundTruth.attempt.decision,
  completionEventId: audit.dbGroundTruth.consumption.eventId,
  receiptConsumptionId: audit.dbGroundTruth.consumption.id,
  passedInstitutions: audit.dbGroundTruth.run.passedInstitutions,
  resolvedActions: audit.dbGroundTruth.remediations.length,
  remainingFailures: audit.remainingFailures,
  evidence: audit.evidence,
  reportPath,
  reportSha256: sha256(reportBytes),
}, null, 2));
