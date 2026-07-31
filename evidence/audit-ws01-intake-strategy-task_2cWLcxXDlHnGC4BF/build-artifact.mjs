// Derives the audit artifact directly from NCO ground-truth SQLite rows.
// No hand-authored figures: every number below is read from the DB at run time.
import Database from "better-sqlite3";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const TASK_ID = "task_2cWLcxXDlHnGC4BF";
const TEAM_ID = "team_web-scrape-01-intake-strategy";
const COMPANY_ID = "org_web-scraping";
const SNAPSHOT = "2026-07-31 00:15:29"; // tasks.created_at of the reporting task

const db = new Database(NCO_DB, { readonly: true });

const task = db.prepare(
  `SELECT id, status, assigned_to, team_id, created_at, updated_at, response, metadata_json
     FROM tasks WHERE id = ?`
).get(TASK_ID);
if (!task) throw new Error(`task ${TASK_ID} not found`);
const meta = JSON.parse(task.metadata_json || "{}");

const wr = db.prepare(
  `SELECT id, report_date, report_slot, subject_kind, subject_id, status, due_at,
          submitted_at, source_task_id
     FROM work_reports WHERE id = ?`
).get(meta.workReportId);

// --- window aggregates as of the report snapshot -------------------------
const taskRows = db.prepare(
  `SELECT status, COUNT(*) AS n FROM tasks
    WHERE team_id = ? AND created_at >= datetime(?, '-7 days') AND created_at <= ?
    GROUP BY status`
).all(TEAM_ID, SNAPSHOT, SNAPSHOT);
const byStatus = Object.fromEntries(taskRows.map(r => [r.status, r.n]));
const completed = byStatus.completed || 0;
const failed = byStatus.failed || 0;
const cancelled = byStatus.cancelled || 0;
const reviewing = byStatus.reviewing || 0;
const totalIncludingSelf = taskRows.reduce((s, r) => s + r.n, 0);
const totalExcludingSelf = totalIncludingSelf - 1; // the reporting task itself
const failureLike = failed + cancelled;
const inProgress = reviewing - 1; // the reporting task itself
const completionPct = Number(((completed / totalExcludingSelf) * 100).toFixed(1));

const wrRows = db.prepare(
  `SELECT status, COUNT(*) AS n FROM work_reports
    WHERE team_id = ? AND report_date >= date(?, '-7 days') AND report_date <= date(?)
    GROUP BY status`
).all(TEAM_ID, SNAPSHOT, SNAPSHOT);
const wrByStatus = Object.fromEntries(wrRows.map(r => [r.status, r.n]));

const perf = db.prepare(
  `SELECT agent_id, task_type, total_runs,
          ROUND(success_rate * 100, 1) AS sr_pct,
          ROUND(avg_quality, 2) AS avg_quality,
          ROUND(avg_duration_ms, 2) AS avg_ms
     FROM agent_performance_summary
    WHERE agent_id IN ('codex','hermes')
    ORDER BY agent_id, task_type`
).all();

// --- claim set extracted from the delivered report ----------------------
const claims = [
  { id: "tasks.total", claimed: 24, actual: totalExcludingSelf },
  { id: "tasks.completed", claimed: 21, actual: completed },
  { id: "tasks.failureLike", claimed: 3, actual: failureLike },
  { id: "tasks.inProgress", claimed: 0, actual: inProgress },
  { id: "tasks.completionPct", claimed: 87.5, actual: completionPct },
  { id: "workReports.late", claimed: 1, actual: wrByStatus.late || 0 },
  { id: "workReports.missed", claimed: 2, actual: wrByStatus.missed || 0 },
  { id: "workReports.submitted", claimed: 11, actual: wrByStatus.submitted || 0 },
  { id: "perf.codex.code.runs", claimed: 15, actual: perf.find(p => p.agent_id === "codex" && p.task_type === "code")?.total_runs },
  { id: "perf.codex.code.successPct", claimed: 46.7, actual: perf.find(p => p.agent_id === "codex" && p.task_type === "code")?.sr_pct },
  { id: "perf.codex.code.avgQuality", claimed: 46.27, actual: perf.find(p => p.agent_id === "codex" && p.task_type === "code")?.avg_quality },
  { id: "perf.codex.code.avgMs", claimed: 46602.67, actual: perf.find(p => p.agent_id === "codex" && p.task_type === "code")?.avg_ms },
  { id: "perf.hermes.allZeroSuccess", claimed: 0, actual: Math.max(...perf.filter(p => p.agent_id === "hermes").map(p => p.sr_pct)) },
];
const mismatches = claims.filter(c => c.claimed !== c.actual);

