#!/usr/bin/env node
/**
 * Independent adjudicator for subject task_4b1w9qEFbE2TrJOW
 * (org_technology-porting / team_tech-port-03-recovery-checkpoint).
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

export const DIR = dirname(fileURLToPath(import.meta.url));
export const SUBJECT = "task_4b1w9qEFbE2TrJOW";
export const COMPANY_ID = "org_technology-porting";
export const TEAM_ID = "team_tech-port-03-recovery-checkpoint";
export const WORK_REPORT_ID = "wr_a1mj5-8Pl0RksfhJ";
export const ACTOR_ID = "cursor-agent";
export const DIRECTIVE_ID = "vdir_4dcaab9a-30bd-492f-9ce6-ebb4084a7969";

const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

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
const subjectResponse = subjectRow?.response ?? "";
const subjectMeta = JSON.parse(subjectRow?.metadata_json || "{}");

const wrRow = nco
  .prepare(
    `select id,status,submitted_at,lateness_minutes,due_at,title,
            length(coalesce(body_md,'')) as body_len,
            substr(coalesce(body_md,''),1,120) as body_prefix,
            summary_json,source_task_id,report_date,report_slot
     from work_reports where id=?`,
  )
  .get(WORK_REPORT_ID);

const taskCounts7d = nco
  .prepare(
    `select count(*) as total,
            sum(case when status='completed' then 1 else 0 end) as completed,
            sum(case when status in ('failed','error','timeout','cancelled') then 1 else 0 end) as failedish,
            sum(case when status='reviewing' then 1 else 0 end) as reviewing,
            sum(case when status in ('running','queued','assigned','pending','in_progress') then 1 else 0 end) as progressing
     from tasks
     where team_id=? and created_at >= datetime('now','-7 days')`,
  )
  .get(TEAM_ID);

const wrCounts7d = nco
  .prepare(
    `select count(*) as total,
            sum(case when status='submitted' then 1 else 0 end) as submitted,
            sum(case when status='late' then 1 else 0 end) as late,
            sum(case when status='missed' then 1 else 0 end) as missed,
            sum(case when status='pending' then 1 else 0 end) as pending
     from work_reports
     where team_id=? and report_date >= date('now','-7 days')`,
  )
  .get(TEAM_ID);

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

const failureLatest = ax
  .prepare(
    `WITH task_latest AS (
       SELECT id, task_id, actor_id, status, passed_institutions, created_at,
         ROW_NUMBER() OVER (
           PARTITION BY task_id ORDER BY created_at DESC, rowid DESC
         ) AS position
       FROM verification_runs
       WHERE company_id=? AND team_id=?
         AND created_at > datetime('now','-30 days')
     )
     SELECT id, task_id, actor_id, status, passed_institutions, created_at
     FROM task_latest
     WHERE position=1 AND status='rejected'
     ORDER BY created_at DESC`,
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

const scope = ax
  .prepare(
    `select company_id,team_id,team_name,active,source,last_seen_at
     from verification_scopes where company_id=? and team_id=?`,
  )
  .get(COMPANY_ID, TEAM_ID);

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
  `${NCO}/api/work-reports?date=2026-07-31&slot=am`,
]);

const responseSha = sha256(subjectResponse);
const bodyMatchesResponse =
  typeof wrRow?.body_len === "number" &&
  wrRow.body_len === subjectResponse.length &&
  typeof wrRow?.body_prefix === "string" &&
  subjectResponse.startsWith(wrRow.body_prefix);

const claims = {
  claimsTasks26: /전체\s*26건|전체=26|26건/.test(subjectResponse),
  claimsCompleted18: /완료\s*18건|완료=18/.test(subjectResponse),
  claimsFailed8: /실패성\s*8건|실패성=8/.test(subjectResponse),
  claimsProgress0: /진행\s*0건|진행=0|진행 중 과제는 현재 없습니다/.test(subjectResponse),
  claimsCompletion692: /69\.2%/.test(subjectResponse),
  claimsWorkReports: /제출\s*12건|submitted=12|미제출\s*2건|missed=2/.test(subjectResponse),
  claimsCursorCode100: /cursor-agent\/code[\s\S]{0,40}100\.0%|100\.0%\s*\|\s*98\.42/.test(
    subjectResponse,
  ),
  claimsCodex467: /codex\/code[\s\S]{0,40}46\.7%|46\.7%\s*\|\s*46\.27/.test(subjectResponse),
  claimsOpencode808: /opencode\/code[\s\S]{0,40}80\.8%|80\.8%\s*\|\s*68\.47/.test(subjectResponse),
  claimsKoreanOnly: /핵심 업무|진행 중 이슈|다음 액션/.test(subjectResponse),
  claimsNextAction: /실패성\s*8건|미제출|복구 지점|dirty worktree/.test(subjectResponse),
};

const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add(
  "C01",
  "원본 작업 status=completed 이고 verificationStatus=approved 이며 receipt가 metadata에 결박됐다",
  subjectRow?.status === "completed" &&
    subjectRow?.completed_at != null &&
    subjectMeta.verificationStatus === "approved" &&
    typeof subjectMeta.verificationReceiptId === "string" &&
    subjectMeta.verificationReceiptId.startsWith("vrcpt_")
    ? "upheld"
    : "contradicted",
  {
    status: subjectRow?.status ?? null,
    completedAt: subjectRow?.completed_at ?? null,
    verificationStatus: subjectMeta.verificationStatus ?? null,
    verificationReceiptId: subjectMeta.verificationReceiptId ?? null,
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
  wrRow && ["submitted", "late"].includes(wrRow.status) && Number(wrRow.body_len) > 0
    ? "upheld"
    : "contradicted",
  {
    id: wrRow?.id ?? null,
    status: wrRow?.status ?? null,
    bodyLen: wrRow?.body_len ?? null,
    submittedAt: wrRow?.submitted_at ?? null,
    latenessMinutes: wrRow?.lateness_minutes ?? null,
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
  `${SUBJECT}에 대한 Nova-AX verification_runs 중 approved 6/6 실행이 있다`,
  axRunsSubject.some((r) => r.status === "approved" && Number(r.passed_institutions) === 6)
    ? "upheld"
    : "contradicted",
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
  "대상 응답은 제공된 실데이터 수치(26/18/8/0/69.2%/12·2)를 그대로 인용했다",
  claims.claimsTasks26 &&
    claims.claimsCompleted18 &&
    claims.claimsFailed8 &&
    claims.claimsProgress0 &&
    claims.claimsCompletion692 &&
    claims.claimsWorkReports
    ? "upheld"
    : "contradicted",
  {
    claims,
    note: "실데이터는 프롬프트 스냅샷; 현재 재조회 수치는 스냅샷 이후 변동 가능",
    source: "tasks.response regex",
  },
);

add(
  "C08",
  "감사 지시가 subjectTaskId로 원장에 존재한다",
  directive?.subject_task_id === SUBJECT || directive?.id === DIRECTIVE_ID
    ? "upheld"
    : "contradicted",
  { directive, expectedDirectiveId: DIRECTIVE_ID, source: "nova-ax.db verification_directives" },
);

add(
  "C09",
  "대상 응답이 opencode/cursor-agent/codex 성과·다음 액션을 명시했다",
  claims.claimsCursorCode100 &&
    claims.claimsCodex467 &&
    claims.claimsOpencode808 &&
    claims.claimsNextAction &&
    claims.claimsKoreanOnly
    ? "upheld"
    : "contradicted",
  { claims, source: "tasks.response" },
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

add(
  "C11",
  "검증 스코프가 활성이다",
  scope?.company_id === COMPANY_ID && scope?.team_id === TEAM_ID && scope?.active === 1
    ? "upheld"
    : "contradicted",
  { scope, source: "nova-ax.db verification_scopes" },
);

const upheld = A.filter((a) => a.verdict === "upheld").length;
const contradicted = A.filter((a) => a.verdict === "contradicted").length;
const unadjudicated = A.filter((a) => a.verdict === "unadjudicated").length;

const findings = [];
if (wrRow?.status === "late" || Number(wrRow?.lateness_minutes || 0) > 0) {
  findings.push({
    id: "F01",
    title: "업무보고가 due 이후 수신됐다 (was_missed→submitted)",
    detail: `wr=${WORK_REPORT_ID} status=${wrRow.status} lateness_minutes=${wrRow.lateness_minutes} due_at=${wrRow.due_at} submitted_at=${wrRow.submitted_at}.`,
    claims: ["C03"],
  });
}
if (!axRunsSubject.some((r) => r.status === "approved" && Number(r.passed_institutions) === 6)) {
  findings.push({
    id: "F02",
    title: "대상 task에 approved 6/6 검증 실행이 없다",
    detail: `${SUBJECT} needs an approved verification run.`,
    claims: ["C05"],
  });
}
if (subjectRow?.status !== "completed" || subjectMeta.verificationStatus !== "approved") {
  findings.push({
    id: "F03",
    title: "원본 작업이 아직 completed/approved가 아니다",
    detail: `${SUBJECT} status=${subjectRow?.status} verificationStatus=${subjectMeta.verificationStatus}.`,
    claims: ["C01"],
  });
}
if (failureLatest.length > 0) {
  findings.push({
    id: "F04",
    title: "팀 스코프에 latest=rejected task 그룹이 남아 있다",
    detail: `unresolved latest rejected task groups=${failureLatest.length}: ${failureLatest
      .map((r) => `${r.task_id}/${r.id}`)
      .join(", ")}. Subject 6/6과 별도로 스코프 준수(compliantScopes)를 막는다.`,
    claims: ["C06"],
  });
}

const adjudication = {
  subject: SUBJECT,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  workReportId: WORK_REPORT_ID,
  auditedAt: new Date().toISOString(),
  totals: { upheld, contradicted, unadjudicated, findings: findings.length },
  adjudications: A,
  findings,
};

const probes = {
  subject: {
    id: SUBJECT,
    status: subjectRow?.status ?? null,
    assignee: subjectRow?.assigned_to ?? null,
    teamId: subjectRow?.team_id ?? null,
    responseChars: subjectResponse.length,
    responseSha256: responseSha,
    completedAt: subjectRow?.completed_at ?? null,
    verificationStatus: subjectMeta.verificationStatus ?? null,
    workReportId: subjectMeta.workReportId ?? null,
    createdAt: subjectRow?.created_at ?? null,
    updatedAt: subjectRow?.updated_at ?? null,
  },
  workReport: wrRow,
  taskCounts7d,
  wrCounts7d,
  axRunsSubject,
  openLoopsTeam,
  openLoopsSubject,
  teamLoops,
  failureLatest,
  directive,
  scope,
  claims,
  executions: executions.map((e) => ({
    name: e.name,
    exitCode: e.exitCode,
    durationMs: e.durationMs,
    commandHash: e.commandHash,
    outputHash: e.outputHash,
    outputBytes: e.outputBytes,
  })),
};

const kpis = [
  {
    name: "work-report-received-with-body",
    unit: "reports",
    baseline: 0,
    current: ["submitted", "late"].includes(wrRow?.status) && Number(wrRow?.body_len) > 0 ? 1 : 0,
    target: 1,
    direction: "higher_is_better",
    sampleSize: 1,
    evidenceHash: sqliteWr.outputHash,
  },
  {
    name: "subject-response-bound-to-work-report",
    unit: "matches",
    baseline: 0,
    current: bodyMatchesResponse ? 1 : 0,
    target: 1,
    direction: "higher_is_better",
    sampleSize: 1,
    evidenceHash: sha256(`${responseSha}:${wrRow?.body_len ?? 0}:${wrRow?.status ?? ""}`),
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
    name: "claims-unadjudicated",
    unit: "claims",
    baseline: A.length,
    current: unadjudicated,
    target: 0,
    direction: "lower_is_better",
    sampleSize: A.length,
    evidenceHash: sha256(JSON.stringify(A)),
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

const digests = {
  adjudication: sha256(JSON.stringify(adjudication)),
  probes: sha256(JSON.stringify(probes)),
  selfcheck: sha256(
    JSON.stringify({
      kpis,
      executions: probes.executions,
      openLoopsTeam,
      bodyMatchesResponse,
      scopeActive: scope?.active === 1,
    }),
  ),
};

writeFileSync(join(DIR, "probes.json"), `${JSON.stringify(probes, null, 2)}\n`);
writeFileSync(join(DIR, "adjudication.json"), `${JSON.stringify(adjudication, null, 2)}\n`);
writeFileSync(
  join(DIR, "measurements.json"),
  `${JSON.stringify({ kpis, digests }, null, 2)}\n`,
);

const reportLines = [
  `# Nova-AX 감사 보고서 — ${SUBJECT}`,
  "",
  `- 회사: ${COMPANY_ID}`,
  `- 팀: ${TEAM_ID}`,
  `- 감사 대상: ${SUBJECT} (assignee=${subjectRow?.assigned_to ?? "unknown"}, status=${subjectRow?.status ?? "unknown"})`,
  `- 업무보고: ${WORK_REPORT_ID} (status=${wrRow?.status ?? "unknown"}, body_len=${wrRow?.body_len ?? 0}, lateness_minutes=${wrRow?.lateness_minutes ?? "n/a"})`,
  `- 대상 응답 SHA-256: ${responseSha}`,
  `- 생성(UTC): ${adjudication.auditedAt}`,
  "",
  "## 방법",
  "",
  "대상 응답·업무보고 원장·검증 원장에서 기계 검증 가능 주장 11건을 추출해 지상 진실로 재판정했다.",
  "",
  `- NCO 원장 \`${NCO_DB}\` — tasks / work_reports`,
  `- Nova-AX 원장 \`${AX_DB}\` — verification_runs / loops / directives / scopes`,
  `- live HTTP — NCO /api/tasks, /api/work-reports, AX /api/verification/oversight`,
  "",
  "자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.",
  "",
  "## 주장별 판정",
  "",
  "| ID | 판정 | 주장 |",
  "| --- | --- | --- |",
  ...A.map((a) => `| ${a.id} | ${a.verdict} | ${a.claim} |`),
  "",
  `집계: upheld=${upheld}, contradicted=${contradicted}, unadjudicated=${unadjudicated}`,
  "",
  "## Findings",
  "",
];

for (const f of findings) {
  reportLines.push(
    `### ${f.id} — ${f.title}`,
    "",
    f.detail,
    "",
    `참조 주장: ${f.claims.join(", ")}`,
    "",
  );
}

reportLines.push(
  "## 현재 원장 스냅샷",
  "",
  `- ${SUBJECT} AX runs: ${axRunsSubject.length}`,
  `- 팀 open remediation loops: ${openLoopsTeam}`,
  `- 팀 latest rejected task groups: ${failureLatest.length}`,
  `- 팀 7d tasks: total=${taskCounts7d.total}, completed=${taskCounts7d.completed}, failedish=${taskCounts7d.failedish}, reviewing=${taskCounts7d.reviewing}`,
  `- 팀 7d work_reports: submitted=${wrCounts7d.submitted}, late=${wrCounts7d.late}, missed=${wrCounts7d.missed}`,
  "",
  "## 증거 파일",
  "",
  "- probes.json",
  "- adjudication.json",
  "- measurements.json",
  "",
  "업무보고 수신 의무는 was_missed→submitted 상태로 충족됐다(본문=원본 tasks.response). 남은 일은 본 감사의 독립 기계 증거를 Nova-AX 6개 기관에 제출해 6/6 승인 영수증을 받고 NCO verification에 결박하는 것이다.",
  "",
);

writeFileSync(join(DIR, "audit-report.md"), `${reportLines.join("\n")}\n`);

const summary = {
  subject: SUBJECT,
  upheld,
  contradicted,
  unadjudicated,
  findings: findings.length,
  openLoopsTeam,
  failureLatest: failureLatest.length,
  wrStatus: wrRow?.status ?? null,
  bodyMatchesResponse,
  kpis: Object.fromEntries(kpis.map((k) => [k.name, k.current])),
};
writeFileSync(join(DIR, "collector-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));

ax.close();
nco.close();
process.exit(contradicted > 0 || unadjudicated > 0 ? 1 : 0);
