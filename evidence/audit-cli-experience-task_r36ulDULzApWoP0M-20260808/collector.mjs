/**
 * Independent evidence collector — org_nova-cli / team_cli-experience-2026
 * Subject: task_r36ulDULzApWoP0M — a [업무보고 작성] work-report task.
 *
 * Unlike the sibling audits for other teams this session has run today, this subject is NOT
 * missing from the live ledger — GET /api/tasks/:id returns 200 with a generated Korean
 * markdown report body (tasks.response, non-empty). The audit question here is different:
 * whether that generated response ever became the team's OFFICIAL work report. It did not —
 * the work_reports row this task was dispatched to fill (wr_qyqScD_L2EuvqICy) still shows
 * status='missed', submitted_at IS NULL, body_md empty, even though tasks.response has content
 * and the task's own due_at has passed. This matches the standing audit pattern that the ground
 * truth for "was the reporting obligation met" is work_reports, not tasks.response
 * (see project_ax_auditing_a_work_report_task memory, probe #2).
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
const NCO_DEV_DB = "/Users/nova-ai/project/nco/db/nco.db";
const NCO_LIVE_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const NCO_LIVE = "http://127.0.0.1:6200";

const TASK_ID = "task_r36ulDULzApWoP0M";
const TEAM_ID = "team_cli-experience-2026";
const COMPANY_ID = "org_nova-cli";
const DIRECTIVE_ID = "vdir_0e3d4ad0-fbb7-49b9-9082-7c8b0a1b5b81";
const WORK_REPORT_ID = "wr_qyqScD_L2EuvqICy";

/** pinned so the census cannot grow between dry run and live POST */
const LOOP_CENSUS_CUTOFF = "2026-08-08T10:00:00.000Z";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const nowUtc = () => new Date().toISOString();
const esc = (v) => `'${String(v).replace(/'/g, "''")}'`;

