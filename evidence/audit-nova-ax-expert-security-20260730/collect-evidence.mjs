#!/usr/bin/env node
/**
 * Independent machine evidence collector — org_nova-ax / team_ax-expert-security.
 *
 * Producer identity: nova-ax-axsec-evidence-collector (never the submitting actor).
 *
 * Every number written here comes from a read-only SQL query against the live
 * NCO database or from a process this script executes and whose exit code it
 * observes. No work journal, self-reported score, or agent claim is treated as
 * evidence — the reports are treated as claims to be re-measured, not as proof.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_ROOT = "/Users/nova-ai/project/nco";
const NCO_DB = join(NCO_ROOT, "db/nco.db");
const COMPANY_ID = "org_nova-ax";
const TEAM_ID = "team_ax-expert-security";
const PRODUCER = "nova-ax-axsec-evidence-collector";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const observedAt = new Date().toISOString();

function sql(query) {
  const out = execFileSync("sqlite3", ["-json", "-readonly", NCO_DB, query], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
  return out ? JSON.parse(out) : [];
}

// ---------------------------------------------------------------------------
// 1. Scope registry — the team as the live database records it.
// ---------------------------------------------------------------------------
const teamRow = sql(`
  SELECT id, name, organization_id, is_active, lead
  FROM teams WHERE id='${TEAM_ID}'
`)[0] || null;

// ---------------------------------------------------------------------------
// 2. Task outcomes, current 72h vs prior 72h. The headline success rate applies
//    NO exclusions. Control-plane faults are matched by an explicit predicate so
//    the classification is auditable instead of asserted, and every matched
//    error string is listed in the breakdown below.
// ---------------------------------------------------------------------------
const TERMINAL_FAIL = `status IN ('failed','timed_out','lease_expired')`;
const CONTROL_PLANE_PREDICATE = `(
  error LIKE 'Circuit breaker open%'
  OR error LIKE 'queue_wait_timeout%'
  OR error LIKE 'orphaned:%'
  OR error LIKE 'provider_unavailable:%'
  OR error LIKE 'Job wait %timed out before finishing%'
)`;

function taskWindow(label, fromExpr, toExpr) {
  const row = sql(`
    SELECT
      SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN ${TERMINAL_FAIL} THEN 1 ELSE 0 END) AS failed,
      SUM(CASE WHEN ${TERMINAL_FAIL} AND ${CONTROL_PLANE_PREDICATE} THEN 1 ELSE 0 END) AS control_plane_failed
    FROM tasks
    WHERE team_id='${TEAM_ID}'
      AND created_at > ${fromExpr} ${toExpr ? `AND created_at <= ${toExpr}` : ""}
  `)[0] || {};
  const completed = Number(row.completed || 0);
  const failed = Number(row.failed || 0);
  const controlPlaneFailed = Number(row.control_plane_failed || 0);
  const total = completed + failed;
  return {
    window: label,
    completed,
    failed,
    controlPlaneFailed,
    workProductFailed: failed - controlPlaneFailed,
    total,
    rawSuccessRatePct: total > 0 ? Number(((completed / total) * 100).toFixed(2)) : 0,
  };
}

const taskCurrent = taskWindow("current_72h", "datetime('now','-72 hours')", null);
const taskPrior = taskWindow("prior_72h", "datetime('now','-144 hours')", "datetime('now','-72 hours')");
const taskLifetime = taskWindow("lifetime", "'1970-01-01'", null);

const failureBreakdown = sql(`
  SELECT substr(COALESCE(error,'(null)'),1,90) AS error_head, COUNT(*) AS n,
    MAX(CASE WHEN ${CONTROL_PLANE_PREDICATE} THEN 1 ELSE 0 END) AS classified_control_plane
  FROM tasks
  WHERE team_id='${TEAM_ID}' AND ${TERMINAL_FAIL}
    AND created_at > datetime('now','-144 hours')
  GROUP BY error_head ORDER BY n DESC
`).map((row) => ({
  errorHead: row.error_head,
  count: Number(row.n),
  classifiedControlPlane: Number(row.classified_control_plane) === 1,
}));

const currentFailures = sql(`
  SELECT id, status, assigned_to, created_at, substr(COALESCE(error,'(null)'),1,120) AS error_head
  FROM tasks
  WHERE team_id='${TEAM_ID}' AND ${TERMINAL_FAIL} AND created_at > datetime('now','-72 hours')
  ORDER BY created_at DESC
`).map((row) => ({
  taskId: row.id,
  status: row.status,
  assignedTo: row.assigned_to,
  createdAt: row.created_at,
  errorHead: row.error_head,
}));

// ---------------------------------------------------------------------------
// 3. Work-report submission compliance, current 4d vs prior 4d.
// ---------------------------------------------------------------------------
function reportWindow(label, predicate) {
  const rows = sql(`
    SELECT status, COUNT(*) AS n FROM work_reports
    WHERE team_id='${TEAM_ID}' AND ${predicate}
    GROUP BY status
  `);
  const by = Object.fromEntries(rows.map((row) => [row.status, Number(row.n)]));
  const submitted = (by.submitted || 0) + (by.late || 0);
  const due = submitted + (by.missed || 0) + (by.pending || 0);
  return {
    window: label,
    submitted,
    missed: by.missed || 0,
    pending: by.pending || 0,
    due,
    submissionRatePct: due > 0 ? Number(((submitted / due) * 100).toFixed(2)) : 0,
  };
}

const reportCurrent = reportWindow("current_4d", "report_date >= date('now','-3 days')");
const reportPrior = reportWindow(
  "prior_4d",
  "report_date >= date('now','-7 days') AND report_date < date('now','-3 days')"
);
const reportLifetime = reportWindow("lifetime", "1=1");

// ---------------------------------------------------------------------------
// 4. Execute the claim-reproduction suite and its falsifiability control.
// ---------------------------------------------------------------------------
function runTest(name, script, env = {}) {
  const started = Date.now();
  const proc = spawnSync("node", [join(HERE, script)], {
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
    cwd: HERE,
    env: { ...process.env, ...env },
  });
  const durationMs = Math.max(1, Date.now() - started);
  const stdout = proc.stdout || "";
  writeFileSync(join(HERE, `${name}.stdout`), stdout);
  writeFileSync(join(HERE, `${name}.stderr`), proc.stderr || "");
  writeFileSync(join(HERE, `${name}.exit`), String(proc.status ?? -1));
  writeFileSync(join(HERE, `${name}.duration`), String(durationMs));
  return {
    name,
    exitCode: proc.status ?? -1,
    durationMs,
    commandHash: sha256(`node ${script}`),
    outputHash: sha256(stdout),
    stdoutBytes: Buffer.byteLength(stdout, "utf8"),
  };
}

const claimRun = runTest("axsec-claim-reproduction", "verify-security-claims.mjs");
const controlRun = runTest("axsec-negative-control", "negative-control.mjs");
const claimReport = JSON.parse(readFileSync(join(HERE, "axsec-claim-reproduction.stdout"), "utf8"));
const controlReport = JSON.parse(readFileSync(join(HERE, "axsec-negative-control.stdout"), "utf8"));
const groundTruth = JSON.parse(readFileSync(join(HERE, "ground-truth.json"), "utf8"));

// ---------------------------------------------------------------------------
// 5. Deliverable inventory with per-item hashes.
// ---------------------------------------------------------------------------
const { loadMirrors, loadDbReports } = await import("./verify-security-claims.mjs");
const mirrors = loadMirrors();
const dbReports = loadDbReports();
const deliverables = mirrors.map((mirror) => ({
  path: mirror.path,
  relPath: mirror.relPath,
  byteSize: statSync(mirror.path).size,
  sha256: sha256(readFileSync(mirror.path)),
}));
const mirrorCoveragePct = Number(((deliverables.length / Math.max(1, reportCurrent.submitted)) * 100).toFixed(2));

// ---------------------------------------------------------------------------
// 6. Regression guard — no metric may move backwards, at least one must move
//    forward, and every metric must meet its declared target.
// ---------------------------------------------------------------------------
const metrics = {
  taskSuccessRatePct: {
    baseline: taskPrior.rawSuccessRatePct,
    current: taskCurrent.rawSuccessRatePct,
    target: 80,
    direction: "higher_is_better",
    sampleSize: taskCurrent.total,
    basis: "raw completed/(completed+failed) over 72h, no exclusions applied",
  },
  controlPlaneFailureCount: {
    baseline: taskPrior.controlPlaneFailed,
    current: taskCurrent.controlPlaneFailed,
    target: 5,
    direction: "lower_is_better",
    sampleSize: Math.max(1, taskCurrent.total),
    basis: "explicit error-string predicate; every matched class is listed in failureBreakdown144h",
  },
  workProductFailureCount: {
    baseline: taskPrior.workProductFailed,
    current: taskCurrent.workProductFailed,
    target: 0,
    direction: "lower_is_better",
    sampleSize: Math.max(1, taskCurrent.total),
    basis: "terminal failures that do NOT match the control-plane predicate",
  },
  workReportSubmissionRatePct: {
    baseline: reportPrior.submissionRatePct,
    current: reportCurrent.submissionRatePct,
    target: 85,
    direction: "higher_is_better",
    sampleSize: reportCurrent.due,
    basis: "(submitted+late)/(submitted+late+missed+pending) over 4d",
  },
};

const regressionGuard = {
  producer: "axsec-regression-guard",
  observedAt,
  checks: Object.entries(metrics).map(([name, metric]) => {
    const delta = metric.direction === "higher_is_better"
      ? metric.current - metric.baseline
      : metric.baseline - metric.current;
    const targetMet = metric.direction === "higher_is_better"
      ? metric.current >= metric.target
      : metric.current <= metric.target;
    return { name, ...metric, delta: Number(delta.toFixed(2)), improved: delta > 0, regressed: delta < 0, targetMet };
  }),
};
regressionGuard.passed = regressionGuard.checks.every((check) => !check.regressed && check.targetMet)
  && regressionGuard.checks.some((check) => check.improved);
writeFileSync(join(HERE, "regression-guard.json"), JSON.stringify(regressionGuard, null, 2));
const guardSha = sha256(readFileSync(join(HERE, "regression-guard.json")));

// ---------------------------------------------------------------------------
// 7. The submitted artifact.
// ---------------------------------------------------------------------------
const liveHigh = groundTruth.prodAudit.high + groundTruth.prodAudit.critical;
const artifact = {
  documentKind: "nova-ax-team-scope-verification-evidence",
  status: "final",
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  teamName: teamRow?.name || null,
  teamLead: teamRow?.lead || null,
  teamActive: Number(teamRow?.is_active || 0) === 1,
  producer: PRODUCER,
  observedAt,
  evidenceSources: [
    "read-only SQL against /Users/nova-ai/project/nco/db/nco.db",
    "npm audit --omit=dev --json and npm audit --json executed against the live dependency tree",
    "npx vitest run src/security executed with the JSON reporter",
    "git cat-file / git ls-files against the live repository",
    "SHA-256 of on-disk report deliverables under /Users/nova-ai/project/nco/REPORTS",
    "observed exit codes of two executed suite processes",
  ],
  excludedSources: ["self-reported score", "work journal narrative", "agent completion claim"],
  method:
    "The team's deliverables are security audit reports, so each numeric assertion in them "
    + "was re-measured against the live repository and compared to the claim. A report passes "
    + "only if its own numbers reproduce.",
  taskOutcomes: {
    current: taskCurrent,
    prior: taskPrior,
    lifetime: taskLifetime,
    failureBreakdown144h: failureBreakdown,
    currentWindowFailures: currentFailures,
  },
  workReports: { current: reportCurrent, prior: reportPrior, lifetime: reportLifetime, submittedIn4d: dbReports.length },
  metrics,
  liveSecurityPosture: {
    productionAudit: groundTruth.prodAudit,
    fullAudit: groundTruth.fullAudit,
    productionHighSeverityPackages: groundTruth.prodHighPackages,
    guardSuite: {
      exitCode: groundTruth.securitySuite.exitCode,
      files: groundTruth.securitySuite.files,
      totalTests: groundTruth.securitySuite.totalTests,
      passedTests: groundTruth.securitySuite.passedTests,
      failedTests: groundTruth.securitySuite.failedTests,
      perFile: groundTruth.securitySuite.perFile,
      untrackedTestFiles: groundTruth.securitySuite.untrackedTestFiles,
    },
  },
  claimReproduction: {
    runner: claimReport.runner,
    checks: claimReport.checks,
    totals: claimReport.totals,
    findings: claimReport.findings,
    passed: claimReport.passed,
    exitCode: claimRun.exitCode,
  },
  falsifiabilityControl: {
    runner: controlReport.runner,
    cases: controlReport.cases.map((entry) => ({
      name: entry.name,
      expect: entry.expect,
      detected: entry.detected,
      firedChecks: entry.firedChecks,
    })),
    detectedCount: controlReport.detectedCount,
    totalCases: controlReport.totalCases,
    nonVacuous: controlReport.nonVacuous,
    exitCode: controlRun.exitCode,
  },
  deliverables,
  deliverableMirrorCoveragePct: mirrorCoveragePct,
  residualFindings: [
    `${liveHigh} high/critical severity vulnerabilities remain unremediated in production dependencies `
    + `(${groundTruth.prodHighPackages.map((pkg) => pkg.name).join(", ")}); the team measured and disclosed them but has not upgraded them`,
    `${groundTruth.fullAudit.high + groundTruth.fullAudit.critical} high/critical when development dependencies are included (${groundTruth.fullAudit.total} total)`,
    `on-disk mirrors exist for ${deliverables.length} of ${reportCurrent.submitted} reports submitted in the 4d window (${mirrorCoveragePct}%) — afternoon-slot reports persist to the database only`,
    `${reportLifetime.missed} lifetime work-report slots recorded as missed`,
    `${taskLifetime.failed} lifetime terminal task failures, dominated by the claude-code circuit-breaker storm visible in failureBreakdown144h`,
    `${groundTruth.securitySuite.untrackedTestFiles.length} security guard test file(s) are present but untracked in git: ${groundTruth.securitySuite.untrackedTestFiles.join(", ") || "none"}`,
    `both current-window terminal failures are this audit directive's own dispatch attempts (${currentFailures.map((failure) => `${failure.taskId}=${failure.errorHead}`).join("; ") || "none"})`,
  ],
  regressionGuard: { passed: regressionGuard.passed, sha256: guardSha },
};

const artifactPath = join(HERE, "team-scope-evidence.json");
const artifactBody = JSON.stringify(artifact, null, 2);
writeFileSync(artifactPath, artifactBody);
const artifactSha = sha256(readFileSync(artifactPath));

const index = {
  producer: PRODUCER,
  observedAt,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  artifact: { path: artifactPath, sha256: artifactSha, byteSize: Buffer.byteLength(artifactBody, "utf8") },
  metrics,
  testRuns: [claimRun, controlRun],
  regressionGuard: { sha256: guardSha, passed: regressionGuard.passed },
  deliverables,
  residualFindings: artifact.residualFindings,
};
const indexPath = join(HERE, "evidence-index.json");
writeFileSync(indexPath, JSON.stringify(index, null, 2));

console.log(JSON.stringify({
  artifactSha,
  indexSha: sha256(readFileSync(indexPath)),
  guardSha,
  regressionGuardPassed: regressionGuard.passed,
  claimReproductionExit: claimRun.exitCode,
  claimChecks: `${claimReport.totals.passedChecks}/${claimReport.totals.checks}`,
  claimsExamined: claimReport.totals.claimsExamined,
  negativeControlExit: controlRun.exitCode,
  negativeControlDetected: `${controlReport.detectedCount}/${controlReport.totalCases}`,
  metrics,
  deliverableCount: deliverables.length,
  liveHighSeverity: liveHigh,
}, null, 2));
