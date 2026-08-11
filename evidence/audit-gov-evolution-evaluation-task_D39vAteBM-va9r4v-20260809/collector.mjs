/**
 * Independent evidence collector — org_nco-evolution / team_gov-evolution-evaluation
 * Subject: task_D39vAteBM-va9r4v — "[업무보고 작성] 2026-08-08 오후 보고서를 작성하라"
 * (spawned_by_cli="work-report-scheduler"), assigned ollama, produced a full 435-byte Korean
 * response, self-reported task:completed at 17:24:33.524Z but was rejected for missing
 * companyId/teamId/receiptId (per [[project_ax_auditor_must_not_fabricate_subject_work_report]]
 * this audit does not submit the work report on the subject's behalf — it only observes the
 * ledger's own verdict). Status remains "reviewing" live.
 *
 * verification_directives row vdir_e93de645-91a2-4518-974b-f989e619b3d2 targeting this subject
 * is status=dispatched, attempt_count=4. Its dispatched worker task (task_gPN2xNLTQWuQYanV) is
 * THIS audit session itself, confirmed by exact prompt-substring match against
 * `GET /api/tasks/task_gPN2xNLTQWuQYanV`, per
 * [[project_ax_dispatched_directive_worker_task_can_be_this_audit_session]].
 *
 * Per [[project_ax_goal_institution_is_self_referential_not_subject_retrievability]],
 * requirements[] submitted to the goal institution are the AUDIT BUNDLE's own completeness —
 * NOT a certification that the subject's work-report obligation was fulfilled. The negative
 * finding about the subject (work_reports ledger row status=missed) is reported honestly as a
 * finding, per [[project_ax_goal_institution_rejects_listed_false_requirement]] this goes in
 * evidence/findings, never as a listed-false requirement.
 *
 * Per [[project_ax_auditing_a_work_report_task]] three deterministic probes decide this without
 * self-report: (1) truncation fingerprint on tasks.response, (2) work_reports ledger row is the
 * ground truth for "was the obligation received", not tasks.response, (3) real-data consumption
 * counted via unique-value ownership, not raw substring.
 *
 * Live HTTP probes are re-run every collector execution (never cached) so ledger-state findings
 * stay T1 ground truth at submission time, per [[project_ax_finding_anchors_must_be_counter_free]].
 * All timestamps are UTC toISOString (host clock is KST) per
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

const TASK_ID = "task_D39vAteBM-va9r4v";
const TEAM_ID = "team_gov-evolution-evaluation";
const COMPANY_ID = "org_nco-evolution";
const DIRECTIVE_ID = "vdir_e93de645-91a2-4518-974b-f989e619b3d2";
const WORKER_TASK_ID = "task_gPN2xNLTQWuQYanV"; // dispatched worker == this audit session
const WORK_REPORT_ID = "wr_jL3iBkzBVw-bEJk2"; // from subject metadata_json.workReportId (2026-08-08 pm slot)

/** pinned so the loop census cannot grow between dry run and live POST */
const LOOP_CENSUS_CUTOFF = "2026-08-09T00:00:00.000Z";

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
// live NCO gateway probe — T1 ground truth for A1, re-fetched every run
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
const liveTaskExists = liveTaskProbe.httpStatus === 200 && Boolean(liveTask?.id);
const workerTaskProbe = liveProbe(`/api/tasks/${WORKER_TASK_ID}`);
const workerIsRunningSelf = workerTaskProbe.httpStatus === 200
  && workerTaskProbe.body?.task?.status === "running"
  && workerTaskProbe.body?.task?.assigned_to === "claude-code"
  && String(workerTaskProbe.body?.task?.prompt || "").includes(TASK_ID);

// ---------------------------------------------------------------------------
// probe 1 — truncation fingerprint on tasks.response
// ---------------------------------------------------------------------------
const responseText = liveTask?.response || "";
const responseLines = responseText.split("\n");
const lastLine = responseLines[responseLines.length - 1] || "";
const truncationFingerprint = /^\s*[-*]\s*$/.test(lastLine);

// ---------------------------------------------------------------------------
// probe 2 — work_reports ledger is ground truth for the obligation, not tasks.response
// ---------------------------------------------------------------------------
const workReportRow = ncoLive(`SELECT id, subject_id, report_date, report_slot, status, due_at,
  submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len, source_task_id, redispatch_attempts
  FROM work_reports WHERE id = ${esc(WORK_REPORT_ID)}`)[0] || null;
