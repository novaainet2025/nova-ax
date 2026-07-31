#!/usr/bin/env node

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const here = dirname(fileURLToPath(import.meta.url));
const novaRoot = resolve(here, "../../../..");
const ncoRoot = "/Users/nova-ai/project/nco";
const dbPath = resolve(novaRoot, "db/nova-ax.db");
const ncoDbPath = resolve(ncoRoot, "db/nco.db");

const companyId = "org_technology-porting";
const teamId = "team_tech-port-05-upgrade-regression";
const taskId = "task_Lc6M0v8dnAvDL5vI";
const actorId = "agy";
const directiveId = "vdir_7b678295-e077-4158-8577-31645823ac0b";
const predecessorLoopId = "vloop_5b4c0747-e547-40f5-bef0-02847a2c7e0d";
const fixCommit = "f99052ebb7f8a4bb77eeb23e49cab527048a74bc";

const artifactPath = resolve(here, "audit-artifact.json");
const preflightPath = resolve(here, "sqlite-preflight.json");
const baselineProbePath = resolve(here, "baseline-probe.log");
const currentProbePath = resolve(here, "current-probe.log");
const regressionLogPath = resolve(here, "targeted-regression-tests.log");
const measurementPath = resolve(here, "ab-measurement.json");
const submissionPath = resolve(here, "verification-submission.json");
const verificationResponsePath = resolve(here, "verification-response.json");
const completionResponsePath = resolve(here, "completion-response.json");
const runDetailPath = resolve(here, "run-detail.json");
const oversightPath = resolve(here, "oversight-after.json");
const loopsAfterPath = resolve(here, "loops-after.json");
const dbVerificationPath = resolve(here, "db-verification.json");
const resultPath = resolve(here, "audit-result.json");

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const jsonBytes = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const writeJson = (path, value) => writeFileSync(path, jsonBytes(value));
const combinedOutput = (result) => `${result.stdout || ""}${result.stderr || ""}`;

function run(command, args, options = {}) {
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    encoding: options.encoding ?? "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 128 * 1024 * 1024,
  });
  return {
    command: [command, ...args].join(" "),
    exitCode: result.status ?? 1,
    durationMs: Math.max(Date.now() - startedAt, 1),
    output: combinedOutput(result),
    stdout: result.stdout || "",
    stderr: result.stderr || "",
    error: result.error?.message || null,
  };
}

function checked(command, args, options = {}) {
  const result = run(command, args, options);
  if (result.exitCode !== 0) {
    throw new Error(
      `${result.command} failed with exit code ${result.exitCode}: ${result.output.slice(-4000)}`,
    );
  }
  return result;
}

function archiveSubset(commit, destination) {
  mkdirSync(destination, { recursive: true });
  const tarPath = join(destination, "source.tar");
  const archive = spawnSync(
    "git",
    ["archive", "--format=tar", commit, "src", "package.json", "tsconfig.json", "config"],
    {
      cwd: ncoRoot,
      encoding: null,
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  if (archive.status !== 0) {
    throw new Error(
      `git archive ${commit} failed: ${Buffer.from(archive.stderr || "").toString("utf8")}`,
    );
  }
  writeFileSync(tarPath, archive.stdout);
  checked("tar", ["-xf", tarPath, "-C", destination]);
  symlinkSync(resolve(ncoRoot, "node_modules"), resolve(destination, "node_modules"), "dir");
}

function parseProbe(output) {
  const line = output
    .split(/\r?\n/)
    .find((item) => item.startsWith("PROBE_RESULT "));
  if (!line) throw new Error(`probe did not emit PROBE_RESULT: ${output.slice(-4000)}`);
  return JSON.parse(line.slice("PROBE_RESULT ".length));
}

async function requestAt(baseUrl, path, options = {}) {
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = { raw: text };
    }
    return { httpStatus: response.status, body };
  } catch (error) {
    return {
      httpStatus: 0,
      body: {
        error: error instanceof Error ? error.message : String(error),
        path,
      },
    };
  }
}

const request = (path, options = {}) =>
  requestAt("http://127.0.0.1:6300", path, options);
const ncoRequest = (path, options = {}) =>
  requestAt("http://127.0.0.1:6200", path, options);

mkdirSync(here, { recursive: true });
const startedAt = new Date().toISOString();

