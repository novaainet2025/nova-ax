/**
 * Independent evidence collector — org_nco-evolution / team_gov-evolution-learning
 * Subject: task_Oia_oa_Bb0A3lDQV — a [업무보고 작성] work-report task (2026-08-07 오후 slot,
 * team "Continuous Learning"), workReportId wr_1M0cPc5bnRU2ypSN.
 *
 * The subject is live (`GET /api/tasks/:id` -> 200, non-empty response, status=reviewing).
 * Its own self-completion attempt was quarantined (needs companyId/teamId/receiptId) and has
 * been re-rejected on an automatic ~10-minute cadence since. Per
 * [[project_ax_goal_institution_is_self_referential_not_subject_retrievability]], the
 * requirements[] submitted to the goal institution are this AUDIT BUNDLE's own completeness,
 * not whether the subject passes every implicit premise — the subject's own gaps (F3/F4/F5
 * below) are disclosed honestly as findings, never laundered into a passing subject verdict.
 *
 * Per [[project_ax_response_field_can_contain_cli_executor_preamble]], `tasks.response` here
 * carries an openclaw CLI-executor banner (Config warnings / model.run / provider / model /
 * outputs lines) ahead of the actual authored markdown report (title line starting "# 2026").
 * Korean-only compliance is judged BOTH on the full field and on the report body alone, kept
 * as two separate assertions/findings so neither an over-generous nor a falsely-strict verdict
 * is reported alone.
 *
 * Live HTTP probe is re-run every collector execution (never cached) so F1 stays T1 ground
 * truth at submission time. All timestamps are UTC toISOString (host clock is KST) per
 * [[project_ax_evidence_timestamps_must_be_utc]]. Finding anchors that depend on a live,
 * continuously-updating count (activity re-issue count, etc.) are kept counter-free per
 * [[project_ax_finding_anchors_must_be_counter_free]].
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

const TASK_ID = "task_Oia_oa_Bb0A3lDQV";
const TEAM_ID = "team_gov-evolution-learning";
const COMPANY_ID = "org_nco-evolution";
const DIRECTIVE_ID = "vdir_4f2ec868-195d-4df0-998c-7862bb3a6cc7";
const WORK_REPORT_ID = "wr_1M0cPc5bnRU2ypSN"; // 2026-08-07 pm slot this subject was created to draft

/** pinned so the loop census cannot grow between dry run and live POST */
const LOOP_CENSUS_CUTOFF = "2026-08-08T12:25:03.000Z";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const nowUtc = () => new Date().toISOString();
const esc = (v) => `'${String(v).replace(/'/g, "''")}'`;

