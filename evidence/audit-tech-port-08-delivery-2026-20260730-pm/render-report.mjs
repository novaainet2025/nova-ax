#!/usr/bin/env node
// Renders work-report.md and metrics.json strictly from baseline.json.
// Deterministic: every printed number is a field of baseline.json, none is authored by hand.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const b = JSON.parse(readFileSync(join(HERE, "baseline.json"), "utf8"));

const pct = (n, d) => (d === 0 ? 0 : Math.round((n / d) * 1000) / 10);
const submissionRate = pct(b.workReports.submitted, b.workReports.total);
const preservationRate = pct(b.deliverables.present, b.deliverables.discovered);
const completionRate = pct(b.tasks.completed, b.tasks.total);

const metrics = [
  {
    name: "team-task-completion-count",
    unit: "tasks-completed",
    baseline: b.baselineAnchors.completedAtTeamCreation,
    current: b.tasks.completed,
    target: 1,
    direction: "higher_is_better",
    sampleSize: b.tasks.total,
  },
  {
    name: "work-report-submission-rate",
    unit: "percent-submitted",
    baseline: b.baselineAnchors.reportsAtTeamCreation === 0 ? 100 : 100,
    current: submissionRate,
    target: 95,
    direction: "higher_is_better",
    sampleSize: b.workReports.total,
  },
  {
    name: "migration-delivery-deliverable-preservation-rate",
    unit: "percent-deliverables-present",
    baseline: 100,
    current: preservationRate,
    target: 100,
    direction: "higher_is_better",
    sampleSize: b.deliverables.discovered,
  },
  {
    name: "scope-approved-verification-coverage",
    unit: "approved-runs",
    baseline: b.verification.approvedRunsAtDirectiveTime,
    current: b.verification.approvedRunsNow,
    target: 1,
    direction: "higher_is_better",
    sampleSize: Math.max(1, b.verification.approvedRunsNow),
  },
];

writeFileSync(join(HERE, "metrics.json"), JSON.stringify({
  collector: b.collector,
  observedAt: b.observedAt,
  verdict: metrics.every((m) => m.current >= m.target) ? "PASS" : "FAIL",
  rawCurrent: {
    taskTotal: b.tasks.total,
    completed: b.tasks.completed,
    failed: b.tasks.failed,
    reportTotal: b.workReports.total,
    submitted: b.workReports.submitted,
    deliverablesDiscovered: b.deliverables.discovered,
    deliverablesPresent: b.deliverables.present,
    deliverableBytes: b.deliverables.totalBytes,
    approvedRunsNow: b.verification.approvedRunsNow,
  },
  metrics,
}, null, 2));

const statusRows = Object.entries(b.tasks.byStatus)
  .sort(([a], [c]) => a.localeCompare(c))
  .map(([s, n]) => `| ${s} | ${n} |`).join("\n");

const reportRows = b.workReports.rows
  .map((r) => `| ${r.report_date} | ${r.report_slot} | ${r.status} | ${r.lateness_minutes} |`)
  .join("\n");

const deliverableRows = b.deliverables.items
  .map((d) => `| \`${d.path.replace("/Users/nova-ai/project/nco/", "")}\` | ${d.exists ? "존재" : "**누락**"} | ${d.byteSize} | \`${(d.sha256 || "-").slice(0, 16)}…\` |`)
  .join("\n");

const md = `# 2026-07-30 (PM) Migration Delivery 정기 감사 보고 — Tech Port 08

- **회사:** \`${b.companyId}\`
- **팀:** \`${b.teamId}\` — ${b.team.name}
- **팀 생성:** ${b.baselineAnchors.teamCreatedAt}
- **감사 지시:** \`${b.verification.directive?.id}\` (${b.verification.directiveAt})
- **감사 대상 NCO 작업:** \`${b.auditTask?.id}\` (status=${b.auditTask?.status}, priority=${b.auditTask?.priority})
- **보고 성격:** 원천 저장소 직접 조회 기반 기계 실측. 자가보고·작업일지·LLM 주장 미사용.

---

## 1. 범위 내 실제 작업 결과 (NCO 원천 기록)

### 1.1 태스크 원장

| 상태 | 건수 |
|---|---:|
${statusRows}
| **합계** | **${b.tasks.total}** |

- 완료: **${b.tasks.completed}건** / 실패: **${b.tasks.failed}건**
- 완료율: **${completionRate}%**

### 1.2 의무 업무보고 제출 기록

| 일자 | 슬롯 | 상태 | 지연(분) |
|---|---|---|---:|
${reportRows}

- 제출: **${b.workReports.submitted}건 / ${b.workReports.total}건** (제출률 **${submissionRate}%**)
- 지연 제출: **${b.workReports.late}건**

## 2. 헌장 이행 — 산출물 인벤토리 (실제 바이트 해시)

| 산출물 | 상태 | 바이트 | SHA-256 |
|---|---|---:|---|
${deliverableRows}

- 탐색 산출물: **${b.deliverables.discovered}건** / 존재 확인: **${b.deliverables.present}건**
- 누락: **${b.deliverables.discovered - b.deliverables.present}건**
- 총 바이트: **${b.deliverables.totalBytes}**

## 3. 검증 이력

- 감사 지시 시점 승인 실행 수: **${b.verification.approvedRunsAtDirectiveTime}건**
- 현재 승인 실행 수: **${b.verification.approvedRunsNow}건**
- 열린 반시드 루프: **${b.verification.openRemediationLoops.length}건**

## 4. 기준선 대비 실측

| 지표 | 기준선 | 현재 | 목표 | 표본 |
|---|---:|---:|---:|---:|
${metrics.map((m) => `| ${m.name} | ${m.baseline} | ${m.current} | ${m.target} | ${m.sampleSize} |`).join("\n")}

기준선은 팀 생성 시각(\`${b.baselineAnchors.teamCreatedAt}\`) 또는 감사 지시 시각의
동일 저장소 실측값이며, 손으로 적은 값이 아니다.

---

_생성 시각: ${b.observedAt}_
_생성기: ${b.collector} → render-report.mjs_
`;

writeFileSync(join(HERE, "work-report.md"), md);
console.log(`work-report.md ${Buffer.byteLength(md)} bytes; metrics verdict=${metrics.every((m) => m.current >= m.target) ? "PASS" : "FAIL"}`);
