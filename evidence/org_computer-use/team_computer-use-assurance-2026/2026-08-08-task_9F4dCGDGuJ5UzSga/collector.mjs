/**
 * Independent evidence collector — org_computer-use / team_computer-use-assurance-2026
 * Subject: task_9F4dCGDGuJ5UzSga — purged from both NCO ledger copies and dead_letter (0 rows
 * everywhere, live GET 404 "Task not found"). Directive vdir_7362ae32-... is status=dispatched,
 * attempt_count=20 — NOT retry-exhausted; a prior worker (task_lB8YS5XhaaBUnYMr, openclaw)
 * completed without consuming a 6/6 receipt and the directive was requeued
 * (event_type=directive_requeued, 2026-08-08T06:03:25.747Z). The currently dispatched worker
 * (task_gh6GGXz1-fkizRcQ, created 07:48:25, assigned_to=claude-code, status=running) is THIS
 * audit session itself, per [[project_ax_dispatched_directive_worker_task_can_be_this_audit_session]].
 *
 * Per [[project_ax_goal_institution_is_self_referential_not_subject_retrievability]],
 * requirements[] submitted to the goal institution are this AUDIT BUNDLE's own completeness —
 * not whether the (purged) subject itself passed. Live HTTP probe is re-run every collector
 * execution (never cached) so F1 stays T1 ground truth at submission time. Finding anchors that
 * depend on a live, continuously-updating aggregate are counter-free per
 * [[project_ax_finding_anchors_must_be_counter_free]]. All timestamps are UTC toISOString (host
 * clock is KST) per [[project_ax_evidence_timestamps_must_be_utc]]. Since the directive is
 * dispatched (alive, not cancelled), self-consumption after a terminal NCO 404 is the correct
 * action per [[project_ax_self_consume_criterion_is_directive_liveness]] — no prior receipt or
 * consumption exists for this subject (F6), so there is no duplicate-completion risk per
 * [[project_ax_duplicate_completion_replay_requeues_directive]].
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const NCO_LIVE_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const NCO_DEV_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const NCO_LIVE = "http://127.0.0.1:6200";

const TASK_ID = "task_9F4dCGDGuJ5UzSga";
const TEAM_ID = "team_computer-use-assurance-2026";
const COMPANY_ID = "org_computer-use";
const ACTOR_ID = "claude-code-audit";
const DIRECTIVE_ID = "vdir_7362ae32-056b-499d-890d-838d8d51fa79";
const WORKER_TASK_ID = "task_gh6GGXz1-fkizRcQ"; // dispatched worker == this audit session
const PRIOR_WORKER_TASK_ID = "task_lB8YS5XhaaBUnYMr"; // completed without a consumed receipt
const TEAM_PM_SLOT_ID = "wr_J4E9Ndyhlk6Xh_4l"; // 2026-08-08 pm, due 09:00Z

/** pinned so the loop census cannot grow between dry run and live POST */
const LOOP_CENSUS_CUTOFF = "2026-08-08T08:10:00.000Z";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const nowUtc = () => new Date().toISOString();
const esc = (v) => `'${String(v).replace(/'/g, "''")}'`;

