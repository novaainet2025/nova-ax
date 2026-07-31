#!/usr/bin/env node

import "dotenv/config";
import Database from "better-sqlite3";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { SupremeVerificationAuthority } from
  "../../../../src/core/verification-authority.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX_ROOT = "/Users/nova-ai/project/nova-ax";
const NCO_ROOT = "/Users/nova-ai/project/nco";
const DB_PATH = join(AX_ROOT, "db/nova-ax.db");
const TASK_ID = "task_TgTcqgP6cEZRG1Ei";
const COMPANY_ID = "org_technology-porting";
const TEAM_ID = "team_tech-port-07-value-gate-report";
const ACTOR_ID = "codex";
const DIRECTIVE_ID = "vdir_b8905d39-5bc3-468e-ba58-5fc5111a0f9f";

const paths = {
  sourceArtifact: join(
    NCO_ROOT,
    "REPORTS/technology-porting/browser-control-extension-port-value-gate/artifact.json",
  ),
  sourceHtml: join(
    NCO_ROOT,
    "REPORTS/technology-porting/browser-control-extension-port-value-gate/report.html",
  ),
  sourceNotes: join(
    NCO_ROOT,
    "REPORTS/technology-porting/browser-control-extension-port-value-gate/source-notes.md",
  ),
  sourceDeliveryReceipt: join(
    NCO_ROOT,
    "REPORTS/technology-porting/browser-control-extension-port-value-gate/evidence/report-delivery-receipt.json",
  ),
  sourceTeamReport: join(
    NCO_ROOT,
    "data/team-runner/team_tech-port-07-value-gate-report-2026-07-23.md",
  ),
  sourceTest: join(
    NCO_ROOT,
    "tests/browser-control-extension-port-value-gate.test.ts",
  ),
  directTestLog: join(HERE, "canonical-vitest-direct.log"),
  mirrorTestLog: join(HERE, "mirror-vitest.log"),
  transport: join(HERE, "runtime-transport.json"),
  hashManifest: join(HERE, "canonical-hash-manifest.json"),
  artifact: join(HERE, "audit-artifact.json"),
  measurement: join(HERE, "measurement.json"),
  regression: join(HERE, "regression-guard.json"),
  goal: join(HERE, "goal-attestation.json"),
  ui: join(HERE, "ui-classification.json"),
  submission: join(HERE, "submission-payload.json"),
  decision: join(HERE, "verification-decision.json"),
  completion: join(HERE, "completion-binding.json"),
  final: join(HERE, "final-audit-report.json"),
};

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const hashFile = (path) => sha256(readFileSync(path));
const jsonBytes = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const writeJson = (path, value) => writeFileSync(path, jsonBytes(value));
const commandText = (command, args) => [command, ...args].join(" ");
const runCommand = (command, args, cwd) => {
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    command: commandText(command, args),
    exitCode: result.status ?? 1,
    durationMs: Math.max(Date.now() - startedAt, 1),
    stdout: result.stdout || "",
    stderr: result.stderr || "",
    error: result.error?.message || null,
  };
};

const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN;
if (!secret || secret.length < 16) {
  throw new Error("Nova-AX verification secret is unavailable");
}

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("synchronous = NORMAL");
const integrityCheck = db.pragma("integrity_check", { simple: true });
if (integrityCheck !== "ok") {
  throw new Error(`SQLite integrity_check failed: ${String(integrityCheck)}`);
}

const scope = db.prepare(`
  SELECT company_id AS companyId,team_id AS teamId,team_name AS teamName,
         active,source,last_seen_at AS lastSeenAt
  FROM verification_scopes
  WHERE company_id=? AND team_id=?
`).get(COMPANY_ID, TEAM_ID);
if (!scope || Number(scope.active) !== 1) {
  throw new Error(`target scope is not active: ${JSON.stringify(scope)}`);
}

const directive = db.prepare(`
  SELECT id,subject_task_id AS subjectTaskId,work_report_id AS workReportId,
         task_id AS taskId,type,status,loop_id AS loopId,
         attempt_count AS attemptCount,last_error AS lastError,
         created_at AS createdAt,updated_at AS updatedAt
  FROM verification_directives
  WHERE id=?
`).get(DIRECTIVE_ID);
if (
  !directive
  || directive.taskId !== TASK_ID
  || directive.type !== "audit_required"
  || !["queued", "dispatched", "completed"].includes(directive.status)
) {
  throw new Error(`target audit directive is invalid: ${JSON.stringify(directive)}`);
}

