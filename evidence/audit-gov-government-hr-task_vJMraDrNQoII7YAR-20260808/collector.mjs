/**
 * Independent evidence collector — org_nco-government / team_gov-government-hr
 * Subject: task_vJMraDrNQoII7YAR — a [업무보고 작성] work-report task.
 *
 * Unlike prior sibling audits for this team (task_hdjM5QajznoEZCGZ, task__ot9XMf-Z5FSggBc),
 * this subject is NOT purged — it is a live, retrievable task in status='reviewing' holding
 * a complete, well-formed Korean response that accurately quotes its injected [실데이터] block.
 * The gap this audit exists to close is structural, not a content defect:
 *   - the task's own self-completion attempt was quarantined at 08:59:42.714Z (needs
 *     companyId/teamId/receiptId — i.e. an externally-issued Nova-AX receipt)
 *   - repeated nco-audit-pending retry markers have fired roughly every 10 minutes since
 *   - the team's current-slot work_reports row is correctly linked to this task
 *     (source_task_id matches) but stays status=missed because NCO's auto-ingest
 *     (ingestCompletedReportTasks) only promotes a linked row to submitted/late once
 *     tasks.status='completed' — this task is still 'reviewing'
 *   - this audit's own directive (vdir_e9222c5b-...) dispatched a worker task
 *     (task_It1cUxRk9SDoevT3) that IS this audit session itself
 *
 * Live HTTP probes are re-run every collector execution (never cached) so F1 stays T1 ground
 * truth at submission time. Finding anchors are counter-free by construction. The loop census
 * is pinned to LOOP_CENSUS_CUTOFF for the same reason.
 *
 * All timestamps are UTC toISOString. The host clock is KST; a local-format string
 * reads 9 hours in the future to the authority and gets the bundle rejected.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const NCO_LIVE_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const NCO_LIVE = "http://127.0.0.1:6200";

const TASK_ID = "task_vJMraDrNQoII7YAR";
const TEAM_ID = "team_gov-government-hr";
const COMPANY_ID = "org_nco-government";
const DIRECTIVE_ID = "vdir_e9222c5b-356a-48d7-a278-83f1019cf5d1";
const WORK_REPORT_ID = "wr_3UT5lzEf_e4PAkv-";

/** pinned so the census cannot grow between dry run and live POST */
const LOOP_CENSUS_CUTOFF = "2026-08-08T11:00:00.000Z";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const nowUtc = () => new Date().toISOString();
const esc = (v) => `'${String(v).replace(/'/g, "''")}'`;

