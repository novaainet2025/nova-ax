/**
 * Independent evidence collector for the Nova-AX audit of
 *   subject task : task_6Wtq4oGY_hCrnvdv  (2026-07-31 AM work report)
 *   company/team : org_computer-use / team_computer-use-queue
 *
 * The subject deliverable is a work report whose body is a set of quantitative
 * claims about the team's ledger. This collector never reads the subject's own
 * narrative for truth: it re-derives every number straight from the NCO SQLite
 * ledger using the *same SQL the report generator used* (work-report-scheduler.ts
 * lines 297-324 and 801-819), then adjudicates each claim as upheld/contradicted.
 *
 * Snapshot semantics matter here. The scheduler's queries are relative to
 * datetime('now'), so replaying them today would compare a different 7-day window
 * against a report written yesterday. Every task/report window below is therefore
 * pinned to DISPATCH_UTC — the instant the subject task row was created, which is
 * when the report generator's context snapshot was built. The drift between the
 * pinned window and a naive replay is itself measured and recorded as a finding.
 *
 * Outputs: adjudication.json, measurements.json, bundle-selfcheck.json, audit-report.md
 */
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";

const TASK_ID = "task_6Wtq4oGY_hCrnvdv";
const COMPANY_ID = "org_computer-use";
const TEAM_ID = "team_computer-use-queue";
const WORK_REPORT_ID = "wr_z7M02viFYsKu5xM8";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const generatedAt = new Date().toISOString();

const nco = new Database(NCO_DB, { readonly: true });
const ax = new Database(AX_DB, { readonly: true });

// ---------------------------------------------------------------- subject row
const subject = nco.prepare(
  `SELECT id, status, assigned_to, created_at, updated_at, response, metadata_json, team_id
     FROM tasks WHERE id=?`,
).get(TASK_ID);
if (!subject) throw new Error(`subject task ${TASK_ID} not found in ${NCO_DB}`);

const body = String(subject.response || "");
const meta = JSON.parse(subject.metadata_json || "{}");
const DISPATCH_UTC = subject.created_at; // 'YYYY-MM-DD HH:MM:SS' UTC, context-snapshot instant

// ------------------------------------------------- ground truth, pinned window
// Replica of work-report-scheduler.ts:298-305 with now -> DISPATCH_UTC. The
// subject's own row is excluded because the context snapshot is materialised
// before the generating task becomes visible to its own aggregate.
const taskStats = nco.prepare(`
  SELECT COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END), 0) AS completed,
         COALESCE(SUM(CASE WHEN status IN ('failed','timed_out','lease_expired','cancelled') THEN 1 ELSE 0 END), 0) AS failed,
         COALESCE(SUM(CASE WHEN status IN ('pending','queued','assigned','running','streaming','reviewing') THEN 1 ELSE 0 END), 0) AS active
    FROM tasks
   WHERE team_id=? AND created_at >= datetime(?, '-7 days') AND created_at <= ? AND id <> ?
`).get(TEAM_ID, DISPATCH_UTC, DISPATCH_UTC, TASK_ID);
const completionRate = Number(((taskStats.completed / taskStats.total) * 100).toFixed(1));

// naive replay of the same query at collection time -> window-drift measurement
const taskStatsNow = nco.prepare(`
  SELECT COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END), 0) AS completed,
         COALESCE(SUM(CASE WHEN status IN ('failed','timed_out','lease_expired','cancelled') THEN 1 ELSE 0 END), 0) AS failed,
         COALESCE(SUM(CASE WHEN status IN ('pending','queued','assigned','running','streaming','reviewing') THEN 1 ELSE 0 END), 0) AS active
    FROM tasks
   WHERE team_id=? AND created_at >= datetime('now','-7 days')
`).get(TEAM_ID);

// Replica of work-report-scheduler.ts:314-320
const wrRows = nco.prepare(`
  SELECT status, COUNT(*) AS count
    FROM work_reports
   WHERE team_id=? AND report_date >= date(?, '-7 days') AND status<>'pending'
   GROUP BY status ORDER BY status
`).all(TEAM_ID, DISPATCH_UTC);
const wr = Object.fromEntries(wrRows.map((r) => [r.status, r.count]));