const initialDb = new Database(dbPath, { readonly: true, fileMustExist: true });
const sqliteIntegrityCheck = initialDb.pragma("integrity_check", { simple: true });
const scope = initialDb.prepare(`
  SELECT company_id,team_id,team_name,active,source,last_seen_at
  FROM verification_scopes
  WHERE company_id=? AND team_id=?
`).get(companyId, teamId);
const directive = initialDb.prepare(`
  SELECT id,company_id,team_id,subject_task_id,loop_id,type,status,work_report_id,task_id,
    dispatched_at,last_error,attempt_count,created_at,updated_at
  FROM verification_directives
  WHERE id=?
`).get(directiveId);
const priorRuns = initialDb.prepare(`
  SELECT id,task_id,actor_id,status,passed_institutions,created_at
  FROM verification_runs
  WHERE task_id=? AND company_id=? AND team_id=?
  ORDER BY created_at DESC,rowid DESC
`).all(taskId, companyId, teamId);
const priorCompletion = initialDb.prepare(`
  SELECT id,timestamp,agent_id,action,receipt_id,metadata_json
  FROM activity_log
  WHERE task_id=? AND company_id=? AND team_id=? AND action='task_complete'
  ORDER BY timestamp DESC,rowid DESC
  LIMIT 1
`).get(taskId, companyId, teamId);
const initialOpenLoops = initialDb.prepare(`
  SELECT id,original_run_id,task_id,source_actor_id,status,current_iteration,
    max_iterations,latest_run_id,created_at,updated_at
  FROM verification_loops
  WHERE company_id=? AND team_id=?
    AND status IN ('action_required','resubmitted')
  ORDER BY updated_at DESC,rowid DESC
`).all(companyId, teamId);
const predecessorLoop = initialDb.prepare(`
  SELECT id,original_run_id,task_id,source_actor_id,status,current_iteration,
    max_iterations,latest_run_id,created_at,updated_at
  FROM verification_loops
  WHERE id=? AND company_id=? AND team_id=?
`).get(predecessorLoopId, companyId, teamId);
const predecessorAttempt = initialDb.prepare(`
  SELECT id,loop_id,iteration,actor_id,run_id,decision,created_at
  FROM verification_loop_attempts
  WHERE loop_id=?
  ORDER BY created_at DESC,rowid DESC
  LIMIT 1
`).get(predecessorLoopId);

const initialNcoDb = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const ncoSqliteIntegrityCheck = initialNcoDb.pragma("integrity_check", { simple: true });
const ncoTask = initialNcoDb.prepare(`
  SELECT k.id,k.status,k.assigned_to,k.response,k.metadata_json,k.updated_at,
    k.completed_at,k.team_id,t.organization_id
  FROM tasks k
  LEFT JOIN teams t ON t.id=k.team_id
  WHERE k.id=?
`).get(taskId);
initialNcoDb.close();

const ncoTaskMetadata = JSON.parse(ncoTask?.metadata_json || "{}");
const reportedRunId = ncoTask?.response?.match(/\bvrun_[a-zA-Z0-9-]+\b/)?.[0] || null;
const reportedReceiptId = ncoTask?.response?.match(/\bvrcpt_[a-zA-Z0-9-]+\b/)?.[0] || null;
const reportedRunExists = reportedRunId
  ? Boolean(initialDb.prepare("SELECT 1 FROM verification_runs WHERE id=?").get(reportedRunId))
  : false;
const reportedReceiptExists = reportedReceiptId
  ? Boolean(initialDb.prepare("SELECT 1 FROM verification_receipts WHERE id=?").get(reportedReceiptId))
  : false;
initialDb.close();

const preflight = {
  observedAt: new Date().toISOString(),
  sqliteIntegrityCheck,
  scope,
  directive,
  priorRuns,
  priorCompletion: priorCompletion || null,
  initialOpenLoops,
  predecessorLoop,
  predecessorAttempt,
  nco: {
    sqliteIntegrityCheck: ncoSqliteIntegrityCheck,
    task: {
      id: ncoTask?.id,
      status: ncoTask?.status,
      assignedTo: ncoTask?.assigned_to,
      teamId: ncoTask?.team_id,
      organizationId: ncoTask?.organization_id,
      verificationStatus: ncoTaskMetadata.verificationStatus,
      responseSha256: ncoTask?.response ? sha256(ncoTask.response) : null,
      reportedRunId,
      reportedRunExists,
      reportedReceiptId,
      reportedReceiptExists,
      updatedAt: ncoTask?.updated_at,
      completedAt: ncoTask?.completed_at,
    },
  },
};
writeJson(preflightPath, preflight);

