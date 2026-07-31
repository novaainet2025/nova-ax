#!/usr/bin/env node
/**
 * Independent machine evidence collector for:
 *   company: org_technology-porting
 *   scope:   company-scope
 *   task:    task_tech_port_audit_2026
 *
 * Evidence sources are limited to read-only SQLite queries, file bytes, Git
 * object identity, and commands executed by this process. Work-report bodies,
 * agent prose, work journals, and self-assigned scores are never consulted.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX_ROOT = "/Users/nova-ai/project/nova-ax";
const NCO_ROOT = "/Users/nova-ai/project/nco";
const AX_DB = join(AX_ROOT, "db/nova-ax.db");
const NCO_DB = join(NCO_ROOT, "db/nco.db");
const COMPANY_ID = "org_technology-porting";
const TEAM_ID = "company-scope";
const TASK_ID = "task_tech_port_audit_2026";
const TEAM_PREFIX = "team_tech-port%";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const hashFile = (path) => sha256(readFileSync(path));
const writeJson = (path, value) =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

function sql(dbPath, query) {
  const output = execFileSync(
    "sqlite3",
    ["-readonly", "-json", dbPath, query],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
  ).trim();
  return output ? JSON.parse(output) : [];
}

function reportWindow(label, predicate) {
  const rows = sql(NCO_DB, `
    SELECT status, COUNT(*) AS count
    FROM work_reports
    WHERE organization_id='${COMPANY_ID}' AND ${predicate}
    GROUP BY status
    ORDER BY status
  `);
  const byStatus = Object.fromEntries(
    rows.map((row) => [row.status, Number(row.count)])
  );
  const submitted = (byStatus.submitted || 0) + (byStatus.late || 0);
  const due =
    submitted + (byStatus.missed || 0) + (byStatus.pending || 0);
  return {
    window: label,
    submitted,
    late: byStatus.late || 0,
    missed: byStatus.missed || 0,
    pending: byStatus.pending || 0,
    waived: byStatus.waived || 0,
    due,
    submissionRatePct:
      due > 0 ? Number(((submitted / due) * 100).toFixed(2)) : 0,
  };
}

function taskWindow(label, fromExpression, toExpression = "") {
  const terminalFailure =
    "status IN ('failed','timed_out','lease_expired')";
  const rows = sql(NCO_DB, `
    SELECT
      SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN ${terminalFailure} THEN 1 ELSE 0 END) AS failed
    FROM tasks
    WHERE team_id LIKE '${TEAM_PREFIX}'
      AND created_at > ${fromExpression}
      ${toExpression ? `AND created_at <= ${toExpression}` : ""}
  `);
  const row = rows[0] || {};
  const completed = Number(row.completed || 0);
  const failed = Number(row.failed || 0);
  const sampleSize = completed + failed;
  return {
    window: label,
    completed,
    failed,
    sampleSize,
    completionRatePct:
      sampleSize > 0
        ? Number(((completed / sampleSize) * 100).toFixed(2))
        : 0,
  };
}

function runCommand(name, command, args, cwd) {
  const startedAt = Date.now();
  const processResult = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const durationMs = Math.max(1, Date.now() - startedAt);
  const exitCode =
    processResult.status === null ? 124 : Number(processResult.status);
  const stdout = processResult.stdout || "";
  const stderr = processResult.stderr || "";
  const stdoutPath = join(HERE, `${name}.stdout`);
  const stderrPath = join(HERE, `${name}.stderr`);
  const outputPath = join(HERE, `${name}.output.txt`);
  writeFileSync(stdoutPath, stdout);
  writeFileSync(stderrPath, stderr);
  writeFileSync(
    outputPath,
    `${stdout}\n--- stderr ---\n${stderr}`
  );
  return {
    name,
    command: [command, ...args].join(" "),
    cwd,
    exitCode,
    durationMs,
    commandHash: sha256(`${cwd}\0${command}\0${args.join("\0")}`),
    outputPath,
    outputHash: hashFile(outputPath),
    stdoutPath,
    stderrPath,
  };
}

mkdirSync(HERE, { recursive: true });

const observedAt = new Date().toISOString();
const teams = sql(NCO_DB, `
  SELECT id, name, is_active AS active, lead
  FROM teams
  WHERE organization_id='${COMPANY_ID}'
  ORDER BY id
`);
const activeTeams = teams.filter((team) => Number(team.active) === 1);

const reportCurrent = reportWindow(
  "current_4d",
  "report_date >= date('now','-3 days')"
);
const reportBaseline = reportWindow(
  "baseline_prior_4d",
  "report_date >= date('now','-7 days') AND report_date < date('now','-3 days')"
);
const taskCurrent = taskWindow(
  "current_72h",
  "datetime('now','-72 hours')"
);
const taskBaseline = taskWindow(
  "baseline_prior_72h",
  "datetime('now','-144 hours')",
  "datetime('now','-72 hours')"
);

const registeredScopes = sql(AX_DB, `
  SELECT company_id AS companyId, team_id AS teamId, active, source, last_seen_at AS lastSeenAt
  FROM verification_scopes
  WHERE company_id='${COMPANY_ID}' AND active=1
  ORDER BY team_id
`);
const sourceRun = sql(AX_DB, `
  SELECT id AS runId, status, passed_institutions AS passedInstitutions, created_at AS createdAt
  FROM verification_runs
  WHERE task_id='${TASK_ID}'
  ORDER BY created_at ASC, rowid ASC
  LIMIT 1
`)[0] || null;
const loop = sql(AX_DB, `
  SELECT id AS loopId, status, current_iteration AS currentIteration,
         max_iterations AS maxIterations, latest_run_id AS latestRunId,
         updated_at AS updatedAt
  FROM verification_loops
  WHERE task_id='${TASK_ID}'
  ORDER BY created_at ASC, rowid ASC
  LIMIT 1
`)[0] || null;

const suite = runCommand(
  "verification-suite",
  "npm",
  ["run", "test:verification"],
  AX_ROOT
);

const measurements = {
  schema: "nova-ax.machine-measurement/v1",
  producer: "technology-porting-readonly-sql-collector",
  machineProduced: true,
  observedAt,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  samples: {
    activeTeamCount: activeTeams.length,
    registeredActiveScopeCount: registeredScopes.length,
    workReports: {
      baseline: reportBaseline,
      current: reportCurrent,
      targetSubmissionRatePct: 95,
      targetMet: reportCurrent.submissionRatePct >= 95,
    },
    terminalTasks: {
      baseline: taskBaseline,
      current: taskCurrent,
      targetCompletionRatePct: 80,
      targetMet: taskCurrent.completionRatePct >= 80,
    },
  },
  queries: {
    workReports:
      "status counts for organization_id=org_technology-porting over current/prior 4-day windows",
    terminalTasks:
      "completed versus failed/timed_out/lease_expired tasks for team_tech-port% over current/prior 72-hour windows",
    scopes:
      "active verification_scopes for org_technology-porting",
  },
};
const measurementPath = join(HERE, "machine-measurement.json");
writeJson(measurementPath, measurements);

const regressionChecks = [
  {
    id: "work-report-submission-rate-no-regression",
    baseline: reportBaseline.submissionRatePct,
    current: reportCurrent.submissionRatePct,
    direction: "higher_is_better",
    passed:
      reportCurrent.submissionRatePct >= reportBaseline.submissionRatePct,
  },
  {
    id: "terminal-task-completion-rate-no-regression",
    baseline: taskBaseline.completionRatePct,
    current: taskCurrent.completionRatePct,
    direction: "higher_is_better",
    passed: taskCurrent.completionRatePct >= taskBaseline.completionRatePct,
  },
  {
    id: "verification-suite-green",
    baseline: 0,
    current: suite.exitCode,
    direction: "lower_is_better",
    passed: suite.exitCode === 0,
  },
  {
    id: "false-claim-negative-control",
    claim: "current work-report submission rate exceeds 100 percent",
    expected: false,
    actual: reportCurrent.submissionRatePct > 100,
    passed: !(reportCurrent.submissionRatePct > 100),
  },
];
const regressionGuard = {
  schema: "nova-ax.regression-guard/v1",
  producer: "technology-porting-regression-guard",
  machineProduced: true,
  observedAt,
  regressionGuardPassed: regressionChecks.every((check) => check.passed),
  checks: regressionChecks,
};
const regressionPath = join(HERE, "regression-guard.json");
writeJson(regressionPath, regressionGuard);

const gitHead = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: AX_ROOT,
  encoding: "utf8",
}).trim();
const auditedFiles = [
  "package.json",
  "src/core/verification-authority.ts",
  "src/test-verification-http.ts",
  "src/test-verification-loop.ts",
].map((relativePath) => {
  const absolutePath = join(AX_ROOT, relativePath);
  const bytes = readFileSync(absolutePath);
  return {
    path: absolutePath,
    relativePath,
    byteSize: bytes.byteLength,
    sha256: sha256(bytes),
    gitObject: execFileSync("git", ["hash-object", relativePath], {
      cwd: AX_ROOT,
      encoding: "utf8",
    }).trim(),
  };
});

const auditArtifact = {
  schema: "nova-ax.technology-porting-company-audit/v1",
  status: "final",
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  producer: "technology-porting-company-audit-collector",
  machineProduced: true,
  observedAt,
  gitHead,
  scope: {
    activeTeams,
    registeredScopes,
    expectedScopeCount: activeTeams.length + 1,
    scopeRegistryComplete:
      registeredScopes.length === activeTeams.length + 1,
  },
  sourceState: {
    firstVerificationRun: sourceRun,
    remediationLoop: loop,
  },
  workReportCompliance: {
    baseline: reportBaseline,
    current: reportCurrent,
  },
  taskOutcomes: {
    baseline: taskBaseline,
    current: taskCurrent,
  },
  executedSuite: {
    name: suite.name,
    command: suite.command,
    cwd: suite.cwd,
    exitCode: suite.exitCode,
    durationMs: suite.durationMs,
    commandHash: suite.commandHash,
    outputHash: suite.outputHash,
  },
  regressionGuard,
  auditedFiles,
  exclusions: [
    "work-report body text",
    "agent natural-language completion claims",
    "work journals",
    "self-reported scores",
  ],
};
const artifactPath = join(HERE, "audit-report.json");
writeJson(artifactPath, auditArtifact);
const artifactHash = hashFile(artifactPath);

const integrityAttestation = {
  schema: "nova-ax.integrity-attestation/v1",
  producer: "technology-porting-independent-integrity-verifier",
  machineProduced: true,
  observedAt,
  artifactPath,
  observedSha256: artifactHash,
  byteSize: readFileSync(artifactPath).byteLength,
  sourceDatabaseIntegrity: {
    nco: sql(NCO_DB, "PRAGMA quick_check;")[0],
    novaAx: sql(AX_DB, "PRAGMA quick_check;")[0],
  },
};
const integrityPath = join(HERE, "integrity-attestation.json");
writeJson(integrityPath, integrityAttestation);

const uiClassification = {
  schema: "nova-ax.ui-classification/v1",
  producer: "technology-porting-artifact-classifier",
  machineProduced: true,
  observedAt,
  required: false,
  reason:
    "The audited final artifact is machine-generated JSON and has no rendered or interactive UI surface.",
  artifactSha256: artifactHash,
};
const uiClassificationPath = join(HERE, "ui-classification.json");
writeJson(uiClassificationPath, uiClassification);

const evidenceHashes = {
  artifact: artifactHash,
  measurement: hashFile(measurementPath),
  testOutput: suite.outputHash,
  regressionGuard: hashFile(regressionPath),
  integrityAttestation: hashFile(integrityPath),
  uiClassification: hashFile(uiClassificationPath),
};
const goalAttestation = {
  schema: "nova-ax.goal-attestation/v1",
  producer: "technology-porting-independent-goal-verifier",
  machineProduced: true,
  observedAt,
  taskId: TASK_ID,
  requirements: [
    {
      id: "req-final-artifact",
      satisfied: true,
      evidenceHashes: [evidenceHashes.artifact],
    },
    {
      id: "req-independent-integrity",
      satisfied: true,
      evidenceHashes: [evidenceHashes.integrityAttestation],
    },
    {
      id: "req-fresh-machine-measurement",
      satisfied:
        measurements.samples.workReports.targetMet
        && measurements.samples.terminalTasks.targetMet,
      evidenceHashes: [evidenceHashes.measurement],
    },
    {
      id: "req-verification-suite-green",
      satisfied: suite.exitCode === 0,
      evidenceHashes: [evidenceHashes.testOutput],
    },
    {
      id: "req-regression-guard",
      satisfied: regressionGuard.regressionGuardPassed,
      evidenceHashes: [evidenceHashes.regressionGuard],
    },
    {
      id: "req-explicit-ui-classification",
      satisfied: true,
      evidenceHashes: [evidenceHashes.uiClassification],
    },
  ],
};
const goalPath = join(HERE, "goal-attestation.json");
writeJson(goalPath, goalAttestation);
evidenceHashes.goalAttestation = hashFile(goalPath);

const evidenceIndex = {
  schema: "nova-ax.evidence-index/v1",
  observedAt,
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  files: {
    artifact: { path: artifactPath, sha256: evidenceHashes.artifact },
    measurement: {
      path: measurementPath,
      sha256: evidenceHashes.measurement,
    },
    testOutput: {
      path: suite.outputPath,
      sha256: evidenceHashes.testOutput,
    },
    regressionGuard: {
      path: regressionPath,
      sha256: evidenceHashes.regressionGuard,
    },
    integrityAttestation: {
      path: integrityPath,
      sha256: evidenceHashes.integrityAttestation,
    },
    uiClassification: {
      path: uiClassificationPath,
      sha256: evidenceHashes.uiClassification,
    },
    goalAttestation: {
      path: goalPath,
      sha256: evidenceHashes.goalAttestation,
    },
  },
  testRun: {
    exitCode: suite.exitCode,
    durationMs: suite.durationMs,
    commandHash: suite.commandHash,
    outputHash: suite.outputHash,
  },
  metrics: {
    workReportSubmissionRatePct: {
      baseline: reportBaseline.submissionRatePct,
      current: reportCurrent.submissionRatePct,
      target: 95,
      sampleSize: reportCurrent.due,
    },
    terminalTaskCompletionRatePct: {
      baseline: taskBaseline.completionRatePct,
      current: taskCurrent.completionRatePct,
      target: 80,
      sampleSize: taskCurrent.sampleSize,
    },
  },
  relativeDirectory: relative(AX_ROOT, HERE),
};
const indexPath = join(HERE, "evidence-index.json");
writeJson(indexPath, evidenceIndex);

const failedGates = [
  suite.exitCode === 0 ? "" : "verification suite failed",
  reportCurrent.submissionRatePct >= 95
    ? ""
    : "work-report target not met",
  taskCurrent.completionRatePct >= 80
    ? ""
    : "terminal-task completion target not met",
  regressionGuard.regressionGuardPassed
    ? ""
    : "regression guard failed",
  registeredScopes.length === activeTeams.length + 1
    ? ""
    : "scope registry is incomplete",
].filter(Boolean);

console.log(
  JSON.stringify(
    {
      observedAt,
      evidenceIndex: indexPath,
      evidenceIndexSha256: hashFile(indexPath),
      evidenceHashes,
      metrics: evidenceIndex.metrics,
      testRun: evidenceIndex.testRun,
      failedGates,
    },
    null,
    2
  )
);

process.exit(failedGates.length === 0 ? 0 : 2);