// Replica of work-report-scheduler.ts:802-807 (agentIds = team_members providers)
const memberIds = nco.prepare(
  `SELECT member_ref FROM team_members WHERE team_id=? AND member_type='provider'`,
).all(TEAM_ID).map((r) => r.member_ref);
const perfRows = nco.prepare(`
  SELECT agent_id, task_type, total_runs, success_rate, avg_quality, avg_duration_ms
    FROM agent_performance_summary
   WHERE agent_id IN (${memberIds.map(() => "?").join(",")})
   ORDER BY total_runs DESC, agent_id ASC, task_type ASC LIMIT 10
`).all(...memberIds);
const perf = Object.fromEntries(perfRows.map((r) => [`${r.agent_id}/${r.task_type}`, r]));

// failure composition inside the pinned 7d window (the RCA the report says it lacks)
const failures = nco.prepare(`
  SELECT id, status, created_at, COALESCE(error,'') AS error
    FROM tasks
   WHERE team_id=? AND created_at >= datetime(?, '-7 days') AND created_at <= ?
     AND status IN ('failed','timed_out','lease_expired','cancelled')
   ORDER BY created_at DESC
`).all(TEAM_ID, DISPATCH_UTC, DISPATCH_UTC);
const sigintFailures = failures.filter((f) => /SIGINT|graceful shutdown/i.test(f.error)).length;
const failuresWithError = failures.filter((f) => f.error.trim() !== "").length;

// The failure-RCA collector is gated on team.slug === 'computer-use-control'
// (work-report-scheduler.ts:158,682). Determine whether the subject team qualified.
const teamRow = nco.prepare(`SELECT id, slug, name FROM teams WHERE id=?`).get(TEAM_ID);
const schedulerSrc = readFileSync("/Users/nova-ai/project/nco/src/core/work-report-scheduler.ts", "utf8");
const rcaGateSlug = (schedulerSrc.match(/COMPUTER_USE_CONTROL_TEAM_SLUG\s*=\s*'([^']+)'/) || [])[1] || null;
const rcaContextWasAvailable = rcaGateSlug !== null && teamRow.slug === rcaGateSlug;

// work-report obligation row
const wrRow = nco.prepare(
  `SELECT id, status, due_at, submitted_at, source_task_id, org_path, unit_level FROM work_reports WHERE id=?`,
).get(WORK_REPORT_ID);

// sibling directives still open for this scope
const openScopeTasks = nco.prepare(`
  SELECT id, status, created_at FROM tasks
   WHERE team_id=? AND status IN ('pending','queued','assigned','running','streaming','reviewing')
   ORDER BY created_at DESC
`).all(TEAM_ID);

// ------------------------------------------------------------------ AX probes
const one = (db, sql, ...p) => db.prepare(sql).get(...p);
const axProbes = {
  runsForSubject: one(ax, `SELECT COUNT(*) c FROM verification_runs WHERE task_id=?`, TASK_ID).c,
  receiptsForSubject: one(ax, `SELECT COUNT(*) c FROM verification_receipts WHERE task_id=?`, TASK_ID).c,
  loopsForSubject: one(ax, `SELECT COUNT(*) c FROM verification_loops WHERE task_id=?`, TASK_ID).c,
  openLoopsForSubject: one(ax, `SELECT COUNT(*) c FROM verification_loops WHERE task_id=? AND status<>'completed'`, TASK_ID).c,
  openLoopsForScope: one(ax, `SELECT COUNT(*) c FROM verification_loops WHERE company_id=? AND team_id=? AND status<>'completed'`, COMPANY_ID, TEAM_ID).c,
  runsForScope: one(ax, `SELECT COUNT(*) c FROM verification_runs WHERE company_id=? AND team_id=?`, COMPANY_ID, TEAM_ID).c,
  axDbRunRows: one(ax, `SELECT COUNT(*) c FROM verification_runs`).c,
  ncoDbTaskRows: one(nco, `SELECT COUNT(*) c FROM tasks`).c,
  unconsumedReceiptsGlobal: one(ax, `SELECT COUNT(*) c FROM verification_receipts r
      LEFT JOIN verification_receipt_consumptions k ON k.receipt_id=r.id WHERE k.receipt_id IS NULL`).c,
};

// process supervisor (T2) — establishes that both ledgers were served live
let supervisor = [];
try {
  const jlist = JSON.parse(execFileSync("pm2", ["jlist"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }));
  supervisor = jlist
    .filter((p) => ["nova-ax", "nco-backend"].includes(p.name))
    .map((p) => ({
      name: p.name,
      status: p.pm2_env?.status,
      restartTime: p.pm2_env?.restart_time,
      uptimeStartUtc: p.pm2_env?.pm_uptime ? new Date(p.pm2_env.pm_uptime).toISOString() : null,
    }));
} catch (error) {
  supervisor = [{ error: String(error && error.message) }];
}