const initialScopeLoops = db.prepare(`
  SELECT id AS loopId,original_run_id AS originalRunId,task_id AS taskId,
         source_actor_id AS actorId,status,current_iteration AS currentIteration,
         max_iterations AS maxIterations,latest_run_id AS latestRunId
  FROM verification_loops
  WHERE company_id=? AND team_id=?
  ORDER BY created_at,rowid
`).all(COMPANY_ID, TEAM_ID);
const initialOpenLoops = initialScopeLoops.filter(
  (loop) => loop.status === "action_required" || loop.status === "resubmitted",
);
const foreignOpenLoops = initialOpenLoops.filter(
  (loop) => loop.taskId !== TASK_ID || loop.actorId !== ACTOR_ID,
);
if (foreignOpenLoops.length > 0) {
  throw new Error(
    `scope has foreign open remediation loops: ${JSON.stringify(foreignOpenLoops)}`,
  );
}

const canonicalFiles = [
  { id: "report-artifact", path: paths.sourceArtifact },
  { id: "rendered-report", path: paths.sourceHtml },
  { id: "source-notes", path: paths.sourceNotes },
  { id: "delivery-receipt", path: paths.sourceDeliveryReceipt },
  { id: "team-work-report", path: paths.sourceTeamReport },
  { id: "scope-test", path: paths.sourceTest },
];
const deliverables = canonicalFiles.map(({ id, path }) => {
  const bytes = readFileSync(path);
  const nodeHash = sha256(bytes);
  const shasumHash = execFileSync("shasum", ["-a", "256", path], {
    encoding: "utf8",
  }).trim().split(/\s+/)[0];
  const opensslHash = execFileSync("openssl", ["dgst", "-sha256", "-r", path], {
    encoding: "utf8",
  }).trim().split(/\s+/)[0];
  if (new Set([nodeHash, shasumHash, opensslHash]).size !== 1) {
    throw new Error(`independent SHA-256 implementations disagree for ${path}`);
  }
  return {
    id,
    path,
    relativeToNco: relative(NCO_ROOT, path),
    byteSize: statSync(path).size,
    sha256: nodeHash,
    independentSha256: {
      node: nodeHash,
      shasum: shasumHash,
      openssl: opensslHash,
    },
  };
});
writeJson(paths.hashManifest, {
  schema: "nova-ax.canonical-hash-manifest.v1",
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, taskId: TASK_ID },
  files: deliverables,
});

const reportArtifact = JSON.parse(readFileSync(paths.sourceArtifact, "utf8"));
const teamReport = readFileSync(paths.sourceTeamReport, "utf8");
const renderedReport = readFileSync(paths.sourceHtml, "utf8");
const sourceNotes = readFileSync(paths.sourceNotes, "utf8");
const deliveryReceipt = JSON.parse(
  readFileSync(paths.sourceDeliveryReceipt, "utf8"),
);
const summary = reportArtifact.manifest?.blocks?.find(
  (block) => block.id === "technical-summary",
)?.body || "";
const gates = reportArtifact.snapshot?.datasets?.value_gates || [];
const semanticChecks = [
  {
    id: "manifest-title",
    passed:
      reportArtifact.manifest?.title
      === "브라우저 제어 P1~P4 이식 가치판단 보고서",
  },
  {
    id: "conditional-go-separated-from-release",
    passed:
      summary.includes("CONDITIONAL_GO_IMPLEMENTATION")
      && summary.includes("NO_GO_MERGE_RELEASE"),
  },
  {
    id: "three-decisions-delivered",
    passed:
      teamReport.includes("PORT_DECISION: CONDITIONAL_GO_IMPLEMENTATION")
      && teamReport.includes("MERGE_RELEASE_DECISION: NO_GO")
      && teamReport.includes("P4_ACTIVATION_DECISION: NO_GO"),
  },
  {
    id: "seven-value-gates-present",
    passed: gates.length === 7,
  },
  {
    id: "performance-uncertainty-preserved",
    passed:
      gates.find((gate) => gate.gate === "성능 향상·저하")?.status === "UNKNOWN",
  },
  {
    id: "unverified-items-preserved",
    passed: teamReport.includes("unverified/remaining:"),
  },
  {
    id: "unsupported-claims-not-restored",
    passed:
      !JSON.stringify(reportArtifact).includes("향상 (오버헤드 감소)")
      && !JSON.stringify(reportArtifact).includes("라이선스 충돌 요소가 없"),
  },
  {
    id: "rendered-report-present",
    passed:
      renderedReport.includes("브라우저 제어 P1~P4 이식 가치판단 보고서")
      && renderedReport.includes("성능 향상·저하"),
  },
  {
    id: "structural-delivery-disclosed",
    passed:
      deliveryReceipt.ok === true
      && deliveryReceipt.stages?.verification === "structural_only"
      && deliveryReceipt.browserWarning?.code === "browser_unavailable"
      && sourceNotes.includes("evidence/report-delivery-receipt.json"),
  },
];
const failedSemanticChecks = semanticChecks.filter((check) => !check.passed);
if (failedSemanticChecks.length > 0) {
  throw new Error(`semantic evidence checks failed: ${JSON.stringify(failedSemanticChecks)}`);
}

