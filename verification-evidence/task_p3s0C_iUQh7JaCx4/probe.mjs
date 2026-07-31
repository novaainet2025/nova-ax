#!/usr/bin/env node
/**
 * Independent claim probe for NCO task_p3s0C_iUQh7JaCx4
 * (org_sns-blog / team_sns — 2026-07-31 오전 업무보고).
 *
 * Machine-only: reads the NCO SQLite ground truth and the Nova-AX SQLite ground
 * truth directly and re-derives every identifier and aggregate the report asserts.
 * No LLM claim, no work journal, no self-report is consumed.
 *
 * exit 0 = every check passed, exit 1 = at least one check failed.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const TASK_ID = "task_p3s0C_iUQh7JaCx4";
const WORK_REPORT_ID = "wr_4YI-JAnDN_euCbNq";
const SNAPSHOT_AT = "2026-07-30 23:28:36"; // task creation = injected snapshot boundary

const sql = (db, query) =>
  execFileSync("sqlite3", ["-readonly", db, query], { encoding: "utf8" }).trim();
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const checks = [];
const check = (id, description, expected, actual) =>
  checks.push({ id, description, expected: String(expected), actual: String(actual), passed: String(expected) === String(actual) });

// ── 0. Pull the audited artifact bytes straight out of the NCO task row ──
const reportText = sql(NCO_DB, `SELECT response FROM tasks WHERE id='${TASK_ID}';`);
const reportPath = resolve(HERE, "report-snapshot.md");
writeFileSync(reportPath, reportText, "utf8");
const reportHash = sha256(readFileSync(reportPath));

check("artifact-nonempty", "report body has content", true, reportText.length > 0);
check("artifact-no-draft-marker", "no draft/작성중 marker in report", true,
  !/(draft|placeholder|lorem ipsum|coming soon|임시\s*저장|작성\s*중|준비\s*중)/i.test(reportText.slice(0, 400)));

// ── 1. Every identifier the report cites must exist in ground truth ──
const citedTaskIds = [...new Set(reportText.match(/task_[A-Za-z0-9_-]{10,}/g) || [])];
const citedLoopIds = [...new Set(reportText.match(/vloop_[a-f0-9]{8}/g) || [])];
let fabricated = 0;

for (const id of citedTaskIds) {
  const found = sql(NCO_DB, `SELECT COUNT(*) FROM tasks WHERE id='${id}';`);
  if (found !== "1") fabricated++;
  check(`cited-task-exists:${id}`, `cited NCO task ${id} exists`, "1", found);
}
for (const id of citedLoopIds) {
  const found = sql(AX_DB, `SELECT COUNT(*) FROM verification_loops WHERE id LIKE '${id}%';`);
  if (found !== "1") fabricated++;
  check(`cited-loop-exists:${id}`, `cited AX verification loop ${id} exists`, "1", found);
}

// ── 2. Aggregates the report reproduces must match the database ──
const wrMissed = sql(NCO_DB, `SELECT COUNT(*) FROM work_reports WHERE team_id='team_sns' AND report_date BETWEEN date('2026-07-30','-7 days') AND '2026-07-30' AND status='missed';`);
const wrSubmitted = sql(NCO_DB, `SELECT COUNT(*) FROM work_reports WHERE team_id='team_sns' AND report_date BETWEEN date('2026-07-30','-7 days') AND '2026-07-30' AND status='submitted';`);
const tasksCompleted = sql(NCO_DB, `SELECT COUNT(*) FROM tasks WHERE team_id='team_sns' AND created_at >= datetime('${SNAPSHOT_AT}','-7 days') AND created_at <= '${SNAPSHOT_AT}' AND status='completed';`);

check("agg-work-reports-missed", "7d work_reports missed matches report claim (2)", "2", wrMissed);
check("agg-work-reports-submitted", "7d work_reports submitted matches report claim (14)", "14", wrSubmitted);
check("agg-tasks-completed", "7d team_sns completed tasks matches report claim (45)", "45", tasksCompleted);

// ── 3. Traceability: the audited task owns the team's report obligation ──
const wrSource = sql(NCO_DB, `SELECT source_task_id FROM work_reports WHERE id='${WORK_REPORT_ID}';`);
check("traceability-source-task", "work report obligation links back to the audited task", TASK_ID, wrSource);
const wrScope = sql(NCO_DB, `SELECT team_id||'|'||report_date||'|'||report_slot FROM work_reports WHERE id='${WORK_REPORT_ID}';`);
check("traceability-scope", "obligation scope is team_sns 2026-07-31 am", "team_sns|2026-07-31|am", wrScope);

// ── 4. Diagnostic (recorded, not a pass gate): delivery state of the obligation ──
const wrStatus = sql(NCO_DB, `SELECT status FROM work_reports WHERE id='${WORK_REPORT_ID}';`);
const taskStatus = sql(NCO_DB, `SELECT status FROM tasks WHERE id='${TASK_ID}';`);

const failed = checks.filter((c) => !c.passed);
const result = {
  probe: "sns-report-claim-probe",
  producer: "nco-sqlite-claim-probe",
  observedAt: new Date().toISOString(),
  taskId: TASK_ID,
  companyId: "org_sns-blog",
  teamId: "team_sns",
  artifact: { path: reportPath, sha256: reportHash, bytes: Buffer.byteLength(reportText, "utf8") },
  identifiersChecked: citedTaskIds.length + citedLoopIds.length,
  fabricatedIdentifiers: fabricated,
  totalChecks: checks.length,
  passedChecks: checks.length - failed.length,
  checks,
  diagnostics: {
    workReportId: WORK_REPORT_ID,
    workReportStatus: wrStatus,
    sourceTaskStatus: taskStatus,
    note: "ingestCompletedReportTasks() (src/core/work-report-scheduler.ts) only auto-submits when the source task is 'completed'; the task is held in 'reviewing' by organizationAuditRequired, so 'missed' is a downstream consequence of the pending audit, not an independent authoring failure.",
  },
};
const outPath = resolve(HERE, "probe-result.json");
writeFileSync(outPath, JSON.stringify(result, null, 2) + "\n", "utf8");
console.log(`${result.passedChecks}/${result.totalChecks} checks passed; fabricated identifiers=${fabricated}`);
process.exit(failed.length === 0 ? 0 : 1);
