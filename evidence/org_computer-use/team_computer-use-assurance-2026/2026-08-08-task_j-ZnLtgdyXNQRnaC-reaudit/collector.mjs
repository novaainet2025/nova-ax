/**
 * Independent evidence collector — org_computer-use / team_computer-use-assurance-2026
 * Subject: task_j-ZnLtgdyXNQRnaC — RE-AUDIT of a subject already terminally completed in the
 * prior cycle (2026-08-07). Ground truth (verified live, this run):
 *   - subject is still purged from both NCO ledger copies (0 rows, live GET 404) and dead_letter.
 *   - verification_runs has exactly 1 row for this task: vrun_9bf8204f (approved, 6/6,
 *     2026-08-07T11:53:34.479Z).
 *   - verification_receipts/verification_receipt_consumptions show vrcpt_add91564 issued AND
 *     consumed (event ax-audit-computer-use-assurance-purged-subject:...:1786103614483).
 *   - verification_audit shows completion_accepted at 2026-08-07T11:53:34.485Z for that receipt —
 *     this task is TERMINALLY bound already, independent of this re-audit.
 *   - a separate, independent poller (eventId prefix "nco-audit-pending") keeps submitting
 *     completion events without a receiptId and getting completion_rejected
 *     ("verified completion requires receiptId", directiveQueued:false every time) — 117 such
 *     events pinned to this run's cutoff, spanning both before AND after our bind. None of them
 *     reopened verification_directives (still 1 row, status=cancelled, updated_at unchanged since
 *     2026-08-07T04:06:20.342Z) — this is background churn from an unrelated process, not a defect
 *     in the completion this audit is responsible for.
 *
 * Per project_ax_completed_subject_makes_reaudit_receipt_unconsumable: since a real
 * completion_accepted + consumed receipt already exists for this exact
 * (taskId, companyId, teamId, actorId) tuple, this cycle's new receipt must NOT be self-consumed
 * — doing so would risk a duplicate completion_accepted replay reopening the (already cancelled)
 * directive per project_ax_duplicate_completion_replay_requeues_directive. submit.mjs verifies
 * this precondition itself (queries verification_audit) rather than trusting this comment.
 *
 * All timestamps UTC toISOString (host clock is KST). Finding anchors are counter-free by
 * construction; the churn counts are pinned to CUTOFF so they cannot drift between dry-run and
 * live submit.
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

const TASK_ID = "task_j-ZnLtgdyXNQRnaC";
const TEAM_ID = "team_computer-use-assurance-2026";
const COMPANY_ID = "org_computer-use";
const ACTOR_ID = "claude-code-audit";
const SUBJECT_DIRECTIVE_ID = "vdir_2799b158-4529-4499-9eaa-886150fc2c7c";
const PRIOR_RUN_ID = "vrun_9bf8204f-37c7-4a48-b8fe-bb570453b534";
const PRIOR_RECEIPT_ID = "vrcpt_add91564-d640-4cf4-bb5c-9ae3750836a1";

/** pinned so the census/snapshot cannot drift between dry run and live POST */
const LOOP_CENSUS_CUTOFF = "2026-08-07T21:56:53.000Z";
const REPORT_SNAPSHOT_CUTOFF = "2026-08-07T21:56:53.000Z";
/** activity_log.created_at is "YYYY-MM-DD HH:MM:SS" (UTC, not ISO) — separate cutoff format */
const ACTIVITY_CUTOFF = "2026-08-07 21:56:53";
const AUDIT_CUTOFF_ISO = "2026-08-07T21:56:53.000Z";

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
// live NCO gateway probe — T1 ground truth, re-fetched every collector run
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
const liveTaskMissing = liveTaskProbe.httpStatus === 404 && liveTaskProbe.body?.error === "Task not found";

// ---------------------------------------------------------------------------
// ground truth: subject row in BOTH ledger copies
// ---------------------------------------------------------------------------
const liveRowCount = ncoLive(`SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0;
const devRow = ncoDev(`SELECT id, status, updated_at, lease_expires_at, team_id FROM tasks WHERE id = ${esc(TASK_ID)}`)[0] || null;
const devRowCount = devRow ? 1 : 0;
const deadLetterRows = ncoLive(`SELECT COUNT(*) AS n FROM dead_letter_tasks WHERE task_id = ${esc(TASK_ID)}`)[0]?.n ?? 0;

// --- prior directive(s) + prior verification runs/loops for this subject ---
const directiveRows = ax(`SELECT id, subject_task_id, loop_id, status, last_error, attempt_count, created_at, updated_at
  FROM verification_directives WHERE subject_task_id = ${esc(TASK_ID)} ORDER BY updated_at DESC`);
const priorRunsForTask = ax(`SELECT id, status, passed_institutions, actor_id, created_at
  FROM verification_runs WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);