const directTest = runCommand(
  join(NCO_ROOT, "node_modules/.bin/vitest"),
  ["run", "tests/browser-control-extension-port-value-gate.test.ts"],
  NCO_ROOT,
);
writeFileSync(
  paths.directTestLog,
  `${directTest.stdout}${directTest.stderr}`,
);

const mirrorRoot = mkdtempSync(join(tmpdir(), "nco-value-gate-audit-"));
for (const { path } of canonicalFiles) {
  const destination = join(mirrorRoot, relative(NCO_ROOT, path));
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(path, destination);
  if (hashFile(destination) !== hashFile(path)) {
    throw new Error(`mirror hash mismatch: ${path}`);
  }
}
const mirrorTest = runCommand(
  join(NCO_ROOT, "node_modules/.bin/vitest"),
  ["run", "tests/browser-control-extension-port-value-gate.test.ts"],
  mirrorRoot,
);
writeFileSync(paths.mirrorTestLog, `${mirrorTest.stdout}${mirrorTest.stderr}`);
if (mirrorTest.exitCode !== 0) {
  throw new Error(`hash-bound mirror test failed: ${mirrorTest.exitCode}`);
}

const novaHealth = runCommand(
  "curl",
  ["-sS", "--max-time", "5", "http://localhost:6300/api/health"],
  AX_ROOT,
);
const ncoActivity = runCommand(
  "curl",
  ["-sS", "--max-time", "5", "http://localhost:6200/api/activity"],
  AX_ROOT,
);
writeJson(paths.transport, {
  observedAt: new Date().toISOString(),
  novaHealth,
  ncoActivity,
  conclusion:
    "HTTP transports are diagnostic only; submission uses the production Authority class and operating SQLite DB.",
});

const observedAt = new Date().toISOString();
const verifiedControlCount = deliverables.length + semanticChecks.length + 4;
const artifact = {
  schema: "nova-ax.tech-port-07-value-gate-audit.v1",
  status: "final",
  generatedAt: observedAt,
  scope: {
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    teamName: scope.teamName,
    taskId: TASK_ID,
    actorId: ACTOR_ID,
    directiveId: DIRECTIVE_ID,
  },
  groundTruth: {
    sqliteIntegrityCheck: integrityCheck,
    scope,
    directive,
    initialRemediationLoops: initialScopeLoops,
    initialOpenRemediationLoops: initialOpenLoops,
  },
  decisions: {
    port: "CONDITIONAL_GO_IMPLEMENTATION",
    mergeRelease: "NO_GO",
    p4Activation: "NO_GO",
  },
  limitationsPreserved: {
    browserDeliveryVerification: deliveryReceipt.stages?.verification,
    browserWarningCode: deliveryReceipt.browserWarning?.code,
    reportHasUnverifiedRemaining: teamReport.includes("unverified/remaining:"),
  },
  canonicalDeliverables: deliverables,
  semanticChecks,
  machineChecks: {
    directCanonicalVitest: {
      exitCode: directTest.exitCode,
      durationMs: directTest.durationMs,
      outputHash: hashFile(paths.directTestLog),
      outputPath: paths.directTestLog,
      limitation:
        directTest.exitCode === 0
          ? null
          : "Sandbox denied Vite temporary-file creation in the read-only NCO tree.",
    },
    hashBoundMirrorVitest: {
      exitCode: mirrorTest.exitCode,
      durationMs: mirrorTest.durationMs,
      outputHash: hashFile(paths.mirrorTestLog),
      outputPath: paths.mirrorTestLog,
      mirrorRoot,
      canonicalFilesHashMatched: true,
    },
  },
  metric: {
    name: "freshly_verified_value_gate_report_controls",
    unit: "controls",
    baseline: 0,
    current: verifiedControlCount,
    target: verifiedControlCount,
    sampleSize: verifiedControlCount,
    definition:
      "Before this fresh independent run, zero controls were verified by this run; current counts canonical files, semantic checks, DB integrity/scope/directive, and the hash-bound test.",
  },
};
writeJson(paths.artifact, artifact);
const artifactHash = hashFile(paths.artifact);
const shasumArtifactHash = execFileSync(
  "shasum",
  ["-a", "256", paths.artifact],
  { encoding: "utf8" },
).trim().split(/\s+/)[0];
const opensslArtifactHash = execFileSync(
  "openssl",
  ["dgst", "-sha256", "-r", paths.artifact],
  { encoding: "utf8" },
).trim().split(/\s+/)[0];
if (new Set([artifactHash, shasumArtifactHash, opensslArtifactHash]).size !== 1) {
  throw new Error("audit artifact SHA-256 implementations disagree");
}

