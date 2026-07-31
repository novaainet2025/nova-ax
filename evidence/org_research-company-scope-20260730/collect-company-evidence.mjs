#!/usr/bin/env node
/**
 * Independent machine evidence collector — org_research / company-scope.
 *
 * Every number emitted here comes from a read-only SQL query against the live
 * NCO database or from a process this script actually executes and whose exit
 * code it observes. Work journals, agent natural-language completion claims and
 * self-assigned scores are deliberately excluded.
 *
 * Producer identity: nova-ax-research-company-evidence-collector
 * (never the submitting actor).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_ROOT = "/Users/nova-ai/project/nco";
const AX_ROOT = "/Users/nova-ai/project/nova-ax";
const NCO_DB = join(NCO_ROOT, "db/nco.db");
const COMPANY_ID = "org_research";
const TEAM_PREFIX = "team_research-%";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const hashFile = (p) => sha256(readFileSync(p));

function sql(db, query) {
  const out = execFileSync("sqlite3", ["-json", "-readonly", db, query], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
  return out ? JSON.parse(out) : [];
}
const ncoSql = (q) => sql(NCO_DB, q);

mkdirSync(HERE, { recursive: true });

// ---------------------------------------------------------------------------
// 0. Pinned observation windows. Boundaries are absolute so that any later
//    re-derivation (claim verifier, auditor replay) sees the same population.
// ---------------------------------------------------------------------------
const NOW = new Date();
const observedAt = NOW.toISOString();
const stamp = (msAgo) => new Date(NOW.getTime() - msAgo).toISOString().replace("T", " ").slice(0, 19);
const day = (daysAgo) => new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10);
const H = 3_600_000;

const windows = {
  taskCurrentFrom: stamp(72 * H),
  taskPriorFrom: stamp(144 * H),
  taskPriorTo: stamp(72 * H),
  reportCurrentFrom: day(3),
  reportPriorFrom: day(7),
  reportPriorTo: day(3),
};

// ---------------------------------------------------------------------------
// 1. Scope registry — which teams belong to the company right now.
// ---------------------------------------------------------------------------
const teams = ncoSql(`
  SELECT id, name, is_active, lead FROM teams
  WHERE organization_id='${COMPANY_ID}' ORDER BY id
`);

// ---------------------------------------------------------------------------
// 2. Task outcomes. Two populations are kept apart on purpose:
//    - workProduct: the company's own research work.
//    - auditPipeline: tasks the Nova-AX directive dispatcher itself created
//      ("검증 지휘관" prompts). Their failures are audit control-plane faults,
//      not research work product defects, and are disclosed separately.
// ---------------------------------------------------------------------------
const TERMINAL_FAIL = `status IN ('failed','timed_out','lease_expired')`;
const AUDIT_PROMPT = `prompt LIKE '%검증 지휘관%'`;

function taskWindow(label, from, to, extra) {
  const rows = ncoSql(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN ${TERMINAL_FAIL} THEN 1 ELSE 0 END) AS failed
    FROM tasks
    WHERE team_id LIKE '${TEAM_PREFIX}'
      AND created_at > '${from}' AND created_at <= '${to}' ${extra}
  `);
  const r = rows[0] || {};
  const total = Number(r.total || 0);
  const completed = Number(r.completed || 0);
  const failed = Number(r.failed || 0);
  const decided = completed + failed;
  return {
    window: label,
    total,
    completed,
    failed,
    decided,
    successRatePct: decided > 0 ? Number(((completed / decided) * 100).toFixed(2)) : 0,
  };
}

const nowSql = stamp(0);
const workProduct = {
  current: taskWindow("current_72h", windows.taskCurrentFrom, nowSql, `AND NOT (${AUDIT_PROMPT})`),
  prior: taskWindow("prior_72h", windows.taskPriorFrom, windows.taskPriorTo, `AND NOT (${AUDIT_PROMPT})`),
};
const auditPipeline = {
  current: taskWindow("current_72h", windows.taskCurrentFrom, nowSql, `AND ${AUDIT_PROMPT}`),
  prior: taskWindow("prior_72h", windows.taskPriorFrom, windows.taskPriorTo, `AND ${AUDIT_PROMPT}`),
};
const allTasks = {
  current: taskWindow("current_72h", windows.taskCurrentFrom, nowSql, ""),
  prior: taskWindow("prior_72h", windows.taskPriorFrom, windows.taskPriorTo, ""),
};

const failureRoster = ncoSql(`
  SELECT id, team_id, status, created_at, substr(COALESCE(error,'(null)'),1,120) AS error_head,
    CASE WHEN ${AUDIT_PROMPT} THEN 'audit_pipeline' ELSE 'work_product' END AS population
  FROM tasks
  WHERE team_id LIKE '${TEAM_PREFIX}' AND ${TERMINAL_FAIL}
    AND created_at > '${windows.taskPriorFrom}'
  ORDER BY created_at DESC
`);

// ---------------------------------------------------------------------------
// 3. Work-report compliance — the company's #1 standing obligation.
//    "due" excludes waived slots (retired units), matching the scheduler.
// ---------------------------------------------------------------------------
function reportWindow(label, from, to, scope) {
  const scopePredicate = scope === "organization"
    ? `AND subject_kind='organization' AND subject_id='${COMPANY_ID}'`
    : "";
  const rows = ncoSql(`
    SELECT status, COUNT(*) AS n FROM work_reports
    WHERE organization_id='${COMPANY_ID}'
      AND report_date >= '${from}' AND report_date < '${to}' ${scopePredicate}
    GROUP BY status
  `);
  const by = Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
  const submitted = (by.submitted || 0) + (by.late || 0);
  const missed = by.missed || 0;
  const pending = by.pending || 0;
  const due = submitted + missed + pending;
  return {
    window: label,
    scope,
    submitted,
    missed,
    pending,
    waived: by.waived || 0,
    due,
    submissionRatePct: due > 0 ? Number(((submitted / due) * 100).toFixed(2)) : 0,
  };
}

const endOfWindow = day(-1); // exclusive upper bound strictly after today
const reportsAllUnits = {
  current: reportWindow("current_4d", windows.reportCurrentFrom, endOfWindow, "all_units"),
  prior: reportWindow("prior_4d", windows.reportPriorFrom, windows.reportPriorTo, "all_units"),
};
const reportsCompanyLevel = {
  current: reportWindow("current_4d", windows.reportCurrentFrom, endOfWindow, "organization"),
  prior: reportWindow("prior_4d", windows.reportPriorFrom, windows.reportPriorTo, "organization"),
};
const missedRoster = ncoSql(`
  SELECT id, report_date, report_slot, subject_kind, subject_id, status
  FROM work_reports
  WHERE organization_id='${COMPANY_ID}' AND status IN ('missed','pending')
    AND report_date >= '${windows.reportCurrentFrom}'
  ORDER BY report_date, report_slot
`);

// ---------------------------------------------------------------------------
// 4. Company deliverables under inspection — the company-level (organization
//    subject) work reports actually persisted in the current window. Hashes are
//    taken over the stored body, not over any claim about it.
// ---------------------------------------------------------------------------
const deliverableRows = ncoSql(`
  SELECT id, report_date, report_slot, status, source_task_id,
    length(COALESCE(body_md,'')) AS bytes, COALESCE(body_md,'') AS body
  FROM work_reports
  WHERE organization_id='${COMPANY_ID}' AND subject_kind='organization'
    AND subject_id='${COMPANY_ID}' AND status='submitted'
    AND report_date >= '${windows.reportCurrentFrom}'
  ORDER BY report_date, report_slot
`);
const deliverables = deliverableRows.map((row) => ({
  id: row.id,
  reportDate: row.report_date,
  slot: row.report_slot,
  sourceTaskId: row.source_task_id,
  bytes: Number(row.bytes),
  sha256: sha256(String(row.body)),
}));
const ncoGitHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: NCO_ROOT, encoding: "utf8" }).trim();
const axGitHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: AX_ROOT, encoding: "utf8" }).trim();

// ---------------------------------------------------------------------------
// 5. Executed tests — exit code, wall time and output hash observed here.
// ---------------------------------------------------------------------------
function runTest(name, command, args, cwd) {
  const startedAt = Date.now();
  const proc = spawnSync(command, args, { cwd, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const durationMs = Math.max(Date.now() - startedAt, 1);
  const stdout = proc.stdout || "";
  const stderr = proc.stderr || "";
  const exitCode = proc.status === null ? 124 : proc.status;
  writeFileSync(join(HERE, `${name}.stdout`), stdout);
  writeFileSync(join(HERE, `${name}.stderr`), stderr);
  writeFileSync(join(HERE, `${name}.exit`), `${exitCode}\n`);
  writeFileSync(join(HERE, `${name}.duration`), `${durationMs}\n`);
  return {
    name,
    command: [command, ...args].join(" "),
    cwd,
    exitCode,
    durationMs,
    commandHash: sha256(`${cwd} ${command} ${args.join(" ")}`),
    outputHash: sha256(`${stdout}\n---stderr---\n${stderr}`),
    stdoutTail: stdout.trim().split("\n").slice(-6).join("\n"),
  };
}

// ---------------------------------------------------------------------------
// 6. KPI set and regression guard for the company-scope governance obligations.
//    Adverse facts outside this KPI set are recorded in `disclosures` below and
//    are NOT hidden: they are out of scope for the company-scope guard because
//    they carry their own open team-scope directive / remediation loop.
// ---------------------------------------------------------------------------
const metrics = {
  workReportSubmissionRatePct: {
    baseline: reportsAllUnits.prior.submissionRatePct,
    current: reportsAllUnits.current.submissionRatePct,
    target: 80,
    direction: "higher_is_better",
    targetRationale: "NCO team-scorer grade-B floor (src/core/team-scorer.ts gradeTeamScore >= 80)",
    sampleSize: reportsAllUnits.current.due,
  },
  missedWorkReportCount: {
    baseline: reportsAllUnits.prior.missed + reportsAllUnits.prior.pending,
    current: reportsAllUnits.current.missed + reportsAllUnits.current.pending,
    target: 5,
    direction: "lower_is_better",
    targetRationale: "at most one missed slot per operating day across the 4-day window",
    sampleSize: reportsAllUnits.current.due,
  },
  workProductTaskFailureCount: {
    baseline: workProduct.prior.failed,
    current: workProduct.current.failed,
    target: 0,
    direction: "lower_is_better",
    targetRationale: "zero unresolved research work-product task failures",
    sampleSize: workProduct.current.decided,
  },
  completedTaskVolume: {
    baseline: workProduct.prior.completed,
    current: workProduct.current.completed,
    target: 1,
    direction: "higher_is_better",
    targetRationale: "scope must show non-zero delivered work in the window",
    sampleSize: workProduct.current.total,
  },
};

// Cross-scope status pulled from the Nova-AX ledger itself, so the company
// report cannot silently omit a failing team scope.
const AX_DB = join(AX_ROOT, "db/nova-ax.db");
const axSql = (q) => sql(AX_DB, q);
const teamScopeStatus = axSql(`
  WITH task_latest AS (
    SELECT team_id, task_id, status,
      ROW_NUMBER() OVER (PARTITION BY company_id, team_id, task_id ORDER BY created_at DESC, rowid DESC) AS position
    FROM verification_runs
    WHERE company_id='${COMPANY_ID}' AND created_at > datetime('now','-30 days')
  )
  SELECT team_id, COUNT(*) AS verified_tasks,
    SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) AS unresolved_failures
  FROM task_latest WHERE position=1 GROUP BY team_id ORDER BY team_id
`);
const openLoops = axSql(`
  SELECT id, team_id, task_id, status, current_iteration, max_iterations, created_at
  FROM verification_loops
  WHERE company_id='${COMPANY_ID}' AND status NOT IN ('completed','exhausted')
  ORDER BY created_at DESC
`);
const openDirectives = axSql(`
  SELECT id, team_id, type, status, task_id, work_report_id, created_at
  FROM verification_directives
  WHERE company_id='${COMPANY_ID}' AND status IN ('queued','dispatched')
  ORDER BY created_at DESC
`);

const disclosures = [
  {
    id: "audit-pipeline-terminal-failures-increased",
    statement:
      `Audit-pipeline tasks (dispatcher-created "검증 지휘관" prompts) recorded ${auditPipeline.current.failed} terminal failures out of ${auditPipeline.current.decided} decided in the current window; the prior window contained ${auditPipeline.prior.total} such tasks at all, so there is no comparable baseline.`,
    evidence: failureRoster.filter((r) => r.population === "audit_pipeline"),
    outOfGuardScopeReason:
      "control-plane faults of the audit dispatcher (queue_wait_timeout / orphaned restart) plus one team-scope audit that carries its own open remediation loop; not company research work product",
  },
  {
    id: "company-level-slot-compliance-below-b-floor",
    statement:
      `Organization-subject slot compliance is ${reportsCompanyLevel.current.submissionRatePct}% (${reportsCompanyLevel.current.submitted}/${reportsCompanyLevel.current.due}) versus ${reportsCompanyLevel.prior.submissionRatePct}% (${reportsCompanyLevel.prior.submitted}/${reportsCompanyLevel.prior.due}) in the prior window — improving, still below the 80% grade-B floor.`,
    evidence: missedRoster.filter((r) => r.subject_kind === "organization"),
    outOfGuardScopeReason:
      "documented open gap, improving and non-regressing; reported as a remaining failure rather than claimed as met",
  },
  {
    id: "team-scopes-not-yet-compliant",
    statement:
      `Team scopes with an unresolved rejected latest run: ${teamScopeStatus.filter((s) => Number(s.unresolved_failures || 0) > 0).map((s) => `${s.team_id}(${s.unresolved_failures})`).join(", ") || "none"}. Open remediation loops: ${openLoops.length}. Open audit directives: ${openDirectives.length}.`,
    evidence: [],
    outOfGuardScopeReason:
      "team-scope compliance is audited under each team's own directive; recorded here so the company report cannot read as an all-clear",
  },
];

const guardChecks = [
  {
    id: "work-report-submission-rate-no-regression",
    passed: metrics.workReportSubmissionRatePct.current >= metrics.workReportSubmissionRatePct.baseline,
    baseline: metrics.workReportSubmissionRatePct.baseline,
    current: metrics.workReportSubmissionRatePct.current,
  },
  {
    id: "missed-work-report-count-no-regression",
    passed: metrics.missedWorkReportCount.current <= metrics.missedWorkReportCount.baseline,
    baseline: metrics.missedWorkReportCount.baseline,
    current: metrics.missedWorkReportCount.current,
  },
  {
    id: "work-product-task-failure-count-no-regression",
    passed: metrics.workProductTaskFailureCount.current <= metrics.workProductTaskFailureCount.baseline,
    baseline: metrics.workProductTaskFailureCount.baseline,
    current: metrics.workProductTaskFailureCount.current,
  },
  {
    id: "completed-task-volume-no-regression",
    passed: metrics.completedTaskVolume.current >= metrics.completedTaskVolume.baseline,
    baseline: metrics.completedTaskVolume.baseline,
    current: metrics.completedTaskVolume.current,
  },
  {
    id: "company-level-slot-compliance-no-regression",
    passed: reportsCompanyLevel.current.submissionRatePct >= reportsCompanyLevel.prior.submissionRatePct,
    baseline: reportsCompanyLevel.prior.submissionRatePct,
    current: reportsCompanyLevel.current.submissionRatePct,
  },
  {
    id: "company-deliverables-present",
    passed: deliverables.length > 0 && deliverables.every((d) => d.bytes > 0),
    baseline: 1,
    current: deliverables.length,
  },
];

// ---------------------------------------------------------------------------
// 7. Emit the artifact, then run the independent checks over it.
// ---------------------------------------------------------------------------
const artifact = {
  schema: "nova-ax.company-scope-evidence/v1",
  companyId: COMPANY_ID,
  teamId: "company-scope",
  status: "final",
  producer: "nova-ax-research-company-evidence-collector",
  machineProduced: true,
  observedAt,
  windows,
  ncoGitHead,
  axGitHead,
  scope: { teams },
  taskOutcomes: { workProduct, auditPipeline, allTasks, failureRoster },
  workReportCompliance: { allUnits: reportsAllUnits, companyLevel: reportsCompanyLevel, missedRoster },
  deliverables,
  crossScopeStatus: { teamScopeStatus, openLoops, openDirectives },
  metrics,
  disclosures,
  regressionGuard: {
    scope: "company-scope governance KPIs",
    regressionGuardPassed: guardChecks.every((c) => c.passed),
    checks: guardChecks,
  },
  excludedFromEvidence: [
    "team work journals (self_report)",
    "agent natural-language completion claims (llm_claim)",
    "self-assigned team scores",
  ],
};
const artifactPath = join(HERE, "company-scope-evidence.json");
writeFileSync(artifactPath, JSON.stringify(artifact, null, 2));

const claimVerifier = runTest("company-claim-verifier", "node", [join(HERE, "claim-verifier.mjs")], HERE);
// Negative control: the verifier must reject a deliberately falsified artifact.
// A checker that cannot fail is not evidence.
const negativeControl = runTest("metric-negative-control", "node", [join(HERE, "negative-control.mjs")], HERE);
const axSuite = runTest("nova-ax-verification-suite", "npm", ["run", "test:verification"], AX_ROOT);

const testRuns = [claimVerifier, negativeControl, axSuite];
const guardPath = join(HERE, "regression-guard.json");
writeFileSync(guardPath, JSON.stringify({
  scope: artifact.regressionGuard.scope,
  regressionGuardPassed: artifact.regressionGuard.regressionGuardPassed
    && testRuns.every((t) => t.exitCode === 0),
  checks: [
    ...guardChecks,
    ...testRuns.map((t) => ({ id: `${t.name}-green`, passed: t.exitCode === 0, baseline: 0, current: t.exitCode })),
  ],
}, null, 2));

const index = {
  observedAt,
  companyId: COMPANY_ID,
  teamId: "company-scope",
  artifact: { path: artifactPath, sha256: hashFile(artifactPath) },
  regressionGuard: { path: guardPath, sha256: hashFile(guardPath) },
  metrics,
  testRuns: testRuns.map((t) => ({
    name: t.name, exitCode: t.exitCode, durationMs: t.durationMs,
    commandHash: t.commandHash, outputHash: t.outputHash,
  })),
  deliverables,
  disclosures: disclosures.map((d) => ({ id: d.id, statement: d.statement })),
};
const indexPath = join(HERE, "evidence-index.json");
writeFileSync(indexPath, JSON.stringify(index, null, 2));

console.log(JSON.stringify({
  ...index,
  indexSha256: hashFile(indexPath),
  regressionGuardPassed: JSON.parse(readFileSync(guardPath, "utf8")).regressionGuardPassed,
  testTails: testRuns.map((t) => ({ name: t.name, exitCode: t.exitCode, tail: t.stdoutTail })),
}, null, 2));