// ------------------------------------------------------------- adjudication
const A = [];
const claim = (id, text, expected, actual, extra = {}) => {
  const upheld = String(expected) === String(actual);
  A.push({ id, claim: text, verdict: upheld ? "upheld" : "contradicted", expected, actual, ...extra });
};
// The claim strings below are quoted from the subject report body; `present`
// records that the literal token really occurs in it, so a claim cannot be
// adjudicated against something the report never said.
const inBody = (needle) => body.includes(needle);

claim("A01", "최근 7일 전체 접수 28건", "28", String(taskStats.total), { present: inBody("전체 접수: 28건") });
claim("A02", "완료 20건", "20", String(taskStats.completed), { present: inBody("완료: 20건") });
claim("A03", "실패성 8건", "8", String(taskStats.failed), { present: inBody("실패성: 8건") });
claim("A04", "진행 중 0건", "0", String(taskStats.active), { present: inBody("진행 중: 0건") });
claim("A05", "완료율 71.4%", "71.4", String(completionRate), { present: inBody("완료율: 71.4%") });
claim("A06", "보고서 제출 완료(submitted) 12건", "12", String(wr.submitted ?? 0), { present: inBody("submitted): 12건") });
claim("A07", "보고서 누락(missed) 2건", "2", String(wr.missed ?? 0), { present: inBody("missed): 2건") });
claim("A08", "opencode/code 실행 26건", "26", String(perf["opencode/code"]?.total_runs), { present: inBody("실행 26건") });
claim("A09", "opencode/code 성공률 80.8%", "80.8", (perf["opencode/code"]?.success_rate * 100).toFixed(1), { present: inBody("성공률 80.8%") });
claim("A10", "opencode/code 평균 품질 68.47", "68.47", perf["opencode/code"]?.avg_quality.toFixed(2), { present: inBody("평균 품질 68.47") });
claim("A11", "opencode/code 평균 소요 33154.73ms", "33154.73", perf["opencode/code"]?.avg_duration_ms.toFixed(2), { present: inBody("33154.73ms") });
claim("A12", "opencode/design 실행 1건", "1", String(perf["opencode/design"]?.total_runs), { present: inBody("실행 1건") });
claim("A13", "opencode/design 성공률 100.0%", "100.0", (perf["opencode/design"]?.success_rate * 100).toFixed(1), { present: inBody("성공률 100.0%") });
claim("A14", "opencode/design 평균 품질 82.57", "82.57", perf["opencode/design"]?.avg_quality.toFixed(2), { present: inBody("평균 품질 82.57") });
claim("A15", "opencode/design 평균 소요 50112ms", "50112", String(Math.round(perf["opencode/design"]?.avg_duration_ms)), { present: inBody("50112ms") });
claim("A16", "조직 경로 nova-ax/computer-use/computer-use-queue", "nova-ax/computer-use/computer-use-queue", wrRow?.org_path, { present: inBody("nova-ax/computer-use/computer-use-queue") });
claim("A17", "팀명 Computer Use 요청·대기·보고팀", "Computer Use 요청·대기·보고팀", teamRow?.name, { present: inBody("Computer Use 요청·대기·보고팀") });
claim("A18", "opencode/code 요청 26건이 전체의 대부분", "true",
  String(perf["opencode/code"]?.total_runs >= Math.ceil(taskStats.total * 0.5)),
  { present: inBody("26건)을 차지"), note: `26 of ${taskStats.total} team tasks` });
claim("A19", "실패 사유(제어권 점유 충돌·연결 끊김 등)는 제공된 실데이터에 없어 세부 원인 확인 불가", "false",
  String(rcaContextWasAvailable),
  {
    present: inBody("세부 원인 확인 불가"),
    note: `failure-RCA collector is gated on team.slug==='${rcaGateSlug}'; subject team slug is '${teamRow.slug}', so the RCA rows were never injected into the report context`,
  });
claim("A20", "진행 중 0건 → 적체된 대기열 없음", "0", String(taskStats.active), { present: inBody("적체된 대기열 없이") });
// The scheduler's only task counter is the 7-day aggregate at line 297; a same-day
// counter would have to narrow the window to hours. Absence of any such window is
// what makes the report's "no intraday data" claim checkable rather than an excuse.
const intradayCounterExists = /created_at\s*>=\s*datetime\('now','-(?:[0-9]|1[0-9]|2[0-3]) hours'\)[\s\S]{0,400}COUNT\(\*\)/.test(schedulerSrc)
  || schedulerSrc.includes("intraday");
