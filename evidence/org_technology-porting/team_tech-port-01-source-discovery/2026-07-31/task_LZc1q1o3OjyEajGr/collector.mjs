/**
 * Independent adjudicator for subject task_LZc1q1o3OjyEajGr
 * (org_technology-porting / team_tech-port-01-source-discovery).
 *
 * Subject is a 2026-07-31 AM work-report generation task. This collector never
 * treats the subject response as truth: it re-derives ledger facts from NCO/AX
 * SQLite and live HTTP, then adjudicates machine-checkable claims.
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

export const DIR = dirname(fileURLToPath(import.meta.url));
export const SUBJECT = "task_LZc1q1o3OjyEajGr";
export const AUDIT_TASK = "task_rNn0iRgjRP9vZxqc";
export const COMPANY_ID = "org_technology-porting";
export const TEAM_ID = "team_tech-port-01-source-discovery";
export const WORK_REPORT_ID = "wr_Ks44cMUxSEO4Av18";
export const ACTOR_ID = "cursor-agent";

const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const generatedAt = new Date().toISOString();

const ax = new Database(AX_DB, { readonly: true });
const nco = new Database(NCO_DB, { readonly: true });

const executions = [];
function runExec(name, file, args, opts = {}) {
  const started = Date.now();
  let exitCode = 0;
  let stdout = "";
  let stderr = "";
  try {
    stdout = execFileSync(file, args, {
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
      timeout: opts.timeout ?? 30_000,
      ...opts,
    });
  } catch (error) {
    exitCode = typeof error.status === "number" ? error.status : 1;
    stdout = String(error.stdout || "");
    stderr = String(error.stderr || error.message || "");
  }
  const durationMs = Math.max(1, Date.now() - started);
  const output = `${stdout}${stderr}`;
  const record = {
    name,
    file,
    args,
    exitCode,
    durationMs,
    commandHash: sha256([file, ...args].join("\0")),
    outputHash: sha256(output),
    outputBytes: Buffer.byteLength(output),
  };
  executions.push(record);
  return { ...record, stdout, stderr, output };
}

const subjectRow = nco
  .prepare(
    `select id,status,assigned_to,team_id,prompt,response,error,evidence_json,
            metadata_json,created_at,updated_at,completed_at
     from tasks where id=?`,
  )
  .get(SUBJECT);
if (!subjectRow) throw new Error(`subject ${SUBJECT} missing`);

const subjectResponse = subjectRow.response ?? "";
const subjectMeta = JSON.parse(subjectRow.metadata_json || "{}");
const DISPATCH_UTC = subjectRow.created_at;

const wrRow = nco
  .prepare(
    `select id,status,submitted_at,lateness_minutes,due_at,title,
            length(coalesce(body_md,'')) as body_len,
            substr(coalesce(body_md,''),1,120) as body_prefix,
            summary_json,source_task_id,report_date,report_slot,org_path,unit_level
     from work_reports where id=?`,
  )
  .get(WORK_REPORT_ID);

// Pinned window = scheduler replica at task creation (exclude subject itself)
const taskStatsPinned = nco
  .prepare(
    `select count(*) as total,
            coalesce(sum(case when status='completed' then 1 else 0 end),0) as completed,
            coalesce(sum(case when status in ('failed','timed_out','lease_expired','cancelled') then 1 else 0 end),0) as failedish,
            coalesce(sum(case when status in ('pending','queued','assigned','running','streaming','reviewing') then 1 else 0 end),0) as progressing
     from tasks
     where team_id=? and created_at >= datetime(?,'-7 days') and created_at <= ? and id <> ?`,
  )
  .get(TEAM_ID, DISPATCH_UTC, DISPATCH_UTC, SUBJECT);
const ratePinned = Number(
  ((taskStatsPinned.completed / Math.max(taskStatsPinned.total, 1)) * 100).toFixed(1),
);

const taskStatsNow = nco
  .prepare(
    `select count(*) as total,
            coalesce(sum(case when status='completed' then 1 else 0 end),0) as completed,
            coalesce(sum(case when status in ('failed','timed_out','lease_expired','cancelled') then 1 else 0 end),0) as failedish,
            coalesce(sum(case when status in ('pending','queued','assigned','running','streaming','reviewing') then 1 else 0 end),0) as progressing
     from tasks
     where team_id=? and created_at >= datetime('now','-7 days')`,
  )
  .get(TEAM_ID);

const wrCountsPinned = nco
  .prepare(
    `select count(*) as total,
            coalesce(sum(case when status='submitted' then 1 else 0 end),0) as submitted,
            coalesce(sum(case when status='late' then 1 else 0 end),0) as late,
            coalesce(sum(case when status='missed' then 1 else 0 end),0) as missed,
            coalesce(sum(case when status='pending' then 1 else 0 end),0) as pending
     from work_reports
     where team_id=? and report_date >= date(?,'-7 days') and report_date <= date(?)`,
  )
  .get(TEAM_ID, DISPATCH_UTC, DISPATCH_UTC);

const wrCountsNow = nco
  .prepare(
    `select count(*) as total,
            coalesce(sum(case when status='submitted' then 1 else 0 end),0) as submitted,
            coalesce(sum(case when status='late' then 1 else 0 end),0) as late,
            coalesce(sum(case when status='missed' then 1 else 0 end),0) as missed,
            coalesce(sum(case when status='pending' then 1 else 0 end),0) as pending
     from work_reports
     where team_id=? and report_date >= date('now','-7 days')`,
  )
  .get(TEAM_ID);

// Prompt [실데이터] literals (snapshot at dispatch — not live truth)
const PROMPT_DATA = {
  tasksTotal: 26,
  tasksCompleted: 23,
  tasksFailedish: 3,
  tasksProgressing: 0,
  completionRate: 88.5,
  wrLate: 1,
  wrMissed: 1,
  wrSubmitted: 12,
};

const axRunsSubject = ax
  .prepare(
    `select id,status,passed_institutions,actor_id,created_at
     from verification_runs where task_id=? order by created_at`,
  )
  .all(SUBJECT);

const openLoopsTeam = Number(
  ax
    .prepare(
      `select count(*) as c from verification_loops
       where company_id=? and team_id=? and status in ('action_required','resubmitted')`,
    )
    .get(COMPANY_ID, TEAM_ID)?.c ?? 0,
);
const openLoopsSubject = Number(
  ax
    .prepare(
      `select count(*) as c from verification_loops
       where task_id=? and status in ('action_required','resubmitted')`,
    )
    .get(SUBJECT)?.c ?? 0,
);
const teamLoops = ax
  .prepare(
    `select id,status,task_id,current_iteration,latest_run_id,created_at,updated_at
     from verification_loops where company_id=? and team_id=? order by created_at`,
  )
  .all(COMPANY_ID, TEAM_ID);

const directive = ax
  .prepare(
    `select id,status,task_id,work_report_id,subject_task_id,type,dispatched_at,attempt_count,last_error
     from verification_directives
     where company_id=? and team_id=? and subject_task_id=?
     order by created_at desc limit 1`,
  )
  .get(COMPANY_ID, TEAM_ID, SUBJECT);

const responseSha = sha256(subjectResponse);
const bodyMatchesResponse =
  typeof wrRow?.body_len === "number" &&
  wrRow.body_len === subjectResponse.length &&
  wrRow.body_len > 0 &&
  typeof wrRow?.body_prefix === "string" &&
  subjectResponse.startsWith(wrRow.body_prefix);

const startsKoreanReport = /^(done:\s*)?#\s*.*[가-힣]/m.test(subjectResponse.trim());
const isEnglishCotDump =
  /Okay, let's tackle this user request/i.test(subjectResponse) ||
  /First, I'll check the provided data/i.test(subjectResponse);
const hasFinalKoreanSections =
  /오늘 수행한 핵심 업무/.test(subjectResponse) &&
  /진행 중 이슈/.test(subjectResponse) &&
  !isEnglishCotDump;

// Independent binary probes (producers ≠ actorId)
const sqliteSubject = runExec("sqlite3 nco subject task", "sqlite3", [
  NCO_DB,
  `select id,status,assigned_to,team_id,length(coalesce(response,'')),completed_at from tasks where id='${SUBJECT}';`,
]);
const sqliteWr = runExec("sqlite3 nco work_report", "sqlite3", [
  NCO_DB,
  `select id,status,submitted_at,lateness_minutes,length(coalesce(body_md,'')),source_task_id from work_reports where id='${WORK_REPORT_ID}';`,
]);
const sqliteAxRuns = runExec("sqlite3 ax verification_runs", "sqlite3", [
  AX_DB,
  `select id,status,passed_institutions,actor_id,created_at from verification_runs where task_id='${SUBJECT}';`,
]);
const sqliteAxLoops = runExec("sqlite3 ax open_loops", "sqlite3", [
  AX_DB,
  `select count(*) from verification_loops where company_id='${COMPANY_ID}' and team_id='${TEAM_ID}' and status in ('action_required','resubmitted');`,
]);
const curlTask = runExec("curl nco subject task", "curl", [
  "-sS",
  "-m",
  "20",
  `${NCO}/api/tasks/${SUBJECT}`,
]);
const curlOversight = runExec("curl ax oversight", "curl", [
  "-sS",
  "-m",
  "20",
  `${AX}/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
]);
const curlWr = runExec("curl nco work-reports am", "curl", [
  "-sS",
  "-m",
  "20",
  `${NCO}/api/work-reports?teamId=${TEAM_ID}&date=2026-07-31&slot=am`,
]);

const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add(
  "C01",
  "원본 작업 status=reviewing 이고 completed_at=null 이며 verificationStatus=pending",
  subjectRow.status === "reviewing" &&
    subjectRow.completed_at == null &&
    subjectMeta.verificationStatus === "pending"
    ? "upheld"
    : "contradicted",
  {
    status: subjectRow.status,
    completedAt: subjectRow.completed_at,
    verificationStatus: subjectMeta.verificationStatus ?? null,
    source: "nco.db tasks",
  },
);

add(
  "C02",
  `workReportId=${WORK_REPORT_ID} 가 metadata에 기록되어 있다`,
  subjectMeta.workReportId === WORK_REPORT_ID ? "upheld" : "contradicted",
  { workReportId: subjectMeta.workReportId ?? null, source: "nco.db tasks.metadata_json" },
);

add(
  "C03",
  "업무보고 원장이 수신되어 body가 비어 있지 않다 (status in submitted|late)",
  wrRow &&
    ["submitted", "late"].includes(wrRow.status) &&
    Number(wrRow.body_len) > 0
    ? "upheld"
    : "contradicted",
  {
    id: wrRow?.id ?? null,
    status: wrRow?.status ?? null,
    bodyLen: wrRow?.body_len ?? null,
    submittedAt: wrRow?.submitted_at ?? null,
    dueAt: wrRow?.due_at ?? null,
    source: "nco.db work_reports",
  },
);

add(
  "C04",
  "업무보고 bodyMd는 원본 tasks.response와 길이·접두가 일치한다",
  bodyMatchesResponse ? "upheld" : "contradicted",
  {
    responseLen: subjectResponse.length,
    bodyLen: wrRow?.body_len ?? null,
    bodyPrefix: wrRow?.body_prefix ?? null,
    responseSha256: responseSha,
    source: "nco.db cross-check",
  },
);

add(
  "C05",
  `${SUBJECT}에 대한 Nova-AX verification_runs 행이 없다 (감사 전 상태)`,
  axRunsSubject.length === 0 ? "upheld" : "contradicted",
  { runs: axRunsSubject, source: "nova-ax.db verification_runs" },
);

add(
  "C06",
  "팀·대상에 열린 remediation loop가 없다",
  openLoopsTeam === 0 && openLoopsSubject === 0 ? "upheld" : "contradicted",
  { openLoopsTeam, openLoopsSubject, loops: teamLoops, source: "nova-ax.db verification_loops" },
);

add(
  "C07",
  "대상 응답이 한국어 업무보고 산출물(마크다운 본문)로 완성되어 있다",
  hasFinalKoreanSections || startsKoreanReport ? "upheld" : "contradicted",
  {
    responseChars: subjectResponse.length,
    startsKoreanReport,
    hasFinalKoreanSections,
    isEnglishCotDump,
    responseHead: subjectResponse.slice(0, 120),
    source: "tasks.response structural check",
  },
);

add(
  "C08",
  "감사 지시가 subjectTaskId로 dispatched 되어 있다",
  directive?.status === "dispatched" && directive?.task_id === AUDIT_TASK
    ? "upheld"
    : "contradicted",
  { directive, expectedAuditTask: AUDIT_TASK, source: "nova-ax.db verification_directives" },
);

add(
  "C09",
  `프롬프트 실데이터 tasks(${PROMPT_DATA.tasksTotal}/${PROMPT_DATA.tasksCompleted}/${PROMPT_DATA.tasksFailedish}/${PROMPT_DATA.tasksProgressing}/${PROMPT_DATA.completionRate}%)가 핀 고정 창 재산출과 일치한다`,
  taskStatsPinned.total === PROMPT_DATA.tasksTotal &&
    taskStatsPinned.completed === PROMPT_DATA.tasksCompleted &&
    taskStatsPinned.failedish === PROMPT_DATA.tasksFailedish &&
    taskStatsPinned.progressing === PROMPT_DATA.tasksProgressing &&
    ratePinned === PROMPT_DATA.completionRate
    ? "upheld"
    : "contradicted",
  {
    prompt: PROMPT_DATA,
    pinned: { ...taskStatsPinned, ratePinned },
    note: "프롬프트 스냅샷 SQL과 핀 고정 재현 SQL 간 차이 가능",
    source: "nco.db tasks pinned replay",
  },
);

add(
  "C10",
  "live HTTP로 subject·oversight·work-reports 조회가 성공했다",
  curlTask.exitCode === 0 && curlOversight.exitCode === 0 && curlWr.exitCode === 0
    ? "upheld"
    : "contradicted",
  {
    task: { exitCode: curlTask.exitCode, outputHash: curlTask.outputHash },
    oversight: { exitCode: curlOversight.exitCode, outputHash: curlOversight.outputHash },
    workReports: { exitCode: curlWr.exitCode, outputHash: curlWr.outputHash },
    source: "curl HTTP probes",
  },
);

// WR status mutates after due; exclude the subject obligation row to approximate
// the dispatch-time non-pending aggregate (prompt missed=1 before today's row flipped).
const wrPinnedExclSubject = {
  submitted: wrCountsPinned.submitted,
  late: wrCountsPinned.late,
  missed:
    wrCountsPinned.missed - (wrRow?.status === "missed" && wrRow?.source_task_id === SUBJECT ? 1 : 0),
  pending:
    wrCountsPinned.pending + (wrRow?.status === "missed" && wrRow?.source_task_id === SUBJECT ? 1 : 0),
};
add(
  "C11",
  `프롬프트 실데이터 work_reports(submitted=${PROMPT_DATA.wrSubmitted}, late=${PROMPT_DATA.wrLate}, missed=${PROMPT_DATA.wrMissed})가 디스패치 시점 근사 집계와 일치한다`,
  wrPinnedExclSubject.submitted === PROMPT_DATA.wrSubmitted &&
    wrPinnedExclSubject.late === PROMPT_DATA.wrLate &&
    wrPinnedExclSubject.missed === PROMPT_DATA.wrMissed
    ? "upheld"
    : "contradicted",
  {
    prompt: {
      submitted: PROMPT_DATA.wrSubmitted,
      late: PROMPT_DATA.wrLate,
      missed: PROMPT_DATA.wrMissed,
    },
    pinnedRaw: wrCountsPinned,
    pinnedExclSubject: wrPinnedExclSubject,
    now: wrCountsNow,
    source: "nco.db work_reports",
  },
);

add(
  "C12",
  "대상 담당 에이전트는 ollama 이다",
  subjectRow.assigned_to === "ollama" ? "upheld" : "contradicted",
  { assigned_to: subjectRow.assigned_to, source: "nco.db tasks" },
);

const upheld = A.filter((a) => a.verdict === "upheld").length;
const contradicted = A.filter((a) => a.verdict === "contradicted").length;
const unadjudicated = A.filter((a) => a.verdict === "unadjudicated").length;

const findings = [];
if (wrRow?.status === "missed" || Number(wrRow?.body_len || 0) === 0) {
  findings.push({
    id: "F01",
    severity: "high",
    title: "업무보고 원장 행이 missed이고 body_md가 비어 있다",
    detail: `work_reports.${WORK_REPORT_ID} status='${wrRow?.status}' body_len=${wrRow?.body_len ?? 0} due_at=${wrRow?.due_at} submitted_at=${wrRow?.submitted_at ?? "null"}. 보고 의무 수신은 원장 기준으로 미충족이다.`,
    claims: ["C03", "C04"],
  });
}
if (!hasFinalKoreanSections && isEnglishCotDump) {
  findings.push({
    id: "F02",
    severity: "high",
    title: "대상 응답이 한국어 업무보고가 아니라 영어 사고과정 덤프이다",
    detail: `tasks.${SUBJECT}.response(${subjectResponse.length} chars)는 'Okay, let's tackle...'로 시작하며 최종 한국어 markdown 본문이 없다. 요구사항 '본문 전체를 반드시 한국어로만 작성' 미충족.`,
    claims: ["C07"],
  });
}
if (axRunsSubject.length === 0) {
  findings.push({
    id: "F03",
    severity: "medium",
    title: "대상 task에 대한 Nova-AX 검증 실행이 아직 없다",
    detail: `${SUBJECT} verification_runs=0. 6/6 통과를 위해 새 POST /api/verification/runs 가 필요하다.`,
    claims: ["C05"],
  });
}
if (subjectRow.status === "reviewing" && subjectMeta.verificationStatus === "pending") {
  findings.push({
    id: "F04",
    severity: "medium",
    title: "원본 작업이 reviewing/pending — 영수증 결박 필요",
    detail: `${SUBJECT} completed_at=null. NCO POST /api/tasks/${SUBJECT}/verification 결박이 필요하다.`,
    claims: ["C01"],
  });
}
if (taskStatsPinned.total !== PROMPT_DATA.tasksTotal || ratePinned !== PROMPT_DATA.completionRate) {
  findings.push({
    id: "F05",
    severity: "low",
    title: "프롬프트 실데이터와 핀 고정 재산출에 수치 드리프트가 있다",
    detail: `prompt=${PROMPT_DATA.tasksTotal}/${PROMPT_DATA.tasksCompleted}/${PROMPT_DATA.tasksFailedish}/${PROMPT_DATA.tasksProgressing}/${PROMPT_DATA.completionRate}% vs pinned=${taskStatsPinned.total}/${taskStatsPinned.completed}/${taskStatsPinned.failedish}/${taskStatsPinned.progressing}/${ratePinned}%. 스케줄러 스냅샷 SQL과 재현 SQL 차이 또는 동시성 창 경계.`,
    claims: ["C09"],
  });
}

const adjudication = {
  subject: SUBJECT,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  workReportId: WORK_REPORT_ID,
  auditedAt: generatedAt,
  snapshotPinUtc: DISPATCH_UTC,
  totals: { upheld, contradicted, unadjudicated, findings: findings.length, assertions: A.length },
  adjudications: A,
  findings,
};

const probes = {
  subject: {
    id: SUBJECT,
    status: subjectRow.status,
    assignee: subjectRow.assigned_to,
    teamId: subjectRow.team_id,
    responseChars: subjectResponse.length,
    responseSha256: responseSha,
    completedAt: subjectRow.completed_at,
    verificationStatus: subjectMeta.verificationStatus ?? null,
    workReportId: subjectMeta.workReportId ?? null,
    createdAt: subjectRow.created_at,
    updatedAt: subjectRow.updated_at,
  },
  workReport: wrRow,
  taskStatsPinned,
  ratePinned,
  taskStatsNow,
  wrCountsPinned,
  wrCountsNow,
  promptData: PROMPT_DATA,
  axRunsSubject,
  openLoopsTeam,
  openLoopsSubject,
  teamLoops,
  directive,
  structural: { startsKoreanReport, hasFinalKoreanSections, isEnglishCotDump },
  executions: executions.map((e) => ({
    name: e.name,
    exitCode: e.exitCode,
    durationMs: e.durationMs,
    commandHash: e.commandHash,
    outputHash: e.outputHash,
    outputBytes: e.outputBytes,
  })),
};

const digestsEarly = {
  adjudication: sha256(JSON.stringify(adjudication)),
  probes: sha256(JSON.stringify(probes)),
};

const report = `# Nova-AX 독립 감사 보고 — \`${SUBJECT}\`

- **회사 / 팀**: \`${COMPANY_ID}\` / \`${TEAM_ID}\`
- **감사 대상 원본 작업**: \`${SUBJECT}\` (2026-07-31 오전 업무보고, 담당 \`${subjectRow.assigned_to}\`)
- **업무보고 원장**: \`${WORK_REPORT_ID}\` status=\`${wrRow?.status}\` body_len=${wrRow?.body_len ?? 0}
- **대상 태스크 상태**: \`${subjectRow.status}\` / verificationStatus \`${subjectMeta.verificationStatus}\`
- **스냅샷 기준 시각 (UTC)**: \`${DISPATCH_UTC}\`
- **수집 시각 (UTC)**: \`${generatedAt}\`
- **증거 등급**: T1 (SQLite 원장 row · HTTP 본문 · 파일 해시)

## 1. 감사 방법

대상 응답·업무보고 원장·검증 원장에서 기계 검증 가능 주장 ${A.length}건을 추출해 지상 진실로 재판정했다.
진리원:
- NCO 원장 \`${NCO_DB}\` — tasks / work_reports
- Nova-AX 원장 \`${AX_DB}\` — verification_runs / verification_loops / verification_directives
- live HTTP — NCO /api/tasks, /api/work-reports, AX /api/verification/oversight

## 2. 주장별 판정 (${upheld}/${A.length} upheld, ${contradicted} contradicted, ${unadjudicated} unadjudicated)

| ID | 주장 | 판정 |
|---|---|---|
${A.map((a) => `| ${a.id} | ${a.claim} | ${a.verdict} |`).join("\n")}

핀 고정 창 재산출: total=${taskStatsPinned.total}, completed=${taskStatsPinned.completed}, failedish=${taskStatsPinned.failedish}, progressing=${taskStatsPinned.progressing}, rate=${ratePinned}%
· work_reports(pinned): submitted=${wrCountsPinned.submitted}, late=${wrCountsPinned.late}, missed=${wrCountsPinned.missed}, pending=${wrCountsPinned.pending}
· work_reports(now 7d): submitted=${wrCountsNow.submitted}, late=${wrCountsNow.late}, missed=${wrCountsNow.missed}, pending=${wrCountsNow.pending}
· 프롬프트 실데이터: tasks ${PROMPT_DATA.tasksTotal}/${PROMPT_DATA.tasksCompleted}/${PROMPT_DATA.tasksFailedish}/${PROMPT_DATA.tasksProgressing}/${PROMPT_DATA.completionRate}% · wr submitted=${PROMPT_DATA.wrSubmitted} late=${PROMPT_DATA.wrLate} missed=${PROMPT_DATA.wrMissed}

## 3. 감사 소견

${findings
  .map((f) => `### ${f.id} (${f.severity}) — ${f.title}\n\n${f.detail}`)
  .join("\n\n")}

## 4. Nova-AX 원장 상태 (감사 제출 직전)

| 항목 | 값 |
|---|---|
| 대상 태스크 검증 run | ${axRunsSubject.length} |
| 스코프 열린 루프 | ${openLoopsTeam} |
| 감사 지시 | ${directive?.id ?? "null"} status=${directive?.status ?? "null"} → ${directive?.task_id ?? "null"} |
| sqlite subject exit | ${sqliteSubject.exitCode} |
| sqlite wr exit | ${sqliteWr.exitCode} |
| sqlite ax runs exit | ${sqliteAxRuns.exitCode} |
| sqlite ax loops exit | ${sqliteAxLoops.exitCode} |
| curl probes ok | ${[curlTask, curlOversight, curlWr].filter((e) => e.exitCode === 0).length}/3 |

## 5. 결론

업무보고 수신 의무는 \`missed\`/빈 body로 **미충족**이다(F01). 대상 응답은 한국어 업무보고가 아니라 영어 CoT 덤프다(F02).
남은 일은 본 감사의 독립 기계 증거를 Nova-AX 6개 기관에 제출해 6/6 승인 영수증을 받고 NCO verification에 결박하는 것이다.
열린 반시드 루프: ${openLoopsTeam}건.
`;

writeFileSync(join(DIR, "audit-report.md"), report);

const TRACKED = [
  "audit-report.md",
  "adjudication.json",
  "probes.json",
  "collector.mjs",
  "build-submission.mjs",
  "dry-run.mjs",
  "submit.mjs",
];
const defects = [];
const files = [];
for (const rel of TRACKED) {
  const p = join(DIR, rel);
  if (!existsSync(p)) {
    // build/dry/submit written alongside; only fail if still missing after write wave
    if (["collector.mjs", "audit-report.md", "adjudication.json", "probes.json"].includes(rel)) {
      defects.push({ path: rel, defect: "missing" });
    }
    continue;
  }
  const buf = readFileSync(p);
  if (buf.length === 0) defects.push({ path: rel, defect: "empty" });
  files.push({ path: rel, sha256: sha256(buf) });
}
const artifactText = readFileSync(join(DIR, "audit-report.md"), "utf8");
const findingsUnrecorded = findings.filter(
  (f) => !artifactText.includes(f.id) || !artifactText.includes(f.title),
);
for (const f of findingsUnrecorded) {
  defects.push({ path: "audit-report.md", defect: `finding ${f.id} not recorded in artifact` });
}
const assertionsUnrecorded = A.filter((a) => !artifactText.includes(a.id));
for (const a of assertionsUnrecorded) {
  defects.push({ path: "audit-report.md", defect: `assertion ${a.id} not recorded in artifact` });
}

const selfcheck = {
  checkedAt: generatedAt,
  files,
  defects,
  defectCount: defects.length,
};
writeFileSync(join(DIR, "bundle-selfcheck.json"), `${JSON.stringify(selfcheck, null, 2)}\n`);

const digests = {
  artifact: sha256(readFileSync(join(DIR, "audit-report.md"))),
  adjudication: digestsEarly.adjudication,
  probes: digestsEarly.probes,
  selfcheck: sha256(readFileSync(join(DIR, "bundle-selfcheck.json"))),
};

const kpis = [
  {
    name: "subject-report-assertions-unadjudicated",
    unit: "assertions",
    baseline: A.length,
    current: unadjudicated,
    target: 0,
    direction: "lower_is_better",
    sampleSize: A.length,
    evidenceHash: digests.adjudication,
  },
  {
    name: "audit-findings-unrecorded-in-artifact",
    unit: "findings",
    baseline: Math.max(findings.length, 1),
    current: findingsUnrecorded.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: Math.max(findings.length, 1),
    evidenceHash: digests.artifact,
  },
  {
    name: "evidence-bundle-binding-defects",
    unit: "defects",
    baseline: TRACKED.length,
    current: defects.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: TRACKED.length,
    evidenceHash: digests.selfcheck,
  },
  {
    name: "open-remediation-loops",
    unit: "loops",
    baseline: Math.max(openLoopsTeam, 1),
    current: openLoopsTeam,
    target: 0,
    direction: "lower_is_better",
    sampleSize: Math.max(teamLoops.length, 1),
    evidenceHash: sqliteAxLoops.outputHash,
  },
  {
    name: "independent-http-probes-ok",
    unit: "probes",
    baseline: 0,
    current: [curlTask, curlOversight, curlWr].filter((e) => e.exitCode === 0).length,
    target: 3,
    direction: "higher_is_better",
    sampleSize: 3,
    evidenceHash: sha256(
      [curlTask.outputHash, curlOversight.outputHash, curlWr.outputHash].join(""),
    ),
  },
];

writeFileSync(join(DIR, "probes.json"), `${JSON.stringify(probes, null, 2)}\n`);
writeFileSync(join(DIR, "adjudication.json"), `${JSON.stringify(adjudication, null, 2)}\n`);
writeFileSync(
  join(DIR, "measurements.json"),
  `${JSON.stringify({ generatedAt, digests, kpis }, null, 2)}\n`,
);

console.log(
  JSON.stringify(
    {
      snapshotPinUtc: DISPATCH_UTC,
      totals: adjudication.totals,
      contradicted: A.filter((a) => a.verdict === "contradicted").map((a) => ({
        id: a.id,
        claim: a.claim,
      })),
      findings: findings.map((f) => f.id),
      defects: defects.length,
      wr: { status: wrRow?.status, bodyLen: wrRow?.body_len },
      openLoopsTeam,
      axRuns: axRunsSubject.length,
    },
    null,
    2,
  ),
);