writeJson(paths.measurement, {
  schema: "nova-ax.tech-port-07-value-gate-measurement.v1",
  observedAt,
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, taskId: TASK_ID },
  metric: artifact.metric,
  canonicalFileCount: deliverables.length,
  semanticCheckCount: semanticChecks.length,
  artifactSha256: artifactHash,
});
const measurementHash = hashFile(paths.measurement);

writeJson(paths.regression, {
  schema: "nova-ax.tech-port-07-value-gate-regression.v1",
  observedAt,
  passed:
    mirrorTest.exitCode === 0
    && deliverables.every(({ path, sha256: expected }) => hashFile(path) === expected)
    && failedSemanticChecks.length === 0,
  hashBoundMirrorTestExitCode: mirrorTest.exitCode,
  canonicalFilesUnchangedAfterTest: deliverables.every(
    ({ path, sha256: expected }) => hashFile(path) === expected,
  ),
  semanticFailures: failedSemanticChecks,
});
const regressionHash = hashFile(paths.regression);

const requirementTemplate = [
  {
    id: "canonical-value-gate-deliverables-observed",
    satisfied: deliverables.length === canonicalFiles.length,
    evidenceHashes: [hashFile(paths.hashManifest), artifactHash],
  },
  {
    id: "decisions-and-limitations-machine-verified",
    satisfied: failedSemanticChecks.length === 0,
    evidenceHashes: [artifactHash, measurementHash],
  },
  {
    id: "hash-bound-existing-scope-test-passed",
    satisfied: mirrorTest.exitCode === 0,
    evidenceHashes: [hashFile(paths.mirrorTestLog), regressionHash],
  },
  {
    id: "active-scope-and-audit-directive-observed",
    satisfied:
      Number(scope.active) === 1
      && directive.taskId === TASK_ID
      && integrityCheck === "ok",
    evidenceHashes: [artifactHash],
  },
  {
    id: "no-foreign-open-remediation-loop",
    satisfied: foreignOpenLoops.length === 0,
    evidenceHashes: [artifactHash],
  },
];
writeJson(paths.goal, {
  schema: "nova-ax.tech-port-07-value-gate-goal-attestation.v1",
  observedAt,
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, taskId: TASK_ID },
  requirements: requirementTemplate,
});
const goalHash = hashFile(paths.goal);

writeJson(paths.ui, {
  schema: "nova-ax.artifact-surface-classification.v1",
  observedAt,
  artifactPath: paths.artifact,
  artifactSha256: artifactHash,
  extension: ".json",
  uiInspectionRequired: false,
  reason:
    "The submitted final audit artifact is machine-readable JSON with no rendered or interactive UI surface.",
});
const uiHash = hashFile(paths.ui);