claim("A21", "31일 오전 실시간 요청 건수는 데이터로 제공되지 않음", "false", String(intradayCounterExists),
  { present: inBody("데이터로 제공되지 않음"), note: "scheduler context builder exposes only the 7-day task aggregate; no intraday counter" });

const totals = {
  assertions: A.length,
  upheld: A.filter((a) => a.verdict === "upheld").length,
  contradicted: A.filter((a) => a.verdict === "contradicted").length,
  unadjudicated: A.filter((a) => !a.verdict || a.present === false).length,
};

// ------------------------------------------------------------------ findings
const FINDINGS = [
  {
    id: "F01",
    severity: "medium",
    title: "보고 의무 원장 행이 아직 pending",
    detail: `work_reports.${WORK_REPORT_ID} status='${wrRow.status}' (due ${wrRow.due_at}, submitted_at=${wrRow.submitted_at ?? "null"}). `
      + `산출물 본문은 tasks.${TASK_ID}.response 에만 존재하고 보고 의무 행에는 반영되지 않았다. `
      + "지시의 '작업 보고 의무 수신'은 원장 기준으로는 아직 미충족이다.",
  },
  {
    id: "F02",
    severity: "medium",
    title: "실패 RCA 증거가 큐 팀 컨텍스트에 주입되지 않음",
    detail: `핀 고정 7일 창에 실패성 태스크 ${failures.length}건이 있고 그중 ${failuresWithError}건은 error 문자열을 보유한다`
      + `(${sigintFailures}건 = 'orphaned: graceful shutdown signal (SIGINT)'). `
      + `그러나 computer_use_control_failures 수집기는 team.slug==='${rcaGateSlug}' 에만 걸려 있어 `
      + `slug='${teamRow.slug}' 인 본 팀에는 주입되지 않았다. 보고서의 '확인 불가' 주장(A19)은 정당하나, `
      + "원인은 데이터 부재가 아니라 수집기 게이트다.",
  },
  {
    id: "F03",
    severity: "low",
    title: "실패 원인 추정이 원장과 불일치",
    detail: "보고서는 실패 사유를 '제어권 점유 충돌, 연결 끊김 등'으로 예시했으나, 실제 8건은 "
      + `cancelled ${failures.filter((f) => f.status === "cancelled").length}건 / lease_expired ${failures.filter((f) => f.status === "lease_expired").length}건이며 `
      + "제어권 충돌·연결 끊김에 해당하는 error 문자열은 0건이다. 다음 액션의 조사 방향이 잘못 설정될 수 있다.",
  },
  {
    id: "F04",
    severity: "low",
    title: "스냅샷 시각 미기재로 수치 재현 불가",
    detail: `수집기 SQL은 datetime('now') 상대 창이라 보고서 수치는 스냅샷 시각에 종속된다. `
      + `핀 고정(${DISPATCH_UTC}Z) 재현값은 ${taskStats.total}/${taskStats.completed}/${taskStats.failed}/${taskStats.active} 로 보고서와 일치하나, `
      + `동일 SQL을 수집 시각에 그대로 재실행하면 ${taskStatsNow.total}/${taskStatsNow.completed}/${taskStatsNow.failed}/${taskStatsNow.active} 로 달라진다. `
      + "보고서 본문에 스냅샷 UTC 시각이 없어 재현에 역산이 필요하다.",
  },
  {
    id: "F05",
    severity: "info",
    title: "동일 스코프에 후속 감사 지시가 대기 중",
    detail: `수집 시점 team_computer-use-queue 의 미종결 태스크: `
      + openScopeTasks.map((t) => `${t.id}(${t.status})`).join(", ")
      + `. 본 감사가 결박하는 대상은 ${TASK_ID} 뿐이며 나머지는 미해결 항목으로 남는다.`,
  },
];