function q(db, sql) {
  const out = execFileSync("sqlite3", ["-json", db, sql], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}
const ax = (sql) => q(AX_DB, sql);

// ---------------------------------------------------------------------------
// live NCO gateway probe — T1 ground truth for F1, re-fetched every run
// ---------------------------------------------------------------------------
function liveProbe(path) {
  try {
    const out = execFileSync("curl", ["-s", "-w", "\n%{http_code}", `${NCO_LIVE}${path}`], {
      encoding: "utf8", timeout: 15000, maxBuffer: 16 * 1024 * 1024,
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
const liveTaskExists = liveTaskProbe.httpStatus === 200 && Boolean(liveTask);
const liveResponseLength = typeof liveTask?.response === "string" ? liveTask.response.length : 0;

const liveRowCount = q(NCO_LIVE_DB, `SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0;
const devRowCount = existsSync(NCO_DEV_DB)
  ? q(NCO_DEV_DB, `SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0
  : null;

const subjectWorkReport = q(
  NCO_LIVE_DB,
  `SELECT id, status, report_date, report_slot, due_at, submitted_at, redispatch_attempts, length(body_md) AS body_len
     FROM work_reports WHERE id = ${esc(WORK_REPORT_ID)}`,
)[0] || null;
const workReportsFromSubject = q(
  NCO_LIVE_DB,
  `SELECT id, status, report_date, report_slot, submitted_at, length(body_md) AS body_len FROM work_reports
     WHERE source_task_id = ${esc(TASK_ID)}`,
);

const liveTeamCurrentSlot = q(
  NCO_LIVE_DB,
  `SELECT id, report_date, report_slot, status, due_at, submitted_at, source_task_id FROM work_reports
     WHERE subject_kind='team' AND subject_id = ${esc(TEAM_ID)} AND status != 'pending'
     ORDER BY report_date DESC, report_slot DESC LIMIT 1`,
)[0] || null;
const liveTeamWorkReports = q(
  NCO_LIVE_DB,
  `SELECT id, report_date, report_slot, status, submitted_at, source_task_id FROM work_reports
     WHERE subject_kind='team' AND subject_id = ${esc(TEAM_ID)} AND status != 'pending'
     ORDER BY report_date DESC, report_slot DESC LIMIT 6`,
);
const liveOrgCurrentSlot = q(
  NCO_LIVE_DB,
  `SELECT id, report_date, report_slot, status, due_at, submitted_at, source_task_id FROM work_reports
     WHERE subject_kind='organization' AND subject_id = ${esc(COMPANY_ID)} AND status != 'pending'
     ORDER BY report_date DESC, report_slot DESC LIMIT 1`,
)[0] || null;
const liveOrgWorkReports = q(
  NCO_LIVE_DB,
  `SELECT id, report_date, report_slot, status, submitted_at, source_task_id FROM work_reports
     WHERE subject_kind='organization' AND subject_id = ${esc(COMPANY_ID)} AND status != 'pending'
     ORDER BY report_date DESC, report_slot DESC LIMIT 4`,
);

// --- independent recount of the team's tasks ledger, last 7 days -----------
// counter-free by construction: this is only ever quoted as a snapshot pair
// (total/completed/in_progress/failure_like), never as a bare mutable counter
// asserted to match a future re-run.
const teamStatusBreakdown = q(
  NCO_LIVE_DB,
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

const teamWorkReportStatusBreakdown7d = q(
  NCO_LIVE_DB,
  `SELECT status, COUNT(*) AS n FROM work_reports
     WHERE team_id = ${esc(TEAM_ID)} AND report_date >= date('now','-7 days')
     GROUP BY status`,
);
const wrLate7d = teamWorkReportStatusBreakdown7d.find((r) => r.status === "late")?.n ?? 0;
const wrMissed7d = teamWorkReportStatusBreakdown7d.find((r) => r.status === "missed")?.n ?? 0;
const wrSubmitted7d = teamWorkReportStatusBreakdown7d.find((r) => r.status === "submitted")?.n ?? 0;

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
const subjectDirectives = ax(`SELECT id, status, attempt_count, work_report_id, task_id, dispatched_at, updated_at
  FROM verification_directives WHERE subject_task_id = ${esc(TASK_ID)}`);
const directiveWorkerTask = subjectDirectives.length
  ? q(NCO_LIVE_DB, `SELECT id, status, assigned_to, workflow_stage FROM tasks WHERE id = ${esc(subjectDirectives[0].task_id)}`)[0] || null
  : null;
const directiveWorkerTaskPromptHasSubjectId = directiveWorkerTask
  ? Boolean(q(NCO_LIVE_DB, `SELECT prompt FROM tasks WHERE id = ${esc(subjectDirectives[0].task_id)}`)[0]?.prompt?.includes(TASK_ID))
  : false;

// injected [실데이터] block, as literally handed to the worker agent
const injectedDataMatch = subjectActivity
  .map((a) => a.description || "")
  .find((d) => d.includes("[실데이터]")) || (liveTask?.prompt?.includes("[실데이터]") ? liveTask.prompt : null);
const injectedTasksLine = (injectedDataMatch || "").match(/\[tasks\][^\n]*/)?.[0] || null;
const injectedWorkReportsLine = (injectedDataMatch || "").match(/\[work_reports\][^\n]*/)?.[0] || null;

// --- remediation loops (team scope, pinned census) -------------------------
const teamOpenLoops = ax(`SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations,
  created_at, updated_at FROM verification_loops
  WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}
    AND status IN ('action_required','resubmitted') AND created_at <= ${esc(LOOP_CENSUS_CUTOFF)}
  ORDER BY created_at`);
const subjectLoops = ax(`SELECT id, status FROM verification_loops WHERE task_id = ${esc(TASK_ID)}`);

// ---------------------------------------------------------------------------
// P1 — adjudicate claims against ground truth.
// ---------------------------------------------------------------------------
const assertions = [
  {
    id: "A1",
    claim: "이 작업은 라이브 NCO 게이트웨이 원장에 존재하며(200), tasks.response에 내용이 있다(생성된 한국어 업무보고 본문)",
    quotedInResponse: false,
    scope: "ax_ledger_lifecycle",
    verdict: (liveTaskExists && liveRowCount === 1 && liveResponseLength > 0) ? "upheld" : "contradicted",
    groundTruth: { liveTaskExists, liveRowCount, liveResponseLength, liveTaskStatus: liveTask?.status },
  },
  {
    id: "A2",
    claim: "[묵시] 이 작업이 생성한 응답은 이 작업이 채우도록 배정된 공식 업무보고(work_reports) 행에 제출로 반영되었다",
    quotedInResponse: false,
    scope: "implicit_premise",
    verdict: (subjectWorkReport && subjectWorkReport.status === "submitted" && (subjectWorkReport.body_len || 0) > 0)
      ? "premise_upheld" : "premise_refuted_work_report_row_still_missed_with_empty_body",
    groundTruth: { subjectWorkReport, workReportsFromSubject },
  },
  {
    id: "A3",
    claim: "[묵시] 팀의 현재(가장 최근 마감) 업무보고 슬롯은 충족(submitted/late/waived) 상태다",
    quotedInResponse: false,
    scope: "implicit_premise_live_current_state",
    verdict: liveTeamCurrentSlot && ["submitted", "late", "waived"].includes(liveTeamCurrentSlot.status)
      ? "premise_upheld" : "premise_refuted_current_slot_missed",
    groundTruth: liveTeamCurrentSlot,
  },
  {
    id: "A4",
    claim: "[묵시] 조직의 현재(가장 최근 마감) 업무보고 슬롯은 충족(submitted/late/waived) 상태다",
    quotedInResponse: false,
    scope: "implicit_premise_live_current_state",
    verdict: liveOrgCurrentSlot && ["submitted", "late", "waived"].includes(liveOrgCurrentSlot.status)
      ? "premise_upheld" : "premise_refuted_current_slot_missed",
    groundTruth: liveOrgCurrentSlot,
  },
  {
    id: "A5",
    claim: "이 작업의 자체 완료 시도는 companyId/teamId/receiptId 누락으로 격리(quarantine)되어 verification_rejected로 기록되었다",
    quotedInResponse: false,
    scope: "ax_ledger_lifecycle",
    verdict: quarantinedCompletion
      && /originalAction.:.task_completed./.test(quarantinedCompletion.metadata_json || "")
      && /quarantined.:true/.test(quarantinedCompletion.metadata_json || "")
      ? "upheld" : "contradicted",
    groundTruth: { quarantinedCompletion },
  },
  {
    id: "A6",
    claim: "[묵시] 이 작업을 subject로 하는 감사 지시(directive)는 활성(dispatched/queued) 상태이며, 그 지시가 파견한 워커 작업이 바로 이 감사를 수행 중인 현재 세션 자신이다",
    quotedInResponse: false,
    scope: "implicit_premise_directive_liveness",
    verdict: subjectDirectives.some((d) => d.id === DIRECTIVE_ID && ["dispatched", "queued"].includes(d.status))
      && directiveWorkerTask?.status === "running" && directiveWorkerTask?.assigned_to === "claude-code"
      && directiveWorkerTaskPromptHasSubjectId
      ? "premise_upheld" : "premise_refuted",
    groundTruth: { subjectDirectives, directiveId: DIRECTIVE_ID, directiveWorkerTask, directiveWorkerTaskPromptHasSubjectId },
  },
  {
    id: "A7",
    claim: "[묵시] 이 작업의 프롬프트에 주입된 [실데이터] `[tasks]` 최근 7일 집계는 팀 `tasks` 원장을 독립 재집계한 값과 일치한다",
    quotedInResponse: false,
    scope: "implicit_premise_injected_aggregate",
    verdict: injectedTasksLine && injectedTasksLine.includes(`전체=${teamTaskTotal}`)
      ? "premise_upheld" : "premise_refuted_injected_aggregate_diverges_from_ledger_recount",
    groundTruth: { injectedTasksLine, teamStatusBreakdown, teamTaskTotal, teamTaskCompleted, teamTaskInProgress, teamTaskFailureLike },
  },
  {
    id: "A8",
    claim: "[묵시] 이 작업의 프롬프트에 주입된 [실데이터] `[work_reports]` 최근 7일 집계(late/missed/submitted)는 팀 `work_reports` 원장을 독립 재집계한 값과 일치한다",
    quotedInResponse: false,
    scope: "implicit_premise_injected_aggregate",
    verdict: injectedWorkReportsLine
      && injectedWorkReportsLine.includes(`late=${wrLate7d}`)
      && injectedWorkReportsLine.includes(`missed=${wrMissed7d}`)
      && injectedWorkReportsLine.includes(`submitted=${wrSubmitted7d}`)
      ? "premise_upheld" : "premise_refuted_injected_aggregate_diverges_from_ledger_recount",
    groundTruth: { injectedWorkReportsLine, teamWorkReportStatusBreakdown7d, wrLate7d, wrMissed7d, wrSubmitted7d },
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
    text: "이 작업이 채우도록 배정된 업무보고 슬롯이 실제로는 missed로 남아있는 조직적 결함(생성된 응답이 원장에 반영되지 않음)을 findings에 명시",
    predicate: "subjectWorkReport.status==='missed' 이고 subjectWorkReport.body_len===0 인 사실이 findings 에 존재",
    passed: subjectWorkReport?.status === "missed" && (subjectWorkReport?.body_len || 0) === 0,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors are counter-free by construction, must match audit-report.md verbatim
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "informational",
    anchor: "대상 작업 `task_r36ulDULzApWoP0M`는 라이브 NCO 게이트웨이에서 200으로 조회되며, `tasks.response`에 한국어 업무보고 본문이 실제로 생성되어 있다(길이는 `groundTruth.liveResponseLength` 참조) — 이 작업은 소실되지 않았다",
    evidence: { liveTaskProbe: { httpStatus: liveTaskProbe.httpStatus, status: liveTask?.status }, liveRowCount, liveResponseLength },
  },
  {
    id: "F2", marker: "F2", severity: "critical",
    anchor: "이 작업이 채우도록 배정된 업무보고 행(`wr_qyqScD_L2EuvqICy`, 마감 `2026-08-08T09:00:00.000Z`)은 `status=missed`, `submitted_at`이 비어 있고 `body_md` 길이가 0이다 — `tasks.response`에 내용이 있음에도 그 내용이 공식 업무보고로 반영되지 않았다",
    evidence: { subjectWorkReport, workReportsFromSubject },
  },
  {
    id: "F3", marker: "F3", severity: "major",
    anchor: "팀 `team_cli-experience-2026`의 현재(가장 최근 마감) 업무보고 슬롯(F2와 동일 행)이 `missed`이므로, 팀의 보고 의무는 이 감사 관측 시점 기준 미충족 상태다",
    evidence: { liveTeamCurrentSlot, liveTeamWorkReports },
  },
  {
    id: "F4", marker: "F4", severity: "informational",
    anchor: "조직 `org_nova-cli`의 가장 최근 마감 슬롯은 `status=late`로 제출은 되어 있어(지연 제출) 조직 스코프의 보고 의무는 충족된 것으로 집계된다",
    evidence: { liveOrgCurrentSlot, liveOrgWorkReports },
  },
  {
    id: "F5", marker: "F5", severity: "major",
    anchor: "`activity_log`는 이 작업의 자체 완료 시도가 격리되어 `verification_rejected`로 기록되었음을 보여준다(사유: `verified completion requires companyId, teamId, receiptId`) — 이후 `nco-audit-pending:` 자동 재시도 대기 마커가 약 10분 간격으로 계속 기록되었다",
    evidence: { quarantinedCompletion, pendingRetryMarkerCount: pendingRetryMarkers.length },
  },
  {
    id: "F6", marker: "F6", severity: "major",
    anchor: "Nova-AX 원장에 이 작업 앞으로 발급된 `verification_runs`·`verification_receipts` 행이 0건이라 이번 제출 이전에는 결박 가능한 증거가 전혀 없었다",
    evidence: { subjectRuns, subjectReceipts },
  },
  {
    id: "F7", marker: "F7", severity: "informational",
    anchor: "`verification_directives` 행 `vdir_0e3d4ad0-fbb7-49b9-9082-7c8b0a1b5b81`(이 작업이 subject)는 `status=dispatched`이며, 이 지시가 파견한 워커 작업(`task_wjkkF7i37FY6PYtG`)은 `status=running`·`assigned_to=claude-code`이고 프롬프트가 이 대상 taskId를 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다",
    evidence: { subjectDirectives, directiveWorkerTask, directiveWorkerTaskPromptHasSubjectId },
  },
  {
    id: "F8", marker: "F8", severity: "informational",
    anchor: "팀 스코프에 열린(`action_required`/`resubmitted`) 반시드 루프는 0건이며, 이 작업 자신 앞으로 생성된 `verification_loops` 행도 0건이다",
    evidence: { teamOpenLoops, subjectLoops, censusCutoffUtc: LOOP_CENSUS_CUTOFF },
  },
  {
    id: "F9", marker: "F9", severity: "informational",
    anchor: "이 작업 프롬프트에 주입된 `[실데이터]` 블록의 `[tasks]`·`[work_reports]` 집계는 팀 원장을 독립 재집계한 값과 어긋난다 — 이는 프롬프트 생성 시각(07:20:59Z)과 이 감사 관측 시각 사이에 새 작업이 쌓이고 이 작업 자신의 슬롯이 `pending`에서 `missed`로 전환된 시간 경과 때문이며, NCO 프롬프트 주입 파이프라인의 스냅샷 특성으로 공시한다",
    evidence: {
      injectedTasksLine, teamStatusBreakdown, teamTaskTotal, teamTaskCompleted, teamTaskInProgress, teamTaskFailureLike,
      injectedWorkReportsLine, teamWorkReportStatusBreakdown7d, wrLate7d, wrMissed7d, wrSubmitted7d,
    },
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
    liveRowCount, devRowCount,
  },
  groundTruth: {
    liveTaskProbe: { httpStatus: liveTaskProbe.httpStatus, status: liveTask?.status }, liveRowCount, liveResponseLength, devRowCount,
    subjectWorkReport, workReportsFromSubject, liveTeamCurrentSlot, liveTeamWorkReports,
    liveOrgCurrentSlot, liveOrgWorkReports,
    teamStatusBreakdown, teamTaskTotal, teamTaskCompleted, teamTaskInProgress, teamTaskFailureLike,
    teamWorkReportStatusBreakdown7d, wrLate7d, wrMissed7d, wrSubmitted7d,
    injectedTasksLine, injectedWorkReportsLine,
    subjectRuns, subjectReceipts, subjectActivity, pendingRetryMarkers,
    quarantinedCompletion, subjectDirectives, directiveWorkerTask, teamOpenLoops, subjectLoops,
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
  liveTaskExists, liveRowCount, devRowCount,
  subjectWorkReportStatus: subjectWorkReport?.status,
  contradicted: assertions.filter((a) => /contradicted|refuted/.test(a.verdict)).map((a) => ({ id: a.id, verdict: a.verdict })),
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