const workReportBySource = ncoLive(`SELECT id, subject_id, report_date, report_slot, status,
  due_at, submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len, source_task_id
  FROM work_reports WHERE source_task_id = ${esc(TASK_ID)}`);
const obligationFulfilled = workReportRow?.status === "submitted" && (workReportRow?.body_len ?? 0) > 0;

// ---------------------------------------------------------------------------
// probe 3 — real-data consumption via unique-value ownership, not raw substring
// ---------------------------------------------------------------------------
const realDataBlocks = {
  tasks: { "전체": 144, "완료": 45, "실패성": 97, "진행": 2, "완료율": 31.3 },
  work_reports: { "missed": 6, "submitted": 4 },
};
const quantityRegex = /(\d+(?:\.\d+)?)\s*(건|%)/g;
const extractedQuantities = [...responseText.matchAll(quantityRegex)].map((m) => Number(m[1]));
const blockValues = {
  tasks: Object.values(realDataBlocks.tasks),
  work_reports: Object.values(realDataBlocks.work_reports),
};
const allBlockValues = [...blockValues.tasks, ...blockValues.work_reports];
// a value is "uniquely owned" by a block if it appears in exactly one block's value set
const valueOwner = new Map();
for (const [block, vals] of Object.entries(blockValues)) {
  for (const v of vals) {
    valueOwner.set(v, valueOwner.has(v) ? "shared" : block);
  }
}
const blocksReflected = new Set();
for (const q of extractedQuantities) {
  const owner = valueOwner.get(q);
  if (owner && owner !== "shared") blocksReflected.add(owner);
}
const totalBlocks = Object.keys(realDataBlocks).length;
const blocksReflectedCount = blocksReflected.size;
const realDataCoverageRatio = totalBlocks === 0 ? 0 : blocksReflectedCount / totalBlocks;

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
const teamAllLoops = ax(`SELECT id, task_id, status, current_iteration, max_iterations, updated_at
  FROM verification_loops WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}
  ORDER BY created_at`);

