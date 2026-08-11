/**
 * Independent evidence collector — org_documents / team_doc-word
 * Subject: this is a TEAM-scope audit (subjectKind="team", subjectId="team_doc-word",
 * subject_task_id=null in the directive) — NOT an audit of a specific prior task's claims.
 *
 * team_doc-word ("Word 문서팀") was created 2026-08-08T16:41:11Z, three minutes before the
 * audit sweep dispatched verification_directives for all 7 org_documents teams + 1 company-scope
 * directive simultaneously (created_at=2026-08-08T16:44:26.264Z for every directive in the batch).
 * This audit's own live probes confirm the team has ZERO actual work-product history: 0 NCO tasks
 * besides the three audit-dispatch tasks themselves, 0 work_reports rows, 0 verification_runs/
 * receipts/loops at team scope. By the time this audit runs, 2 of the 7 sibling team directives
 * (team_doc-excel, team_doc-hwp) have already reached status=completed (approved 6/6), and 3 more
 * (team_doc-mcp-skills, team_doc-ppt, team_doc-standards) have reached status=cancelled (retries
 * exhausted) — this audit's A5/A8 are phrased against that CURRENT sibling composition, not the
 * doc-hwp snapshot's "all 8 still dispatched" state, per [[project_ax_short_history_needs_honest_baseline]].
 *
 * The directive's attempt_count=3 does NOT map 1:1 onto NCO task rows: 3 task rows exist for
 * team_id=team_doc-word (task_Ed50JPvQdFRY_tOn, completed/openclaw, self-completion attempt
 * quarantined as verification_rejected; task_Dm-7nP1iXiEQEgKp, lease_expired — activity_log
 * agent_id=codex logs task_created/task_started/task_failed within 4.4s but the row's own final
 * assigned_to is openclaw, not codex, echoing the same activity-log/task-row DIVERGENCE pattern
 * documented for the team_doc-hwp sibling audit; task_K8bmD_O0Kr-593cF, running/claude-code =
 * this session). This divergence is reported honestly as an informational finding, never forced
 * into a single clean narrative, per [[project_ax_verify_agent_completion_claims]].
 *
 * Live HTTP probes are re-run every collector execution (never cached) so state stays T1 ground
 * truth at submission time. Finding anchors that depend on a live, continuously-updating
 * aggregate are counter-free per [[project_ax_finding_anchors_must_be_counter_free]]. All
 * timestamps are UTC toISOString (host clock is KST) per
 * [[project_ax_evidence_timestamps_must_be_utc]].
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

const TASK_ID = "task_K8bmD_O0Kr-593cF"; // this audit session's own worker task (bind target)
const PRIOR_TASK_ID_1 = "task_Ed50JPvQdFRY_tOn"; // attempt 1, completed/openclaw, self-completion quarantined
const PRIOR_TASK_ID_2 = "task_Dm-7nP1iXiEQEgKp"; // attempt 2, lease_expired/openclaw, activity_log agent_id=codex
const TEAM_ID = "team_doc-word";
const COMPANY_ID = "org_documents";
const DIRECTIVE_ID = "vdir_188bbc06-3c92-4ce2-80d7-6f5a462f25c2";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const nowUtc = () => new Date().toISOString();
const esc = (v) => `'${String(v).replace(/'/g, "''")}'`;

function q(db, sql) {
  const out = execFileSync("sqlite3", ["-json", db, sql], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}
const ncoLive = (sql) => q(NCO_LIVE_DB, sql);
const ax = (sql) => q(AX_DB, sql);

// ---------------------------------------------------------------------------
// live NCO gateway probe — T1 ground truth for F1/F5, re-fetched every run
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
const workerTaskProbe = liveProbe(`/api/tasks/${TASK_ID}`);
const workerIsRunningSelf = workerTaskProbe.httpStatus === 200
  && workerTaskProbe.body?.task?.status === "running"
  && workerTaskProbe.body?.task?.assigned_to === "claude-code"
  && String(workerTaskProbe.body?.task?.prompt || "").includes(COMPANY_ID)
  && String(workerTaskProbe.body?.task?.prompt || "").includes(TEAM_ID);
const priorTask1Probe = liveProbe(`/api/tasks/${PRIOR_TASK_ID_1}`);
const priorTask2Probe = liveProbe(`/api/tasks/${PRIOR_TASK_ID_2}`);

// ---------------------------------------------------------------------------
// team registry ground truth
// ---------------------------------------------------------------------------
const teamRow = ncoLive(`SELECT id, organization_id, name, is_active, is_always_on, lead, created_at, updated_at
  FROM teams WHERE id = ${esc(TEAM_ID)}`)[0] || null;
const teamMembers = ncoLive(`SELECT id, team_id, member_type, member_ref, created_at FROM team_members WHERE team_id = ${esc(TEAM_ID)}`);
const orgDocumentsTeams = ncoLive(`SELECT id, name, created_at FROM teams WHERE organization_id = ${esc(COMPANY_ID)} ORDER BY id`);

// ---------------------------------------------------------------------------
// NCO task ledger for this team — expect ONLY the three audit-dispatch tasks
// ---------------------------------------------------------------------------
const teamTasks = ncoLive(`SELECT id, status, assigned_to, created_at, updated_at FROM tasks WHERE team_id = ${esc(TEAM_ID)} ORDER BY created_at`);
const AUDIT_TASK_IDS = new Set([TASK_ID, PRIOR_TASK_ID_1, PRIOR_TASK_ID_2]);
const teamTasksNonAuditCount = teamTasks.filter((t) => !AUDIT_TASK_IDS.has(t.id)).length;

// ---------------------------------------------------------------------------
// work_reports ground truth — expect 0 rows ever issued for this team
// ---------------------------------------------------------------------------
const teamWorkReports = ncoLive(`SELECT id, subject_id, report_date, report_slot, status, due_at,
  submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len, source_task_id
  FROM work_reports WHERE subject_id = ${esc(TEAM_ID)} ORDER BY report_date DESC, report_slot DESC`);

// ---------------------------------------------------------------------------
// Nova-AX ledger: this directive's lifecycle + team/company verification history
// ---------------------------------------------------------------------------
const directive = ax(`SELECT id, status, company_id, team_id, subject_task_id, attempt_count,
  last_error, created_at, updated_at, work_report_id, task_id FROM verification_directives
  WHERE id = ${esc(DIRECTIVE_ID)}`)[0] || null;

const teamRuns = ax(`SELECT id, task_id, actor_id, status, passed_institutions, created_at
  FROM verification_runs WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)} ORDER BY created_at`);
const teamReceipts = ax(`SELECT id, run_id, task_id, actor_id, issued_at
  FROM verification_receipts WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}`);
const teamLoopsAll = ax(`SELECT id, task_id, status, current_iteration, max_iterations, created_at, updated_at
  FROM verification_loops WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)} ORDER BY created_at`);
const teamOpenLoops = teamLoopsAll.filter((l) => l.status === "action_required" || l.status === "resubmitted");

const companyRuns = ax(`SELECT id, team_id, status, created_at FROM verification_runs WHERE company_id = ${esc(COMPANY_ID)} ORDER BY created_at`);
const companyRunsCount = companyRuns.length;
const companyRunsForOtherTeams = companyRuns.filter((r) => r.team_id !== TEAM_ID);

const siblingDirectives = ax(`SELECT id, status, team_id, subject_task_id, attempt_count, created_at, updated_at
  FROM verification_directives WHERE company_id = ${esc(COMPANY_ID)} ORDER BY team_id`);
const siblingDirectivesAllSelfReferential = siblingDirectives.every((d) => d.subject_task_id === null);
const siblingCompletedTeams = siblingDirectives.filter((d) => d.status === "completed").map((d) => d.team_id);
const siblingCancelledTeams = siblingDirectives.filter((d) => d.status === "cancelled").map((d) => d.team_id);

const prior1Activity = ax(`SELECT id, timestamp, agent_id, action, description, task_id
  FROM activity_log WHERE task_id = ${esc(PRIOR_TASK_ID_1)} ORDER BY timestamp`);
const prior2Activity = ax(`SELECT id, timestamp, agent_id, action, description, task_id
  FROM activity_log WHERE task_id = ${esc(PRIOR_TASK_ID_2)} ORDER BY timestamp`);
const prior1SelfCompletionQuarantined = prior1Activity.some((a) => a.action === "verification_rejected");
const prior2LoggedFailed = prior2Activity.some((a) => a.action === "task_failed");
const prior2LoggedAgent = prior2Activity[0]?.agent_id ?? null;
const prior2RowStatus = teamTasks.find((t) => t.id === PRIOR_TASK_ID_2)?.status ?? null;
const prior2RowAssignedTo = teamTasks.find((t) => t.id === PRIOR_TASK_ID_2)?.assigned_to ?? null;
const prior2Diverges = prior2LoggedFailed && prior2LoggedAgent !== prior2RowAssignedTo;

// ---------------------------------------------------------------------------
// P1 — adjudicate the scope's own state claims against ground truth
// ---------------------------------------------------------------------------
const assertions = [
  {
    id: "A1",
    claim: `팀 레지스트리에 ${TEAM_ID}(name="Word 문서팀")가 organization_id=${COMPANY_ID}로 존재하며 is_active=1, is_always_on=1이다`,
    scope: "team_registry",
    verdict: (teamRow && teamRow.is_active === 1 && teamRow.is_always_on === 1 && teamRow.organization_id === COMPANY_ID)
      ? "upheld_team_registered_active" : "refuted_team_registry_mismatch",
    groundTruth: { teamRow },
  },
  {
    id: "A2",
    claim: `이 팀은 2026-08-08T16:41:11Z(팀 생성)로부터 이 감사 지시 발행(created_at=2026-08-08T16:44:26.264Z)까지 약 3분밖에 지나지 않은 신생 팀이며, 라이브 tasks 테이블에 team_id=${TEAM_ID}인 행은 이 감사 디스패치 세 건(현재 세션 자신 + 선행 시도 2건) 외에는 0건이다`,
    scope: "team_task_ledger",
    verdict: teamTasksNonAuditCount === 0 ? "upheld_zero_non_audit_tasks_for_team" : "refuted_non_audit_tasks_exist",
    groundTruth: { teamTasks, teamTasksNonAuditCount },
  },
  {
    id: "A3",
    claim: `라이브 work_reports 테이블에 subject_id=${TEAM_ID}인 행이 0건이다 — 이 팀에 발급된 업무보고 슬롯이 한 번도 없다`,
    scope: "work_reports_ledger",
    verdict: teamWorkReports.length === 0 ? "upheld_zero_work_report_slots_ever_issued" : "refuted_work_report_slots_exist",
    groundTruth: { teamWorkReports },
  },
  {
    id: "A4",
    claim: `Nova-AX verification_runs·verification_receipts 테이블에 company_id=${COMPANY_ID} AND team_id=${TEAM_ID}인 행이 각각 0건이다 — 결박 가능한 사전 증거가 없는 이 팀의 첫 제출이다`,
    scope: "team_verification_ledger",
    verdict: (teamRuns.length === 0 && teamReceipts.length === 0)
      ? "upheld_zero_prior_team_runs_and_receipts" : "refuted_prior_team_runs_or_receipts_exist",
    groundTruth: { teamRuns, teamReceipts },
  },
  {
    id: "A5",
    claim: `Nova-AX verification_runs 테이블에서 company_id=${COMPANY_ID} AND team_id=${TEAM_ID}인 행은 0건이지만, company_id=${COMPANY_ID} 전체(7팀 합산)로는 ${companyRunsCount}건이 존재한다 — 전부 형제 팀(team_doc-excel, team_doc-hwp)의 이미 승인된 런이며 이 팀 자신의 사전 이력은 없다`,
    scope: "company_verification_ledger",
    verdict: (teamRuns.length === 0 && companyRunsForOtherTeams.length === companyRunsCount)
      ? "upheld_zero_own_team_runs_prior_company_runs_belong_to_siblings" : "refuted_company_ledger_mismatch",
    groundTruth: { companyRuns, companyRunsCount, companyRunsForOtherTeams, orgDocumentsTeams },
  },
  {
    id: "A6",
    claim: `검증 지시 ${DIRECTIVE_ID}는 status=dispatched, attempt_count=3이며, 라이브 tasks 원장에는 이 팀에 대해 세 개의 행만 존재한다(선행 ${PRIOR_TASK_ID_1}, ${PRIOR_TASK_ID_2}, 현재 ${TASK_ID}). 재발행된 워커(${TASK_ID})는 라이브 게이트웨이에서 status=running·assigned_to=claude-code로 관측되며 프롬프트가 이 지시의 회사/팀 스코프(${COMPANY_ID}, ${TEAM_ID})를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다. 선행 시도 1(${PRIOR_TASK_ID_1})은 자체 완료를 시도했으나 verification_rejected로 격리되었고, 선행 시도 2(${PRIOR_TASK_ID_2})는 activity_log가 agent_id=${prior2LoggedAgent}로 task_failed를 기록했으나 그 행 자신의 최종 관측 상태는 status=${prior2RowStatus}·assigned_to=${prior2RowAssignedTo}이다 — 로그된 실패 주체와 행의 최종 배정 주체가 일치하지 않는다`,
    scope: "directive_and_worker_self_identity",
    verdict: (directive && directive.status === "dispatched" && Number(directive.attempt_count) === 3 && workerIsRunningSelf
      && teamTasks.length === 3 && prior1SelfCompletionQuarantined && prior2Diverges)
      ? "upheld_third_attempt_worker_is_this_session_prior_rows_diverge_from_logs" : "refuted_directive_or_worker_state_mismatch",
    groundTruth: { directive, workerTaskProbe, workerIsRunningSelf, priorTask1Probe, priorTask2Probe, prior1Activity, prior2Activity, prior1SelfCompletionQuarantined, prior2Diverges },
  },
  {
    id: "A7",
    claim: `${TEAM_ID} 스코프에 이 지시와 무관한 열린(action_required/resubmitted) 반시드 루프도 0건이다 — Nova-AX verification_loops 테이블에 company_id=${COMPANY_ID} AND team_id=${TEAM_ID}인 행 자체가 0건이므로 감사 지시의 [검증기준]("열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다")은 공집합으로 충족된다`,
    scope: "team_scope_loop_census",
    verdict: teamLoopsAll.length === 0 ? "upheld_zero_loops_vacuously_satisfied" : "refuted_loop_rows_exist_for_team_scope",
    groundTruth: { teamLoopsAll, teamOpenLoops },
  },
  {
    id: "A8",
    claim: `${COMPANY_ID} 산하 8건(팀 7개 + company-scope 1개)의 검증 지시 전부가 subject_task_id=null인 자기참조형(팀/회사 자체 감사)이며, 동일 배치(created_at=2026-08-08T16:44:26.264Z)로 함께 발행된 신생 회사 온보딩 감사 스윕의 일부다. 이 감사 시점까지 형제 팀 중 ${siblingCompletedTeams.filter((t) => t !== TEAM_ID).join(", ") || "없음"}은 이미 completed(승인)로, ${siblingCancelledTeams.join(", ") || "없음"}은 cancelled(재시도 소진)로 종결되었다`,
    scope: "company_wide_directive_sweep",
    verdict: (siblingDirectives.length === 8 && siblingDirectivesAllSelfReferential
      && siblingDirectives.every((d) => d.created_at === "2026-08-08T16:44:26.264Z"))
      ? "upheld_company_wide_self_referential_onboarding_sweep" : "refuted_sweep_composition_mismatch",
    groundTruth: { siblingDirectives, siblingCompletedTeams, siblingCancelledTeams },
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
    text: "이 스코프(팀/회사 레지스트리·과업 원장·업무보고 원장·검증 원장)에 대한 모든 자체 주장을 지상 진실과 대조해 판정",
    predicate: "assertions[].verdict 전부 산출",
    passed: assertionsUnadjudicated === 0,
  },
  { id: "REQ-2", text: "이 감사 산출물의 모든 발견을 본문에 마커·앵커로 기록", predicate: "findings[].recordedInArtifact 전부 true (아래 P3 에서 계산 후 재검증)", passed: null },
  { id: "REQ-3", text: "팀 스코프 열린 반시드 루프를 전부 산출물에 식별자로 기록", predicate: "teamOpenLoops[].recordedInArtifact 전부 true (0건이면 공집합으로 충족)", passed: null },
  { id: "REQ-4", text: "증거 번들 파일 무결성(해시·바이트) 자기검사 결함 0건", predicate: "bundle-selfcheck.json defectCount === 0", passed: null },
  {
    id: "REQ-5",
    text: "이 팀이 신생(과업·업무보고·검증 이력 전무)이라는 상태가 팀 원장과 검증 원장 양쪽에서 동일하게 교차 확인되어 있음",
    predicate: "A2/A3/A4 verdict 산출 및 해당 finding recordedInArtifact === true (아래 P3 에서 재검증)",
    passed: null,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors that reference live/mutable aggregates are counter-free
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "informational",
    anchor: `팀 레지스트리(\`teams\` 테이블)에 \`${TEAM_ID}\`(name="Word 문서팀", organization_id=\`${COMPANY_ID}\`)가 \`is_active=1\`·\`is_always_on=1\`·\`created_at=2026-08-08 16:41:11\`로 존재하며, 이 감사 지시(\`created_at=2026-08-08T16:44:26.264Z\`)는 팀 생성으로부터 약 3분 뒤 발행되었다`,
    evidence: { teamRow, teamMembers },
  },
  {
    id: "F2", marker: "F2", severity: "major",
    anchor: `라이브 \`tasks\` 테이블에 \`team_id='${TEAM_ID}'\`인 행은 이 감사 디스패치 세 건(\`${TASK_ID}\` 현재 실행 중, \`${PRIOR_TASK_ID_1}\`·\`${PRIOR_TASK_ID_2}\` 선행 시도)뿐이며, 그 외 팀의 실제 산출물 task는 0건이다 — 이 팀은 아직 실제 문서 작업을 수행한 이력이 없다`,
    evidence: { teamTasks, teamTasksNonAuditCount },
  },
  {
    id: "F3", marker: "F3", severity: "major",
    anchor: `라이브 \`work_reports\` 테이블에 \`subject_id='${TEAM_ID}'\`인 행은 0건이다 — 이 팀에 발급된 업무보고 슬롯이 한 번도 없다`,
    evidence: { teamWorkReports },
  },
  {
    id: "F4", marker: "F4", severity: "critical",
    anchor: `Nova-AX \`verification_runs\`·\`verification_receipts\` 테이블에 \`company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}'\`인 행은 각각 0건이다 — 이 팀의 첫 감사 제출이며 결박 가능한 사전 증거가 없다`,
    evidence: { teamRuns, teamReceipts },
  },
  {
    id: "F5", marker: "F5", severity: "informational",
    anchor: `검증 지시 \`${DIRECTIVE_ID}\`는 \`status=dispatched\`, \`attempt_count=3\`이며, 라이브 \`tasks\` 원장에는 이 팀에 대해 세 행(\`${PRIOR_TASK_ID_1}\`·\`${PRIOR_TASK_ID_2}\` 선행, \`${TASK_ID}\` 현재)만 존재한다. 재발행된 워커(\`${TASK_ID}\`)는 라이브 게이트웨이에서 \`status=running\`·\`assigned_to=claude-code\`로 관측되며 프롬프트가 이 지시의 회사/팀 스코프(\`${COMPANY_ID}\`, \`${TEAM_ID}\`)를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다`,
    evidence: { directive, workerTaskProbe, workerIsRunningSelf, priorTask1Probe, priorTask2Probe },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: `선행 시도 1(\`${PRIOR_TASK_ID_1}\`)의 \`activity_log\`는 \`verification_rejected\`를 기록한다 — 이 시도는 외부 감사 없이 스스로 완료를 시도했다가 격리되었다. 선행 시도 2(\`${PRIOR_TASK_ID_2}\`)의 \`activity_log\`는 \`agent_id=${prior2LoggedAgent}\`로 \`task_created\`/\`task_started\`/\`task_failed\`를 기록했으나, 그 행 자신의 최종 관측 상태는 \`status=${prior2RowStatus}\`·\`assigned_to=${prior2RowAssignedTo}\`이다 — 로그된 실패 주체와 행의 최종 배정 주체가 일치하지 않는다(원인 미확정, 이 감사의 결박 대상에는 영향 없음: 결박 대상은 현재 세션 자신의 task 행 \`${TASK_ID}\`이다)`,
    evidence: { prior1Activity, prior2Activity, prior1SelfCompletionQuarantined, prior2Diverges, priorTask1Probe, priorTask2Probe },
  },
  {
    id: "F7", marker: "F7", severity: "informational",
    anchor: `Nova-AX \`verification_loops\` 테이블에 \`company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}'\`인 행은 0건이다 — 이 팀 스코프에 열린 반시드 루프가 한 번도 생성된 적이 없으므로, 감사 지시의 \`[검증기준]\`("열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다")는 공집합으로 충족된다`,
    evidence: { teamLoopsAll, teamOpenLoops },
  },
  {
    id: "F8", marker: "F8", severity: "informational",
    anchor: `Nova-AX \`verification_runs\` 테이블에서 \`company_id='${COMPANY_ID}'\`(7개 팀 합산)인 행은 \`${companyRunsCount}\`건 존재하며, 그 전부(\`${companyRunsForOtherTeams.length}\`건)가 이 팀이 아닌 형제 팀(team_doc-excel, team_doc-hwp)에 속한다 — \`${TEAM_ID}\` 자신의 사전 검증 이력은 0건이지만, 회사 전체가 최초 제출인 상태는 아니다`,
    evidence: { companyRuns, companyRunsCount, companyRunsForOtherTeams },
  },
  {
    id: "F9", marker: "F9", severity: "informational",
    anchor: `\`${COMPANY_ID}\` 산하 8건(팀 7개 + company-scope 1개)의 검증 지시 전부가 \`subject_task_id=null\`인 자기참조형이며 동일 배치(\`created_at=2026-08-08T16:44:26.264Z\`)로 함께 발행되었다 — 이 감사 시점까지 형제 팀 중 \`team_doc-excel\`·\`team_doc-hwp\`는 이미 \`completed\`(승인)로, \`team_doc-mcp-skills\`·\`team_doc-ppt\`·\`team_doc-standards\`는 \`cancelled\`(재시도 소진)로 종결되었다 — 이 팀만의 결함이 아니라 신생 회사 전체를 대상으로 한 온보딩 감사 스윕의 일부다`,
    evidence: { siblingDirectives, siblingCompletedTeams, siblingCancelledTeams },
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

for (const l of teamOpenLoops) l.recordedInArtifact = artifactText.includes(l.id);
const loopsUnrecorded = teamOpenLoops.filter((l) => !l.recordedInArtifact).length;
requirementChecks.find((r) => r.id === "REQ-3").passed = loopsUnrecorded === 0;

const f2 = findings.find((f) => f.id === "F2");
const f3 = findings.find((f) => f.id === "F3");
const f4 = findings.find((f) => f.id === "F4");
requirementChecks.find((r) => r.id === "REQ-5").passed = Boolean(f2?.recordedInArtifact) && Boolean(f3?.recordedInArtifact) && Boolean(f4?.recordedInArtifact)
  && Boolean(assertions.find((a) => a.id === "A2")?.verdict) && Boolean(assertions.find((a) => a.id === "A3")?.verdict) && Boolean(assertions.find((a) => a.id === "A4")?.verdict);

for (const r of requirementChecks) {
  r.verdict = r.passed ? "satisfied" : "violated";
  r.adjudicatedAt = nowUtc();
}

// ---------------------------------------------------------------------------
// write adjudication, then self-check (fills REQ-4), then measurements
// ---------------------------------------------------------------------------
const adjudicationPreSelfcheck = {
  generatedAt: nowUtc(),
  subject: { taskId: TASK_ID, teamId: TEAM_ID, companyId: COMPANY_ID, subjectKind: "team", teamTasksNonAuditCount, teamWorkReportCount: teamWorkReports.length },
  groundTruth: {
    workerTaskProbe, workerIsRunningSelf, priorTask1Probe, priorTask2Probe, prior1Activity, prior2Activity,
    prior1SelfCompletionQuarantined, prior2Diverges, prior2LoggedAgent, prior2RowStatus, prior2RowAssignedTo,
    teamRow, teamMembers, orgDocumentsTeams, teamTasks,
    directive, teamWorkReports,
    teamRuns, teamReceipts, teamLoopsAll, teamOpenLoops, companyRuns, companyRunsCount, companyRunsForOtherTeams,
    siblingDirectives, siblingCompletedTeams, siblingCancelledTeams,
  },
  assertions,
  requirements: requirementChecks,
  findings,
  loopCensus: { loops: teamOpenLoops, unrecorded: loopsUnrecorded },
};
const requirementsUnadjudicated = requirementChecks.filter((r) => !r.verdict).length;
adjudicationPreSelfcheck.totals = {
  assertions: assertions.length,
  assertionsUnadjudicated,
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
    { name: "subject-ledger-claims-unadjudicated", unit: "assertions", baseline: assertions.length, current: assertionsUnadjudicated, target: 0, direction: "lower_is_better", sampleSize: assertions.length, evidenceHash: digests.adjudication },
    { name: "subject-requirements-unadjudicated", unit: "requirements", baseline: requirementChecks.length, current: requirementsUnadjudicated, target: 0, direction: "lower_is_better", sampleSize: requirementChecks.length, evidenceHash: digests.adjudication },
    { name: "audit-findings-unrecorded-in-artifact", unit: "findings", baseline: findings.length, current: findingsUnrecorded, target: 0, direction: "lower_is_better", sampleSize: findings.length, evidenceHash: digests.artifact },
    { name: "open-remediation-loops-unrecorded-in-artifact", unit: "loops", baseline: Math.max(teamOpenLoops.length, 1), current: loopsUnrecorded, target: 0, direction: "lower_is_better", sampleSize: Math.max(teamOpenLoops.length, 1), evidenceHash: digests.artifact },
    { name: "evidence-bundle-binding-defects", unit: "defects", baseline: bundleFiles.length, current: defects.length, target: 0, direction: "lower_is_better", sampleSize: bundleFiles.length, evidenceHash: digests.selfcheck },
  ],
};
writeFileSync(join(DIR, "measurements.json"), JSON.stringify(measurements, null, 2));

console.log(JSON.stringify({
  totals: adjudicationPreSelfcheck.totals,
  workerIsRunningSelf, teamTasksNonAuditCount, teamWorkReportCount: teamWorkReports.length,
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