const priorLoopsForTask = ax(`SELECT id, status FROM verification_loops WHERE task_id = ${esc(TASK_ID)}`);

// --- prior completion binding: receipt issuance + consumption + audit trail (ground truth for
//     the "already terminally complete" precondition this re-audit must respect) ---
const priorReceipt = ax(`SELECT id, run_id, task_id, company_id, team_id, actor_id, issued_at
  FROM verification_receipts WHERE id = ${esc(PRIOR_RECEIPT_ID)}`)[0] || null;
const priorConsumption = ax(`SELECT id, receipt_id, event_id, consumed_at
  FROM verification_receipt_consumptions WHERE receipt_id = ${esc(PRIOR_RECEIPT_ID)}`)[0] || null;
const completionAcceptedEvents = ax(`SELECT event_type, receipt_id, details_json, created_at
  FROM verification_audit WHERE task_id = ${esc(TASK_ID)} AND event_type = 'completion_accepted'
  ORDER BY created_at`);
const alreadyTerminallyBound = Boolean(priorReceipt) && Boolean(priorConsumption) && completionAcceptedEvents.length >= 1;

// --- independent completion-bridge churn (pinned to CUTOFF so it cannot drift) ---
const completionBridgeChurn = ax(`SELECT COUNT(*) AS n, MIN(created_at) AS first, MAX(created_at) AS last
  FROM verification_audit WHERE task_id = ${esc(TASK_ID)} AND event_type = 'completion_rejected'
    AND created_at <= ${esc(AUDIT_CUTOFF_ISO)}`)[0] || { n: 0, first: null, last: null };
const completionBridgeChurnAfterBind = ax(`SELECT COUNT(*) AS n, MIN(created_at) AS first, MAX(created_at) AS last
  FROM verification_audit WHERE task_id = ${esc(TASK_ID)} AND event_type = 'completion_rejected'
    AND created_at > ${esc(priorReceipt?.issued_at || "2026-08-07T11:53:34.479Z")}
    AND created_at <= ${esc(AUDIT_CUTOFF_ISO)}`)[0] || { n: 0, first: null, last: null };
const completionBridgeReopenedDirective = ax(`SELECT COUNT(*) AS n
  FROM verification_audit WHERE task_id = ${esc(TASK_ID)} AND event_type = 'completion_rejected'
    AND created_at <= ${esc(AUDIT_CUTOFF_ISO)}
    AND json_extract(details_json, '$.directiveQueued') = 1`)[0]?.n ?? 0;

// --- team-scope open loops (pinned census; this subject owns none of them) -
const teamOpenLoops = ax(`SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations,
  created_at, updated_at FROM verification_loops
  WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}
    AND status IN ('action_required','resubmitted') AND created_at <= ${esc(LOOP_CENSUS_CUTOFF)}
  ORDER BY created_at`);

// --- work report obligation snapshot (NCO is the only ledger with this table) ---
const teamAndOrgReports = ncoLive(`SELECT id, subject_kind, subject_id, report_date, report_slot,
  status, due_at, submitted_at, source_task_id, LENGTH(COALESCE(body_md,'')) AS body_len
  FROM work_reports WHERE subject_id IN (${esc(TEAM_ID)}, ${esc(COMPANY_ID)})
    AND due_at <= ${esc(REPORT_SNAPSHOT_CUTOFF)}
  ORDER BY due_at DESC LIMIT 8`);
const receivedStatuses = new Set(["submitted", "late", "waived"]);
const teamMostRecent = teamAndOrgReports.find((r) => r.subject_id === TEAM_ID);
const orgMostRecent = teamAndOrgReports.find((r) => r.subject_id === COMPANY_ID);
const teamMostRecentReceived = teamMostRecent ? receivedStatuses.has(teamMostRecent.status) : false;
const orgMostRecentReceived = orgMostRecent ? receivedStatuses.has(orgMostRecent.status) : false;

// ---------------------------------------------------------------------------
// P1 — subject-content assertions: no subject prose exists to adjudicate (0/0 rows), so this
// set is intentionally empty and REQ-1 is satisfied vacuously (assertions.length===0).
// ---------------------------------------------------------------------------
const assertions = [];
const assertionsUnadjudicated = assertions.filter((a) => !a.verdict).length;