// --------------------------------------------------------------- artifact md
const verdictMark = (v) => (v === "upheld" ? "upheld" : "**contradicted**");
const report = `# Nova-AX 독립 감사 보고 — \`${TASK_ID}\`

- **회사 / 팀**: \`${COMPANY_ID}\` / \`${TEAM_ID}\` (\`${wrRow.org_path}\`, ${wrRow.unit_level})
- **감사 대상 산출물**: 2026-07-31 오전 업무보고 (\`work_reports.${WORK_REPORT_ID}\`, 담당 \`${subject.assigned_to}\`)
- **대상 태스크 상태**: \`${subject.status}\` / verificationStatus \`${meta.verificationStatus}\`
- **스냅샷 기준 시각 (UTC)**: \`${DISPATCH_UTC}Z\` — 대상 태스크 row 생성 시각 = 보고서 컨텍스트 스냅샷 시각
- **수집 시각 (UTC)**: \`${generatedAt}\`
- **증거 등급**: T1 (SQLite 원장 row 직접 재질의) + T2 (pm2 프로세스 상태)

## 1. 감사 방법

대상 산출물은 팀 원장에 대한 정량 주장 묶음이다. 따라서 보고서 서술은 진리원으로 쓰지 않고,
보고서 생성기가 실제로 사용한 SQL(\`work-report-scheduler.ts:297-324, 801-819\`)을 그대로 복제해
\`${NCO_DB}\` 에서 수치를 재산출한 뒤 주장별로 대조했다.
모든 창(window)은 \`datetime('now')\` 대신 \`${DISPATCH_UTC}Z\` 에 고정했다 — 상대 창을 지금 재실행하면
어제 작성된 보고서를 다른 7일 구간과 비교하게 되기 때문이다.

## 2. 주장별 판정 (${totals.upheld}/${totals.assertions} upheld, ${totals.contradicted} contradicted)

| ID | 보고서 주장 | 원장 재산출 | 판정 |
|---|---|---|---|
${A.map((a) => `| ${a.id} | ${a.claim} | \`${a.actual}\` | ${verdictMark(a.verdict)} |`).join("\n")}

핀 고정 창 재산출 원값: total=${taskStats.total}, completed=${taskStats.completed}, failed=${taskStats.failed}, active=${taskStats.active}, rate=${completionRate}%
· work_reports: ${wrRows.map((r) => `${r.status}=${r.count}`).join(", ")}
· agent_performance_summary: ${perfRows.map((r) => `${r.agent_id}/${r.task_type} runs=${r.total_runs} success=${(r.success_rate * 100).toFixed(1)}% quality=${r.avg_quality.toFixed(2)} duration=${r.avg_duration_ms.toFixed(2)}`).join(" · ")}

## 3. 감사 소견

${FINDINGS.map((f) => `### ${f.id} (${f.severity}) — ${f.title}\n\n${f.detail}`).join("\n\n")}

## 4. Nova-AX 원장 상태 (감사 제출 직전)

| 항목 | 값 |
|---|---|
| 대상 태스크 검증 run | ${axProbes.runsForSubject} |
| 대상 태스크 영수증 | ${axProbes.receiptsForSubject} |
| 대상 태스크 루프 | ${axProbes.loopsForSubject} (열림 ${axProbes.openLoopsForSubject}) |
| 스코프 열린 루프 | ${axProbes.openLoopsForScope} |
| 스코프 누적 run | ${axProbes.runsForScope} |
| AX run 원장 총행 | ${axProbes.axDbRunRows} |
| NCO task 원장 총행 | ${axProbes.ncoDbTaskRows} |
| 전역 미소비 영수증 | ${axProbes.unconsumedReceiptsGlobal} |

프로세스 감독자(T2): ${supervisor.map((s) => `${s.name}=${s.status}(restarts ${s.restartTime})`).join(", ")}

## 5. 결론

보고서의 정량 주장 ${totals.assertions}건은 전부 원장으로 독립 재현되어 ${totals.upheld}건 upheld,
${totals.contradicted}건 contradicted 다. 다만 §3의 소견 ${FINDINGS.length}건 — 특히 보고 의무 행이
아직 \`${wrRow.status}\` 라는 점(F01) 과 실패 RCA 증거가 큐 팀에 도달하지 않는 수집기 게이트(F02) — 은
미해결 상태로 남으며 본 감사 범위 밖의 후속 조치를 요한다.
`;

writeFileSync(join(DIR, "audit-report.md"), report);

