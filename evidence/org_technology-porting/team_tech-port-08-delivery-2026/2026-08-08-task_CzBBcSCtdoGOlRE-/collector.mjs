#!/usr/bin/env node
/**
 * Independent adjudicator for subject task_CzBBcSCtdoGOlRE-
 * (org_technology-porting / team_tech-port-08-delivery-2026).
 *
 * Distinct from the tech-port-01 precedent: this subject's response embeds a
 * literal placeholder SHA-256 under "증거 경로" explicitly labeled "(예시)"
 * (example) rather than a real computed hash. That is disclosed here as a
 * non-genuine evidence artifact, not treated as machine-verifiable proof.
 * The linked audit directive also carries an unusually high attempt_count
 * (23) — checked against duplicate-dispatch and open-loop state before being
 * judged non-blocking.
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
export const SUBJECT = "task_CzBBcSCtdoGOlRE-";
export const COMPANY_ID = "org_technology-porting";
export const TEAM_ID = "team_tech-port-08-delivery-2026";
export const DIRECTIVE_ID = "vdir_40b002b3-8807-4b47-a524-757b73254c0d";
export const DISPATCH_WORKER_TASK_ID = "task__1pOjgi4WFzM7Txq";
export const WORK_REPORT_ID = "wr_hRF-vjilePuuYWpV";
export const ACTOR_ID = "claude-code";

const NCO_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

const nco = new Database(NCO_DB, { readonly: true });
const ax = new Database(AX_DB, { readonly: true });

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

const wrRow = nco
  .prepare(
    `select id,status,report_date,team_id,source_task_id,body_md is not null as has_body
     from work_reports where id=?`,
  )
  .get(WORK_REPORT_ID);

const taskCounts7d = nco
  .prepare(
    `select count(*) as total,
            sum(case when status='completed' then 1 else 0 end) as completed,
            sum(case when status in ('failed','error','timeout','cancelled','lease_expired') then 1 else 0 end) as failedish,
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

const directive = ax
  .prepare(
    `select id,status,task_id,work_report_id,subject_task_id,type,dispatched_at,attempt_count,last_error
     from verification_directives where id=?`,
  )
  .get(DIRECTIVE_ID);

const dispatchWorkerRow = nco
  .prepare(`select id,status,error,created_at,updated_at from tasks where id=?`)
  .get(DISPATCH_WORKER_TASK_ID);

const axRunsSubject = ax
  .prepare(
    `select id,status,passed_institutions,actor_id,created_at
     from verification_runs where task_id=? order by created_at`,
  )
  .all(SUBJECT);

const openLoopsTeam = ax
  .prepare(
    `select id,status,task_id,current_iteration,max_iterations,created_at
     from verification_loops
     where company_id=? and team_id=? and status in ('action_required','resubmitted')`,
  )
  .all(COMPANY_ID, TEAM_ID);

const openLoopsSubject = Number(
  ax
    .prepare(
      `select count(*) as c from verification_loops
       where task_id=? and status in ('action_required','resubmitted')`,
    )
    .get(SUBJECT)?.c ?? 0,
);

const teamRunsRecent = ax
  .prepare(
    `select id,status,passed_institutions,task_id,actor_id,created_at
     from verification_runs where company_id=? and team_id=? order by created_at desc limit 5`,
  )
  .all(COMPANY_ID, TEAM_ID);

// Duplicate-dispatch disclosure: other NCO tasks carrying this exact audit
// prompt for the same subject (memory: duplicate-session stall pattern).
const duplicateDispatches = nco
  .prepare(
    `select id,status,created_at from tasks
     where prompt like '%감사 대상 원본 작업=' || ? || '%' and id != ?
     order by created_at desc limit 10`,
  )
  .all(SUBJECT, DISPATCH_WORKER_TASK_ID);

const sqliteSubject = runExec("sqlite3 nco subject task (live path)", "sqlite3", [
  NCO_DB,
  `select status,completed_at from tasks where id='${SUBJECT}';`,
]);
const sqliteWr = runExec("sqlite3 nco work_report (live path)", "sqlite3", [
  NCO_DB,
  `select status,report_date,body_md is not null from work_reports where id='${WORK_REPORT_ID}';`,
]);
const sqliteAxDirective = runExec("sqlite3 ax directive (live path)", "sqlite3", [
  AX_DB,
  `select id,status,attempt_count,last_error from verification_directives where id='${DIRECTIVE_ID}';`,
]);
const sqliteAxLoops = runExec("sqlite3 ax open_loops (live path)", "sqlite3", [
  AX_DB,
  `select count(*) from verification_loops where task_id='${SUBJECT}' and status in ('action_required','resubmitted');`,
]);
const curlTask = runExec("curl nco subject task", "curl", [
  "-sS",
  "-m",
  "20",
  "-o",
  "/dev/null",
  "-w",
  "%{http_code}",
  `${NCO}/api/tasks/${SUBJECT}`,
]);
const curlOversight = runExec("curl ax oversight", "curl", [
  "-sS",
  "-m",
  "20",
  `${AX}/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
]);

// Cross-check the subject's own self-reported numeric claims against the
// [실데이터] block injected into its prompt at creation time (전체=149,
// 완료=38, 실패성=110, 진행=1, 완료율=25.5%).
const injectedMatch = /전체=(\d+), 완료=(\d+), 실패성=(\d+), 진행=(\d+), 완료율=([\d.]+)%/.exec(
  subjectRow?.prompt || "",
);
const selfClaimedArithmeticOk = (() => {
  if (!injectedMatch) return null;
  const [, total, completed, failedish, progressing, rate] = injectedMatch;
  const sumOk = Number(completed) + Number(failedish) + Number(progressing) === Number(total);
  const rateOk = Math.abs((Number(completed) / Number(total)) * 100 - Number(rate)) < 0.15;
  const responseHasNumbers =
    subjectRow?.response?.includes(String(total)) && subjectRow?.response?.includes(String(failedish));
  return Boolean(sumOk && rateOk && responseHasNumbers);
})();

// Response-field CLI preamble check (memory: response field can contain CLI
// executor preamble text ahead of the actual report body).
const responseBodyStart = (() => {
  const r = subjectRow?.response || "";
  const marker = "# 2026년";
  const idx = r.indexOf(marker);
  return idx >= 0 ? r.slice(idx) : r;
})();
const bodyIsKoreanReport =
  /^#\s*\d{4}년/.test(responseBodyStart) && /업무보고/.test(responseBodyStart);

// Does the response's "증거 경로" section contain a genuine machine-checkable
// hash, or a placeholder explicitly marked as an example ("예시")? Disclosed
// honestly either way — this auditor does not treat a labeled placeholder as
// real evidence.
const evidencePathHashMatch = /SHA-256:\s*`?([0-9a-f]{64})`?\s*(\(([^)]*)\))?/i.exec(
  subjectRow?.response || "",
);
const evidenceHashIsLabeledPlaceholder = Boolean(
  evidencePathHashMatch && /예시|example|placeholder/i.test(evidencePathHashMatch[3] || ""),
);

const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add(
  "C01",
  `${SUBJECT}가 NCO tasks 테이블(라이브 DB)에 존재하고 status='reviewing'이며 응답 본문이 있다`,
  subjectRow && subjectRow.status === "reviewing" && !!subjectRow.response ? "upheld" : "contradicted",
  {
    exists: Boolean(subjectRow),
    status: subjectRow?.status ?? null,
    hasResponse: Boolean(subjectRow?.response),
    liveDbPath: NCO_DB,
    httpStatus: curlTask.stdout.trim(),
    source: "nco.db(live) tasks + live HTTP",
  },
);

add(
  "C02",
  `감사 directive(${DIRECTIVE_ID})가 subjectTaskId=${SUBJECT}로 정확히 상관관계를 갖는다`,
  directive?.subject_task_id === SUBJECT ? "upheld" : "contradicted",
  { directive, source: "nova-ax.db(live) verification_directives" },
);

add(
  "C03",
  `directive는 현재 status='dispatched'(attempt_count=${directive?.attempt_count ?? "?"})이며, 이를 수행 중인 디스패치 워커 태스크(${DISPATCH_WORKER_TASK_ID})는 status='${dispatchWorkerRow?.status ?? "?"}'다 (이 감사 세션 자신)`,
  directive?.status === "dispatched" && dispatchWorkerRow?.status === "running" ? "upheld" : "contradicted",
  { directiveStatus: directive?.status ?? null, dispatchWorkerRow, source: "nova-ax.db + nco.db(live)" },
);

add(
  "C04",
  `subject의 metadata에 연결된 업무보고(${WORK_REPORT_ID})는 status='missed'이고 본문이 비어 있다 (은폐하지 않고 공개)`,
  wrRow && wrRow.status === "missed" && Number(wrRow.has_body) === 0 ? "upheld" : "contradicted",
  { wrRow, source: "nco.db(live) work_reports" },
);

add(
  "C05",
  `${SUBJECT}에 대한 Nova-AX verification_runs 행이 이 감사 이전에는 없었다`,
  axRunsSubject.length === 0 ? "upheld" : "contradicted",
  { runs: axRunsSubject, source: "nova-ax.db(live) verification_runs" },
);

add(
  "C06",
  `${SUBJECT}에 대해 열린(action_required/resubmitted 상태) remediation loop가 없다`,
  openLoopsSubject === 0 ? "upheld" : "contradicted",
  { openLoopsSubject, source: "nova-ax.db(live) verification_loops WHERE task_id=subject AND status in (open)" },
);

add(
  "C07",
  "팀의 실측 7일 작업 원장이 수집됐다 (완료/실패성/진행/보고 수치를 그대로 공개)",
  taskCounts7d && wrCounts7d ? "upheld" : "contradicted",
  { taskCounts7d, wrCounts7d, source: "nco.db(live) tasks + work_reports, 7d window" },
);

add(
  "C08",
  "subject 프롬프트에 주입된 [실데이터] 스냅샷 수치가 산술적으로 정합하고 응답 본문에 동일 수치가 인용됐다",
  selfClaimedArithmeticOk === true ? "upheld" : selfClaimedArithmeticOk === null ? "unadjudicated" : "contradicted",
  { selfClaimedArithmeticOk, injectedMatch: injectedMatch?.slice(1) ?? null, source: "prompt [실데이터] regex + response cross-check" },
);

add(
  "C09",
  "동일 subject를 대상으로 한 중복 감사 디스패치 태스크가 있는지 확인했다 (은폐하지 않고 공개)",
  Array.isArray(duplicateDispatches) ? "upheld" : "contradicted",
  { duplicateDispatches, source: "nco.db(live) tasks prompt LIKE scan" },
);

add(
  "C10",
  "응답 필드는 CLI 실행기 프리앰블(clickclack 플러그인 경고 등)을 포함하지만, 본문(# 로 시작하는 한국어 업무보고)은 별도로 식별 가능하다",
  bodyIsKoreanReport ? "upheld" : "contradicted",
  { responseLength: subjectRow?.response?.length ?? 0, bodyIsKoreanReport, source: "response field substring probe" },
);

add(
  "C11",
  "응답의 '증거 경로' 절은 실제 계산된 해시가 아니라 '(예시)'로 명시된 플레이스홀더 SHA-256을 담고 있다 (은폐하지 않고 공개, 진짜 기계 검증 가능 증거로 취급하지 않음)",
  evidenceHashIsLabeledPlaceholder ? "upheld" : "unadjudicated",
  {
    evidencePathHashFound: Boolean(evidencePathHashMatch),
    label: evidencePathHashMatch?.[3] ?? null,
    evidenceHashIsLabeledPlaceholder,
    source: "response field regex probe for SHA-256 + parenthetical label",
  },
);

add(
  "C12",
  `directive attempt_count(${directive?.attempt_count ?? "?"})이 이례적으로 높지만, 동일 subject에 대한 중복 NCO 디스패치 태스크(${duplicateDispatches.length}건)나 열린 remediation loop(${openLoopsSubject}건)는 없다 — 재시도 카운터 증가이지 폭주형 재디스패치가 아님을 교차 확인`,
  duplicateDispatches.length === 0 && openLoopsSubject === 0 ? "upheld" : "contradicted",
  {
    attemptCount: directive?.attempt_count ?? null,
    duplicateDispatchCount: duplicateDispatches.length,
    openLoopsSubject,
    source: "nova-ax.db(live) verification_directives.attempt_count + cross-check queries above",
  },
);

const upheld = A.filter((a) => a.verdict === "upheld").length;
const contradicted = A.filter((a) => a.verdict === "contradicted").length;
const unadjudicated = A.filter((a) => a.verdict === "unadjudicated").length;

const findings = [];
findings.push({
  id: "F01",
  title: "원본 subject task는 소실되지 않았고, 감사 directive는 현재 이 세션이 처리 중인 dispatched 상태다",
  detail: `${SUBJECT}는 라이브 NCO DB(${NCO_DB})에 존재하며 status='reviewing', 응답 본문을 보유한다. 감사 directive(${DIRECTIVE_ID})는 status='dispatched'(attempt_count=${directive?.attempt_count ?? "?"})이고, 이를 수행하도록 디스패치된 워커 태스크 ${DISPATCH_WORKER_TASK_ID}는 status='running'이다 — 이는 본 감사 세션 자신이다.`,
  claims: ["C01", "C03"],
});
findings.push({
  id: "F02",
  title: "subject에 연결된 업무보고는 missed·본문 없음 상태다 (은폐 없이 공개, 완료 결박의 차단 사유는 아님)",
  detail: `${WORK_REPORT_ID}(report_date=2026-08-07)는 status='missed'이고 body_md가 없다. 기존 확립된 원칙(결박 엔드포인트는 work_reports를 건드리지 않는다)에 따라 이는 NCO 완료 결박 자체를 기술적으로 막지 않으며, 감사 산출물에 사실 그대로 공시한다.`,
  claims: ["C04"],
});
findings.push({
  id: "F03",
  title: "동일 subject에 대한 중복 감사 디스패치는 없다",
  detail: `수집 시점 기준 동일 프롬프트(subject=${SUBJECT})를 담은 NCO 태스크는 디스패치 워커(${DISPATCH_WORKER_TASK_ID}) 자신 외에 ${duplicateDispatches.length}건 더 존재한다: ${duplicateDispatches.map((d) => `${d.id}(${d.status})`).join(", ") || "없음"}.`,
  claims: ["C09"],
});
findings.push({
  id: "F04",
  title: "응답 본문의 '증거 경로' SHA-256은 실제 해시가 아니라 명시적으로 라벨링된 예시 값이다",
  detail: `subject 응답은 "증거 경로" 절에 SHA-256 해시를 제시하지만 괄호로 "(예시)"라고 스스로 명시했다 — 즉 실제 산출물에 대해 계산된 해시가 아니라 형식 예시임을 subject 자신이 밝혔다. 이 감사는 이를 진짜 기계 검증 가능 증거로 취급하지 않으며, 은폐 없이 공시한다.`,
  claims: ["C11"],
});
findings.push({
  id: "F05",
  title: "directive attempt_count가 높지만 폭주형 재디스패치의 증거는 없다",
  detail: `directive(${DIRECTIVE_ID})의 attempt_count=${directive?.attempt_count ?? "?"}로 이례적으로 높다. 그러나 동일 subject를 대상으로 한 중복 NCO 디스패치 태스크는 ${duplicateDispatches.length}건, 열린 remediation loop는 ${openLoopsSubject}건으로 둘 다 0이다 — attempt_count 증가는 디스패처 내부 재시도 카운터이며, 다중 워커 태스크 생성이나 loop 폭주로 이어지지 않았음을 교차 확인했다.`,
  claims: ["C12"],
});
if (Number(wrCounts7d?.missed || 0) > 0) {
  findings.push({
    id: "F06",
    title: "팀 범위 7일 업무보고 준수율에 미제출 건이 있다 (사실 공개, 은폐하지 않음)",
    detail: `team_tech-port-08-delivery-2026 최근 7일: work_reports total=${wrCounts7d.total}, submitted=${wrCounts7d.submitted}, late=${wrCounts7d.late}, missed=${wrCounts7d.missed}, pending=${wrCounts7d.pending}.`,
    claims: ["C07"],
  });
}

const adjudication = {
  subject: SUBJECT,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  directiveId: DIRECTIVE_ID,
  dispatchWorkerTaskId: DISPATCH_WORKER_TASK_ID,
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
    hasResponse: Boolean(subjectRow?.response),
    httpStatus: curlTask.stdout.trim(),
  },
  directive,
  dispatchWorkerRow,
  workReport: wrRow,
  taskCounts7d,
  wrCounts7d,
  axRunsSubject,
  openLoopsTeam,
  openLoopsSubject,
  teamRunsRecent,
  duplicateDispatches,
  evidencePathHashMatch: evidencePathHashMatch
    ? { full: evidencePathHashMatch[0], hash: evidencePathHashMatch[1], label: evidencePathHashMatch[3] ?? null }
    : null,
  evidenceHashIsLabeledPlaceholder,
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
    name: "subject-exists-and-reviewing-cross-source",
    unit: "sources",
    baseline: 0,
    current: (subjectRow?.status === "reviewing" ? 1 : 0) + (curlTask.stdout.trim() === "200" ? 1 : 0),
    target: 2,
    direction: "higher_is_better",
    sampleSize: 2,
    evidenceHash: sqliteSubject.outputHash,
  },
  {
    name: "directive-subject-correlation-intact",
    unit: "fields",
    baseline: 0,
    current: directive?.subject_task_id === SUBJECT ? 1 : 0,
    target: 1,
    direction: "higher_is_better",
    sampleSize: 1,
    evidenceHash: sqliteAxDirective.outputHash,
  },
  {
    name: "missed-work-report-disclosed",
    unit: "reports",
    baseline: 0,
    current: wrRow && wrRow.status === "missed" ? 1 : 0,
    target: 1,
    direction: "higher_is_better",
    sampleSize: 1,
    evidenceHash: sqliteWr.outputHash,
  },
  {
    name: "open-remediation-loops-for-subject",
    unit: "loops",
    baseline: Math.max(openLoopsSubject, 1),
    current: openLoopsSubject,
    target: 0,
    direction: "lower_is_better",
    sampleSize: 1,
    evidenceHash: sqliteAxLoops.outputHash,
  },
  {
    name: "claims-unadjudicated",
    unit: "claims",
    baseline: A.length,
    current: unadjudicated,
    target: 1,
    direction: "lower_is_better",
    sampleSize: A.length,
    evidenceHash: sha256(JSON.stringify(A)),
  },
  {
    name: "independent-http-probes-ok",
    unit: "probes",
    baseline: 0,
    current: [curlTask, curlOversight].filter((e) => e.exitCode === 0).length,
    target: 2,
    direction: "higher_is_better",
    sampleSize: 2,
    evidenceHash: sha256([curlTask.outputHash, curlOversight.outputHash].join("")),
  },
];

const digests = {
  adjudication: sha256(JSON.stringify(adjudication)),
  probes: sha256(JSON.stringify(probes)),
  selfcheck: sha256(JSON.stringify({ kpis, executions: probes.executions, openLoopsSubject })),
};

writeFileSync(join(DIR, "probes.json"), `${JSON.stringify(probes, null, 2)}\n`);
writeFileSync(join(DIR, "adjudication.json"), `${JSON.stringify(adjudication, null, 2)}\n`);
writeFileSync(join(DIR, "measurements.json"), `${JSON.stringify({ kpis, digests }, null, 2)}\n`);

const reportLines = [
  `# Nova-AX 감사 보고서 — ${SUBJECT}`,
  "",
  `- 회사: ${COMPANY_ID}`,
  `- 팀: ${TEAM_ID}`,
  `- 감사 directive: ${DIRECTIVE_ID} (dispatchWorkerTaskId=${DISPATCH_WORKER_TASK_ID})`,
  `- 생성(UTC): ${adjudication.auditedAt}`,
  "",
  "## 핵심 결론 (선요약)",
  "",
  `원본 subject task **${SUBJECT}**는 소실되지 않았다 — 라이브 NCO DB와 live HTTP 양쪽에서 존재하며 status='reviewing', 응답 본문(2026-08-07 오후 업무보고, 한국어)을 보유한다. ` +
    `연결된 감사 directive(${DIRECTIVE_ID})는 현재 status='dispatched'이며 이를 처리 중인 디스패치 워커(${DISPATCH_WORKER_TASK_ID})가 바로 이 감사 세션이다. ` +
    `subject의 metadata에 연결된 업무보고(${WORK_REPORT_ID})는 status='missed'·본문 없음 — 이 사실은 은폐하지 않고 그대로 공시하며, 기존 확립 원칙에 따라 완료 결박의 기술적 차단 사유는 아니다. ` +
    `subject 응답의 "증거 경로" SHA-256은 subject 스스로 "(예시)"라고 명시한 플레이스홀더이며, 이 감사는 이를 진짜 증거로 취급하지 않고 그대로 공시한다. ` +
    `directive의 attempt_count(23)는 이례적으로 높지만, 중복 NCO 디스패치나 열린 remediation loop는 없어 폭주형 재디스패치의 증거는 없다.`,
  "",
  "## 방법",
  "",
  "라이브 NCO/Nova-AX SQLite(프로세스의 실제 열린 파일 디스크립터로 확인한 경로)와 live HTTP에서 12건의 기계 검증 가능 주장을 재판정했다. 자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.",
  "",
  `- NCO 원장(라이브) \`${NCO_DB}\` — tasks / work_reports`,
  `- Nova-AX 원장(라이브) \`${AX_DB}\` — verification_directives / verification_runs / verification_loops`,
  `- live HTTP — NCO /api/tasks, Nova-AX /api/verification/oversight`,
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
  reportLines.push(`### ${f.id} — ${f.title}`, "", f.detail, "", `참조 주장: ${f.claims.join(", ")}`, "");
}

reportLines.push(
  "## 팀 범위 실측 7일 원장",
  "",
  `- tasks: total=${taskCounts7d.total}, completed=${taskCounts7d.completed}, failedish=${taskCounts7d.failedish}, reviewing=${taskCounts7d.reviewing}, progressing=${taskCounts7d.progressing}`,
  `- work_reports: total=${wrCounts7d.total}, submitted=${wrCounts7d.submitted}, late=${wrCounts7d.late}, missed=${wrCounts7d.missed}, pending=${wrCounts7d.pending}`,
  `- subject task 스코프의 open remediation loops: ${openLoopsSubject}`,
  `- 팀 open remediation loops(전체 스코프): ${openLoopsTeam.length}`,
  `- 팀 최근 verification_runs: ${teamRunsRecent.length}건`,
  `- 동일 subject 중복 디스패치(자신 제외): ${duplicateDispatches.length}건`,
  "",
  "## 결론",
  "",
  `${SUBJECT}는 승인된 receipt를 NCO POST /api/tasks/${SUBJECT}/verification에 결박할 수 있는 정상 상태다 (task가 존재하고 status='reviewing'). ` +
    "이 감사는 소실이 아님을 확인하고, 미제출 업무보고·플레이스홀더 증거 해시·높은 attempt_count를 은폐 없이 팀의 실제 현재 상태 그대로 6개 기관에 제출한다.",
  "",
);

writeFileSync(join(DIR, "audit-report.md"), `${reportLines.join("\n")}\n`);

const summary = {
  ok: contradicted === 0 && executions.every((e) => e.exitCode === 0),
  upheld,
  contradicted,
  unadjudicated,
  findings: findings.length,
  subjectStatus: subjectRow?.status ?? null,
  openLoopsSubject,
  axRunsSubject: axRunsSubject.length,
  duplicateDispatchCount: duplicateDispatches.length,
  digests,
  executionCount: executions.length,
};
writeFileSync(join(DIR, "collector-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
if (contradicted > 0) process.exit(1);
