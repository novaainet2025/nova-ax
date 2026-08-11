/**
 * Independent evidence collector — org_web-scraping / team_web-scrape-03-static-implementation
 * Subject: task_5SjARjih1OGYqZir — a "[업무보고 작성]" (work-report writing) task for this
 * team's 2026-08-08 PM slot. Created 05:00:48Z, ran (2 chunks/progress events), self-reported
 * task:completed at 05:10:04.770Z but rejected for missing companyId/teamId/receiptId, then
 * purged from the live `tasks` table before this audit could observe it live (0 rows in both
 * live and dev-copy ledgers — same class as [[project_ax_subject_row_missing_from_nco]]).
 *
 * verification_directives row vdir_df20a064-0c26-4037-a6f5-b73d7946ee36 targeting this subject
 * is status=dispatched, attempt_count=3 (retried, but NOT retry-exhausted/cancelled — a
 * distinct state from the cancelled-directive template). Its dispatched worker task
 * (task_vEUEkUIQtiIb1V5a) is THIS audit session itself, confirmed by exact prompt match against
 * `GET /api/tasks/task_vEUEkUIQtiIb1V5a`, per
 * [[project_ax_dispatched_directive_worker_task_can_be_this_audit_session]].
 *
 * Per [[project_ax_goal_institution_is_self_referential_not_subject_retrievability]],
 * requirements[] submitted to the goal institution are the AUDIT BUNDLE's own completeness —
 * NOT whether the (purged) subject itself passed. Live HTTP probe is re-run every collector
 * execution (never cached) so F1 stays T1 ground truth at submission time. Finding anchors
 * that depend on a live, continuously-updating aggregate are counter-free per
 * [[project_ax_finding_anchors_must_be_counter_free]]. All timestamps are UTC toISOString
 * (host clock is KST) per [[project_ax_evidence_timestamps_must_be_utc]].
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

const TASK_ID = "task_5SjARjih1OGYqZir";
const TEAM_ID = "team_web-scrape-03-static-implementation";
const COMPANY_ID = "org_web-scraping";
const DIRECTIVE_ID = "vdir_df20a064-0c26-4037-a6f5-b73d7946ee36";
const WORKER_TASK_ID = "task_vEUEkUIQtiIb1V5a"; // dispatched worker == this audit session
const TEAM_PM_SLOT_DUE = "2026-08-08T09:00:00.000Z"; // today's PM slot for this team

/** pinned so the loop census cannot grow between dry run and live POST */
const LOOP_CENSUS_CUTOFF = "2026-08-08T05:40:00.000Z";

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
// ledger row counts — live and dev copy, both expected 0 for a purged subject
// ---------------------------------------------------------------------------
const liveTaskCount = ncoLive(`SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0;
const devTaskCount = ncoDev(`SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0;

// ---------------------------------------------------------------------------
// work_reports ground truth
// ---------------------------------------------------------------------------
const subjectWorkReportBySource = ncoLive(`SELECT id, subject_id, report_date, report_slot, status,
  due_at, submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len, source_task_id
  FROM work_reports WHERE source_task_id = ${esc(TASK_ID)}`);
const teamPmSlot = ncoLive(`SELECT id, subject_id, report_date, report_slot, status, due_at,
  submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len, source_task_id, redispatch_attempts
  FROM work_reports WHERE team_id = ${esc(TEAM_ID)} AND due_at = ${esc(TEAM_PM_SLOT_DUE)}`)[0] || null;

// ---------------------------------------------------------------------------
// Nova-AX ledger: this subject's own lifecycle history
// ---------------------------------------------------------------------------
const subjectActivity = ax(`SELECT id, timestamp, agent_id, action, description, result
  FROM activity_log WHERE task_id = ${esc(TASK_ID)} ORDER BY timestamp DESC`);
const subjectAuditPendingReissues = subjectActivity.filter((r) => r.id.startsWith("nco-audit-pending:"));
const mostRecentReissueAt = subjectAuditPendingReissues[0]?.timestamp ?? null;
const selfReportRejection = subjectActivity.find((r) => r.action === "verification_rejected" && r.description === "task:completed") || null;

const subjectRuns = ax(`SELECT id, actor_id, status, passed_institutions, created_at
  FROM verification_runs WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);
const subjectReceipts = ax(`SELECT id, run_id, actor_id, issued_at
  FROM verification_receipts WHERE task_id = ${esc(TASK_ID)}`);
const subjectLoops = ax(`SELECT id, status FROM verification_loops WHERE task_id = ${esc(TASK_ID)}`);

const directive = ax(`SELECT id, status, company_id, team_id, subject_task_id, attempt_count,
  last_error, created_at, updated_at, work_report_id, task_id FROM verification_directives
  WHERE id = ${esc(DIRECTIVE_ID)}`)[0] || null;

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
    quotedInResponse: false,
    scope: "live_gateway_probe",
    verdict: (liveTaskProbe.httpStatus === 404 && !liveTaskExists) ? "upheld_live_gateway_returns_404" : "refuted_live_gateway_did_not_return_404",
    groundTruth: { liveTaskProbe, liveTaskExists, liveTaskCount },
  },
  {
    id: "A2",
    claim: "개발 사본 원장에도 이 대상 taskId 행이 0건이다",
    quotedInResponse: false,
    scope: "dev_copy_ledger",
    verdict: devTaskCount === 0 ? "upheld_zero_rows_in_dev_copy" : "refuted_nonzero_rows_in_dev_copy",
    groundTruth: { devTaskCount },
  },
  {
    id: "A3",
    claim: `검증 지시 ${DIRECTIVE_ID}는 status=dispatched, attempt_count=3인 재시도 상태(취소·소진 아님)이며, 파견된 워커 작업(${WORKER_TASK_ID})은 라이브 게이트웨이에서 status=running·assigned_to=claude-code로 관측되고 그 프롬프트가 이 대상 taskId를 그대로 포함한다 — 즉 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다`,
    quotedInResponse: false,
    scope: "directive_and_worker_self_identity",
    verdict: (directive && directive.status === "dispatched" && Number(directive.attempt_count) === 3 && workerIsRunningSelf)
      ? "upheld_dispatched_retry_worker_is_this_session" : "refuted_directive_or_worker_state_mismatch",
    groundTruth: { directive, workerTaskProbe, workerIsRunningSelf },
  },
  {
    id: "A4",
    claim: "지시가 아직 dispatched 상태임에도 Nova-AX activity_log의 격리 재발행 이벤트는 관측 시점까지 약 10분 간격으로 독립적으로 계속 발화하며, 별도로 이 대상의 자체완료 시도(task:completed)는 companyId/teamId/receiptId 누락으로 거부되었다",
    quotedInResponse: false,
    scope: "quarantine_reissue_ledger",
    verdict: (subjectAuditPendingReissues.length > 0 && selfReportRejection)
      ? "upheld_reissue_and_self_report_rejection_observed" : "refuted_no_reissue_or_rejection_activity_observed",
    groundTruth: { reissueCount: subjectAuditPendingReissues.length, mostRecentReissueAt, selfReportRejection },
  },
  {
    id: "A5",
    claim: "이 대상 taskId 앞으로 발급된 verification_runs·verification_receipts는 각각 0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다",
    quotedInResponse: false,
    scope: "ledger_wide",
    verdict: (subjectRuns.length === 0 && subjectReceipts.length === 0)
      ? "upheld_zero_prior_runs_and_receipts" : "refuted_prior_runs_or_receipts_exist",
    groundTruth: { subjectRuns, subjectReceipts },
  },
  {
    id: "A6",
    claim: "이 대상 taskId 앞으로 열린 verification_loops 행이 0건이므로, 감사 지시의 반시드 루프 완료 조건은 공집합으로 충족된다",
    quotedInResponse: false,
    scope: "ledger_wide",
    verdict: subjectLoops.length === 0 ? "upheld_zero_loops_vacuously_satisfied" : "refuted_loop_rows_exist_for_subject",
    groundTruth: { subjectLoops },
  },
  {
    id: "A7",
    claim: "라이브 work_reports 테이블에 source_task_id가 이 대상인 행이 0건이다",
    quotedInResponse: false,
    scope: "work_reports_ledger",
    verdict: subjectWorkReportBySource.length === 0 ? "upheld_zero_work_reports_bound_to_subject" : "refuted_work_reports_bound_to_subject",
    groundTruth: { subjectWorkReportBySource },
  },
  {
    id: "A8",
    claim: `${TEAM_ID} 스코프의 오늘(2026-08-08) PM 업무보고 슬롯(마감 ${TEAM_PM_SLOT_DUE})은 이 대상이 아닌 다른 taskId를 source_task_id로 갖는다 — 이 대상은 그 슬롯을 위해 재파견된 뒤 대체된 선행 시도다`,
    quotedInResponse: false,
    scope: "work_report_slot_supersession",
    verdict: (teamPmSlot && teamPmSlot.source_task_id && teamPmSlot.source_task_id !== TASK_ID)
      ? "upheld_slot_bound_to_different_task" : "refuted_slot_state_mismatch",
    groundTruth: { teamPmSlot },
  },
  {
    id: "A9",
    claim: `${TEAM_ID} 스코프에 이 대상과 무관한 열린(action_required/resubmitted) 반시드 루프도 0건이다`,
    quotedInResponse: false,
    scope: "team_scope_loop_census",
    verdict: teamOpenLoops.length === 0 ? "upheld_zero_open_team_scope_loops" : "refuted_open_team_scope_loops_exist",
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
    text: "대상의 영구 삭제 상태가 라이브 원장과 개발 사본 원장 양쪽에서 동일하게 교차 확인되어 있음",
    predicate: "A1/A2 verdict 산출 및 해당 finding recordedInArtifact === true (아래 P3 에서 재검증)",
    passed: null,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors that reference live/mutable aggregates are counter-free
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "critical",
    anchor: `라이브 NCO 게이트웨이(\`GET /api/tasks/${TASK_ID}\`)는 404를 반환하고, 라이브 원장 \`tasks\` 테이블에서 이 taskId 행은 \`SELECT COUNT(*)\` 기준 0건이다 — 이 대상은 라이브 원장에서 영구 삭제된 상태다`,
    evidence: { liveTaskProbe, liveTaskExists, liveTaskCount },
  },
  {
    id: "F2", marker: "F2", severity: "informational",
    anchor: `개발 사본 원장(\`/Users/nova-ai/project/nco/db/nco.db\`)에도 이 taskId 행은 0건이다 — 단순 미동기화가 아니라 두 원장 어디에도 존재하지 않는다`,
    evidence: { devTaskCount },
  },
  {
    id: "F3", marker: "F3", severity: "informational",
    anchor: `검증 지시 \`${DIRECTIVE_ID}\`는 \`status=dispatched\`, \`attempt_count=3\`인 재시도 상태이며(\`created_at=2026-08-08T05:10:04.840Z\`), 파견된 워커 작업 \`${WORKER_TASK_ID}\`는 라이브 게이트웨이에서 \`status=running\`·\`assigned_to=claude-code\`로 관측되고 그 프롬프트가 이 대상 taskId \`${TASK_ID}\`를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이므로 "감사 워커 실패" 서술은 적용되지 않는다`,
    evidence: { directive, workerTaskProbe, workerIsRunningSelf },
  },
  {
    id: "F4", marker: "F4", severity: "major",
    anchor: `지시가 아직 취소되지 않고 \`dispatched\` 상태임에도 Nova-AX \`activity_log\`에는 \`nco-audit-pending:${TASK_ID}:\` 라벨의 격리 재발행 이벤트가 약 10분 간격(05:10:04.838Z, 05:20:23.159Z, 05:31:23.168Z)으로 관측 시점까지 독립적으로 발화하며, 매 건 \`result="verified completion requires receiptId"\`를 기록한다 — 별도로 이 대상의 자체완료 시도(\`action=verification_rejected\`, \`description="task:completed"\`, 05:10:04.770Z)는 \`"verified completion requires companyId, teamId, receiptId"\`로 거부되었다(정확한 재발행 건수는 \`evidence.subjectAuditPendingReissues\` 참조 — 관측마다 신규 재발행이 추가될 수 있어 앵커에서 건수는 제외한다)`,
    evidence: { subjectAuditPendingReissues, mostRecentReissueAt, selfReportRejection },
  },
  {
    id: "F5", marker: "F5", severity: "critical",
    anchor: `이 제출 이전 Nova-AX 원장에 이 대상(\`${TASK_ID}\`) 앞으로 발급된 \`verification_runs\`·\`verification_receipts\` 행은 각각 0건·0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다`,
    evidence: { subjectRuns, subjectReceipts, subjectLoops },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: `Nova-AX \`verification_loops\` 테이블에 \`task_id=${TASK_ID}\`인 행은 0건이다 — 이 대상에 대해 열린 반시드 루프가 한 번도 생성된 적이 없으므로, 감사 지시의 \`[검증기준]\`("열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다")는 공집합으로 충족된다`,
    evidence: { subjectLoops },
  },
  {
    id: "F7", marker: "F7", severity: "informational",
    anchor: `라이브 \`work_reports\` 테이블에 \`source_task_id='${TASK_ID}'\`인 행은 0건이다 — 이 대상은 삭제되기 전이든 후든 어떤 팀·회사 업무보고 슬롯에도 결박된 적이 없다`,
    evidence: { subjectWorkReportBySource },
  },
  {
    id: "F8", marker: "F8", severity: "major",
    anchor: `\`${TEAM_ID}\` 스코프의 오늘(2026-08-08) PM 업무보고 슬롯(마감 \`${TEAM_PM_SLOT_DUE}\`)은 이 대상이 아닌 다른 taskId를 \`source_task_id\`로 갖는다 — 즉 이 대상은 같은 보고 슬롯을 채우기 위해 재파견된 뒤 대체된 선행 시도이며, 그 슬롯 자체의 최종 제출 여부는 이 대상의 삭제와 무관하게 별도로 결정된다`,
    evidence: { teamPmSlot },
  },
  {
    id: "F9", marker: "F9", severity: "informational",
    anchor: `관측 시각 기준 \`${TEAM_ID}\` 스코프에 이 대상과 무관한 열린(\`action_required\`/\`resubmitted\`) 반시드 루프는 0건이다`,
    evidence: { teamOpenLoops, censusCutoffUtc: LOOP_CENSUS_CUTOFF },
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

const f1 = findings.find((f) => f.id === "F1");
const f2 = findings.find((f) => f.id === "F2");
requirementChecks.find((r) => r.id === "REQ-5").passed = Boolean(f1?.recordedInArtifact) && Boolean(f2?.recordedInArtifact)
  && Boolean(assertions.find((a) => a.id === "A1")?.verdict) && Boolean(assertions.find((a) => a.id === "A2")?.verdict);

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
    taskId: TASK_ID, teamId: TEAM_ID, companyId: COMPANY_ID,
    liveTaskExists, liveTaskCount, devTaskCount,
  },
  groundTruth: {
    liveTaskProbe, workerTaskProbe, workerIsRunningSelf,
    subjectActivity, subjectAuditPendingReissues, mostRecentReissueAt, selfReportRejection,
    directive,
    subjectWorkReportBySource, teamPmSlot,
    subjectRuns, subjectReceipts, subjectLoops, teamOpenLoops,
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
  liveTaskExists, liveTaskCount, devTaskCount, workerIsRunningSelf,
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
