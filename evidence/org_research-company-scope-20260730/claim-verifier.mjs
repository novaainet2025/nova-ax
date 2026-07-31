#!/usr/bin/env node
/**
 * Independent claim verifier — re-derives every quantitative claim in the
 * company-scope evidence artifact straight from the NCO database, using
 * differently-formulated queries (GROUP BY + JS reduction instead of the
 * collector's SUM(CASE ...) aggregation) so a shared query bug cannot make
 * both sides agree.
 *
 * Exit 0 = every claim reproduced exactly. Exit 1 = at least one mismatch.
 * Usage: node claim-verifier.mjs [artifact.json]
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const artifactPath = resolve(process.argv[2] || join(HERE, "company-scope-evidence.json"));
const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

function sql(query) {
  const out = execFileSync("sqlite3", ["-json", "-readonly", NCO_DB, query], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
  return out ? JSON.parse(out) : [];
}

const W = artifact.windows;
const COMPANY = artifact.companyId;
const TEAM_PREFIX = "team_research-%";
const FAIL_STATES = new Set(["failed", "timed_out", "lease_expired"]);
const AUDIT_PROMPT = `prompt LIKE '%검증 지휘관%'`;

const mismatches = [];
const checked = [];
function expect(label, actual, claimed) {
  const ok = Number(actual) === Number(claimed);
  checked.push({ label, claimed: Number(claimed), recomputed: Number(actual), ok });
  if (!ok) mismatches.push({ label, claimed: Number(claimed), recomputed: Number(actual) });
}

// --- tasks ------------------------------------------------------------------
function taskStats(from, to, population) {
  const predicate = population === "work_product"
    ? `AND NOT (${AUDIT_PROMPT})`
    : population === "audit_pipeline"
      ? `AND ${AUDIT_PROMPT}`
      : "";
  const rows = sql(`
    SELECT status, COUNT(*) AS n FROM tasks
    WHERE team_id LIKE '${TEAM_PREFIX}'
      AND created_at > '${from}' AND created_at <= '${to}' ${predicate}
    GROUP BY status
  `);
  let total = 0, completed = 0, failed = 0;
  for (const row of rows) {
    const n = Number(row.n);
    total += n;
    if (row.status === "completed") completed += n;
    if (FAIL_STATES.has(row.status)) failed += n;
  }
  const decided = completed + failed;
  return {
    total, completed, failed, decided,
    successRatePct: decided > 0 ? Number(((completed / decided) * 100).toFixed(2)) : 0,
  };
}

// The collector's "current" upper bound is its own observation instant. Using
// the artifact timestamp keeps the population identical across replays.
const nowBound = artifact.observedAt.replace("T", " ").slice(0, 19);
for (const [population, claim] of [
  ["work_product", artifact.taskOutcomes.workProduct],
  ["audit_pipeline", artifact.taskOutcomes.auditPipeline],
  ["all", artifact.taskOutcomes.allTasks],
]) {
  const cur = taskStats(W.taskCurrentFrom, nowBound, population);
  const prior = taskStats(W.taskPriorFrom, W.taskPriorTo, population);
  for (const key of ["total", "completed", "failed", "decided", "successRatePct"]) {
    expect(`tasks.${population}.current.${key}`, cur[key], claim.current[key]);
    expect(`tasks.${population}.prior.${key}`, prior[key], claim.prior[key]);
  }
}

// --- work reports -----------------------------------------------------------
function reportStats(from, to, scope) {
  const scopePredicate = scope === "organization"
    ? `AND subject_kind='organization' AND subject_id='${COMPANY}'`
    : "";
  const rows = sql(`
    SELECT status, COUNT(*) AS n FROM work_reports
    WHERE organization_id='${COMPANY}'
      AND report_date >= '${from}' AND report_date < '${to}' ${scopePredicate}
    GROUP BY status
  `);
  const by = {};
  for (const row of rows) by[row.status] = Number(row.n);
  const submitted = (by.submitted || 0) + (by.late || 0);
  const missed = by.missed || 0;
  const pending = by.pending || 0;
  const due = submitted + missed + pending;
  return {
    submitted, missed, pending, waived: by.waived || 0, due,
    submissionRatePct: due > 0 ? Number(((submitted / due) * 100).toFixed(2)) : 0,
  };
}

const upperBound = new Date(Date.parse(artifact.observedAt) + 86_400_000).toISOString().slice(0, 10);
for (const [scope, claim] of [
  ["all_units", artifact.workReportCompliance.allUnits],
  ["organization", artifact.workReportCompliance.companyLevel],
]) {
  const cur = reportStats(W.reportCurrentFrom, upperBound, scope);
  const prior = reportStats(W.reportPriorFrom, W.reportPriorTo, scope);
  for (const key of ["submitted", "missed", "pending", "waived", "due", "submissionRatePct"]) {
    expect(`reports.${scope}.current.${key}`, cur[key], claim.current[key]);
    expect(`reports.${scope}.prior.${key}`, prior[key], claim.prior[key]);
  }
}

// --- deliverables: re-hash the stored report bodies --------------------------
for (const item of artifact.deliverables) {
  const rows = sql(`
    SELECT COALESCE(body_md,'') AS body, length(COALESCE(body_md,'')) AS bytes, status
    FROM work_reports WHERE id='${item.id}'
  `);
  if (rows.length !== 1) {
    mismatches.push({ label: `deliverable.${item.id}.exists`, claimed: 1, recomputed: rows.length });
    continue;
  }
  expect(`deliverable.${item.id}.bytes`, Number(rows[0].bytes), item.bytes);
  const recomputedHash = sha256(String(rows[0].body));
  const ok = recomputedHash === item.sha256;
  checked.push({ label: `deliverable.${item.id}.sha256`, claimed: item.sha256, recomputed: recomputedHash, ok });
  if (!ok) mismatches.push({ label: `deliverable.${item.id}.sha256`, claimed: item.sha256, recomputed: recomputedHash });
}

// --- metrics must equal the windows they are drawn from ----------------------
const m = artifact.metrics;
expect("metric.workReportSubmissionRatePct.current", artifact.workReportCompliance.allUnits.current.submissionRatePct, m.workReportSubmissionRatePct.current);
expect("metric.workReportSubmissionRatePct.baseline", artifact.workReportCompliance.allUnits.prior.submissionRatePct, m.workReportSubmissionRatePct.baseline);
expect("metric.missedWorkReportCount.current", artifact.workReportCompliance.allUnits.current.missed + artifact.workReportCompliance.allUnits.current.pending, m.missedWorkReportCount.current);
expect("metric.missedWorkReportCount.baseline", artifact.workReportCompliance.allUnits.prior.missed + artifact.workReportCompliance.allUnits.prior.pending, m.missedWorkReportCount.baseline);
expect("metric.workProductTaskFailureCount.current", artifact.taskOutcomes.workProduct.current.failed, m.workProductTaskFailureCount.current);
expect("metric.workProductTaskFailureCount.baseline", artifact.taskOutcomes.workProduct.prior.failed, m.workProductTaskFailureCount.baseline);
expect("metric.completedTaskVolume.current", artifact.taskOutcomes.workProduct.current.completed, m.completedTaskVolume.current);
expect("metric.completedTaskVolume.baseline", artifact.taskOutcomes.workProduct.prior.completed, m.completedTaskVolume.baseline);

// --- targets and regression guard recomputed from the metrics ---------------
for (const [name, metric] of Object.entries(m)) {
  const met = metric.direction === "higher_is_better"
    ? metric.current >= metric.target
    : metric.current <= metric.target;
  checked.push({ label: `metric.${name}.targetMet`, claimed: true, recomputed: met, ok: met });
  if (!met) mismatches.push({ label: `metric.${name}.targetMet`, claimed: true, recomputed: met });
  const delta = metric.direction === "higher_is_better"
    ? metric.current - metric.baseline
    : metric.baseline - metric.current;
  if (delta < 0) mismatches.push({ label: `metric.${name}.regression`, claimed: 0, recomputed: delta });
}

for (const check of artifact.regressionGuard.checks) {
  const recomputed = check.id.endsWith("no-regression")
    ? (check.id.includes("count") ? check.current <= check.baseline : check.current >= check.baseline)
    : check.passed;
  if (recomputed !== check.passed) {
    mismatches.push({ label: `guard.${check.id}`, claimed: check.passed, recomputed });
  }
}

// --- disclosures must be backed by rows that actually exist ------------------
for (const disclosure of artifact.disclosures || []) {
  for (const row of disclosure.evidence || []) {
    const table = row.report_date ? "work_reports" : "tasks";
    const rows = sql(`SELECT COUNT(*) AS n FROM ${table} WHERE id='${row.id}'`);
    if (Number(rows[0]?.n || 0) !== 1) {
      mismatches.push({ label: `disclosure.${disclosure.id}.${row.id}`, claimed: 1, recomputed: Number(rows[0]?.n || 0) });
    }
  }
}

const report = {
  artifactPath,
  artifactSha256: sha256(readFileSync(artifactPath)),
  checksRun: checked.length,
  mismatchCount: mismatches.length,
  mismatches,
  verdict: mismatches.length === 0 ? "CLAIMS_REPRODUCED" : "CLAIMS_REJECTED",
};
console.log(JSON.stringify(report, null, 2));
process.exit(mismatches.length === 0 ? 0 : 1);