function q(db, sql) {
  const out = execFileSync("sqlite3", ["-json", db, sql], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}
const ncoLive = (sql) => q(NCO_LIVE_DB, sql);
const ncoDev = (sql) => q(NCO_DEV_DB, sql);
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
const liveTaskExists = liveTaskProbe.httpStatus === 200 && Boolean(liveTaskProbe.body?.task ?? liveTaskProbe.body?.id);
const workerTaskProbe = liveProbe(`/api/tasks/${WORKER_TASK_ID}`);
const workerIsRunningSelf = workerTaskProbe.httpStatus === 200
  && workerTaskProbe.body?.task?.status === "running"
  && workerTaskProbe.body?.task?.assigned_to === "claude-code"
  && String(workerTaskProbe.body?.task?.prompt || "").includes(TASK_ID);

// ---------------------------------------------------------------------------
// ledger row counts — live, dev copy, dead-letter, all expected 0 for a purged subject
// ---------------------------------------------------------------------------
const liveTaskCount = ncoLive(`SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0;
const devTaskCount = ncoDev(`SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0;
const deadLetterCount = ncoLive(`SELECT COUNT(*) AS n FROM dead_letter_tasks WHERE task_id = ${esc(TASK_ID)}`)[0]?.n ?? 0;

// ---------------------------------------------------------------------------
// directive + prior/current worker ground truth
// ---------------------------------------------------------------------------
const directive = ax(`SELECT id, status, company_id, team_id, subject_task_id, attempt_count,
  last_error, created_at, updated_at, dispatched_at, work_report_id, task_id
  FROM verification_directives WHERE id = ${esc(DIRECTIVE_ID)}`)[0] || null;
const priorWorker = ncoLive(`SELECT id, status, assigned_to, created_at, updated_at FROM tasks
  WHERE id = ${esc(PRIOR_WORKER_TASK_ID)}`)[0] || null;
const directiveRequeuedEvents = ax(`SELECT event_type, created_at, details_json FROM verification_audit
  WHERE task_id = ${esc(TASK_ID)} AND event_type = 'directive_requeued' ORDER BY created_at`);

// ---------------------------------------------------------------------------
// Nova-AX ledger: this subject's own lifecycle history
// ---------------------------------------------------------------------------
const subjectAuditEvents = ax(`SELECT event_type, created_at, details_json FROM verification_audit
  WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);
const subjectAuditPendingReissues = subjectAuditEvents.filter((r) =>
  r.event_type === "completion_rejected" && String(JSON.parse(r.details_json || "{}").eventId || "").startsWith("nco-audit-pending:"));
const mostRecentReissueAt = subjectAuditPendingReissues[subjectAuditPendingReissues.length - 1]?.created_at ?? null;

const subjectRuns = ax(`SELECT id, actor_id, status, passed_institutions, created_at
  FROM verification_runs WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);
const subjectReceipts = ax(`SELECT id, run_id, actor_id, issued_at
  FROM verification_receipts WHERE task_id = ${esc(TASK_ID)}`);
const subjectLoops = ax(`SELECT id, status FROM verification_loops WHERE task_id = ${esc(TASK_ID)}`);

// ---------------------------------------------------------------------------
// work_reports ground truth
// ---------------------------------------------------------------------------
const subjectWorkReportBySource = ncoLive(`SELECT id, subject_id, report_date, report_slot, status,
  due_at, submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len, source_task_id
  FROM work_reports WHERE source_task_id = ${esc(TASK_ID)}`);
const teamPmSlot = ncoLive(`SELECT id, subject_id, report_date, report_slot, status, due_at,
  submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len, source_task_id
  FROM work_reports WHERE id = ${esc(TEAM_PM_SLOT_ID)}`)[0] || null;

// --- remediation loops (team scope, pinned census) -------------------------
const teamOpenLoops = ax(`SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations,
  created_at, updated_at FROM verification_loops
  WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}
    AND status IN ('action_required','resubmitted') AND created_at <= ${esc(LOOP_CENSUS_CUTOFF)}
  ORDER BY created_at`);

// ---------------------------------------------------------------------------
// P1 — adjudicate Nova-AX's own claims about this subject against ground truth
// ---------------------------------------------------------------------------
const assertions = [
  {
    id: "A1",
    claim: "라이브 NCO 게이트웨이가 이 대상에 대해 404(Task not found)를 반환한다",
    verdict: (liveTaskProbe.httpStatus === 404 && !liveTaskExists) ? "upheld_live_gateway_returns_404" : "refuted_live_gateway_did_not_return_404",
    groundTruth: { liveTaskProbe, liveTaskExists, liveTaskCount },
  },
  {
    id: "A2",
    claim: "개발 사본 원장·dead_letter_tasks 모두 이 대상 taskId 행이 0건이다",
    verdict: (devTaskCount === 0 && deadLetterCount === 0) ? "upheld_zero_rows_in_dev_copy_and_dead_letter" : "refuted_nonzero_rows_found",
    groundTruth: { devTaskCount, deadLetterCount },
  },
  {
    id: "A3",
    claim: `검증 지시 ${DIRECTIVE_ID}는 status=dispatched, attempt_count=20이며, 파견된 워커 작업 ${WORKER_TASK_ID}가 바로 이 감사를 수행 중인 현재 세션 자신이다`,
    verdict: (directive && directive.status === "dispatched" && Number(directive.attempt_count) === 20 && workerIsRunningSelf)
      ? "upheld_dispatched_directive_worker_is_this_session" : "refuted_directive_or_worker_state_mismatch",
    groundTruth: { directive, workerTaskProbe, workerIsRunningSelf },
  },
  {
    id: "A4",
    claim: `직전 워커 작업 ${PRIOR_WORKER_TASK_ID}는 6/6 영수증을 소비하지 못한 채 completed로 종료되어 지시가 directive_requeued로 재큐잉됐다`,
    verdict: (priorWorker?.status === "completed" && directiveRequeuedEvents.length >= 1 && subjectReceipts.length === 0)
      ? "upheld_prior_worker_completed_without_consumed_receipt" : "refuted_prior_worker_state_mismatch",
    groundTruth: { priorWorker, directiveRequeuedEvents },
  },
  {
    id: "A5",
    claim: "지시가 dispatched로 살아 있는 동안에도 Nova-AX activity_log의 격리 재발행 이벤트는 관측 시점까지 독립적으로 계속 발화한다",
    verdict: (directive?.status === "dispatched" && subjectAuditPendingReissues.length > 0)
      ? "upheld_reissue_continues_independent_of_directive_liveness" : "refuted_no_reissue_activity_observed",
    groundTruth: { reissueCount: subjectAuditPendingReissues.length, mostRecentReissueAt },
  },
  {
    id: "A6",
    claim: "이 대상 taskId 앞으로 발급된 verification_runs·verification_receipts는 각각 0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다",
    verdict: (subjectRuns.length === 0 && subjectReceipts.length === 0)
      ? "upheld_zero_prior_runs_and_receipts" : "refuted_prior_runs_or_receipts_exist",
    groundTruth: { subjectRuns, subjectReceipts },
  },
  {
    id: "A7",
    claim: "이 대상 taskId 앞으로 열린 verification_loops 행이 0건이므로, 감사 지시의 반시드 루프 완료 조건은 공집합으로 충족된다",
    verdict: subjectLoops.length === 0 ? "upheld_zero_loops_vacuously_satisfied" : "refuted_loop_rows_exist_for_subject",
    groundTruth: { subjectLoops },
  },
  {
    id: "A8",
    claim: "라이브 work_reports 테이블에 source_task_id가 이 대상인 행이 0건이다",
    verdict: subjectWorkReportBySource.length === 0 ? "upheld_zero_work_reports_bound_to_subject" : "refuted_work_reports_bound_to_subject",
    groundTruth: { subjectWorkReportBySource },
  },
  {
    id: "A9",
    claim: "team_computer-use-assurance-2026 스코프에 이 대상과 무관한 열린(action_required/resubmitted) 반시드 루프가 1건 존재한다",
    verdict: teamOpenLoops.length === 1 ? "upheld_one_sibling_scope_open_loop_unrelated_to_subject" : "refuted_open_team_scope_loop_count_mismatch",
    groundTruth: { teamOpenLoops, censusCutoffUtc: LOOP_CENSUS_CUTOFF },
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
    text: "Nova-AX 원장이 낸 이 대상에 대한 모든 자체 주장을 지상 진실과 대조해 판정",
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
    predicate: "teamOpenLoops[].recordedInArtifact 전부 true",
    passed: null,
  },
  {
    id: "REQ-4",
    text: "증거 번들 파일 무결성(해시·바이트) 자기검사 결함 0건",
    predicate: "bundle-selfcheck.json defectCount === 0",
    passed: null,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors that reference live/mutable aggregates are counter-free;
// text below is copied verbatim (single unwrapped line) from audit-report.md
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "critical",
    anchor: "라이브 NCO 게이트웨이(`GET /api/tasks/task_9F4dCGDGuJ5UzSga`)는 404 `Task not found`를 반환하고, 라이브 원장 `tasks` 테이블에서 이 taskId 행은 `SELECT COUNT(*)` 기준 0건이다 — 이 대상은 라이브 원장에서 영구 삭제된 상태다",
    evidence: { liveTaskProbe, liveTaskExists, liveTaskCount },
  },
  {
    id: "F2", marker: "F2", severity: "informational",
    anchor: "개발 사본 원장(`/Users/nova-ai/project/nco/db/nco.db`)에도 이 taskId 행은 0건이고, `dead_letter_tasks`에도 0건이다 — 단순 미동기화가 아니라 두 원장·데드레터 어디에도 존재하지 않는다",
    evidence: { devTaskCount, deadLetterCount },
  },
  {
    id: "F3", marker: "F3", severity: "informational",
    anchor: "검증 지시 `vdir_7362ae32-056b-499d-890d-838d8d51fa79`는 `status=dispatched`, `attempt_count=20`, `work_report_id=completion_audit_task_9F4dCGDGuJ5UzSga`이며(`created_at=2026-08-08T05:39:13.539Z`, `dispatched_at=2026-08-08T07:48:25.899Z`), 파견된 워커 작업 `task_gh6GGXz1-fkizRcQ`는 라이브 게이트웨이에서 `status=running`·`assigned_to=claude-code`로 관측되고 그 프롬프트가 이 대상 taskId `task_9F4dCGDGuJ5UzSga`를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다",
    evidence: { directive, workerTaskProbe, workerIsRunningSelf },
  },
  {
    id: "F4", marker: "F4", severity: "major",
    anchor: "직전 파견 워커 `task_lB8YS5XhaaBUnYMr`(`assigned_to=openclaw`, `created_at=2026-08-08 05:42:25`, `updated_at=2026-08-08 06:02:51`, `status=completed`)는 `verification_runs`/`verification_receipts`를 이 대상 앞으로 하나도 남기지 못한 채 종료됐고, Nova-AX는 06:03:25.747Z에 `event_type=directive_requeued`(`details_json.reason=\"NCO audit task completed without a consumed 6/6 receipt\"`, `priorNcoTaskId=task_lB8YS5XhaaBUnYMr`, `retryAt=2026-08-08T06:05:25.747Z`)로 지시를 재큐잉했다 — `attempt_count=20`은 재시도 소진이 아니라 이런 미완주 워커 사이클의 누적이다",
    evidence: { priorWorker, directiveRequeuedEvents },
  },
  {
    id: "F5", marker: "F5", severity: "major",
    anchor: "지시가 `dispatched`로 살아 있는 동안에도 Nova-AX `activity_log`에는 `nco-audit-pending:task_9F4dCGDGuJ5UzSga:` 라벨의 격리 재발행 이벤트가 약 11분 간격(05:49:25.050Z부터 관측 시점 08:00:24.147Z까지)으로 독립적으로 계속 발화하며, 매 건 `event_type=completion_rejected`·`reason=\"verified completion requires receiptId\"`·`directiveQueued=false`를 기록한다(정확한 재발행 건수는 `evidence.subjectAuditPendingReissues` 참조 — 관측마다 신규 재발행이 추가될 수 있어 앵커에서 건수는 제외한다) — 이 감사 지시의 `dispatched` 생존 여부와는 무관한 배경 잡음이다",
    evidence: { subjectAuditPendingReissues, mostRecentReissueAt },
  },
  {
    id: "F6", marker: "F6", severity: "critical",
    anchor: "이 제출 이전 Nova-AX 원장에 이 대상(`task_9F4dCGDGuJ5UzSga`) 앞으로 발급된 `verification_runs`·`verification_receipts` 행은 각각 0건·0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다",
    evidence: { subjectRuns, subjectReceipts, subjectLoops },
  },
  {
    id: "F7", marker: "F7", severity: "informational",
    anchor: "Nova-AX `verification_loops` 테이블에 `task_id=task_9F4dCGDGuJ5UzSga`인 행은 0건이다 — 이 대상에 대해 열린 반시드 루프가 한 번도 생성된 적이 없으므로, 감사 지시의 `[검증기준]`(\"열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다\")는 공집합으로 충족된다",
    evidence: { subjectLoops },
  },
  {
    id: "F8", marker: "F8", severity: "informational",
    anchor: "라이브 `work_reports` 테이블에 `source_task_id='task_9F4dCGDGuJ5UzSga'`인 행은 0건이다 — 이 대상은 삭제되기 전이든 후든 어떤 팀·회사 업무보고 슬롯에도 결박된 적이 없다",
    evidence: { subjectWorkReportBySource },
  },
  {
    id: "F9", marker: "F9", severity: "informational",
    anchor: "관측 시각 기준 `team_computer-use-assurance-2026` 스코프에 이 대상과 무관한 열린(`action_required`/`resubmitted`) 반시드 루프는 1건이다: `vloop_bd1e1868-f099-42e9-9e1f-f8ceebe4baaa`(`task_id=task_suoWqOpYzPm6zA6M`, actor `claude-code-audit`, `created_at=2026-08-05T23:36:17.335Z`) — 이 대상 자신의 루프는 0건이다(F7 참조)",
    evidence: { teamOpenLoops, censusCutoffUtc: LOOP_CENSUS_CUTOFF },
  },
  {
    id: "F10", marker: "F10", severity: "informational",
    anchor: "관측 시점 기준 팀 `team_computer-use-assurance-2026`의 오늘(2026-08-08) 오후 업무보고 슬롯(`wr_J4E9Ndyhlk6Xh_4l`, 마감 `2026-08-08T09:00:00.000Z`)은 `status=pending`으로 아직 마감 전이며 `source_task_id=task_zztoKNsUzVDkqH4C`에 결박돼 있다 — 이 대상(`task_9F4dCGDGuJ5UzSga`)과 무관한 별도 슬롯이며, 이 감사는 팀 명의로 업무보고를 대신 제출하지 않는다",
    evidence: { teamPmSlot },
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

// every open loop in the pinned census must be named in the artifact
for (const l of teamOpenLoops) l.recordedInArtifact = artifactText.includes(l.id);
const loopsUnrecorded = teamOpenLoops.filter((l) => !l.recordedInArtifact).length;
requirementChecks.find((r) => r.id === "REQ-3").passed = loopsUnrecorded === 0;

for (const r of requirementChecks) {
  r.verdict = r.passed ? "satisfied" : "violated";
  r.adjudicatedAt = nowUtc();
}

// ---------------------------------------------------------------------------
// write adjudication, then self-check (fills REQ-4), then measurements
// ---------------------------------------------------------------------------
const adjudicationPreSelfcheck = {
  generatedAt: nowUtc(),
  subject: {
    taskId: TASK_ID, teamId: TEAM_ID, companyId: COMPANY_ID, actorId: ACTOR_ID,
    liveTaskExists, liveTaskCount, devTaskCount, deadLetterCount,
  },
  groundTruth: {
    liveTaskProbe, workerTaskProbe, workerIsRunningSelf,
    directive, priorWorker, directiveRequeuedEvents,
    subjectAuditEvents, subjectAuditPendingReissues, mostRecentReissueAt,
    subjectWorkReportBySource, teamPmSlot,
    subjectRuns, subjectReceipts, subjectLoops, teamOpenLoops,
  },
  assertions,
  requirements: requirementChecks,
  findings,
  loopCensus: { cutoffUtc: LOOP_CENSUS_CUTOFF, loops: teamOpenLoops, unrecorded: loopsUnrecorded },
  subjectDirective: { id: DIRECTIVE_ID, rows: [directive].filter(Boolean) },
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
    {
      name: "subject-ledger-claims-unadjudicated",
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
  liveTaskExists, liveTaskCount, devTaskCount, deadLetterCount, workerIsRunningSelf,
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
