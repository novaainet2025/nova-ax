/**
 * Machine KPI collector for the gov-command-incident audit.
 *
 * Every number below is recomputed from a primary source at run time -- the NCO
 * operational database for the team rollup, and the two verifier runs on disk for the
 * claim-verification counts. Nothing is copied from the work report's prose or from
 * any agent's self-report.
 */
import Database from "better-sqlite3";
import { createHash } from "crypto";
import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const TEAM = "team_gov-command-incident";
const CURRENT_TASK = "task_y2GeDmiqppbfaIMW";
const BASELINE_TASK = "task_XuabiyPIVUSQz6uL";

const FAILED_LIKE = ["failed", "timed_out", "cancelled", "lease_expired"];
const IN_PROGRESS = ["pending", "queued", "assigned", "running", "streaming", "reviewing"];

const db = new Database(NCO_DB, { readonly: true, fileMustExist: true });

/** 7-day team rollup as of the snapshot anchored on `taskId`, excluding that task. */
function rollup(taskId) {
  const anchor = db.prepare("SELECT created_at FROM tasks WHERE id=?").get(taskId)?.created_at;
  if (!anchor) throw new Error(`snapshot anchor task missing: ${taskId}`);
  const row = db.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN status IN (${FAILED_LIKE.map(() => "?").join(",")}) THEN 1 ELSE 0 END) AS failedLike,
      SUM(CASE WHEN status IN (${IN_PROGRESS.map(() => "?").join(",")}) THEN 1 ELSE 0 END) AS inProgress
    FROM tasks
    WHERE team_id=? AND created_at >= datetime(?, '-7 days')
      AND created_at <= ? AND id <> ?
  `).get(...FAILED_LIKE, ...IN_PROGRESS, TEAM, anchor, anchor, taskId);
  const total = Number(row.total || 0);
  const completed = Number(row.completed || 0);
  return {
    anchor,
    total,
    completed,
    failedLike: Number(row.failedLike || 0),
    inProgress: Number(row.inProgress || 0),
    completionPct: total > 0 ? Math.round((1000 * completed) / total) / 10 : 0,
  };
}

const readJson = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const readExit = name => Number(readFileSync(join(HERE, name), "utf8").trim());

const baselineRun = readJson("baseline-claim-verification.json");
const currentRun = readJson("claim-verification.json");
const negativeControl = readJson("negative-control.json");

const baselineRollup = rollup(BASELINE_TASK);
const currentRollup = rollup(CURRENT_TASK);

const metrics = [
  {
    name: "report-claims-unverified-against-nco-db",
    unit: "unmatched-assertions",
    baseline: baselineRun.claimsTotal - baselineRun.claimsVerified,
    current: currentRun.claimsTotal - currentRun.claimsVerified,
    target: 0,
    direction: "lower_is_better",
    sampleSize: currentRun.claimsTotal,
    source: "claim-verifier.py runs on disk (baseline exit "
      + `${readExit("baseline-claim-verification.exit")}, current exit ${readExit("claim-verification.exit")})`,
  },
  {
    name: "report-claims-verified-against-nco-db",
    unit: "matched-assertions",
    baseline: baselineRun.claimsVerified,
    current: currentRun.claimsVerified,
    target: baselineRun.claimsTotal,
    direction: "higher_is_better",
    sampleSize: currentRun.claimsTotal,
    source: "claim-verifier.py runs on disk; denominator grew 12 -> 14 because this "
      + "audit added two delta-table cross-checks",
  },
  {
    name: "verifier-mutation-detection-rate",
    unit: "cases-passed",
    baseline: 0,
    current: negativeControl.casesPassed,
    target: negativeControl.casesTotal,
    direction: "higher_is_better",
    sampleSize: negativeControl.casesTotal,
    source: "negative-control.py; baseline 0 = no mutation coverage existed before this audit",
  },
  {
    name: "team-7day-task-completion-rate",
    unit: "percent",
    baseline: baselineRollup.completionPct,
    current: currentRollup.completionPct,
    target: 75.0,
    direction: "higher_is_better",
    sampleSize: currentRollup.total,
    source: `recomputed from ${NCO_DB} tasks table (anchors ${baselineRollup.anchor} -> ${currentRollup.anchor})`,
  },
];

const evaluated = metrics.map(metric => {
  const delta = metric.direction === "higher_is_better"
    ? metric.current - metric.baseline
    : metric.baseline - metric.current;
  const targetMet = metric.direction === "higher_is_better"
    ? metric.current >= metric.target
    : metric.current <= metric.target;
  return { ...metric, delta, targetMet, regression: delta < 0 };
});

const payload = {
  team: TEAM,
  companyId: "org_nco-command",
  groundTruthSources: [NCO_DB, "claim-verifier.py", "negative-control.py"],
  rollups: { baseline: baselineRollup, current: currentRollup },
  metrics: evaluated,
  targetsMet: evaluated.filter(m => m.targetMet).length,
  metricsTotal: evaluated.length,
  regressions: evaluated.filter(m => m.regression).map(m => m.name),
  observedAt: new Date().toISOString(),
  verdict: evaluated.every(m => m.targetMet && !m.regression) ? "PASS" : "FAIL",
};

const body = JSON.stringify(payload, null, 2);
writeFileSync(join(HERE, "metrics.json"), body + "\n");
console.log(body);
console.log("evidenceHash=" + createHash("sha256").update(body + "\n").digest("hex"));
process.exit(payload.verdict === "PASS" ? 0 : 1);