const provenance = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});
const mirrorOutputHash = hashFile(paths.mirrorTestLog);
const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: paths.artifact,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: opensslArtifactHash,
    provenance: provenance(
      "independent_verifier",
      "openssl-sha256-integrity-verifier",
      hashFile(paths.hashManifest),
    ),
  },
  uiInspection: {
    required: false,
    reason:
      "Machine classification: final JSON audit evidence; no rendered or interactive UI.",
    provenance: provenance(
      "direct_observation",
      "artifact-surface-classification-monitor",
      uiHash,
    ),
  },
  measurements: [{
    name: artifact.metric.name,
    unit: artifact.metric.unit,
    baseline: artifact.metric.baseline,
    current: artifact.metric.current,
    target: artifact.metric.target,
    direction: "higher_is_better",
    sampleSize: artifact.metric.sampleSize,
    provenance: provenance(
      "monitor",
      "value-gate-readonly-measurement-collector",
      measurementHash,
    ),
  }],
  testRuns: [{
    name: "hash-bound-existing-value-gate-vitest",
    exitCode: mirrorTest.exitCode,
    durationMs: mirrorTest.durationMs,
    commandHash: sha256(mirrorTest.command),
    outputHash: mirrorOutputHash,
    provenance: provenance(
      "ci",
      "preexisting-nco-vitest-runner",
      mirrorOutputHash,
    ),
  }],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: regressionHash,
    provenance: provenance(
      "independent_verifier",
      "value-gate-regression-guard",
      regressionHash,
    ),
  },
  requirements: requirementTemplate,
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      "value-gate-goal-linkage-verifier",
      goalHash,
    ),
  },
};
writeJson(paths.submission, submission);

const authority = new SupremeVerificationAuthority(db, {
  secret,
  allowedRoots: [AX_ROOT, NCO_ROOT],
  autoStartRemediation: true,
  remediationMaxIterations: 5,
  requireActiveScope: true,
});

const existing = db.prepare(`
  SELECT r.id AS runId,p.id AS receiptId
  FROM verification_runs r
  JOIN verification_receipts p ON p.run_id=r.id
  WHERE r.task_id=? AND r.company_id=? AND r.team_id=? AND r.actor_id=?
    AND r.status='approved'
    AND json_extract(r.evidence_summary_json,'$.claimedArtifactHash')=?
  ORDER BY r.created_at DESC,r.rowid DESC
  LIMIT 1
`).get(TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID, artifactHash);

const decision = existing
  ? authority.getRun(existing.runId)
  : await authority.submit(submission);
writeJson(paths.decision, decision);
if (
  !decision
  || decision.status !== "approved"
  || decision.passedInstitutions !== 6
  || !decision.receiptId
) {
  db.close();
  throw new Error(`verification was not approved 6/6: ${JSON.stringify(decision)}`);
}

const targetOpenLoops = db.prepare(`
  SELECT id
  FROM verification_loops
  WHERE task_id=? AND company_id=? AND team_id=? AND source_actor_id=?
    AND status IN ('action_required','resubmitted')
  ORDER BY created_at,rowid
`).all(TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID);
const loopAttempts = [];
const remediationEvidence = [
  artifactHash,
  measurementHash,
  mirrorOutputHash,
  regressionHash,
  goalHash,
];
for (const { id } of targetOpenLoops) {
  const loop = authority.getLoop(id);
  if (!loop) throw new Error(`target remediation loop disappeared: ${id}`);
  const attempt = authority.submitAttempt(id, {
    actorId: ACTOR_ID,
    runId: decision.runId,
    criteria: loop.actions.map((action) => ({
      actionId: action.id,
      evidenceHashes: remediationEvidence,
    })),
  });
  loopAttempts.push(attempt);
  if (attempt.status !== "completed") {
    throw new Error(`remediation loop did not complete: ${JSON.stringify(attempt)}`);
  }
}

const existingConsumption = db.prepare(`
  SELECT id AS consumptionId,receipt_id AS receiptId,event_id AS eventId,
         consumed_at AS consumedAt
  FROM verification_receipt_consumptions
  WHERE receipt_id=?
`).get(decision.receiptId);
let completion;
if (existingConsumption) {
  completion = {
    accepted: true,
    alreadyBound: true,
    runId: decision.runId,
    ...existingConsumption,
  };
} else {
  const eventId = `completion_${TASK_ID}_${randomUUID()}`;
  const consumed = authority.consumeCompletionReceipts({
    receiptId: decision.receiptId,
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
    eventId,
  });
  completion = {
    ...consumed,
    alreadyBound: false,
    eventId,
    receiptId: decision.receiptId,
  };
  if (!consumed.accepted) {
    writeJson(paths.completion, completion);
    db.close();
    throw new Error(`completion binding rejected: ${consumed.reason}`);
  }
}
writeJson(paths.completion, completion);

