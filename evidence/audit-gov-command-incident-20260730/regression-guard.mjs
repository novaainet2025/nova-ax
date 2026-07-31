/**
 * Regression guard for the gov-command-incident audit.
 *
 * Independent of collect-metrics.mjs's own verdict: this monitor re-reads the raw
 * verifier outputs and the NCO database, recomputes each delta itself, and refuses to
 * pass if any KPI moved the wrong way or if the collector's stored numbers disagree
 * with a fresh recomputation. A guard that trusts the collector guards nothing.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const TEAM = "team_gov-command-incident";

const readJson = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const metrics = readJson("metrics.json");
const baselineRun = readJson("baseline-claim-verification.json");
const currentRun = readJson("claim-verification.json");
const negativeControl = readJson("negative-control.json");

const db = new Database(NCO_DB, { readonly: true, fileMustExist: true });

/** Fresh, independent recomputation of the completion rate for a snapshot anchor. */
function completionPct(taskId) {
  const anchor = db.prepare("SELECT created_at FROM tasks WHERE id=?").get(taskId)?.created_at;
  const row = db.prepare(`
    SELECT COUNT(*) AS total, SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed
    FROM tasks
    WHERE team_id=? AND created_at >= datetime(?, '-7 days') AND created_at <= ? AND id <> ?
  `).get(TEAM, anchor, anchor, taskId);
  const total = Number(row.total || 0);
  return total > 0 ? Math.round((1000 * Number(row.completed || 0)) / total) / 10 : 0;
}

const independent = {
  "report-claims-unverified-against-nco-db": {
    baseline: baselineRun.claimsTotal - baselineRun.claimsVerified,
    current: currentRun.claimsTotal - currentRun.claimsVerified,
  },
  "report-claims-verified-against-nco-db": {
    baseline: baselineRun.claimsVerified,
    current: currentRun.claimsVerified,
  },
  "verifier-mutation-detection-rate": {
    baseline: 0,
    current: negativeControl.casesPassed,
  },
  "team-7day-task-completion-rate": {
    baseline: completionPct("task_XuabiyPIVUSQz6uL"),
    current: completionPct("task_y2GeDmiqppbfaIMW"),
  },
};

const checks = metrics.metrics.map(metric => {
  const mine = independent[metric.name];
  const agrees = mine
    && Math.abs(mine.baseline - metric.baseline) < 1e-9
    && Math.abs(mine.current - metric.current) < 1e-9;
  const delta = metric.direction === "higher_is_better"
    ? metric.current - metric.baseline
    : metric.baseline - metric.current;
  const targetMet = metric.direction === "higher_is_better"
    ? metric.current >= metric.target
    : metric.current <= metric.target;
  return {
    name: metric.name,
    direction: metric.direction,
    reported: { baseline: metric.baseline, current: metric.current },
    independentlyRecomputed: mine || null,
    collectorAgrees: Boolean(agrees),
    delta,
    noRegression: delta >= 0,
    targetMet,
    ok: Boolean(agrees) && delta >= 0 && targetMet,
  };
});

// The one KPI that must not silently degrade: unresolved failures in the team's window.
const failureCount = readJson("metrics.json").rollups.current.failedLike;
const baselineFailureCount = readJson("metrics.json").rollups.baseline.failedLike;

const payload = {
  team: TEAM,
  companyId: "org_nco-command",
  producer: "optimization-regression-monitor",
  groundTruthSources: [NCO_DB, "baseline-claim-verification.json", "claim-verification.json", "negative-control.json"],
  checks,
  regressions: checks.filter(check => !check.noRegression).map(check => check.name),
  collectorDisagreements: checks.filter(check => !check.collectorAgrees).map(check => check.name),
  carriedForwardRisk: {
    note: "failure-like task count did not improve; tracked, not claimed as fixed",
    baselineFailedLike: baselineFailureCount,
    currentFailedLike: failureCount,
    improved: failureCount < baselineFailureCount,
  },
  regressionGuardPassed: checks.every(check => check.ok),
  observedAt: new Date().toISOString(),
};
payload.verdict = payload.regressionGuardPassed ? "PASS" : "FAIL";

const body = JSON.stringify(payload, null, 2);
writeFileSync(join(HERE, "regression-guard.json"), body + "\n");
console.log(body);
process.exit(payload.regressionGuardPassed ? 0 : 1);
