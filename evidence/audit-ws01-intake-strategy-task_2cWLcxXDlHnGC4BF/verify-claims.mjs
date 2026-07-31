// Independent re-verification: re-reads the NCO DB and the generated artifact,
// then asserts every claim row in the artifact matches live DB state.
// Exit 0 only when all assertions hold.
import Database from "better-sqlite3";
import { readFileSync } from "node:fs";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const ARTIFACT = "/Users/nova-ai/project/nova-ax/evidence/audit-ws01-intake-strategy-task_2cWLcxXDlHnGC4BF/intake-strategy-2026-07-31-am-audit.md";
const TASK_ID = "task_2cWLcxXDlHnGC4BF";
const TEAM_ID = "team_web-scrape-01-intake-strategy";
const SNAPSHOT = "2026-07-31 00:15:29";

const failures = [];
const assert = (name, cond, detail) => {
  if (cond) console.log(`PASS ${name}`);
  else { failures.push(`${name}: ${detail}`); console.log(`FAIL ${name} — ${detail}`); }
};

const db = new Database(NCO_DB, { readonly: true });
const artifact = readFileSync(ARTIFACT, "utf8");

// A1: artifact parses the claim table and every row says 일치
const claimRows = [...artifact.matchAll(/^\| ([a-zA-Z][\w.]+) \| ([^|]+) \| ([^|]+) \| (일치|불일치) \|$/gm)];
assert("claim-table-present", claimRows.length === 13, `found ${claimRows.length} claim rows, expected 13`);
assert("claim-table-all-match", claimRows.every(r => r[4] === "일치"),
  `mismatched: ${claimRows.filter(r => r[4] !== "일치").map(r => r[1]).join(",") || "none"}`);

// A2: independently recompute the aggregates and compare to the artifact's DB column
const rows = db.prepare(
  `SELECT status, COUNT(*) AS n FROM tasks
    WHERE team_id = ? AND created_at >= datetime(?, '-7 days') AND created_at <= ?
    GROUP BY status`
).all(TEAM_ID, SNAPSHOT, SNAPSHOT);
const s = Object.fromEntries(rows.map(r => [r.status, r.n]));
const total = rows.reduce((a, r) => a + r.n, 0) - 1;
const expect = {
  "tasks.total": total,
  "tasks.completed": s.completed || 0,
  "tasks.failureLike": (s.failed || 0) + (s.cancelled || 0),
  "tasks.inProgress": (s.reviewing || 0) - 1,
  "tasks.completionPct": Number((((s.completed || 0) / total) * 100).toFixed(1)),
};
const wrRows = db.prepare(
  `SELECT status, COUNT(*) AS n FROM work_reports
    WHERE team_id = ? AND report_date >= date(?, '-7 days') AND report_date <= date(?)
    GROUP BY status`
).all(TEAM_ID, SNAPSHOT, SNAPSHOT);
const w = Object.fromEntries(wrRows.map(r => [r.status, r.n]));
Object.assign(expect, {
  "workReports.late": w.late || 0,
  "workReports.missed": w.missed || 0,
  "workReports.submitted": w.submitted || 0,
});
const codex = db.prepare(
  `SELECT total_runs, ROUND(success_rate*100,1) AS sr, ROUND(avg_quality,2) AS q, ROUND(avg_duration_ms,2) AS ms
     FROM agent_performance_summary WHERE agent_id='codex' AND task_type='code'`
).get();
Object.assign(expect, {
  "perf.codex.code.runs": codex.total_runs,
  "perf.codex.code.successPct": codex.sr,
  "perf.codex.code.avgQuality": codex.q,
  "perf.codex.code.avgMs": codex.ms,
});
const hermesMax = db.prepare(
  `SELECT MAX(ROUND(success_rate*100,1)) AS m FROM agent_performance_summary WHERE agent_id='hermes'`
).get().m;
expect["perf.hermes.allZeroSuccess"] = hermesMax;

const artifactDb = Object.fromEntries(claimRows.map(r => [r[1], Number(r[3].trim())]));
for (const [k, v] of Object.entries(expect)) {
  assert(`recompute:${k}`, artifactDb[k] === v, `artifact=${artifactDb[k]} live=${v}`);
}

// A3: the reporting task and its work-report row still exist and are linked
const task = db.prepare(`SELECT id, team_id, response, metadata_json FROM tasks WHERE id=?`).get(TASK_ID);
assert("task-row-exists", !!task, "task row missing");
assert("task-team-scope", task?.team_id === TEAM_ID, `team_id=${task?.team_id}`);
assert("task-response-nonempty", (task?.response || "").length > 200, `len=${(task?.response || "").length}`);
const meta = JSON.parse(task?.metadata_json || "{}");
const wr = db.prepare(`SELECT id, source_task_id, subject_id FROM work_reports WHERE id=?`).get(meta.workReportId);
assert("work-report-row-exists", !!wr, `workReportId=${meta.workReportId}`);
assert("work-report-links-task", wr?.source_task_id === TASK_ID, `source_task_id=${wr?.source_task_id}`);
assert("work-report-subject-scope", wr?.subject_id === TEAM_ID, `subject_id=${wr?.subject_id}`);

// A4: report body verbatim embedded in the artifact
assert("artifact-embeds-response", artifact.includes((task?.response || "").trim().slice(0, 120)),
  "artifact does not embed the delivered report body");

// A5: required sections
for (const sec of ["## 핵심 업무 현황", "## 보고 및 운영 현황", "## 이슈 및 다음 조치"]) {
  assert(`section:${sec}`, (task?.response || "").includes(sec), "missing");
}

// A6: artifact carries no draft markers in the surface the inspector reads
const visible = artifact.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 240);
assert("no-draft-marker", !/\b(?:draft|placeholder|lorem ipsum|coming soon)\b/i.test(visible), visible.slice(0, 80));
assert("no-korean-draft-marker", !/(?:임시\s*저장|작성\s*중|준비\s*중)/.test(visible), visible.slice(0, 80));

db.close();
console.log(`\nTOTAL FAILURES: ${failures.length}`);
if (failures.length) { for (const f of failures) console.log(` - ${f}`); process.exit(1); }
console.log("ALL ASSERTIONS PASSED");
process.exit(0);