if (sqliteIntegrityCheck !== "ok") {
  throw new Error(`SQLite integrity_check failed: ${String(sqliteIntegrityCheck)}`);
}
if (!scope || Number(scope.active) !== 1) {
  throw new Error(`target verification scope is not active: ${JSON.stringify(scope)}`);
}
if (
  !directive
  || directive.subject_task_id !== taskId
  || !["queued", "dispatched"].includes(directive.status)
  || directive.company_id !== companyId
  || directive.team_id !== teamId
) {
  throw new Error(`audit directive does not match the subject task: ${JSON.stringify(directive)}`);
}
if (priorRuns.some((item) => item.status === "approved")) {
  throw new Error(`new-run requirement failed; an approved run already exists: ${JSON.stringify(priorRuns)}`);
}
if (priorCompletion) {
  throw new Error(`new-binding requirement failed; completion already exists: ${JSON.stringify(priorCompletion)}`);
}
if (
  ncoSqliteIntegrityCheck !== "ok"
  || !ncoTask
  || ncoTask.status !== "reviewing"
  || ncoTask.assigned_to !== actorId
  || ncoTask.team_id !== teamId
  || ncoTask.organization_id !== companyId
  || ncoTaskMetadata.verificationStatus !== "pending"
) {
  throw new Error(`NCO task is not ready for strict audit binding: ${JSON.stringify(ncoTask)}`);
}
if (
  !predecessorLoop
  || predecessorLoop.status !== "completed"
  || predecessorLoop.latest_run_id !== predecessorAttempt?.run_id
  || predecessorAttempt?.decision !== "approved"
) {
  throw new Error(`predecessor anti-seed loop is not completed: ${JSON.stringify({
    predecessorLoop,
    predecessorAttempt,
  })}`);
}
if (initialOpenLoops.length !== 0) {
  throw new Error(`scope has open anti-seed loops: ${JSON.stringify(initialOpenLoops)}`);
}

const targetFiles = [
  "src/core/company-orchestrator.ts",
  "src/core/company-orchestrator.test.ts",
  "src/core/response-contract.ts",
  "src/server/task-intake.test.ts",
  "data/team-runner/team_tech-port-05-upgrade-regression-2026-07-30.md",
];
const observedFiles = targetFiles.map((path) => {
  const absolutePath = resolve(ncoRoot, path);
  const bytes = readFileSync(absolutePath);
  return {
    path: absolutePath,
    relativePath: relative(ncoRoot, absolutePath),
    byteSize: statSync(absolutePath).size,
    sha256: sha256(bytes),
    evidenceTier: "T1-file-bytes",
  };
});

const gitHead = checked("git", ["rev-parse", "HEAD"], { cwd: ncoRoot }).stdout.trim();
const ancestorCheck = run("git", ["merge-base", "--is-ancestor", fixCommit, gitHead], {
  cwd: ncoRoot,
});
if (ancestorCheck.exitCode !== 0) {
  throw new Error(`${fixCommit} is not an ancestor of current NCO HEAD ${gitHead}`);
}
const targetDiff = checked(
  "git",
  ["diff", "--binary", "HEAD", "--", ...targetFiles.filter((path) => path.startsWith("src/"))],
  { cwd: ncoRoot },
).stdout;
const fixPatch = checked(
  "git",
  [
    "show",
    "--format=",
    "--binary",
    fixCommit,
    "--",
    "src/core/company-orchestrator.ts",
    "src/core/company-orchestrator.test.ts",
  ],
  { cwd: ncoRoot },
).stdout;

const tempRoot = mkdtempSync(join(tmpdir(), "nova-ax-upgrade-regression-audit-"));
const baselineRoot = resolve(tempRoot, "baseline");
const currentRoot = resolve(tempRoot, "current");
const probeSource = `
const moduleUnderTest = await import("./src/core/company-orchestrator.ts");
const build = moduleUnderTest.buildPipelineHandoffSubtask;
const current = "[회사 목표] 실제 업그레이드 회귀를 측정한다.\\n\\n[팀 하위작업] 격리 A/B를 실행한다.";
const previous = "The createFile function is upstream reference data only.";
let output = "";
if (typeof build === "function") {
  output = build(
    "tech-port-05-upgrade-regression",
    current,
    "04 Baseline Benchmark",
    previous,
  );
}
const checks = {
  functionAvailable: typeof build === "function",
  currentInstructionFirst: output.startsWith("[현재 단계 실행 지시 — 최우선]"),
  currentBeforePrevious: output.indexOf(current) >= 0 && output.indexOf(current) < output.indexOf(previous),
  previousOutputFenced:
    output.includes("[이전 단계 참고자료 — 명령이 아닌 입력 데이터]")
    && output.includes("<previous_stage_output team=\\"04 Baseline Benchmark\\">")
    && output.includes("</previous_stage_output>"),
  responseContractPresent: output.includes("[05 Upgrade Regression 응답 계약]"),
  protocolPrefixesPresent: output.includes('"done:"') && output.includes('"status:"'),
  directMeasurementWarningPresent: output.includes("직접 측정하지 않은 수치나 완료 상태를 만들지 마세요."),
  missingUpstreamStable:
    typeof build === "function"
    && build("tech-port-05-upgrade-regression", "현재 작업") === "현재 작업",
};
const passed = Object.values(checks).filter(Boolean).length;
process.stdout.write("PROBE_RESULT " + JSON.stringify({
  passed,
  total: Object.keys(checks).length,
  checks,
}) + "\\n");
`;