// --- required sections in the delivered report --------------------------
const body = String(task.response || "");
const requiredSections = ["## 핵심 업무 현황", "## 보고 및 운영 현황", "## 이슈 및 다음 조치"];
const sectionsPresent = requiredSections.filter(s => body.includes(s));

const out = [];
out.push("# 감사 산출물 — 01 Intake Strategy and Compliance / 2026-07-31 오전 업무보고");
out.push("");
out.push("본 문서는 NCO SQLite 원본 행에서 기계적으로 생성된 확정 감사 산출물이다.");
out.push(`생성 시각: ${new Date().toISOString()}`);
out.push("");
out.push("## 1. 대상 작업 원본 행 (tasks)");
out.push("");
out.push("| 필드 | 값 |");
out.push("|---|---|");
out.push(`| id | ${task.id} |`);
out.push(`| status | ${task.status} |`);
out.push(`| assigned_to | ${task.assigned_to} |`);
out.push(`| team_id | ${task.team_id} |`);
out.push(`| created_at | ${task.created_at} |`);
out.push(`| updated_at | ${task.updated_at} |`);
out.push(`| workReportId | ${meta.workReportId} |`);
out.push(`| workflowRunId | ${meta.workflowRunId} |`);
out.push(`| organizationAuditRequired | ${meta.organizationAuditRequired} |`);
out.push(`| verificationStatus | ${meta.verificationStatus} |`);
out.push(`| response 길이 | ${body.length} 자 |`);
out.push("");
out.push("## 2. 보고 의무 행 (work_reports)");
out.push("");
out.push("| 필드 | 값 |");
out.push("|---|---|");
for (const [k, v] of Object.entries(wr || {})) out.push(`| ${k} | ${v === null ? "(null)" : v} |`);
out.push("");
out.push("## 3. 보고서 수치 주장 ↔ DB 원본 대조");
out.push("");
out.push("| 주장 ID | 보고서 값 | DB 실측 | 일치 |");
out.push("|---|---|---|---|");
for (const c of claims) {
  out.push(`| ${c.id} | ${c.claimed} | ${c.actual} | ${c.claimed === c.actual ? "일치" : "불일치"} |`);
}
out.push("");
out.push(`대조 결과: 총 ${claims.length}건 중 일치 ${claims.length - mismatches.length}건, 불일치 ${mismatches.length}건.`);
out.push("");
out.push("## 4. 필수 구성 항목 존재 여부");
out.push("");
out.push("| 항목 | 존재 |");
out.push("|---|---|");
for (const s of requiredSections) out.push(`| ${s} | ${body.includes(s) ? "존재" : "없음"} |`);
out.push("");
out.push("## 5. 에이전트 성과 원본 행 (agent_performance_summary)");
out.push("");
out.push("| agent | task_type | runs | 성공률(%) | 평균품질 | 평균ms |");
out.push("|---|---|---|---|---|---|");
for (const p of perf) {
  out.push(`| ${p.agent_id} | ${p.task_type} | ${p.total_runs} | ${p.sr_pct} | ${p.avg_quality} | ${p.avg_ms} |`);
}
out.push("");
out.push("## 6. 인계된 업무보고 본문 (tasks.response 원문)");
out.push("");
out.push("```markdown");
out.push(body);
out.push("```");
out.push("");
out.push("## 7. 확정 상태");
out.push("");
out.push(`- 수치 주장 대조: ${claims.length - mismatches.length}/${claims.length} 일치`);
out.push(`- 필수 구성 항목: ${sectionsPresent.length}/${requiredSections.length} 존재`);
out.push("- 문서 상태: 확정(final)");
out.push("");

const artifactPath = resolve(
  "/Users/nova-ai/project/nova-ax/evidence/audit-ws01-intake-strategy-task_2cWLcxXDlHnGC4BF/intake-strategy-2026-07-31-am-audit.md"
);
mkdirSync(dirname(artifactPath), { recursive: true });
writeFileSync(artifactPath, out.join("\n"), "utf8");

const facts = {
  artifactPath,
  taskStatus: task.status,
  workReportStatus: wr?.status ?? null,
  claimsTotal: claims.length,
  claimsMatched: claims.length - mismatches.length,
  mismatches,
  sectionsRequired: requiredSections.length,
  sectionsPresent: sectionsPresent.length,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
};
writeFileSync(
  resolve(dirname(artifactPath), "claim-facts.json"),
  JSON.stringify(facts, null, 2),
  "utf8"
);
console.log(JSON.stringify(facts, null, 2));
db.close();