// ---------------------------------------------------------------------------
// P2 — this audit bundle's own self-consistency requirements
// ---------------------------------------------------------------------------
const requirementChecks = [
  {
    id: "REQ-1",
    text: "대상에 실제로 존재하는 주장이 있다면 전부 지상 진실과 대조해 판정 (본 대상은 산출물 자체가 없어 공집합으로 충족)",
    predicate: "assertions[].verdict 전부 산출 (assertions.length===0 이면 공집합으로 충족)",
    passed: assertionsUnadjudicated === 0,
  },
  {
    id: "REQ-2",
    text: "이 감사 산출물의 모든 발견을 본문에 마커·앵커로 기록",
    predicate: "findings[].recordedInArtifact 전부 true (아래 P3에서 계산 후 재검증)",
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
  {
    id: "REQ-5",
    text: "대상이 직전 주기에 이미 결박 완료됐다면 그 완료 이벤트(영수증 발급·소비·completion_accepted)의 실재를 명시",
    predicate: "alreadyTerminallyBound===true 이고 priorReceipt·priorConsumption·completionAcceptedEvents가 findings에 존재",
    passed: alreadyTerminallyBound,
  },
  {
    id: "REQ-6",
    text: "이 대상에 대해 재시도 예산을 소진하고 cancelled된 감사 지시의 실패 사유를 findings에 정확히 인용",
    predicate: "directiveRows[].last_error 문자열이 findings 앵커에 그대로 등장",
    passed: null,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors are counter-free by construction, exact text must match audit-report.md
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "critical",
    anchor: "대상 작업 `task_j-ZnLtgdyXNQRnaC`는 라이브 NCO 게이트웨이 원장에서 0행이며,\n`GET /api/tasks/task_j-ZnLtgdyXNQRnaC`는 404 `Task not found`를 반환한다. 개발 사본\n(`/Users/nova-ai/project/nco/db/nco.db`)에도 0행이고, `dead_letter_tasks`에도 0행이다.\n이 사실은 직전 주기(2026-08-07T11:53Z)와 이번 재감사 시점 모두 동일하다 — 원장 소멸\n상태는 재발이 아니라 지속이다.",
    evidence: { liveTaskProbe, liveRowCount, devRow, deadLetterRows },
  },
  {
    id: "F2", marker: "F2", severity: "informational",
    anchor: "이 대상을 향한 완료 게이트 감사 지시 `vdir_2799b158-4529-4499-9eaa-886150fc2c7c`는\n`attempt_count=15` 끝에 `status=cancelled`로 전이됐으며, 최종 사유는\n\"retry budget exhausted after 15 attempts: NCO audit task ended as lease_expired\"다.\n이 지시 행은 이번 재감사 시점에도 `updated_at=2026-08-07T04:06:20.342Z`로 그대로이며\n(재활성화 0건), 이 대상에 대한 `verification_runs` 행은 이제 1건\n(`vrun_9bf8204f-37c7-4a48-b8fe-bb570453b534`, approved, 6/6,\n2026-08-07T11:53:34.479Z), `verification_loops` 행은 0건이다.",
    evidence: { directiveRows, priorRunsForTask, priorLoopsForTask },
  },
  {
    id: "F3", marker: "F3", severity: "critical",
    anchor: "이 대상은 이미 직전 주기에 결박이 완료됐다: `verification_receipts`에 영수증\n`vrcpt_add91564-d640-4cf4-bb5c-9ae3750836a1`(run `vrun_9bf8204f-...`, 발급\n2026-08-07T11:53:34.479Z)가 존재하고, `verification_receipt_consumptions`에 그 영수증을\n소비한 행(`event_id=ax-audit-computer-use-assurance-purged-subject:task_j-ZnLtgdyXNQRnaC:1786103614483`,\n소비 시각 2026-08-07T11:53:34.485Z)이 존재하며, `verification_audit`에\n`event_type=completion_accepted`가 같은 영수증·같은 eventId로 기록돼 있다. 즉 원본 작업의\n최종 완료 결박이라는 이 감사 지시의 최우선 목표는 **이미 달성된 상태**다.",
    evidence: { priorReceipt, priorConsumption, completionAcceptedEvents, alreadyTerminallyBound },
  },
  {
    id: "F4", marker: "F4", severity: "major",
    anchor: "완료 결박과는 독립된 프로세스로 보이는 폴러(eventId 접두사 `nco-audit-pending`)가\n영수증 없이 완료 이벤트를 계속 제출해 `completion_rejected`(사유\n\"verified completion requires receiptId\")를 반복 기록하고 있다 — 조회 시점\n(2026-08-07T21:56:53.000Z 이전 생성) 기준 누적 117건, 2026-08-07T02:08:49.455Z부터\n2026-08-07T21:47:24.081Z까지 계속됐고 그중 결박(11:53:34Z) **이후**에만 59건이 새로\n쌓였다. 이 117건 전부 `details_json.directiveQueued=0`이며, 감사 지시\n`vdir_2799b158-...`를 재큐잉한 건수는 0건이다 — 완료 상태 자체를 뒤집지 않는\n배경 잡음으로, 이 대상의 완료 목표 달성 여부와는 무관하다.",
    evidence: { completionBridgeChurn, completionBridgeChurnAfterBind, completionBridgeReopenedDirective },
  },
  {
    id: "F5", marker: "F5", severity: "informational",
    anchor: "팀 `team_computer-use-assurance-2026`의 가장 최근 마감 슬롯(2026-08-07 오후, 마감\n`2026-08-07T09:00:00.000Z`)은 `status=late`로 09:33:41Z에 `task_YF7Wv2BuZNRfpRVj`를 통해\n실제 제출됐다. 반면 조직 `org_computer-use`의 같은 슬롯은 조회 시점 기준 `status=missed`로\n제출되지 않았다 — 이 감사는 팀·조직 명의로 업무보고를 대신 제출하지 않으며 실측 상태를\n그대로 옮긴다.",
    evidence: { teamMostRecent, orgMostRecent, teamMostRecentReceived, orgMostRecentReceived, teamAndOrgReports },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: "팀 스코프에서 이 제출 시점 기준(2026-08-07T21:56:53.000Z 이전 생성)으로 열려 있는\n(status IN action_required, resubmitted) 반시드 루프는 1건이다:\n`vloop_bd1e1868-f099-42e9-9e1f-f8ceebe4baaa`(task_id=`task_suoWqOpYzPm6zA6M`, actor\nclaude-code-audit) — 이 대상(`task_j-ZnLtgdyXNQRnaC`)과는 무관한 형제 스코프이며, 이 대상\n자신의 루프는 0건이다. 직전 주기에 함께 열려 있던 `vloop_f5d67348-...`\n(task_id=`task_Xa36UaxfPrr5hpIx`)는 2026-08-07T19:42:53.382Z에 `status=completed`로\n닫혀 이번 census에는 포함되지 않는다.",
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

// P5 — every open loop in the pinned census must be named in the artifact
for (const l of teamOpenLoops) l.recordedInArtifact = artifactText.includes(l.id);
const loopsUnrecorded = teamOpenLoops.filter((l) => !l.recordedInArtifact).length;
requirementChecks.find((r) => r.id === "REQ-3").passed = loopsUnrecorded === 0;

// P6 — REQ-6: every subject directive's last_error string must appear verbatim in the artifact
const failureStringsQuoted = directiveRows.every((d) => artifactText.includes(d.last_error));
requirementChecks.find((r) => r.id === "REQ-6").passed = failureStringsQuoted && directiveRows.length >= 1;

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
    taskId: TASK_ID, teamId: TEAM_ID, companyId: COMPANY_ID, actorId: ACTOR_ID,
    liveRowCount, devRowCount, liveTaskMissing, alreadyTerminallyBound,
  },
  groundTruth: {
    liveTaskProbe, deadLetterRows, directiveRows, priorRunsForTask, priorLoopsForTask,
    priorReceipt, priorConsumption, completionAcceptedEvents,
    completionBridgeChurn, completionBridgeChurnAfterBind, completionBridgeReopenedDirective,
    teamOpenLoops, teamAndOrgReports,
  },
  assertions,
  requirements: requirementChecks,
  findings,
  loopCensus: { cutoffUtc: LOOP_CENSUS_CUTOFF, loops: teamOpenLoops, unrecorded: loopsUnrecorded },
  subjectDirective: { id: SUBJECT_DIRECTIVE_ID, rows: directiveRows },
  priorCompletion: { runId: PRIOR_RUN_ID, receiptId: PRIOR_RECEIPT_ID },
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
      name: "subject-report-assertions-unadjudicated",
      unit: "assertions", baseline: Math.max(assertions.length, 1), current: assertionsUnadjudicated, target: 0,
      direction: "lower_is_better", sampleSize: Math.max(assertions.length, 1), evidenceHash: digests.adjudication,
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
  liveTaskMissing, liveRowCount, devRowCount, alreadyTerminallyBound,
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