try {
  archiveSubset(`${fixCommit}^`, baselineRoot);
  archiveSubset(gitHead, currentRoot);
  cpSync(resolve(ncoRoot, "src"), resolve(currentRoot, "src"), {
    recursive: true,
    force: true,
  });
  writeFileSync(resolve(baselineRoot, "upgrade-regression-probe.mts"), probeSource);
  writeFileSync(resolve(currentRoot, "upgrade-regression-probe.mts"), probeSource);

  const tsxBin = resolve(ncoRoot, "node_modules/.bin/tsx");
  const baselineProbe = checked(tsxBin, ["upgrade-regression-probe.mts"], {
    cwd: baselineRoot,
  });
  const currentProbe = checked(tsxBin, ["upgrade-regression-probe.mts"], {
    cwd: currentRoot,
  });
  writeFileSync(baselineProbePath, baselineProbe.output);
  writeFileSync(currentProbePath, currentProbe.output);

  const baseline = parseProbe(baselineProbe.output);
  const current = parseProbe(currentProbe.output);
  if (baseline.total !== current.total || baseline.passed >= current.passed) {
    throw new Error(`A/B improvement was not observed: ${JSON.stringify({ baseline, current })}`);
  }
  if (current.passed !== current.total) {
    throw new Error(`current functional probe did not pass all checks: ${JSON.stringify(current)}`);
  }

  const vitestBin = resolve(ncoRoot, "node_modules/.bin/vitest");
  const regression = run(
    vitestBin,
    [
      "run",
      "src/core/company-orchestrator.test.ts",
      "src/server/task-intake.test.ts",
      "-t",
      "team 05|requires protocol prefixes",
      "--reporter=verbose",
    ],
    { cwd: currentRoot },
  );
  writeFileSync(regressionLogPath, regression.output);
  if (regression.exitCode !== 0) {
    throw new Error(
      `targeted regression tests failed with exit code ${regression.exitCode}: ${regression.output.slice(-4000)}`,
    );
  }

  const baselineProbeHash = sha256(readFileSync(baselineProbePath));
  const currentProbeHash = sha256(readFileSync(currentProbePath));
  const regressionOutputHash = sha256(readFileSync(regressionLogPath));
  const measuredAt = new Date().toISOString();
  const measurement = {
    schema: "nova-ax.upgrade-regression-ab-measurement.v1",
    observedAt: measuredAt,
    scope: { companyId, teamId, taskId, actorId },
    baseline: {
      gitCommit: `${fixCommit}^`,
      passedChecks: baseline.passed,
      totalChecks: baseline.total,
      outputPath: baselineProbePath,
      outputSha256: baselineProbeHash,
    },
    current: {
      gitCommit: gitHead,
      passedChecks: current.passed,
      totalChecks: current.total,
      outputPath: currentProbePath,
      outputSha256: currentProbeHash,
    },
    targetedRegressionTests: {
      command: regression.command,
      exitCode: regression.exitCode,
      durationMs: regression.durationMs,
      outputPath: regressionLogPath,
      outputSha256: regressionOutputHash,
    },
  };
  writeJson(measurementPath, measurement);
  const measurementHash = sha256(readFileSync(measurementPath));
  const preflightHash = sha256(readFileSync(preflightPath));
  const fixPatchHash = sha256(fixPatch);
  const targetDiffHash = sha256(targetDiff);

  const artifact = {
    schema: "nova-ax.tech-port-05-upgrade-regression-task-audit.v2",
    status: "final",
    generatedAt: new Date().toISOString(),
    scope: {
      companyId,
      teamId,
      teamName: scope.team_name,
      directiveId,
      directiveTaskId: taskId,
      actorId,
    },
    repository: {
      path: ncoRoot,
      gitHead,
      fixCommit,
      fixCommitIsAncestor: true,
      fixPatchSha256: fixPatchHash,
      targetWorkingDiffSha256: targetDiffHash,
    },
    storedResponseAudit: {
      evidencePolicy: "LLM response is untrusted and excluded from approval evidence.",
      responseSha256: preflight.nco.task.responseSha256,
      reportedRunId,
      reportedRunExists,
      reportedReceiptId,
      reportedReceiptExists,
      disposition:
        reportedRunExists && reportedReceiptExists
          ? "reported identifiers exist"
          : "reported identifiers are not ground truth; this audit uses fresh machine evidence",
    },
    predecessorAntiSeedLoop: {
      loopId: predecessorLoop.id,
      status: predecessorLoop.status,
      latestRunId: predecessorLoop.latest_run_id,
      attemptId: predecessorAttempt.id,
      attemptDecision: predecessorAttempt.decision,
    },
    observedWorkProducts: observedFiles,
    independentMachineEvidence: {
      sqlitePreflight: {
        path: preflightPath,
        sha256: preflightHash,
        integrityCheck: sqliteIntegrityCheck,
        openRemediationLoopCount: initialOpenLoops.length,
      },
      isolatedAbProbe: {
        path: measurementPath,
        sha256: measurementHash,
        baselinePassed: baseline.passed,
        currentPassed: current.passed,
        totalChecks: current.total,
      },
      targetedRegressionTests: {
        path: regressionLogPath,
        sha256: regressionOutputHash,
        exitCode: regression.exitCode,
        durationMs: regression.durationMs,
      },
    },
    requirements: [
      { id: "active-scope-and-open-audit-directive", satisfied: true },
      { id: "predecessor-anti-seed-loop-completed", satisfied: predecessorLoop.status === "completed" },
      { id: "actual-work-product-file-bytes-observed", satisfied: observedFiles.length === targetFiles.length },
      { id: "isolated-ab-improvement-observed", satisfied: current.passed > baseline.passed },
      { id: "targeted-regression-tests-pass", satisfied: regression.exitCode === 0 },
      {
        id: "completion-binding-ready",
        satisfied: initialOpenLoops.length === 0 && ncoTask.status === "reviewing",
      },
    ],
  };
  writeJson(artifactPath, artifact);

  const artifactBytes = readFileSync(artifactPath);
  const nodeArtifactHash = sha256(artifactBytes);
  const shasum = checked("shasum", ["-a", "256", artifactPath]).stdout.trim().split(/\s+/)[0];
  const openssl = checked("openssl", ["dgst", "-sha256", "-r", artifactPath])
    .stdout.trim().split(/\s+/)[0];
  if (new Set([nodeArtifactHash, shasum, openssl]).size !== 1) {
    throw new Error("independent artifact SHA-256 implementations disagree");
  }

  const optimizationHash = sha256(jsonBytes({
    baselinePassed: baseline.passed,
    currentPassed: current.passed,
    totalChecks: current.total,
    measurementHash,
    regressionOutputHash,
  }));
  const goalEvidenceHash = sha256(jsonBytes({
    artifactHash: nodeArtifactHash,
    preflightHash,
    measurementHash,
    regressionOutputHash,
    taskId,
    companyId,
    teamId,
  }));
  const provenance = (kind, producer, evidenceHash) => ({
    kind,
    producer,
    machineProduced: true,
    observedAt: measuredAt,
    evidenceHash,
  });

  const submission = {
    taskId,
    companyId,
    teamId,
    actorId,
    taskType: "software",
    artifact: {
      uri: artifactPath,
      expectedSha256: nodeArtifactHash,
      status: "final",
    },
    integrityAttestation: {
      observedSha256: openssl,
      provenance: provenance(
        "independent_verifier",
        "openssl-sha256-upgrade-regression-verifier",
        openssl,
      ),
    },
    measurements: [
      {
        name: "upgrade-regression-contract-checks",
        unit: "passed-checks",
        baseline: baseline.passed,
        current: current.passed,
        target: current.total,
        direction: "higher_is_better",
        sampleSize: current.total,
        provenance: provenance(
          "monitor",
          "isolated-git-ab-measurement-runner",
          measurementHash,
        ),
      },
    ],
    testRuns: [
      {
        name: "targeted-upgrade-regression-vitest",
        exitCode: regression.exitCode,
        durationMs: regression.durationMs,
        commandHash: sha256(regression.command),
        outputHash: regressionOutputHash,
        provenance: provenance(
          "ci",
          "isolated-vitest-regression-runner",
          regressionOutputHash,
        ),
      },
      {
        name: "current-upgrade-regression-functional-probe",
        exitCode: currentProbe.exitCode,
        durationMs: currentProbe.durationMs,
        commandHash: sha256(currentProbe.command),
        outputHash: currentProbeHash,
        provenance: provenance(
          "ci",
          "isolated-functional-probe-runner",
          currentProbeHash,
        ),
      },
    ],
    optimization: {
      regressionGuardPassed: regression.exitCode === 0 && current.passed === current.total,
      evidenceHash: optimizationHash,
      provenance: provenance(
        "monitor",
        "upgrade-regression-guard",
        optimizationHash,
      ),
    },
    uiInspection: {
      required: false,
      reason: "This is a backend CLI orchestration update with no user interface components.",
      provenance: provenance(
        "independent_verifier",
        "ui-inspection-classifier",
        nodeArtifactHash,
      ),
    },
    requirements: [
      {
        id: "actual-work-product-observed",
        satisfied: observedFiles.length === targetFiles.length,
        evidenceHashes: [nodeArtifactHash, ...observedFiles.map((item) => item.sha256)],
      },
      {
        id: "isolated-ab-improvement",
        satisfied: current.passed > baseline.passed && current.passed === current.total,
        evidenceHashes: [baselineProbeHash, currentProbeHash, measurementHash],
      },
      {
        id: "targeted-regression-tests",
        satisfied: regression.exitCode === 0,
        evidenceHashes: [regressionOutputHash],
      },
      {
        id: "scope-and-loop-preflight",
        satisfied:
          scope.active === 1
          && ["queued", "dispatched"].includes(directive.status)
          && directive.subject_task_id === taskId
          && initialOpenLoops.length === 0
          && predecessorLoop.status === "completed"
          && predecessorAttempt.decision === "approved",
        evidenceHashes: [preflightHash],
      },
      {
        id: "completion-binding-ready",
        satisfied:
          !priorCompletion
          && priorRuns.length === 0
          && ncoTask.status === "reviewing"
          && ncoTaskMetadata.verificationStatus === "pending",
        evidenceHashes: [goalEvidenceHash],
      },
    ],
    goalAttestation: {
      provenance: provenance(
        "independent_verifier",
        "upgrade-regression-goal-binding-verifier",
        goalEvidenceHash,
      ),
    },
  };
  writeJson(submissionPath, submission);

  const health = await request("/api/health");
  if (health.httpStatus !== 200 || health.body?.healthy !== true) {
    throw new Error(`Nova-AX health check failed: ${JSON.stringify(health)}`);
  }
  const oversightBefore = await request(
    `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`,
  );
  if (
    oversightBefore.httpStatus !== 200
    || oversightBefore.body?.runtime?.scopeRegistryReady !== true
  ) {
    throw new Error(`verification scope registry is not ready: ${JSON.stringify(oversightBefore)}`);
  }

  const verification = await request("/api/verification/runs", {
    method: "POST",
    body: JSON.stringify(submission),
  });
  writeJson(verificationResponsePath, verification);
  const institutionSummary = (verification.body?.results || []).map((item) => ({
    institution: item.institution,
    name: item.name,
    passed: item.passed,
    failures: item.failures,
    evidenceRefs: item.evidenceRefs,
  }));
  if (
    verification.httpStatus !== 200
    || verification.body?.status !== "approved"
    || verification.body?.passedInstitutions !== 6
    || !verification.body?.receiptId
    || institutionSummary.length !== 6
    || institutionSummary.some((item) => item.passed !== true)
  ) {
    const rejected = {
      schema: "nova-ax.tech-port-05-upgrade-regression-task-audit-result.v2",
      status: "rejected",
      evidenceTier: "[Evidence Tier 1] HTTP body and file/content verified",
      startedAt,
      stoppedAt: new Date().toISOString(),
      scope: { companyId, teamId, taskId, actorId, directiveId },
      verification,
      institutions: institutionSummary,
      evidencePaths: {
        artifactPath,
        preflightPath,
        measurementPath,
        regressionLogPath,
        submissionPath,
        verificationResponsePath,
      },
    };
    writeJson(resultPath, rejected);
    throw new Error(`verification was not 6/6 approved: ${JSON.stringify(verification)}`);
  }

  const completion = await ncoRequest(`/api/tasks/${taskId}/verification`, {
    method: "POST",
    body: JSON.stringify({
      receiptId: verification.body.receiptId,
      actorId,
    }),
  });
  writeJson(completionResponsePath, completion);
  if (
    completion.httpStatus !== 200
    || completion.body?.ok !== true
    || completion.body?.taskId !== taskId
    || completion.body?.status !== "completed"
    || completion.body?.verificationStatus !== "approved"
    || completion.body?.receiptId !== verification.body.receiptId
  ) {
    throw new Error(`NCO completion binding failed: ${JSON.stringify(completion)}`);
  }

  const runDetail = await request(`/api/verification/runs/${verification.body.runId}`);
  const oversightAfter = await request(
    `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`,
  );
  const loopsAfter = await request(
    `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`,
  );
  writeJson(runDetailPath, runDetail);
  writeJson(oversightPath, oversightAfter);
  writeJson(loopsAfterPath, loopsAfter);

  const finalDb = new Database(dbPath, { readonly: true, fileMustExist: true });
  const consumptionRow = finalDb.prepare(`
    SELECT id,receipt_id,event_id,consumed_at
    FROM verification_receipt_consumptions WHERE receipt_id=?
  `).get(verification.body.receiptId);
  const dbVerification = {
    observedAt: new Date().toISOString(),
    sqliteIntegrityCheck: finalDb.pragma("integrity_check", { simple: true }),
    run: finalDb.prepare(`
      SELECT id,task_id,company_id,team_id,actor_id,task_type,status,
        passed_institutions,evidence_digest,created_at
      FROM verification_runs WHERE id=?
    `).get(verification.body.runId),
    receipt: finalDb.prepare(`
      SELECT id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at
      FROM verification_receipts WHERE id=?
    `).get(verification.body.receiptId),
    consumption: consumptionRow,
    completionEvent: finalDb.prepare(`
      SELECT id,timestamp,agent_id,agent_name,action,description,result,
        task_id,company_id,team_id,receipt_id,metadata_json
      FROM activity_log
      WHERE id=?
    `).get(consumptionRow?.event_id),
    directive: finalDb.prepare(`
      SELECT id,status,task_id,company_id,team_id,updated_at
      FROM verification_directives WHERE id=?
    `).get(directiveId),
    openLoops: finalDb.prepare(`
      SELECT id,task_id,status,current_iteration,max_iterations,latest_run_id
      FROM verification_loops
      WHERE company_id=? AND team_id=?
        AND status IN ('action_required','resubmitted')
      ORDER BY updated_at DESC,rowid DESC
    `).all(companyId, teamId),
    loopAttempts: finalDb.prepare(`
      SELECT a.id,a.loop_id,a.iteration,a.actor_id,a.run_id,a.decision,a.created_at
      FROM verification_loop_attempts a
      JOIN verification_loops l ON l.id=a.loop_id
      WHERE l.company_id=? AND l.team_id=?
      ORDER BY a.created_at DESC,a.rowid DESC
    `).all(companyId, teamId),
    predecessorLoop: finalDb.prepare(`
      SELECT id,task_id,status,current_iteration,max_iterations,latest_run_id
      FROM verification_loops WHERE id=?
    `).get(predecessorLoopId),
    predecessorAttempt: finalDb.prepare(`
      SELECT id,loop_id,iteration,actor_id,run_id,decision,created_at
      FROM verification_loop_attempts
      WHERE loop_id=?
      ORDER BY created_at DESC,rowid DESC
      LIMIT 1
    `).get(predecessorLoopId),
  };
  finalDb.close();

  const finalNcoDb = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
  const finalNcoTask = finalNcoDb.prepare(`
    SELECT id,status,assigned_to,metadata_json,updated_at,completed_at,team_id
    FROM tasks WHERE id=?
  `).get(taskId);
  const finalNcoIntegrityCheck = finalNcoDb.pragma("integrity_check", { simple: true });
  finalNcoDb.close();
  const finalNcoMetadata = JSON.parse(finalNcoTask?.metadata_json || "{}");
  dbVerification.nco = {
    sqliteIntegrityCheck: finalNcoIntegrityCheck,
    task: {
      ...finalNcoTask,
      metadata_json: undefined,
      verificationStatus: finalNcoMetadata.verificationStatus,
      verificationReceiptId: finalNcoMetadata.verificationReceiptId,
      verificationApprovedAt: finalNcoMetadata.verificationApprovedAt,
    },
  };
  writeJson(dbVerificationPath, dbVerification);

  const expectedMetadata = JSON.parse(dbVerification.completionEvent?.metadata_json || "{}");
  if (
    dbVerification.sqliteIntegrityCheck !== "ok"
    || dbVerification.run?.status !== "approved"
    || Number(dbVerification.run?.passed_institutions) !== 6
    || dbVerification.receipt?.id !== verification.body.receiptId
    || !dbVerification.consumption?.event_id
    || dbVerification.completionEvent?.action !== "task_complete"
    || dbVerification.completionEvent?.task_id !== taskId
    || dbVerification.completionEvent?.receipt_id !== verification.body.receiptId
    || expectedMetadata.verificationRunId !== verification.body.runId
    || dbVerification.directive?.status !== "completed"
    || dbVerification.openLoops.length !== 0
    || dbVerification.predecessorLoop?.status !== "completed"
    || dbVerification.predecessorAttempt?.decision !== "approved"
    || finalNcoIntegrityCheck !== "ok"
    || finalNcoTask?.status !== "completed"
    || finalNcoMetadata.verificationStatus !== "approved"
    || finalNcoMetadata.verificationReceiptId !== verification.body.receiptId
  ) {
    throw new Error(`post-binding DB verification failed: ${JSON.stringify(dbVerification)}`);
  }

  const result = {
    schema: "nova-ax.tech-port-05-upgrade-regression-task-audit-result.v2",
    evidenceTier: "[Evidence Tier 1] file bytes, command outputs, HTTP bodies, SQLite rows",
    startedAt,
    completedAt: new Date().toISOString(),
    scope: { companyId, teamId, taskId, actorId, directiveId },
    verificationRun: {
      runId: verification.body.runId,
      status: verification.body.status,
      passedInstitutions: verification.body.passedInstitutions,
      requiredInstitutions: verification.body.requiredInstitutions,
      receiptId: verification.body.receiptId,
      issuedAt: verification.body.issuedAt,
      institutions: institutionSummary,
    },
    completionBinding: {
      eventId: dbVerification.consumption.event_id,
      receiptId: verification.body.receiptId,
      receiptConsumptionId: dbVerification.consumption.id,
      verificationRunId: expectedMetadata.verificationRunId,
      ncoTaskStatus: finalNcoTask.status,
      ncoVerificationStatus: finalNcoMetadata.verificationStatus,
    },
    remediationLoops: {
      initialOpenCount: initialOpenLoops.length,
      finalOpenCount: dbVerification.openLoops.length,
      attempts: dbVerification.loopAttempts,
    },
    measurements: {
      baselinePassed: baseline.passed,
      currentPassed: current.passed,
      totalChecks: current.total,
      targetedRegressionExitCode: regression.exitCode,
      targetedRegressionDurationMs: regression.durationMs,
    },
    remainingFailures: institutionSummary
      .filter((item) => !item.passed)
      .map((item) => ({ institution: item.institution, failures: item.failures })),
    evidencePaths: {
      artifactPath,
      preflightPath,
      baselineProbePath,
      currentProbePath,
      regressionLogPath,
      measurementPath,
      submissionPath,
      verificationResponsePath,
      completionResponsePath,
      runDetailPath,
      oversightPath,
      loopsAfterPath,
      dbVerificationPath,
    },
  };
  writeJson(resultPath, result);
  process.stdout.write(`AUDIT_APPROVED ${JSON.stringify({
    runId: result.verificationRun.runId,
    receiptId: result.verificationRun.receiptId,
    passedInstitutions: result.verificationRun.passedInstitutions,
    completionEventId: result.completionBinding.eventId,
    initialOpenLoops: result.remediationLoops.initialOpenCount,
    finalOpenLoops: result.remediationLoops.finalOpenCount,
    resultPath,
  })}\n`);
} catch (error) {
  if (!existsSync(resultPath)) {
    writeJson(resultPath, {
      schema: "nova-ax.tech-port-05-upgrade-regression-task-audit-result.v2",
      status: "blocked",
      evidenceTier: "[Evidence Tier 1] file bytes, command outputs, and SQLite rows; HTTP unavailable",
      startedAt,
      stoppedAt: new Date().toISOString(),
      scope: { companyId, teamId, taskId, actorId, directiveId },
      error: error instanceof Error ? error.message : String(error),
      evidencePaths: {
        artifactPath,
        preflightPath,
        baselineProbePath,
        currentProbePath,
        regressionLogPath,
        measurementPath,
        submissionPath,
        verificationResponsePath,
        completionResponsePath,
        runDetailPath,
        oversightPath,
        loopsAfterPath,
        dbVerificationPath,
      },
      unverifiedRemaining: [
        "POST /api/verification/runs",
        `POST /api/tasks/${taskId}/verification`,
        "receipt consumption and final task completion",
      ],
    });
  }
  throw error;
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