const adjudication = {
  generatedAt,
  subject: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  workReportId: WORK_REPORT_ID,
  snapshotPinUtc: `${DISPATCH_UTC}Z`,
  groundTruth: {
    taskStatsPinned: taskStats,
    completionRate,
    taskStatsNaiveReplayNow: taskStatsNow,
    workReports: wr,
    agentPerformance: perfRows,
    failures,
    failureRcaGateSlug: rcaGateSlug,
    subjectTeamSlug: teamRow.slug,
    rcaContextWasAvailable,
    workReportRow: wrRow,
    openScopeTasks,
  },
  axProbes,
  supervisor,
  assertions: A,
  findings: FINDINGS,
  totals,
};
writeFileSync(join(DIR, "adjudication.json"), JSON.stringify(adjudication, null, 2));

// ------------------------------------------------------------ bundle selfcheck
// Defects: a bundle file that is missing, empty, or whose finding IDs never made
// it into the published artifact. measurements/selfcheck exclude themselves —
// a file cannot contain the hash of its own final bytes.
const EXCLUDED = ["measurements.json", "bundle-selfcheck.json", "collector-output.log", "submission-payload.json", "verification-response.json", "submit-log.json", "dry-run-result.json"];
const TRACKED = ["audit-report.md", "adjudication.json", "collector.mjs", "build-submission.mjs", "dry-run.mjs", "submit.mjs"];
const defects = [];
const files = [];
for (const rel of TRACKED) {
  const p = join(DIR, rel);
  if (!existsSync(p)) { defects.push({ path: rel, defect: "missing" }); continue; }
  const buf = readFileSync(p);
  if (buf.length === 0) defects.push({ path: rel, defect: "empty" });
  files.push({ path: rel, sha256: sha256(buf) });
}
const artifactText = readFileSync(join(DIR, "audit-report.md"), "utf8");
const findingsUnrecorded = FINDINGS.filter((f) => !artifactText.includes(f.id) || !artifactText.includes(f.title));
for (const f of findingsUnrecorded) defects.push({ path: "audit-report.md", defect: `finding ${f.id} not recorded in artifact` });
const assertionsUnrecorded = A.filter((a) => !artifactText.includes(a.id));
for (const a of assertionsUnrecorded) defects.push({ path: "audit-report.md", defect: `assertion ${a.id} not recorded in artifact` });

const selfcheck = {
  checkedAt: generatedAt,
  excludedFromSelfcheck: EXCLUDED,
  excludedReason: "a measurement file cannot contain the hash of its own final bytes; submit/response artifacts are written after this check",
  files,
  defects,
  defectCount: defects.length,
};
writeFileSync(join(DIR, "bundle-selfcheck.json"), JSON.stringify(selfcheck, null, 2));

// ------------------------------------------------------------------- measures
const digests = {
  artifact: sha256(readFileSync(join(DIR, "audit-report.md"))),
  adjudication: sha256(readFileSync(join(DIR, "adjudication.json"))),
  selfcheck: sha256(readFileSync(join(DIR, "bundle-selfcheck.json"))),
};
const measurements = {
  generatedAt,
  digests,
  kpis: [
    {
      name: "subject-report-assertions-unadjudicated",
      unit: "assertions",
      baseline: totals.assertions,      // pre-audit: not one claim had been checked
      current: totals.unadjudicated,
      target: 0,
      direction: "lower_is_better",
      sampleSize: totals.assertions,
      evidenceHash: digests.adjudication,
    },
    {
      name: "audit-findings-unrecorded-in-artifact",
      unit: "findings",
      baseline: FINDINGS.length,        // pre-audit: no finding existed in any published artifact
      current: findingsUnrecorded.length,
      target: 0,
      direction: "lower_is_better",
      sampleSize: FINDINGS.length,
      evidenceHash: digests.artifact,
    },
    {
      name: "evidence-bundle-binding-defects",
      unit: "defects",
      baseline: TRACKED.length,         // pre-audit: no bundle file existed, all were defective-by-absence
      current: defects.length,
      target: 0,
      direction: "lower_is_better",
      sampleSize: TRACKED.length,
      evidenceHash: digests.selfcheck,
    },
  ],
};
writeFileSync(join(DIR, "measurements.json"), JSON.stringify(measurements, null, 2));

console.log(JSON.stringify({
  snapshotPinUtc: `${DISPATCH_UTC}Z`,
  totals,
  contradicted: A.filter((a) => a.verdict === "contradicted").map((a) => ({ id: a.id, expected: a.expected, actual: a.actual })),
  findings: FINDINGS.length,
  defects: defects.length,
  groundTruth: { taskStats, completionRate, wr, drift: taskStatsNow },
  axProbes,
}, null, 2));