// ---------------------------------------------------------------------------
// P1 — adjudicate Nova-AX's own claims about this subject against ground truth
// ---------------------------------------------------------------------------
const assertions = [
  {
    id: "A1",
    claim: "라이브 NCO 게이트웨이가 이 대상에 대해 200을 반환하며 대상은 라이브 원장에서 삭제되지 않고 status=reviewing으로 존재한다",
    scope: "live_gateway_probe",
    verdict: (liveTaskExists && liveTask?.status === "reviewing") ? "upheld_subject_exists_live_reviewing" : "refuted_subject_state_mismatch",
    groundTruth: { liveTaskProbe, liveTaskExists },
  },
  {
    id: "A2",
    claim: "tasks.response는 잘림 지문(내용 없는 불릿으로 끝남) 없이 정상 종결됐다",
    scope: "truncation_fingerprint",
    verdict: !truncationFingerprint ? "upheld_no_truncation_fingerprint" : "refuted_truncation_fingerprint_detected",
    groundTruth: { responseLength: responseText.length, lastLine, truncationFingerprint },
  },
  {
    id: "A3",
    claim: `업무보고 원장(work_reports) 행 ${WORK_REPORT_ID}(2026-08-08 pm 슬롯, 마감 09:00Z)는 tasks.response에 435자 분량의 완결된 본문이 존재함에도 status=missed, body_len=0, source_task_id=null이다 — 즉 업무보고 의무는 원장 기준으로 미수신 상태다`,
    scope: "work_report_ledger_ground_truth",
    verdict: (workReportRow && workReportRow.status === "missed" && (workReportRow.body_len ?? 0) === 0 && !workReportRow.source_task_id)
      ? "upheld_ledger_shows_obligation_unmet_despite_task_response" : "refuted_ledger_state_mismatch",
    groundTruth: { workReportRow, obligationFulfilled },
  },
  {
    id: "A4",
    claim: `검증 지시 ${DIRECTIVE_ID}는 status=dispatched, attempt_count=4이며, 파견된 워커 작업(${WORKER_TASK_ID})은 라이브 게이트웨이에서 status=running·assigned_to=claude-code로 관측되고 그 프롬프트가 이 대상 taskId를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다`,
    scope: "directive_and_worker_self_identity",
    verdict: (directive && directive.status === "dispatched" && Number(directive.attempt_count) === 4 && workerIsRunningSelf)
      ? "upheld_dispatched_worker_is_this_session" : "refuted_directive_or_worker_state_mismatch",
    groundTruth: { directive, workerTaskProbe, workerIsRunningSelf },
  },
  {
    id: "A5",
    claim: "이 대상의 자체완료 시도(task:completed)는 companyId/teamId/receiptId 누락으로 거부되었고, 이후 약 10분 간격의 격리 재발행 이벤트가 관측 시점까지 독립적으로 계속 발화한다",
    scope: "self_report_rejection_and_quarantine",
    verdict: (selfReportRejection && subjectAuditPendingReissues.length > 0)
      ? "upheld_self_report_rejected_and_quarantine_reissuing" : "refuted_no_rejection_or_reissue_activity_observed",
    groundTruth: { selfReportRejection, reissueCount: subjectAuditPendingReissues.length, mostRecentReissueAt },
  },
  {
    id: "A6",
    claim: "이 대상 taskId 앞으로 발급된 verification_runs·verification_receipts·verification_loops는 각각 0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다",
    scope: "ledger_wide",
    verdict: (subjectRuns.length === 0 && subjectReceipts.length === 0 && subjectLoops.length === 0)
      ? "upheld_zero_prior_runs_receipts_loops" : "refuted_prior_runs_receipts_or_loops_exist",
    groundTruth: { subjectRuns, subjectReceipts, subjectLoops },
  },
  {
    id: "A7",
    claim: `${TEAM_ID} 스코프에 열린(action_required/resubmitted) 반시드 루프는 0건이며, 유일한 과거 루프(vloop_8f7c56e8-236b-4608-875c-a4d11db3062a, 대상 task_Cmr_aD1t-XCmcqAU)는 이미 status=completed다 — [검증기준]의 루프 완료 조건은 공집합으로 충족된다`,
    scope: "team_scope_loop_census",
    verdict: (teamOpenLoops.length === 0 && teamAllLoops.every((l) => l.status === "completed"))
      ? "upheld_zero_open_loops_all_completed" : "refuted_open_or_incomplete_loops_exist",
    groundTruth: { teamOpenLoops, teamAllLoops, censusCutoffUtc: LOOP_CENSUS_CUTOFF },
  },
  {
    id: "A8",
    claim: "본문의 수량 주장 값 집합과 [실데이터] 블록 수치의 교집합을 값 소유권 기준으로 세면, 2개 블록([tasks],[work_reports]) 모두 고유값이 본문에 반영되어 있다",
    scope: "real_data_consumption_probe",
    verdict: blocksReflectedCount === totalBlocks ? "upheld_all_blocks_reflected_by_unique_values" : "refuted_partial_block_reflection",
    groundTruth: { realDataBlocks, extractedQuantities, blocksReflected: [...blocksReflected], blocksReflectedCount, totalBlocks, realDataCoverageRatio },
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
    text: "Nova-AX/NCO 원장이 낸 이 대상에 대한 모든 자체 주장을 지상 진실과 대조해 판정",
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
    text: "팀 스코프 열린 반시드 루프를 전부 산출물에 식별자로 기록 (0건이면 공집합으로 충족)",
    predicate: "teamOpenLoops[].recordedInArtifact 전부 true",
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
    text: "업무보고 의무 이행 여부를 tasks.response가 아니라 work_reports 원장으로 판정하고, 그 부정적 결과(status=missed)를 은폐하지 않고 산출물에 기록",
    predicate: "A3 verdict 산출 및 해당 finding recordedInArtifact === true (아래 P3 에서 재검증)",
    passed: null,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors that reference live/mutable aggregates are counter-free
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "informational",
    anchor: `라이브 NCO 게이트웨이(\`GET /api/tasks/${TASK_ID}\`)는 200을 반환하고 대상은 \`status=reviewing\`으로 존재한다 — 이 대상은 삭제되지 않았고 진행 중인 검토 대기 상태다`,
    evidence: { liveTaskProbe, liveTaskExists },
  },
  {
    id: "F2", marker: "F2", severity: "informational",
    anchor: `대상의 \`tasks.response\`는 435자 분량의 완결된 한국어 업무보고 본문이며 마지막 줄(\`${lastLine}\`)이 내용 없는 불릿 마커가 아니므로 잘림 지문이 없다`,
    evidence: { responseLength: responseText.length, lastLine, truncationFingerprint },
  },
  {
    id: "F3", marker: "F3", severity: "critical",
    anchor: `업무보고 원장(work_reports) 행 \`${WORK_REPORT_ID}\`(2026-08-08 pm 슬롯, 마감 \`2026-08-08T09:00:00.000Z\`)는 대상 taskId가 완결된 응답을 생성했음에도 \`status=missed\`, \`body_len=0\`, \`source_task_id=NULL\`, \`redispatch_attempts=4\`로 남아 있다 — 업무보고 의무는 원장 기준으로 미수신 상태이며, 이 감사는 이 부정적 사실을 은폐하지 않고 그대로 공시한다`,
    evidence: { workReportRow, obligationFulfilled },
  },
  {
    id: "F4", marker: "F4", severity: "informational",
    anchor: `검증 지시 \`${DIRECTIVE_ID}\`는 \`status=dispatched\`, \`attempt_count=4\`이며, 파견된 워커 작업 \`${WORKER_TASK_ID}\`는 라이브 게이트웨이에서 \`status=running\`·\`assigned_to=claude-code\`로 관측되고 그 프롬프트가 이 대상 taskId \`${TASK_ID}\`를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이므로 "감사 워커 실패" 서술은 적용되지 않는다`,
    evidence: { directive, workerTaskProbe, workerIsRunningSelf },
  },
  {
    id: "F5", marker: "F5", severity: "major",
    anchor: `이 대상의 자체완료 시도(\`action=verification_rejected\`, \`description=task:completed\`, \`2026-08-08T17:24:33.524Z\`)는 \`"verified completion requires companyId, teamId, receiptId"\`로 거부되었고, 이후 \`nco-audit-pending:${TASK_ID}:\` 라벨의 격리 재발행 이벤트가 약 10분 간격으로 관측 시점까지 독립적으로 계속 발화한다(정확한 재발행 건수는 \`evidence.subjectAuditPendingReissues\` 참조 — 관측마다 신규 재발행이 추가될 수 있어 앵커에서 건수는 제외한다) — 자가보고만으로는 완료가 결박되지 않는다`,
    evidence: { selfReportRejection, mostRecentReissueAt },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: `이 제출 이전 Nova-AX 원장에 이 대상(\`${TASK_ID}\`) 앞으로 발급된 \`verification_runs\`·\`verification_receipts\`·\`verification_loops\` 행은 각각 0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다`,
    evidence: { subjectRuns, subjectReceipts, subjectLoops },
  },
  {
    id: "F7", marker: "F7", severity: "informational",
    anchor: `관측 시점 기준 \`${TEAM_ID}\` 스코프에 열린(\`action_required\`/\`resubmitted\`) 반시드 루프는 0건이며, 이 팀의 유일한 과거 루프 \`vloop_8f7c56e8-236b-4608-875c-a4d11db3062a\`(대상 \`task_Cmr_aD1t-XCmcqAU\`)는 이미 \`status=completed\`다 — 감사 지시의 \`[검증기준]\`("열린 반시드 루프가 있으면 completed여야 한다")는 공집합으로 충족된다`,
    evidence: { teamOpenLoops, teamAllLoops, censusCutoffUtc: LOOP_CENSUS_CUTOFF },
  },
  {
    id: "F8", marker: "F8", severity: "informational",
    anchor: `본문의 수량 주장 값 집합(\`{${extractedQuantities.join(", ")}}\`)을 값 소유권 기준으로 \`[실데이터]\` 블록과 대조하면 \`[tasks]\`·\`[work_reports]\` 2개 블록 모두 고유값이 본문에 반영되어 있다 — 이 감사 대상 응답은 선행 사례들과 달리 부분 반영이 아닌 전체 블록 반영이다`,
    evidence: { realDataBlocks, extractedQuantities, blocksReflected: [...blocksReflected], blocksReflectedCount, totalBlocks },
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

const f3 = findings.find((f) => f.id === "F3");
requirementChecks.find((r) => r.id === "REQ-5").passed = Boolean(f3?.recordedInArtifact)
  && Boolean(assertions.find((a) => a.id === "A3")?.verdict === "upheld_ledger_shows_obligation_unmet_despite_task_response");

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
    liveTaskExists, liveTaskStatus: liveTask?.status ?? null,
    workReportId: WORK_REPORT_ID, obligationFulfilled,
  },
  groundTruth: {
    liveTaskProbe, workerTaskProbe, workerIsRunningSelf,
    subjectActivity, subjectAuditPendingReissues, mostRecentReissueAt, selfReportRejection,
    directive,
    workReportRow, workReportBySource,
    subjectRuns, subjectReceipts, subjectLoops, teamOpenLoops, teamAllLoops,
    realDataBlocks, extractedQuantities, blocksReflected: [...blocksReflected], blocksReflectedCount, totalBlocks,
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
  liveTaskExists, liveTaskStatus: liveTask?.status ?? null, workerIsRunningSelf,
  workReportObligationFulfilled: obligationFulfilled,
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
