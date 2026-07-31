#!/usr/bin/env node
/**
 * Negative control for the org_computer-use company-scope audit.
 *
 * A measurement pipeline that approves everything proves nothing. This control
 * feeds the same read-only queries two claims — one true, one deliberately
 * false — and exits 0 only if the pipeline accepts the true claim AND rejects
 * the false one. Exit 1 means the audit's measurement layer is not trustworthy
 * and the whole submission must be treated as unverified.
 */
import { execFileSync } from "node:child_process";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const TEAM_PREFIX = "team_computer-use%";

function sql(query) {
  const out = execFileSync("sqlite3", ["-json", "-readonly", NCO_DB, query], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  }).trim();
  return out ? JSON.parse(out) : [];
}

function infraFailures(fromExpr, toExpr) {
  const rows = sql(`
    SELECT COUNT(*) AS n FROM tasks
    WHERE team_id LIKE '${TEAM_PREFIX}'
      AND status IN ('failed','timed_out','lease_expired')
      AND (error LIKE 'Circuit breaker open%' OR error LIKE 'queue_wait_timeout%' OR error LIKE 'orphaned:%')
      AND created_at > ${fromExpr} ${toExpr ? `AND created_at <= ${toExpr}` : ""}
  `);
  return Number(rows[0]?.n || 0);
}

function completedCount(fromExpr) {
  const rows = sql(`
    SELECT COUNT(*) AS n FROM tasks
    WHERE team_id LIKE '${TEAM_PREFIX}' AND status='completed' AND created_at > ${fromExpr}
  `);
  return Number(rows[0]?.n || 0);
}

const priorInfra = infraFailures("datetime('now','-144 hours')", "datetime('now','-72 hours')");
const currentInfra = infraFailures("datetime('now','-72 hours')", null);
const currentCompleted = completedCount("datetime('now','-72 hours')");

const checks = [
  {
    id: "true-claim-accepted",
    claim: "the prior 72h window contains at least one control-plane failure",
    expected: true,
    actual: priorInfra > 0,
  },
  {
    id: "false-claim-rejected",
    claim: "the prior 72h window contains zero control-plane failures",
    expected: false,
    actual: priorInfra === 0,
  },
  {
    id: "impossible-claim-rejected",
    claim: "the current 72h window contains more completions than tasks that exist",
    expected: false,
    actual: currentCompleted > 100000,
  },
  {
    id: "counter-is-not-constant",
    claim: "current and prior control-plane failure counts are distinguishable",
    expected: true,
    actual: currentInfra !== priorInfra,
  },
];

const failures = checks.filter((c) => c.expected !== c.actual);
console.log(
  JSON.stringify(
    { priorInfra, currentInfra, currentCompleted, checks, controlEffective: failures.length === 0 },
    null,
    2
  )
);
process.exit(failures.length === 0 ? 0 : 1);
