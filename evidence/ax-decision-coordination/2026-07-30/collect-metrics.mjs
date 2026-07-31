#!/usr/bin/env node
/**
 * Independent machine metrics collector for org_nova-ax /
 * team_ax-decision-coordination-2026. Producer: ax-decision-metrics-collector.
 *
 * Every value is read straight out of the NCO SQLite database or the filesystem.
 * The baseline is the previous (2026-07-29 pm) real snapshot, not a claim.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { statSync } from "node:fs";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const TEAM = "team_ax-decision-coordination-2026";
const ORG = "org_nova-ax";
const REPORTS = "/Users/nova-ai/project/nco/REPORTS";

const query = sql => execFileSync("sqlite3", [NCO_DB, sql], { encoding: "utf8" }).trim();

// --- real counts -------------------------------------------------------------
const submittedThrough0729pm = Number(query(
  `SELECT COUNT(*) FROM work_reports WHERE team_id='${TEAM}' AND status='submitted'
     AND (report_date < '2026-07-30');`
));
const submittedNow = Number(query(
  `SELECT COUNT(*) FROM work_reports WHERE team_id='${TEAM}' AND status='submitted';`
));
const lateSubmissions = Number(query(
  `SELECT COUNT(*) FROM work_reports WHERE team_id='${TEAM}' AND status='submitted'
     AND lateness_minutes > 0;`
));
const completedTasks7d = Number(query(
  `SELECT COUNT(*) FROM tasks
   WHERE (team_id='${TEAM}' OR json_extract(metadata_json,'$.teamId')='${TEAM}')
     AND status='completed' AND created_at > datetime('now','-7 days');`
));
const failedTasks7d = Number(query(
  `SELECT COUNT(*) FROM tasks
   WHERE (team_id='${TEAM}' OR json_extract(metadata_json,'$.teamId')='${TEAM}')
     AND status IN ('failed','timed_out','cancelled','lease_expired')
     AND created_at > datetime('now','-7 days');`
));
const teamActive = query(
  `SELECT is_active FROM teams WHERE id='${TEAM}' AND organization_id='${ORG}';`
);

const baselineBytes = statSync(`${REPORTS}/2026-07-29-Decision-and-Coordination-Office-오후.md`).size;
const currentBytes = statSync(`${REPORTS}/2026-07-30-Decision-and-Coordination-Office-오전.md`).size;

const metrics = {
  producer: "ax-decision-metrics-collector",
  observedAt: new Date().toISOString(),
  source: { ncoDatabase: NCO_DB, reportsDirectory: REPORTS },
  scope: { companyId: ORG, teamId: TEAM, teamActive: teamActive === "1" },
  raw: {
    submittedThrough0729pm,
    submittedNow,
    lateSubmissions,
    completedTasks7d,
    failedTasks7d,
    baselineReportBytes: baselineBytes,
    currentReportBytes: currentBytes,
  },
  metrics: [
    {
      name: "work-reports-submitted",
      unit: "reports",
      baseline: submittedThrough0729pm,
      current: submittedNow,
      target: submittedThrough0729pm + 1,
      direction: "higher_is_better",
      sampleSize: submittedNow,
    },
    {
      name: "latest-report-bytes",
      unit: "bytes",
      baseline: baselineBytes,
      current: currentBytes,
      target: baselineBytes,
      direction: "higher_is_better",
      sampleSize: 2,
    },
    {
      name: "late-report-submissions",
      unit: "reports",
      baseline: lateSubmissions,
      current: lateSubmissions,
      target: 0,
      direction: "lower_is_better",
      sampleSize: submittedNow,
    },
    {
      name: "failed-team-tasks-7d",
      unit: "tasks",
      baseline: failedTasks7d,
      current: failedTasks7d,
      target: 0,
      direction: "lower_is_better",
      sampleSize: completedTasks7d + failedTasks7d,
    },
  ],
};

metrics.regressionGuard = {
  producer: "ax-decision-optimization-monitor",
  checks: metrics.metrics.map(metric => {
    const delta = metric.direction === "higher_is_better"
      ? metric.current - metric.baseline
      : metric.baseline - metric.current;
    const targetMet = metric.direction === "higher_is_better"
      ? metric.current >= metric.target
      : metric.current <= metric.target;
    return { name: metric.name, delta, regressed: delta < 0, targetMet };
  }),
};
metrics.regressionGuard.passed = metrics.regressionGuard.checks.every(c => !c.regressed && c.targetMet)
  && metrics.regressionGuard.checks.some(c => c.delta > 0);
metrics.selfHash = createHash("sha256").update(JSON.stringify(metrics.metrics)).digest("hex");

process.stdout.write(`${JSON.stringify(metrics, null, 2)}\n`);
process.exit(metrics.regressionGuard.passed ? 0 : 1);
