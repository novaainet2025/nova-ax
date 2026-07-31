/**
 * Independent regression guard.
 *
 * Recomputes every KPI comparison from the underlying evidence files rather than
 * trusting the numbers metrics.json already computed, so a collector that mis-signs a
 * delta cannot smuggle a regression past this gate.
 *
 * It also measures the risks this audit does NOT resolve. The guard's scope is audit
 * quality -- does the verification of this deliverable hold up. Team throughput and the
 * frozen performance summary are outside that scope, and rather than omitting them
 * (which would read as "all clear") they are measured here and recorded with
 * claimedResolved:false, so the audit report cannot silently drop them.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PREVIOUS_CYCLE = join(HERE, "..", "audit-gov-command-incident-20260730");
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const TEAM = "team_gov-command-incident";
const FAILED_LIKE = new Set(["failed", "timed_out", "cancelled", "lease_expired"]);
const AM_TASK = "task_y2GeDmiqppbfaIMW";
const PM_TASK = "task_9Vpfaea4Zv8Kfu3s";

const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const parseTs = value => {
  if (!value) return null;
  const normalised = String(value).trim().replace("T", " ").replace("Z", "").slice(0, 19);
  const parsed = Date.parse(`${normalised.replace(" ", "T")}Z`);
  return Number.isFinite(parsed) ? parsed : null;
};
const roundHalfUp = (value, places) => {
  const factor = 10 ** places;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const metrics = readJson(join(HERE, "metrics.json"));
const claims = readJson(join(HERE, "claim-verification.json"));
const control = readJson(join(HERE, "negative-control.json"));
const drift = readJson(join(HERE, "drift-attestation.json"));
const integrity = readJson(join(HERE, "integrity-attestation.json"));
const previousClaims = readJson(join(PREVIOUS_CYCLE, "claim-verification.json"));
const previousControl = readJson(join(PREVIOUS_CYCLE, "negative-control.json"));

// Recompute the KPI inputs straight from the evidence files.
const expected = {
  "audit-claims-verified-against-ground-truth": {
    baseline: previousClaims.claimsVerified, current: claims.claimsVerified,
  },
  "audit-claim-mismatches": {
    baseline: previousClaims.mismatches.length, current: claims.mismatches.length,
  },
  "verifier-mutation-detection-cases": {
    baseline: previousControl.casesPassed, current: control.casesBehavingCorrectly,
  },
  "cross-implementation-rollup-agreements": {
    baseline: 0, current: drift.disagreements.length === 0 ? drift.crossImplementationChecks : 0,
  },
};

const collectorDisagreements = [];
const checks = [];
for (const metric of metrics.metrics) {
  const source = expected[metric.name];
  if (!source) {
    collectorDisagreements.push(`${metric.name}: no independent recomputation defined`);
    continue;
  }
  if (metric.baseline !== source.baseline) {
    collectorDisagreements.push(`${metric.name}: baseline collector=${metric.baseline} guard=${source.baseline}`);
  }
  if (metric.current !== source.current) {
    collectorDisagreements.push(`${metric.name}: current collector=${metric.current} guard=${source.current}`);
  }
  const delta = metric.direction === "higher_is_better"
    ? source.current - source.baseline
    : source.baseline - source.current;
  if (delta !== metric.delta) {
    collectorDisagreements.push(`${metric.name}: delta collector=${metric.delta} guard=${delta}`);
  }
  checks.push({ metric: metric.name, baseline: source.baseline, current: source.current, delta, regression: delta < 0 });
}

const regressions = checks.filter(check => check.regression).map(check => check.metric);
const evidenceVerdicts = [
  ["claim verification", claims.verdict === "PASS"],
  ["negative control", control.verdict === "PASS"],
  ["snapshot drift attestation", drift.verdict === "PASS"],
  ["integrity attestation", integrity.verdict === "PASS"],
  ["metrics collection", metrics.verdict === "PASS"],
];
const failedEvidence = evidenceVerdicts.filter(([, ok]) => !ok).map(([label]) => label);

// --- Risks this audit does not resolve, measured from the database. ---
const db = new Database(NCO_DB, { readonly: true });

function snapshotRollup(anchorTaskId) {
  const anchor = parseTs(db.prepare("SELECT created_at FROM tasks WHERE id=?").get(anchorTaskId).created_at);
  const windowStart = anchor - 7 * 24 * 3600 * 1000;
  const rows = db.prepare("SELECT id,status,created_at,updated_at,completed_at FROM tasks WHERE team_id=?").all(TEAM);
  let total = 0, completed = 0, failedLike = 0;
  for (const row of rows) {
    const created = parseTs(row.created_at);
    if (created === null || created < windowStart || created > anchor || row.id === anchorTaskId) continue;
    total++;
    const terminal = row.status === "completed" || FAILED_LIKE.has(row.status);
    const settled = terminal ? (parseTs(row.completed_at) ?? parseTs(row.updated_at)) : null;
    if (terminal && settled !== null && settled > anchor) continue;
    if (row.status === "completed") completed++;
    else if (FAILED_LIKE.has(row.status)) failedLike++;
  }
  return { total, completed, failedLike, completionPct: total ? roundHalfUp((100 * completed) / total, 1) : 0 };
}

const amRollup = snapshotRollup(AM_TASK);
const pmRollup = snapshotRollup(PM_TASK);
const nowFailedLike = db.prepare(
  `SELECT COUNT(*) AS count FROM tasks WHERE team_id=? AND created_at >= datetime((SELECT created_at FROM tasks WHERE id=?),'-7 days') AND status IN ('failed','timed_out','cancelled','lease_expired')`
).get(TEAM, PM_TASK).count;

const monitoredRows = db.prepare(
  `SELECT agent_id,task_type,last_updated FROM agent_performance_summary
   WHERE (agent_id='cursor-agent' AND task_type IN ('code','design','verify','review'))
      OR (agent_id='codex' AND task_type='code')`
).all();
const pmAnchor = parseTs(db.prepare("SELECT created_at FROM tasks WHERE id=?").get(PM_TASK).created_at);
const stalestDays = Math.max(...monitoredRows.map(row =>
  Math.round((pmAnchor - parseTs(row.last_updated)) / (24 * 3600 * 1000))
));

const artifact = readFileSync(
  "/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report-pm.md", "utf8"
);
const disclosedGaps = (artifact.match(/^- .*(?:원천 데이터 없음|미제공|판정 근거 없음|집계 차분만|집계 수치만)/gm) || []).length;

const carriedForwardRisks = [
  {
    id: "team-7day-completion-rate-declined",
    measured: { amSnapshotPct: amRollup.completionPct, pmSnapshotPct: pmRollup.completionPct },
    detail: "7-day completion rate fell between the two 2026-07-30 snapshots; this audit certifies that the report states the decline accurately, not that throughput improved",
    claimedResolved: false,
  },
  {
    id: "failure-like-tasks-not-reduced",
    measured: { atPmSnapshot: pmRollup.failedLike, currentState: nowFailedLike },
    detail: "failure-like count is unchanged at the snapshot and one higher in current state (task_zLuh07iEdMjtfPJH was cancelled after the snapshot); per-task causes are still absent from source data",
    claimedResolved: false,
  },
  {
    id: "agent-performance-summary-frozen",
    measured: { stalestDaysAtSnapshot: stalestDays, monitoredRows: monitoredRows.length },
    detail: "every monitored agent_performance_summary row predates the snapshot by weeks, which corroborates the report's priority-1 issue; the freeze itself is unfixed",
    claimedResolved: false,
  },
  {
    id: "source-data-gaps-persist",
    measured: { disclosedUnverifiableItems: disclosedGaps },
    detail: "incident logs, emergency-authority records and independent-audit key usage are still not in the reporting pipeline; 6/6 proves the report's numbers match ground truth, not that the missing sources exist",
    claimedResolved: false,
  },
];

const regressionGuardPassed =
  collectorDisagreements.length === 0 && regressions.length === 0 && failedEvidence.length === 0;

const payload = {
  producer: "optimization-regression-monitor",
  observedAt: new Date().toISOString(),
  team: TEAM,
  companyId: "org_nco-command",
  scope: "audit-quality KPIs for the 2026-07-30 PM deliverable",
  outOfScope: "team throughput and the frozen performance summary -- measured in carriedForwardRisks, not claimed resolved",
  groundTruthSources: [NCO_DB, "metrics.json", "claim-verification.json", "negative-control.json", "drift-attestation.json", "integrity-attestation.json"],
  checks,
  regressions,
  collectorDisagreements,
  failedEvidence,
  carriedForwardRisks,
  regressionGuardPassed,
  verdict: regressionGuardPassed ? "PASS" : "FAIL",
};

const serialised = JSON.stringify(payload, null, 2) + "\n";
writeFileSync(join(HERE, "regression-guard.json"), serialised);
console.log(serialised);
process.exit(regressionGuardPassed ? 0 : 1);