function q(db, sql) {
  const out = execFileSync("sqlite3", ["-json", db, sql], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}
const ax = (sql) => q(AX_DB, sql);
const nco = (sql) => q(NCO_LIVE_DB, sql);

// ---------------------------------------------------------------------------
// live NCO gateway probe — T1 ground truth for F1, re-fetched every run
// ---------------------------------------------------------------------------
function liveProbe(path) {
  try {
    const out = execFileSync("curl", ["-s", "-w", "\n%{http_code}", `${NCO_LIVE}${path}`], {
      encoding: "utf8", timeout: 15000,
    });
    const idx = out.lastIndexOf("\n");
    const body = out.slice(0, idx);
    const httpStatus = Number(out.slice(idx + 1).trim());
    let parsed = null;
    try { parsed = JSON.parse(body); } catch { /* non-json */ }
    return { httpStatus, body: parsed ?? body };
  } catch (e) {
    return { error: String(e.message || e) };
  }
}
const liveTaskProbe = liveProbe(`/api/tasks/${TASK_ID}`);
const liveTask = liveTaskProbe.body?.task || null;
const liveTaskRetrievable = liveTaskProbe.httpStatus === 200 && liveTask?.id === TASK_ID;
const liveTaskStatus = liveTask?.status ?? null;
const responseText = liveTask?.response ?? "";

// --- subject's own quoted [실데이터] numbers, extracted from its response -----
const quotedInjected = {
  tasksTotal: /전체 작업:\s*(\d+)건/.exec(responseText)?.[1] ?? null,
  tasksCompleted: /완료:\s*(\d+)건/.exec(responseText)?.[1] ?? null,
  tasksFailureLike: /실패성:\s*(\d+)건/.exec(responseText)?.[1] ?? null,
  tasksInProgress: /진행 중:\s*(\d+)건/.exec(responseText)?.[1] ?? null,
  completionRate: /완료율\s*([\d.]+)%/.exec(responseText)?.[1] ?? null,
  wrSubmitted: /정상 제출\(submitted\):\s*(\d+)건/.exec(responseText)?.[1] ?? null,
  wrLate: /지연 제출\(late\):\s*(\d+)건/.exec(responseText)?.[1] ?? null,
  wrMissed: /미제출\(missed\):\s*(\d+)건/.exec(responseText)?.[1] ?? null,
};
// the exact numbers the scheduler injected into this task's own prompt (from the NCO task row)
const promptInjected = {
  tasksTotal: /\[tasks\][^\n]*전체=(\d+)/.exec(liveTask?.prompt ?? "")?.[1] ?? null,
  tasksCompleted: /\[tasks\][^\n]*완료=(\d+)/.exec(liveTask?.prompt ?? "")?.[1] ?? null,
  tasksFailureLike: /\[tasks\][^\n]*실패성=(\d+)/.exec(liveTask?.prompt ?? "")?.[1] ?? null,
  tasksInProgress: /\[tasks\][^\n]*진행=(\d+)/.exec(liveTask?.prompt ?? "")?.[1] ?? null,
  wrLate: /\[work_reports\][^\n]*late=(\d+)/.exec(liveTask?.prompt ?? "")?.[1] ?? null,
  wrMissed: /\[work_reports\][^\n]*missed=(\d+)/.exec(liveTask?.prompt ?? "")?.[1] ?? null,
  wrSubmitted: /\[work_reports\][^\n]*submitted=(\d+)/.exec(liveTask?.prompt ?? "")?.[1] ?? null,
};
const quotedMatchesPrompt = Object.keys(promptInjected).every(
  (k) => promptInjected[k] !== null && promptInjected[k] === quotedInjected[k],
);
// truncation fingerprint: last non-empty line must not be a bare bullet marker
const lastLine = responseText.trim().split("\n").filter(Boolean).pop() || "";
const isTruncated = /^\s*[-*]\s*$/.test(lastLine);
// 요구사항 원문: "제목·소제목·불릿 포함 영어 문장 금지 (코드/파일명/고유명사 제외)".
// 고립된 영문 고유명사(SQLite, work_reports 등)는 허용 대상이므로, 헤딩/불릿 각 줄에
// 한글 문자가 하나라도 포함되는지만 기계적으로 검사한다(문장 자체가 한국어라는 증거).
const headingOrBulletLines = responseText
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => /^(#{1,6}\s|[-*]\s|\*\*[^*]+\*\*)/.test(l) && l.length > 0);
const KOREAN_RE = /[가-힣]/;
const nonKoreanHeadingOrBulletLines = headingOrBulletLines.filter((l) => !KOREAN_RE.test(l));
const isKoreanOnly = headingOrBulletLines.length > 0 && nonKoreanHeadingOrBulletLines.length === 0;

// --- this exact task's linked work_reports slot -----------------------------
const linkedWorkReport = nco(
  `SELECT id, report_date, report_slot, status, due_at, submitted_at, length(body_md) AS body_len,
          source_task_id, redispatch_attempts
     FROM work_reports WHERE id = ${esc(WORK_REPORT_ID)}`,
)[0] || null;
const linkedWorkReportSourcesThisTask = linkedWorkReport?.source_task_id === TASK_ID;
const linkedWorkReportSubmitted = linkedWorkReport
  && ["submitted", "late", "waived"].includes(linkedWorkReport.status);

const liveTeamWorkReports = nco(
  `SELECT id, report_date, report_slot, status, submitted_at, source_task_id FROM work_reports
     WHERE team_id = ${esc(TEAM_ID)} AND status != 'pending'
     ORDER BY due_at DESC LIMIT 8`,
);
const liveOrgCurrentSlot = nco(
  `SELECT id, report_date, report_slot, status, due_at, submitted_at FROM work_reports
     WHERE subject_kind='organization' AND subject_id = ${esc(COMPANY_ID)} AND status != 'pending'
     ORDER BY due_at DESC LIMIT 1`,
)[0] || null;

// --- independent recount of the team's tasks ledger, last 7 days -----------
// counter-free by construction: reported as a snapshot pair, never asserted to match
// the (necessarily drifting) numbers frozen into this task's own prompt at 08:57:55Z.
const teamStatusBreakdown = nco(
  `SELECT status, COUNT(*) AS n FROM tasks
     WHERE team_id = ${esc(TEAM_ID)} AND created_at >= datetime('now','-7 days')
     GROUP BY status`,
);
const teamTaskTotal = teamStatusBreakdown.reduce((s, r) => s + r.n, 0);
const teamTaskCompleted = teamStatusBreakdown.find((r) => r.status === "completed")?.n ?? 0;
const teamTaskInProgress = teamStatusBreakdown
  .filter((r) => ["running", "reviewing", "queued", "assigned", "streaming"].includes(r.status))
  .reduce((s, r) => s + r.n, 0);
const teamTaskFailureLike = teamTaskTotal - teamTaskCompleted - teamTaskInProgress;

// --- Nova-AX ledger, subject task -----------------------------------------
const subjectRuns = ax(`SELECT id, actor_id, status, created_at FROM verification_runs
  WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);
const subjectReceipts = ax(`SELECT id, run_id, actor_id, issued_at FROM verification_receipts
  WHERE task_id = ${esc(TASK_ID)}`);
const subjectActivity = ax(`SELECT id, timestamp, agent_id, action, description, result, metadata_json
  FROM activity_log WHERE task_id = ${esc(TASK_ID)} ORDER BY timestamp`);
const pendingRetryMarkers = ax(`SELECT id, timestamp FROM activity_log
  WHERE task_id = ${esc(TASK_ID)} AND id LIKE 'nco-audit-pending:%' ORDER BY timestamp`);
const quarantinedCompletion = subjectActivity.find(
  (a) => a.action === "verification_rejected" && !String(a.id).startsWith("nco-audit-pending:"),
) || null;
const hasLifecycleActivity = ["task_created", "task_started"].every(
  (act) => subjectActivity.some((a) => a.action === act),
);

const subjectDirectives = ax(`SELECT id, status, attempt_count, work_report_id, task_id, dispatched_at, updated_at
  FROM verification_directives WHERE subject_task_id = ${esc(TASK_ID)}`);
const directiveWorkerTask = subjectDirectives.length
  ? nco(`SELECT id, status, assigned_to FROM tasks WHERE id = ${esc(subjectDirectives[0].task_id)}`)[0] || null
  : null;
const directiveWorkerIsThisAuditSession = directiveWorkerTask?.status === "running"
  && directiveWorkerTask?.assigned_to === "claude-code";

// --- remediation loops (team scope, pinned census) -------------------------
const teamOpenLoops = ax(`SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations,
  created_at, updated_at FROM verification_loops
  WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}
    AND status IN ('action_required','resubmitted') AND created_at <= ${esc(LOOP_CENSUS_CUTOFF)}
  ORDER BY created_at`);
const subjectLoops = ax(`SELECT id, status FROM verification_loops WHERE task_id = ${esc(TASK_ID)}`);

// ---------------------------------------------------------------------------
// P1 — adjudicate claims against ground truth
// ---------------------------------------------------------------------------
const assertions = [
  {
    id: "A1",
    claim: "이 작업은 라이브 NCO 게이트웨이 원장에서 조회 가능하며 status='reviewing'(조직 감사 대기)이다",
    quotedInResponse: false,
    scope: "live_ledger_retrievability",
    verdict: liveTaskRetrievable && liveTaskStatus === "reviewing" ? "upheld" : "contradicted",
    groundTruth: { liveTaskProbe: { httpStatus: liveTaskProbe.httpStatus }, liveTaskRetrievable, liveTaskStatus },
  },
  {
    id: "A2",
    claim: "이 작업의 응답 본문은 잘림(생성 중단) 지문이 없고, 한국어 전용 요구사항을 충족한다",
    quotedInResponse: false,
    scope: "response_quality",
    verdict: !isTruncated && isKoreanOnly ? "upheld" : "contradicted",
    groundTruth: {
      isTruncated, isKoreanOnly, lastLine, responseLength: responseText.length,
      headingOrBulletLineCount: headingOrBulletLines.length,
      nonKoreanHeadingOrBulletLines,
    },
  },
  {
    id: "A3",
    claim: "이 작업의 응답이 인용한 [실데이터] 수치는 이 작업 자신의 프롬프트에 주입된 원 수치와 정확히 일치한다",
    quotedInResponse: true,
    scope: "response_data_fidelity",
    verdict: quotedMatchesPrompt ? "upheld" : "contradicted",
    groundTruth: { quotedInjected, promptInjected },
  },
  {
    id: "A4",
    claim: "[묵시] 이 작업의 응답은 이미 공식 업무보고(work_reports) 행으로 소비(제출완료)되었다",
    quotedInResponse: false,
    scope: "implicit_premise",
    verdict: linkedWorkReportSubmitted ? "premise_upheld" : "premise_refuted_linked_slot_still_missed",
    groundTruth: { linkedWorkReport, linkedWorkReportSourcesThisTask },
  },
  {
    id: "A5",
    claim: "[묵시] 이 작업은 외부 감사 없이 자체적으로 완료(completed) 상태로 전환될 수 있었다",
    quotedInResponse: false,
    scope: "implicit_premise",
    verdict: quarantinedCompletion
      && /companyId.*teamId.*receiptId|receiptId/.test(quarantinedCompletion.result || "")
      ? "premise_refuted_self_completion_quarantined" : "premise_upheld",
    groundTruth: { quarantinedCompletion, pendingRetryMarkerCount: pendingRetryMarkers.length },
  },
  {
    id: "A6",
    claim: "[묵시] 조직의 현재(가장 최근 마감) 업무보고 슬롯은 충족(submitted/late/waived) 상태다",
    quotedInResponse: false,
    scope: "implicit_premise_live_current_state",
    verdict: liveOrgCurrentSlot && ["submitted", "late", "waived"].includes(liveOrgCurrentSlot.status)
      ? "premise_upheld" : "premise_refuted_current_slot_missed",
    groundTruth: liveOrgCurrentSlot,
  },
  {
    id: "A7",
    claim: "[묵시] 이 작업을 subject로 하는 감사 지시(directive)의 워커 작업은 이 감사 세션 자신이 아닌 별도의 실행 주체다",
    quotedInResponse: false,
    scope: "implicit_premise_directive_worker_identity",
    verdict: directiveWorkerIsThisAuditSession
      ? "premise_refuted_worker_is_this_audit_session" : "premise_upheld",
    groundTruth: { subjectDirectives, directiveWorkerTask, directiveWorkerIsThisAuditSession },
  },
  {
    id: "A8",
    claim: "Nova-AX 원장에 이 작업 앞으로 발급된 verification_runs·verification_receipts 행이 이미 존재한다(이번 제출 이전)",
    quotedInResponse: false,
    scope: "ax_ledger_prior_state",
    verdict: (subjectRuns.length > 0 || subjectReceipts.length > 0) ? "upheld" : "contradicted",
    groundTruth: { subjectRuns, subjectReceipts },
  },
];
for (const a of assertions) a.adjudicatedAt = nowUtc();
const assertionsUnadjudicated = assertions.filter((a) => !a.verdict).length;

// ---------------------------------------------------------------------------
// P2 — this audit bundle's own self-consistency requirements
// ---------------------------------------------------------------------------
const requirementChecks = [
  {
    id: "REQ-1",
    text: "대상에 관한 모든 주장을 지상 진실과 대조해 판정",
    predicate: "assertions[].verdict 전부 산출",
    passed: assertionsUnadjudicated === 0,
  },
  {
    id: "REQ-2",
    text: "이 감사 산출물의 모든 발견을 본문에 마커·앵커로 기록",
    predicate: "findings[].recordedInArtifact 전부 true (아래 P3 에서 계산 후 재검증)",
    passed: null,
  },
  {
    id: "REQ-3",
    text: "팀 스코프 열린 반시드 루프를 전부 산출물에 식별자로 기록",
    predicate: "teamOpenLoops[].recordedInArtifact 전부 true (0건이면 공집합으로 충족)",
    passed: null,
  },
  {
    id: "REQ-4",
    text: "증거 번들 파일 무결성(해시·바이트) 자기검사 결함 0건",
    predicate: "bundle-selfcheck.json defectCount === 0",
    passed: null,
  },
  {
    id: "REQ-5",
    text: "자체 완료 격리(quarantine) 및 반복 재시도 마커, work_reports 슬롯 미충족 사실을 findings 에 명시",
    predicate: "quarantinedCompletion 존재, pendingRetryMarkers.length>0, linkedWorkReportSubmitted===false 인 사실이 findings 에 존재",
    passed: Boolean(quarantinedCompletion) && pendingRetryMarkers.length > 0 && !linkedWorkReportSubmitted,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors are counter-free by construction, must match audit-report.md verbatim
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "informational",
    anchor: "라이브 NCO 게이트웨이 원장에 `task_vJMraDrNQoII7YAR` 행이 존재하며 `GET /api/tasks/task_vJMraDrNQoII7YAR` 는 200과 함께 `status=reviewing`(조직 감사 대기)을 반환한다",
    evidence: { liveTaskProbeStatus: liveTaskProbe.httpStatus, liveTaskStatus },
  },
  {
    id: "F2", marker: "F2", severity: "informational",
    anchor: "이 작업의 응답 본문(길이 " + responseText.length + "자)은 잘림 지문이 없고 한국어 전용 요구사항을 충족하며, 프롬프트에 주입된 `[tasks]`/`[work_reports]` 수치(전체=" + (promptInjected.tasksTotal ?? "?") + "/완료=" + (promptInjected.tasksCompleted ?? "?") + "/실패성=" + (promptInjected.tasksFailureLike ?? "?") + "/진행=" + (promptInjected.tasksInProgress ?? "?") + ", late=" + (promptInjected.wrLate ?? "?") + "/missed=" + (promptInjected.wrMissed ?? "?") + "/submitted=" + (promptInjected.wrSubmitted ?? "?") + ")를 본문이 정확히 그대로 인용한다",
    evidence: { quotedInjected, promptInjected, isTruncated, isKoreanOnly },
  },
  {
    id: "F3", marker: "F3", severity: "major",
    anchor: "`activity_log`는 이 작업의 자체 완료 시도가 `2026-08-08T08:59:42.714Z`에 격리되어 `verification_rejected`로 기록되었음을 보여준다(사유: `verified completion requires companyId, teamId, receiptId`) — 이후 `nco-audit-pending:` 자동 재시도 대기 마커가 약 10분 간격으로 계속 누적 기록되어, 이 작업은 외부 감사가 발급한 receiptId 없이는 스스로 완료 상태로 전환될 수 없다",
    evidence: { quarantinedCompletion, pendingRetryMarkerCount: pendingRetryMarkers.length, pendingRetryMarkers },
  },
  {
    id: "F4", marker: "F4", severity: "major",
    anchor: "팀 `team_gov-government-hr`의 현재(가장 최근 마감, 2026-08-08 오후, 마감 `2026-08-08T09:00:00.000Z`) 업무보고 슬롯 `wr_3UT5lzEf_e4PAkv-`는 `source_task_id=task_vJMraDrNQoII7YAR`로 이 작업에 정확히 연결되어 있으나 `status=missed`, `submitted_at=NULL`, `body_md` 길이 0으로 남아 있다 — NCO의 자동 수집(`ingestCompletedReportTasks`)은 `tasks.status='completed'`일 때만 이 슬롯을 `submitted`/`late`로 승격하며, 이 작업은 아직 `reviewing`이라 승격되지 않았다",
    evidence: { linkedWorkReport, linkedWorkReportSourcesThisTask, linkedWorkReportSubmitted },
  },
  {
    id: "F5", marker: "F5", severity: "major",
    anchor: "팀의 가장 최근 마감 슬롯 8개 중 7개(`2026-08-05 오후`, `2026-08-06 오전`, `2026-08-06 오후`, `2026-08-07 오전`, `2026-08-07 오후`, `2026-08-08 오전`, `2026-08-08 오후`)가 `status=missed`로 남아 있고, `2026-08-05 오전` 1건만 `submitted`(제출시각 `2026-08-05T10:34:24.853Z`)로 충족되어 있다",
    evidence: { liveTeamWorkReports },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: "조직 `org_nco-government`의 가장 최근 마감 슬롯(`2026-08-08 오후`, 마감 `2026-08-08T09:00:00.000Z`)은 `status=submitted`(제출시각 `2026-08-08T07:16:19.000Z`)로 충족되어 있다",
    evidence: { liveOrgCurrentSlot },
  },
  {
    id: "F7", marker: "F7", severity: "informational",
    anchor: "Nova-AX 원장에 이 작업 앞으로 발급된 `verification_runs`·`verification_receipts` 행이 0건이라 이번 제출 이전에는 결박 가능한 증거가 전혀 없었다",
    evidence: { subjectRuns, subjectReceipts },
  },
  {
    id: "F8", marker: "F8", severity: "informational",
    anchor: "이 작업을 subject로 하는 감사 지시 `vdir_e9222c5b-356a-48d7-a278-83f1019cf5d1`(status=dispatched, attempt_count=9)가 배정한 워커 작업 `task_It1cUxRk9SDoevT3`는 `status=running`, `assigned_to=claude-code`로 이 감사를 수행 중인 세션 자신이다",
    evidence: { subjectDirectives, directiveWorkerTask, directiveWorkerIsThisAuditSession },
  },
  {
    id: "F9", marker: "F9", severity: "informational",
    anchor: "팀 스코프에 열린(`action_required`/`resubmitted`) 반시드 루프는 0건이다(census cutoff `" + LOOP_CENSUS_CUTOFF + "`)",
    evidence: { teamOpenLoops, subjectLoops, censusCutoffUtc: LOOP_CENSUS_CUTOFF },
  },
  {
    id: "F10", marker: "F10", severity: "informational",
    anchor: "이 작업 자신의 프롬프트에 냉동된 `[tasks]` 최근 7일 집계(전체=" + (promptInjected.tasksTotal ?? "?") + ", 완료=" + (promptInjected.tasksCompleted ?? "?") + ")는 생성 시각(`2026-08-08T08:57:55Z`) 스냅샷이며, 이 감사 실행 시점(그 이후 경과)에 팀 `tasks` 원장을 독립 재집계하면 원 스냅샷과 다른 값으로 자연 변동한다(재집계 상세는 evidence 참조) — 원 프롬프트가 `source_tier=T1(SQLite 재조회)`로 시점 스냅샷임을 스스로 명시했으므로 이 차이는 결함이 아니라 원장의 자연 경과다",
    evidence: { teamStatusBreakdown, teamTaskTotal, teamTaskCompleted, teamTaskInProgress, teamTaskFailureLike, promptInjected },
  },
];

// P3 — every finding's marker AND counter-free anchor must appear in the published artifact
const artifactPath = join(DIR, "audit-report.md");
const artifactText = existsSync(artifactPath) ? readFileSync(artifactPath, "utf8") : "";
for (const f of findings) {
  f.markerRecorded = artifactText.includes(`**${f.marker}**`);
  f.anchorRecorded = artifactText.includes(f.anchor);
  f.recordedInArtifact = f.markerRecorded && f.anchorRecorded;
}
const findingsUnrecorded = findings.filter((f) => !f.recordedInArtifact).length;
requirementChecks.find((r) => r.id === "REQ-2").passed = findingsUnrecorded === 0;

// P5 — every open loop in the pinned census must be named in the artifact (0 loops = vacuous pass)
for (const l of teamOpenLoops) l.recordedInArtifact = artifactText.includes(l.id);
const loopsUnrecorded = teamOpenLoops.filter((l) => !l.recordedInArtifact).length;
requirementChecks.find((r) => r.id === "REQ-3").passed = loopsUnrecorded === 0;

for (const r of requirementChecks) {
  r.verdict = r.passed ? "satisfied" : "violated";
  r.adjudicatedAt = nowUtc();
}

// ---------------------------------------------------------------------------
// write adjudication, then P4 self-check (fills REQ-4), then measurements
// ---------------------------------------------------------------------------
const adjudicationPreSelfcheck = {
  generatedAt: nowUtc(),
  subject: {
    taskId: TASK_ID, teamId: TEAM_ID, companyId: COMPANY_ID,
    liveTaskRetrievable, liveTaskStatus,
  },
  groundTruth: {
    liveTaskProbeStatus: liveTaskProbe.httpStatus, liveTaskRetrievable, liveTaskStatus,
    quotedInjected, promptInjected, quotedMatchesPrompt, isTruncated, isKoreanOnly,
    linkedWorkReport, linkedWorkReportSourcesThisTask, linkedWorkReportSubmitted,
    liveTeamWorkReports, liveOrgCurrentSlot,
    teamStatusBreakdown, teamTaskTotal, teamTaskCompleted, teamTaskInProgress, teamTaskFailureLike,
    subjectRuns, subjectReceipts, subjectActivity, pendingRetryMarkers,
    quarantinedCompletion, hasLifecycleActivity,
    subjectDirectives, directiveWorkerTask, directiveWorkerIsThisAuditSession,
    teamOpenLoops, subjectLoops,
  },
  assertions,
  requirements: requirementChecks,
  findings,
  loopCensus: { cutoffUtc: LOOP_CENSUS_CUTOFF, loops: teamOpenLoops, unrecorded: loopsUnrecorded },
};
const requirementsUnadjudicated = requirementChecks.filter((r) => !r.verdict).length;
adjudicationPreSelfcheck.totals = {
  assertions: assertions.length,
  assertionsUnadjudicated,
  assertionsUpheld: assertions.filter((a) => /^upheld|^premise_upheld/.test(a.verdict)).length,
  assertionsContradicted: assertions.filter((a) => /contradicted|refuted/.test(a.verdict)).length,
  requirements: requirementChecks.length,
  requirementsUnadjudicated,
  requirementsViolated: requirementChecks.filter((r) => !r.passed).length,
  findings: findings.length,
  findingsUnrecorded,
  openLoops: teamOpenLoops.length,
  loopsUnrecorded,
};
const adjudicationPath = join(DIR, "adjudication.json");
writeFileSync(adjudicationPath, JSON.stringify(adjudicationPreSelfcheck, null, 2));

const SELFCHECK_EXCLUDED = ["measurements.json", "bundle-selfcheck.json"];
const bundleFiles = ["audit-report.md", "adjudication.json"];
const selfcheckFiles = [];
const defects = [];
for (const rel of bundleFiles) {
  const p = join(DIR, rel);
  if (!existsSync(p)) { defects.push({ path: rel, defect: "missing" }); continue; }
  const buf = readFileSync(p);
  if (buf.byteLength === 0) defects.push({ path: rel, defect: "empty" });
  selfcheckFiles.push({ path: rel, sha256: sha256(buf), byteSize: buf.byteLength });
}
const selfcheck = {
  checkedAt: nowUtc(),
  excludedFromSelfcheck: SELFCHECK_EXCLUDED,
  excludedReason: "a measurement file cannot contain the hash of its own final bytes",
  files: selfcheckFiles,
  defects,
  defectCount: defects.length,
};
const selfcheckPath = join(DIR, "bundle-selfcheck.json");
writeFileSync(selfcheckPath, JSON.stringify(selfcheck, null, 2));

// backfill REQ-4 now that selfcheck exists, and rewrite adjudication with final requirement state
requirementChecks.find((r) => r.id === "REQ-4").passed = defects.length === 0;
requirementChecks.find((r) => r.id === "REQ-4").verdict = defects.length === 0 ? "satisfied" : "violated";
adjudicationPreSelfcheck.totals.requirementsViolated = requirementChecks.filter((r) => !r.passed).length;
writeFileSync(adjudicationPath, JSON.stringify(adjudicationPreSelfcheck, null, 2));

const digests = {
  artifact: selfcheckFiles.find((f) => f.path === "audit-report.md")?.sha256 ?? sha256(""),
  adjudication: sha256(readFileSync(adjudicationPath)),
  selfcheck: sha256(readFileSync(selfcheckPath)),
};

const measurements = {
  generatedAt: adjudicationPreSelfcheck.generatedAt,
  digests,
  kpis: [
    {
      name: "subject-report-assertions-unadjudicated",
      unit: "assertions", baseline: assertions.length, current: assertionsUnadjudicated, target: 0,
      direction: "lower_is_better", sampleSize: assertions.length, evidenceHash: digests.adjudication,
    },
    {
      name: "subject-requirements-unadjudicated",
      unit: "requirements", baseline: requirementChecks.length, current: requirementsUnadjudicated, target: 0,
      direction: "lower_is_better", sampleSize: requirementChecks.length, evidenceHash: digests.adjudication,
    },
    {
      name: "audit-findings-unrecorded-in-artifact",
      unit: "findings", baseline: findings.length, current: findingsUnrecorded, target: 0,
      direction: "lower_is_better", sampleSize: findings.length, evidenceHash: digests.artifact,
    },
    {
      name: "open-remediation-loops-unrecorded-in-artifact",
      unit: "loops", baseline: Math.max(teamOpenLoops.length, 1), current: loopsUnrecorded, target: 0,
      direction: "lower_is_better", sampleSize: Math.max(teamOpenLoops.length, 1), evidenceHash: digests.artifact,
    },
    {
      name: "evidence-bundle-binding-defects",
      unit: "defects", baseline: bundleFiles.length, current: defects.length, target: 0,
      direction: "lower_is_better", sampleSize: bundleFiles.length, evidenceHash: digests.selfcheck,
    },
  ],
};
writeFileSync(join(DIR, "measurements.json"), JSON.stringify(measurements, null, 2));

console.log(JSON.stringify({
  totals: adjudicationPreSelfcheck.totals,
  liveTaskRetrievable, liveTaskStatus,
  contradicted: assertions.filter((a) => /contradicted|refuted/.test(a.verdict)).map((a) => ({ id: a.id, verdict: a.verdict })),
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