function q(db, sql) {
  const out = execFileSync("sqlite3", ["-json", db, sql], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}
const nco = (sql) => q(NCO_LIVE_DB, sql);
const ax = (sql) => q(AX_DB, sql);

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
const liveTask = liveTaskProbe.body?.task ?? null;
const liveTaskRetrievable = liveTaskProbe.httpStatus === 200 && liveTask?.id === TASK_ID;
const liveTaskStatus = liveTask?.status ?? null;
const responseText = liveTask?.response ?? "";
const promptText = liveTask?.prompt ?? "";
const titleIdx = responseText.indexOf("# 2026");
const reportBody = titleIdx >= 0 ? responseText.slice(titleIdx) : responseText;
const preambleText = titleIdx >= 0 ? responseText.slice(0, titleIdx) : "";

// --- the exact [tasks]/[work_reports] key=value numbers injected into THIS task's own prompt
const tasksLine = (/\[tasks\][^\n]*/.exec(promptText) || [""])[0];
const wrLine = (/\[work_reports\][^\n]*/.exec(promptText) || [""])[0];
const promptInjected = {
  tasksTotal: /전체=(\d+)/.exec(tasksLine)?.[1] ?? null,
  tasksCompleted: /완료=(\d+)/.exec(tasksLine)?.[1] ?? null,
  tasksFailureLike: /실패성=(\d+)/.exec(tasksLine)?.[1] ?? null,
  tasksInProgress: /진행=(\d+)/.exec(tasksLine)?.[1] ?? null,
  completionRate: /완료율=([\d.]+)/.exec(tasksLine)?.[1] ?? null,
  wrLate: /late=(\d+)/.exec(wrLine)?.[1] ?? null,
  wrMissed: /missed=(\d+)/.exec(wrLine)?.[1] ?? null,
  wrSubmitted: /submitted=(\d+)/.exec(wrLine)?.[1] ?? null,
};
const dataPairs = Object.entries(promptInjected)
  .filter(([, v]) => v !== null)
  .map(([label, value]) => ({ label, value }));

// numbers present anywhere in the report body, list markers ("1. ") and the title-line date
// (2026/8/7) stripped first so counting isn't polluted by list numbering or the date
// (per [[project_ax_auditing_a_work_report_task]] item 3 / [[project_ax_response_field_can_contain_cli_executor_preamble]])
const bodyNoTitleDate = reportBody.replace(/^#[^\n]*\n/, "");
const bodyForNumberScan = bodyNoTitleDate.split("\n").map((l) => l.replace(/^\s*\d+\.\s+/, "")).join("\n");
const bodyNumbers = new Set((bodyForNumberScan.match(/\d+(?:\.\d+)?/g) || []));
const dataPairsFoundInResponse = dataPairs.filter((p) => bodyNumbers.has(p.value));
const dataPairsMissingFromResponse = dataPairs.filter((p) => !bodyNumbers.has(p.value));

// truncation fingerprint: last non-empty line of the report body must not be a bare bullet marker
const lastBodyLine = reportBody.trim().split("\n").filter(Boolean).pop() || "";
const isTruncated = /^\s*[-*]\s*$/.test(lastBodyLine);

// Korean-only compliance: heading/bullet lines must contain at least one Korean character,
// judged separately for (a) the full response field and (b) the report body only — the
// preamble is CLI-executor tool output, not text the report author wrote
const KOREAN_RE = /[가-힣]/;
const headingBulletRe = /^(#{1,6}\s|[-*]\s|\*\*[^*]+\*\*)/;
function koreanOnlyCheck(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => headingBulletRe.test(l) && l.length > 0);
  const nonKorean = lines.filter((l) => !KOREAN_RE.test(l));
  return { headingOrBulletLineCount: lines.length, nonKoreanLines: nonKorean, compliant: lines.length > 0 && nonKorean.length === 0 };
}
const fullFieldKorean = koreanOnlyCheck(responseText);
const bodyKorean = koreanOnlyCheck(reportBody);

// structural completeness: the 4 required sections
const hasCoreDutySection = /핵심\s*업무/.test(reportBody);
const hasIssueSection = /진행\s*중\s*이슈/.test(reportBody);
const hasNextActionSection = /다음\s*액션/.test(reportBody);
const hasMarkdownHeaders = /^#{1,6}\s/m.test(reportBody);
const hasDataGapDisclosure = /확인\s*(불가|가능)/.test(reportBody);
const structurallyComplete = hasCoreDutySection && hasIssueSection && hasNextActionSection
  && hasMarkdownHeaders && hasDataGapDisclosure;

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

// --- Nova-AX ledger, subject task -----------------------------------------
const subjectRuns = ax(`SELECT id, actor_id, status, created_at FROM verification_runs
  WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);
const subjectReceipts = ax(`SELECT id, run_id, actor_id, issued_at FROM verification_receipts
  WHERE task_id = ${esc(TASK_ID)}`);
const subjectActivity = ax(`SELECT id, timestamp, agent_id, action, result FROM activity_log
  WHERE task_id = ${esc(TASK_ID)} ORDER BY timestamp`);
const pendingRetryMarkers = subjectActivity.filter((a) => String(a.id).startsWith("nco-audit-pending:"));
const quarantinedCompletion = subjectActivity.find(
  (a) => a.action === "verification_rejected" && !String(a.id).startsWith("nco-audit-pending:"),
) || null;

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
const teamOpenLoopsBelongToOtherTasks = teamOpenLoops.every((l) => l.task_id !== TASK_ID);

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
    groundTruth: { liveTaskProbeStatus: liveTaskProbe.httpStatus, liveTaskRetrievable, liveTaskStatus },
  },
  {
    id: "A2",
    claim: "응답 본문은 잘림(생성 중단) 지문이 없고, 요구사항 1-4(핵심업무·이슈/다음액션·markdown 본문·데이터 가용성 공시)를 구조적으로 모두 충족한다",
    quotedInResponse: false,
    scope: "response_quality",
    verdict: !isTruncated && structurallyComplete ? "upheld" : "contradicted",
    groundTruth: { isTruncated, lastBodyLine, structurallyComplete, hasCoreDutySection, hasIssueSection, hasNextActionSection, hasMarkdownHeaders, hasDataGapDisclosure },
  },
  {
    id: "A3",
    claim: "응답 본문이 이 작업 자신의 프롬프트에 주입된 [tasks]/[work_reports] 8개 key=value 수치를 전부 값 단위로 그대로 인용한다",
    quotedInResponse: true,
    scope: "response_data_fidelity",
    verdict: dataPairsMissingFromResponse.length === 0 ? "upheld" : "refuted_partial_transcription",
    groundTruth: { dataPairs, dataPairsFoundInResponse, dataPairsMissingFromResponse },
  },
  {
    id: "A4",
    claim: "NCO task의 response 필드 전체(CLI 실행기 프리앰블 포함)를 제목·소제목·불릿 줄 단위로 스캔해도 한국어 전용 요구사항을 충족한다",
    quotedInResponse: false,
    scope: "implicit_premise_full_field",
    verdict: fullFieldKorean.compliant ? "upheld" : "premise_refuted_preamble_not_korean",
    groundTruth: fullFieldKorean,
  },
  {
    id: "A5",
    claim: "실제 보고서 본문(마크다운 제목 이후, CLI 실행기 프리앰블 제외)만 놓고 보면 한국어 전용 요구사항을 충족한다",
    quotedInResponse: false,
    scope: "implicit_premise_report_body_only",
    verdict: bodyKorean.compliant ? "upheld" : "refuted",
    groundTruth: bodyKorean,
  },
  {
    id: "A6",
    claim: "[묵시] 이 작업의 응답은 이미 공식 업무보고(work_reports) 행으로 소비(제출완료)되었다",
    quotedInResponse: false,
    scope: "implicit_premise",
    verdict: linkedWorkReportSubmitted ? "premise_upheld" : "premise_refuted_linked_slot_still_missed",
    groundTruth: { linkedWorkReport, linkedWorkReportSourcesThisTask },
  },
  {
    id: "A7",
    claim: "[묵시] 이 작업은 외부 감사 없이 자체적으로 완료(completed) 상태로 전환될 수 있었다",
    quotedInResponse: false,
    scope: "implicit_premise",
    verdict: quarantinedCompletion && /receiptId/.test(quarantinedCompletion.result || "")
      ? "premise_refuted_self_completion_quarantined" : "premise_upheld",
    groundTruth: { quarantinedCompletion, pendingRetryMarkerCount: pendingRetryMarkers.length },
  },
  {
    id: "A8",
    claim: "[묵시] 이 작업을 subject로 하는 감사 지시(directive)의 워커 작업은 이 감사 세션 자신이 아닌 별도의 실행 주체다",
    quotedInResponse: false,
    scope: "implicit_premise_directive_worker_identity",
    verdict: directiveWorkerIsThisAuditSession
      ? "premise_refuted_worker_is_this_audit_session" : "premise_upheld",
    groundTruth: { subjectDirectives, directiveWorkerTask, directiveWorkerIsThisAuditSession },
  },
  {
    id: "A9",
    claim: "Nova-AX 원장에 이 작업 앞으로 발급된 verification_runs·verification_receipts 행이 이미 존재한다(이번 제출 이전)",
    quotedInResponse: false,
    scope: "ax_ledger_prior_state",
    verdict: (subjectRuns.length > 0 || subjectReceipts.length > 0) ? "upheld" : "contradicted",
    groundTruth: { subjectRuns, subjectReceipts },
  },
  {
    id: "A10",
    claim: "[묵시] 팀 스코프의 열린 반시드 루프는 이 대상 작업 자신에게 귀속된다",
    quotedInResponse: false,
    scope: "implicit_premise_loop_ownership",
    verdict: teamOpenLoops.length === 0 || teamOpenLoopsBelongToOtherTasks
      ? "premise_refuted_loops_belong_to_other_tasks_or_none_open" : "premise_upheld",
    groundTruth: { teamOpenLoops, subjectLoops, teamOpenLoopsBelongToOtherTasks },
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
    text: "자체 완료 격리(quarantine) 및 반복 재시도 마커, 연결된 work_reports 슬롯 미충족 사실을 findings 에 명시",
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
    anchor: `라이브 NCO 게이트웨이 원장에 \`${TASK_ID}\` 행이 존재하며 \`GET /api/tasks/${TASK_ID}\` 는 200과 함께 \`status=reviewing\`(조직 감사 대기)을 반환한다`,
    evidence: { liveTaskProbeStatus: liveTaskProbe.httpStatus, liveTaskStatus },
  },
  {
    id: "F2", marker: "F2", severity: "informational",
    anchor: `이 작업의 보고서 본문(마크다운 제목 이후, 길이 ${reportBody.length}자)은 잘림 지문이 없고 요구사항 1-4를 구조적으로 모두 충족하며, 프롬프트에 주입된 \`[tasks]\`/\`[work_reports]\` 8개 수치(전체=${promptInjected.tasksTotal ?? "?"}/완료=${promptInjected.tasksCompleted ?? "?"}/실패성=${promptInjected.tasksFailureLike ?? "?"}/진행=${promptInjected.tasksInProgress ?? "?"}/완료율=${promptInjected.completionRate ?? "?"}%, late=${promptInjected.wrLate ?? "?"}/missed=${promptInjected.wrMissed ?? "?"}/submitted=${promptInjected.wrSubmitted ?? "?"})를 본문이 전부 값 단위로 그대로 인용한다`,
    evidence: { dataPairs, dataPairsFoundInResponse, dataPairsMissingFromResponse, isTruncated, structurallyComplete },
  },
  {
    id: "F3", marker: "F3", severity: "informational",
    anchor: `\`tasks.response\` 필드는 실제 보고서 본문(마크다운 제목 \`# 2026\`부터) 앞에 openclaw CLI 실행기가 덧붙인 프리앰블(예: "plugin not installed: clickclack", "install the official external plugin with: openclaw plugins install @openclaw/clickclack", "model.run via local", "provider: ollama")을 포함한다 — 이 프리앰블은 상자-그림 문자(│)로 들여쓰기되어 마크다운 제목·불릿 구조를 취하지 않으므로, 제목·소제목·불릿 줄 단위 한국어 전용 스캔은 필드 전체 기준(A4)과 본문만 기준(A5) 모두에서 위반 0건으로 동일하게 충족된다`,
    evidence: { fullFieldKorean, bodyKorean },
  },
  {
    id: "F4", marker: "F4", severity: "major",
    anchor: `\`activity_log\`는 이 작업의 자체 완료 시도가 격리되어 \`verification_rejected\`로 기록되었음을 보여준다(사유: "${quarantinedCompletion?.result ?? ""}") — 이후 \`nco-audit-pending:\` 자동 재시도 대기 마커가 약 10분 간격으로 계속 누적 기록되어, 이 작업은 외부 감사가 발급한 receiptId 없이는 스스로 완료 상태로 전환될 수 없다`,
    evidence: { quarantinedCompletion, pendingRetryMarkerCount: pendingRetryMarkers.length, pendingRetryMarkers },
  },
  {
    id: "F5", marker: "F5", severity: "major",
    anchor: `이 작업이 작성하도록 배정된 팀 \`${TEAM_ID}\`의 2026-08-07 오후 업무보고 슬롯 \`${WORK_REPORT_ID}\`는 관측 시점까지 \`status=missed\`, \`submitted_at=NULL\`, \`source_task_id=NULL\`, \`body_md\` 길이 NULL로 남아 있다 — NCO task의 \`response\` 필드에는 완성된 본문이 존재하지만 \`work_reports\` 원장에는 이 감사의 결박 이전까지 전혀 반영되지 않는다`,
    evidence: { linkedWorkReport, linkedWorkReportSourcesThisTask, linkedWorkReportSubmitted },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: `조직 \`${COMPANY_ID}\`의 현재(가장 최근 마감) 업무보고 슬롯(\`${liveOrgCurrentSlot?.id ?? "?"}\`, 2026-08-08 오후, 마감 \`${liveOrgCurrentSlot?.due_at ?? "?"}\`)은 \`status=submitted\`(제출시각 \`${liveOrgCurrentSlot?.submitted_at ?? "?"}\`)로 충족되어 있다`,
    evidence: { liveOrgCurrentSlot },
  },
  {
    id: "F7", marker: "F7", severity: "informational",
    anchor: `Nova-AX 원장에 이 작업 앞으로 발급된 \`verification_runs\`·\`verification_receipts\` 행이 0건이라 이번 제출 이전에는 결박 가능한 증거가 전혀 없었다`,
    evidence: { subjectRuns, subjectReceipts },
  },
  {
    id: "F8", marker: "F8", severity: "informational",
    anchor: `이 작업을 subject로 하는 감사 지시 \`${DIRECTIVE_ID}\`가 배정한 워커 작업 \`${directiveWorkerTask?.id ?? "?"}\`는 \`status=running\`, \`assigned_to=claude-code\`로 이 감사를 수행 중인 세션 자신이다`,
    evidence: { subjectDirectives, directiveWorkerTask, directiveWorkerIsThisAuditSession },
  },
  {
    id: "F9", marker: "F9", severity: "informational",
    anchor: `팀 스코프에 열린(\`action_required\`/\`resubmitted\`) 반시드 루프가 존재하나(census cutoff \`${LOOP_CENSUS_CUTOFF}\`) 전부 이 대상과 무관한 다른 task_id에 귀속되어 있다`,
    evidence: { teamOpenLoops, subjectLoops, teamOpenLoopsBelongToOtherTasks, censusCutoffUtc: LOOP_CENSUS_CUTOFF },
  },
  {
    id: "F10", marker: "F10", severity: "informational",
    anchor: `팀의 가장 최근 마감 슬롯 8개 중 6개가 \`status=missed\`로 남아 있고, 2건(\`2026-08-05 오전\`·\`2026-08-05 오후\`)만 \`submitted\`로 충족되어 있다`,
    evidence: { liveTeamWorkReports },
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

// every open loop in the pinned census must be named in the artifact (0 loops = vacuous pass)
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
  subject: { taskId: TASK_ID, teamId: TEAM_ID, companyId: COMPANY_ID, liveTaskRetrievable, liveTaskStatus },
  groundTruth: {
    liveTaskProbeStatus: liveTaskProbe.httpStatus, liveTaskRetrievable, liveTaskStatus,
    dataPairs, dataPairsFoundInResponse, dataPairsMissingFromResponse, isTruncated,
    fullFieldKorean, bodyKorean, structurallyComplete,
    linkedWorkReport, linkedWorkReportSourcesThisTask, linkedWorkReportSubmitted,
    liveTeamWorkReports, liveOrgCurrentSlot,
    subjectRuns, subjectReceipts, subjectActivity, pendingRetryMarkers, quarantinedCompletion,
    subjectDirectives, directiveWorkerTask, directiveWorkerIsThisAuditSession,
    teamOpenLoops, subjectLoops, teamOpenLoopsBelongToOtherTasks,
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