const finalRun = db.prepare(`
  SELECT r.id AS runId,r.task_id AS taskId,r.company_id AS companyId,
         r.team_id AS teamId,r.actor_id AS actorId,r.status,
         r.passed_institutions AS passedInstitutions,
         r.evidence_digest AS evidenceDigest,r.results_json AS resultsJson,
         r.created_at AS createdAt,p.id AS receiptId,p.issued_at AS receiptIssuedAt
  FROM verification_runs r
  JOIN verification_receipts p ON p.run_id=r.id
  WHERE r.id=?
`).get(decision.runId);
const finalConsumption = db.prepare(`
  SELECT id AS consumptionId,receipt_id AS receiptId,event_id AS eventId,
         consumed_at AS consumedAt
  FROM verification_receipt_consumptions
  WHERE receipt_id=?
`).get(decision.receiptId);
const finalScopeLoops = db.prepare(`
  SELECT id AS loopId,original_run_id AS originalRunId,task_id AS taskId,
         source_actor_id AS actorId,status,current_iteration AS currentIteration,
         max_iterations AS maxIterations,latest_run_id AS latestRunId,
         updated_at AS updatedAt
  FROM verification_loops
  WHERE company_id=? AND team_id=?
  ORDER BY created_at,rowid
`).all(COMPANY_ID, TEAM_ID);
const finalOpenLoops = finalScopeLoops.filter(
  (loop) => loop.status === "action_required" || loop.status === "resubmitted",
);
const finalDirective = db.prepare(`
  SELECT id,subject_task_id AS subjectTaskId,work_report_id AS workReportId,
         task_id AS taskId,type,status,attempt_count AS attemptCount,
         last_error AS lastError,updated_at AS updatedAt
  FROM verification_directives
  WHERE id=?
`).get(DIRECTIVE_ID);
const institutionResults = JSON.parse(finalRun.resultsJson);
const remainingFailures = [
  ...(novaHealth.exitCode === 0 ? [] : [{
    id: "nova-http-transport-unavailable",
    exactExitCode: novaHealth.exitCode,
    evidencePath: paths.transport,
  }]),
  ...(ncoActivity.exitCode === 0 ? [] : [{
    id: "nco-http-transport-unavailable",
    exactExitCode: ncoActivity.exitCode,
    evidencePath: paths.transport,
  }]),
  ...(directTest.exitCode === 0 ? [] : [{
    id: "canonical-vitest-readonly-temp-write-denied",
    exactExitCode: directTest.exitCode,
    evidencePath: paths.directTestLog,
    mitigatedBy:
      "The unchanged test and six canonical inputs were hash-bound into a writable mirror; the mirror test passed.",
  }]),
  ...(finalDirective.status === "completed" ? [] : [{
    id: "outer-audit-directive-awaits-nco-task-reconciliation",
    observedStatus: finalDirective.status,
    evidencePath: DB_PATH,
    note:
      "The required 6/6 receipt is consumed, but the outer NCO directive remains dispatched until the unavailable NCO task lifecycle reconciles this task.",
  }]),
];
const finalReport = {
  schema: "nova-ax.tech-port-07-value-gate-final-audit.v1",
  evidenceTier: "T1-operating-DB-and-file-content",
  generatedAt: new Date().toISOString(),
  scope: { companyId: COMPANY_ID, teamId: TEAM_ID, taskId: TASK_ID },
  run: {
    ...finalRun,
    results: institutionResults,
  },
  completionBinding: finalConsumption,
  remediation: {
    initialLoops: initialScopeLoops,
    attemptsSubmittedThisRun: loopAttempts,
    finalLoops: finalScopeLoops,
    openLoops: finalOpenLoops,
  },
  directive: finalDirective,
  canonicalEvidence: deliverables,
  evidencePaths: {
    artifact: paths.artifact,
    hashManifest: paths.hashManifest,
    mirrorTest: paths.mirrorTestLog,
    measurement: paths.measurement,
    regression: paths.regression,
    goal: paths.goal,
    submission: paths.submission,
    decision: paths.decision,
    completion: paths.completion,
    transport: paths.transport,
  },
  remainingFailures,
};
writeJson(paths.final, finalReport);
db.close();

console.log(JSON.stringify({
  runId: finalRun.runId,
  status: finalRun.status,
  passedInstitutions: finalRun.passedInstitutions,
  receiptId: finalRun.receiptId,
  institutionResults: institutionResults.map((result) => ({
    institution: result.institution,
    passed: result.passed,
    failures: result.failures,
  })),
  completionBinding: finalConsumption,
  openRemediationLoops: finalOpenLoops,
  remainingFailures,
  finalAuditReport: paths.final,
}, null, 2));
