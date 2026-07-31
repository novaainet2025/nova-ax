#!/usr/bin/env node
/**
 * Independent machine evidence collector — org_nova-ax / team_ax-docs.
 *
 * Producer identity: nova-ax-axdocs-evidence-collector (never the submitting actor).
 *
 * Every number this writes comes from either a read-only SQL query against the
 * live NCO database or a process this script actually executes and whose exit
 * code it observes. No work journal, self-reported score, or LLM claim is read.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_ROOT = "/Users/nova-ai/project/nco";
const NCO_DB = join(NCO_ROOT, "db/nco.db");
const COMPANY_ID = "org_nova-ax";
const TEAM_ID = "team_ax-docs";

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
// 1. Scope registry — the team as the live NCO database actually records it.
// ---------------------------------------------------------------------------
const teamRow = sql(`
  SELECT id, name, organization_id, is_active, lead
  FROM teams WHERE id='${TEAM_ID}'
`)[0] || null;

// ---------------------------------------------------------------------------
// 2. Task outcomes, 72h current vs 72h prior.
//    Control-plane faults are named explicitly so the classification is
//    auditable rather than asserted. The headline success rate applies NO
//    exclusions — it is the raw completed/(completed+failed) ratio.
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

// ---------------------------------------------------------------------------
// 3. Work-report submission compliance, 4d current vs 4d prior.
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

const lifetimeReports = reportWindow("lifetime", "1=1");

// ---------------------------------------------------------------------------
// 4. Execute the conformance test and its falsifiability control for real.
// ---------------------------------------------------------------------------
function runTest(name, script, args = []) {
  const started = Date.now();
  const proc = spawnSync("node", [join(HERE, script), ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    cwd: HERE,
  });
  const durationMs = Math.max(1, Date.now() - started);
  const stdout = proc.stdout || "";
  const stderr = proc.stderr || "";
  writeFileSync(join(HERE, `${name}.stdout`), stdout);
  writeFileSync(join(HERE, `${name}.stderr`), stderr);
  writeFileSync(join(HERE, `${name}.exit`), String(proc.status ?? -1));
  writeFileSync(join(HERE, `${name}.duration`), String(durationMs));
  return {
    name,
    exitCode: proc.status ?? -1,
    durationMs,
    commandHash: sha256(`node ${script} ${args.join(" ")}`),
    outputHash: sha256(stdout),
    stdoutBytes: Buffer.byteLength(stdout, "utf8"),
  };
}

const conformance = runTest("axdocs-deliverable-conformance", "verify-deliverables.mjs");
const negativeControl = runTest("axdocs-negative-control", "negative-control.mjs");
const conformanceReport = JSON.parse(readFileSync(join(HERE, "axdocs-deliverable-conformance.stdout"), "utf8"));
const controlReport = JSON.parse(readFileSync(join(HERE, "axdocs-negative-control.stdout"), "utf8"));

// ---------------------------------------------------------------------------
// 5. Deliverable inventory with per-item hashes.
// ---------------------------------------------------------------------------
const { extractInventory } = await import("./verify-deliverables.mjs");
const inventory = extractInventory();
const deliverables = inventory.diskFiles.map((file) => ({
  path: file.path,
  relPath: file.relPath,
  byteSize: file.byteSize,
  sha256: file.sha256,
  referencedBy: file.referencedBy,
}));
const mirrorCoveragePct = Number(
  ((deliverables.length / Math.max(1, lifetimeReports.submitted)) * 100).toFixed(2)
);

// ---------------------------------------------------------------------------
// 6. Regression guard — every metric must be non-regressing.
// ---------------------------------------------------------------------------
const metrics = {
  taskSuccessRatePct: {
    baseline: taskPrior.rawSuccessRatePct,
    current: taskCurrent.rawSuccessRatePct,
    target: 80,
    direction: "higher_is_better",
    sampleSize: taskCurrent.total,
    basis: "raw completed/(completed+failed), no exclusions applied",
  },
  controlPlaneFailureCount: {
    baseline: taskPrior.controlPlaneFailed,
    current: taskCurrent.controlPlaneFailed,
    target: 5,
    direction: "lower_is_better",
    sampleSize: Math.max(1, taskCurrent.total),
    basis: "explicit error-string predicate, every matched class listed in failureBreakdown",
  },
  workReportSubmissionRatePct: {
    baseline: reportPrior.submissionRatePct,
    current: reportCurrent.submissionRatePct,
    target: 85,
    direction: "higher_is_better",
    sampleSize: reportCurrent.due,
    basis: "(submitted+late)/(submitted+late+missed+pending)",
  },
};

const regressionGuard = {
  producer: "axdocs-regression-guard",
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
// 7. The submitted artifact: a machine-generated team-scope evidence document.
// ---------------------------------------------------------------------------
const artifact = {
  documentKind: "nova-ax-team-scope-verification-evidence",
  status: "final",
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  teamName: teamRow?.name || null,
  teamLead: teamRow?.lead || null,
  teamActive: Number(teamRow?.is_active || 0) === 1,
  producer: "nova-ax-axdocs-evidence-collector",
  observedAt,
  evidenceSources: [
    "read-only SQL against /Users/nova-ai/project/nco/db/nco.db",
    "SHA-256 of on-disk report deliverables under /Users/nova-ai/project/nco/REPORTS",
    "observed exit codes of two executed test processes",
  ],
  excludedSources: ["self-reported score", "work journal narrative", "LLM completion claim"],
  taskOutcomes: { current: taskCurrent, prior: taskPrior, failureBreakdown144h: failureBreakdown },
  workReports: { current: reportCurrent, prior: reportPrior, lifetime: lifetimeReports },
  metrics,
  conformance: {
    runner: conformanceReport.runner,
    checks: conformanceReport.checks,
    totals: conformanceReport.totals,
    findings: conformanceReport.findings,
    legacyExceptions: conformanceReport.legacyExceptions,
    passed: conformanceReport.passed,
    exitCode: conformance.exitCode,
  },
  falsifiabilityControl: {
    runner: controlReport.runner,
    cases: controlReport.cases.map((entry) => ({ name: entry.name, expect: entry.expect, detected: entry.detected })),
    nonVacuous: controlReport.nonVacuous,
    exitCode: negativeControl.exitCode,
  },
  deliverables,
  deliverableMirrorCoveragePct: mirrorCoveragePct,
  residualFindings: [
    `${lifetimeReports.missed} lifetime work-report slots recorded as missed`,
    `on-disk mirrors exist for ${deliverables.length} of ${lifetimeReports.submitted} submitted reports (${mirrorCoveragePct}%)`,
    ...conformanceReport.legacyExceptions,
  ],
  regressionGuard: { passed: regressionGuard.passed, sha256: guardSha },
};

const artifactPath = join(HERE, "team-scope-evidence.json");
writeFileSync(artifactPath, JSON.stringify(artifact, null, 2));
const artifactSha = sha256(readFileSync(artifactPath));

const index = {
  producer: "nova-ax-axdocs-evidence-collector",
  observedAt,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  artifact: { path: artifactPath, sha256: artifactSha, byteSize: Buffer.byteLength(JSON.stringify(artifact, null, 2), "utf8") },
  metrics,
  testRuns: [conformance, negativeControl],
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
  conformanceExit: conformance.exitCode,
  negativeControlExit: negativeControl.exitCode,
  metrics,
  deliverableCount: deliverables.length,
}, null, 2));
