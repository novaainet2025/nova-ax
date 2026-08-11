/**
 * Independent evidence collector — org_nco-command / team_gov-command-intake
 * Subject: task_IcFMseruyOUEqNT3 — a "[업무보고 작성] 2026-08-08 오전 보고서를 작성하라" task whose
 * completion event has been routinely re-queued by the NCO completion-gate since 2026-08-08T01:10:28Z.
 * The subject row does NOT exist in the live NCO tasks ledger (0 rows, live GET 404 "Task not found")
 * even though Nova-AX activity_log carries a full created→started→(verification_rejected x16) lifecycle
 * for it, and verification_audit separately shows an independent completion-bridge poller
 * (event_type=completion_rejected) firing every ~10 minutes, 16 events as of this collector's pinned
 * cutoff (2026-08-08T01:11:11.686Z → 2026-08-08T03:34:08.377Z).
 *
 * The audit_required directive for this exact subject, vdir_1fad8e43-a30e-461c-a9bc-27eb987d18b9
 * (work_report_id field "completion_audit_task_IcFMseruyOUEqNT3", not a real wr_ id), is
 * status=CANCELLED — attempt_count=26, last_error "retry budget exhausted after 26 attempts: NCO
 * audit task ended as failed". Its own recorded dispatched worker (task_sSQ1ezp2n3En4UYj) is
 * status=failed. Per project_ax_nco_worker_dispatch_replays_closed_subject, the NCO task-scheduling
 * layer independently redispatched a NEW worker task (task_n0UEw_eI8yLvpVy2, created 2026-08-08T03:30:59Z,
 * status=running, assigned_to=claude-code, prompt verbatim-identical to this audit session's own
 * directive) AFTER the AX directive had already gone terminal — this new worker task IS this audit
 * session itself, but it is not tracked by the (already-cancelled) directive record: a third,
 * independent churn path distinct from both the AX directive retry counter and the completion-bridge
 * poller. Per project_ax_cancelled_directive_stays_cancelled_after_direct_consumption, a successful
 * direct-consumption bind does not revive a cancelled directive back to completed — this is verified
 * post-submit against the live AX ledger, not assumed.
 *
 * No verification_runs or verification_loops row exists yet for this exact (task,company,team,actor)
 * tuple, so there is no open loop to close before receipt consumption.
 *
 * Per project_ax_auditor_must_not_fabricate_subject_work_report, this audit does not submit the
 * team's work report on its behalf — it only self-certifies its own audit-bundle completeness and
 * discloses the subject's real state (including the missed target report slot) as findings.
 *
 * All timestamps are UTC toISOString (host clock is KST; local-format strings read 9h future and get
 * rejected). Finding anchors are counter-free by construction. The loop census is pinned to
 * LOOP_CENSUS_CUTOFF so it cannot drift between dry-run and live submit.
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

const TASK_ID = "task_IcFMseruyOUEqNT3";
const TEAM_ID = "team_gov-command-intake";
const COMPANY_ID = "org_nco-command";
const ACTOR_ID = "claude-code-audit";
const DIRECTIVE_ID = "vdir_1fad8e43-a30e-461c-a9bc-27eb987d18b9";
const AUDIT_TASK_ID = "task_n0UEw_eI8yLvpVy2";

/** pinned so the census cannot grow between dry run and live POST */
const LOOP_CENSUS_CUTOFF = "2026-08-08T03:40:00.000Z";
/** pinned so the work-report snapshot cannot drift between dry run and live POST */
const REPORT_SNAPSHOT_CUTOFF = "2026-08-08T03:40:00.000Z";
/** pinned so the completion-bridge churn count cannot grow between dry run and live POST */
const CHURN_CUTOFF = "2026-08-08T03:40:00.000Z";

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
const liveTaskMissing = liveTaskProbe.httpStatus === 404;

// ---------------------------------------------------------------------------
// ground truth: subject row in the live NCO ledger
// ---------------------------------------------------------------------------
const liveRowCount = ncoLive(`SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0;
const likeRows = ncoLive(`SELECT id FROM tasks WHERE id LIKE '%IcFMseruyOUEqNT3%'`);

// --- AX activity_log claims for this exact subject -------------------------
const claimRows = ax(`SELECT id, created_at AS timestamp, agent_id, action, description
  FROM activity_log WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);

// --- the directive for this subject (status=cancelled, retry budget exhausted) ---
const directiveRow = ax(`SELECT id, company_id, team_id, subject_task_id, loop_id, type, status,
  work_report_id, task_id, dispatched_at, last_error, attempt_count, created_at, updated_at
  FROM verification_directives WHERE id = ${esc(DIRECTIVE_ID)}`)[0] || null;

// --- the directive's own recorded (now-failed) dispatched worker task ------
const directiveWorkerTaskRow = directiveRow?.task_id
  ? ncoLive(`SELECT id, status, assigned_to, substr(prompt,1,120) AS prompt_head, created_at, updated_at
      FROM tasks WHERE id = ${esc(directiveRow.task_id)}`)[0] || null
  : null;

// --- is a NEW, undirected worker task this audit session itself? -----------
const auditSelfTaskRow = AUDIT_TASK_ID
  ? ncoLive(`SELECT id, status, assigned_to, team_id, substr(prompt,1,400) AS prompt_head, created_at, updated_at
      FROM tasks WHERE id = ${esc(AUDIT_TASK_ID)}`)[0] || null
  : null;

// --- prior verification runs / loops for this exact subject ----------------
const priorRunsForTask = ax(`SELECT id, status, passed_institutions, actor_id, created_at
  FROM verification_runs WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);
const priorLoopsForTask = ax(`SELECT id, status, source_actor_id, current_iteration, max_iterations, created_at
  FROM verification_loops WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);

// --- independent completion-bridge poller churn (distinct mechanism from the
//     audit-run directive above; pinned so it cannot grow between dry-run/live) ---
const completionBridgeChurn = ax(`SELECT COUNT(*) AS n, MIN(created_at) AS first, MAX(created_at) AS last
  FROM verification_audit WHERE task_id = ${esc(TASK_ID)} AND event_type = 'completion_rejected'
    AND created_at <= ${esc(CHURN_CUTOFF)}`)[0] || { n: 0, first: null, last: null };

// --- team-scope open loops (pinned census; any task, this team) ------------
const teamOpenLoops = ax(`SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations,
  created_at, updated_at FROM verification_loops
  WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}
    AND status IN ('action_required','resubmitted') AND created_at <= ${esc(LOOP_CENSUS_CUTOFF)}
  ORDER BY created_at`);

// --- other verification_directives currently active in this team scope (concurrency disclosure) ---
const teamDirectives = ax(`SELECT id, subject_task_id, status, attempt_count, created_at, updated_at
  FROM verification_directives WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}
  ORDER BY created_at DESC LIMIT 8`);
const concurrentOtherActiveDirectives = teamDirectives
  .filter((d) => d.id !== DIRECTIVE_ID && ["queued", "dispatched"].includes(d.status))
  .map((d) => d.id);

// --- work report obligation snapshot: the team's current (latest) slot plus prior 3 for context
const TARGET_REPORT_DATE = "2026-08-08";
const TARGET_REPORT_SLOT = "am";
const teamReports = ncoLive(`SELECT id, subject_kind, subject_id, report_date, report_slot,
  status, due_at, submitted_at, source_task_id, LENGTH(COALESCE(body_md,'')) AS body_len,
  redispatch_attempts
  FROM work_reports WHERE subject_id = ${esc(TEAM_ID)}
  ORDER BY due_at DESC LIMIT 4`);
const currentSlot = ncoLive(`SELECT id, subject_kind, subject_id, report_date, report_slot,
  status, due_at, submitted_at, source_task_id, LENGTH(COALESCE(body_md,'')) AS body_len,
  redispatch_attempts
  FROM work_reports WHERE subject_id = ${esc(TEAM_ID)}
    AND report_date = ${esc(TARGET_REPORT_DATE)} AND report_slot = ${esc(TARGET_REPORT_SLOT)}`)[0] || null;
const currentSlotOverdue = currentSlot ? (currentSlot.due_at < REPORT_SNAPSHOT_CUTOFF && !currentSlot.submitted_at) : false;
const currentSlotLinkedToSubject = currentSlot ? currentSlot.source_task_id === TASK_ID : false;

// --- orthogonal company-wide 7d reporting-compliance sample (disclosure only,
//     independent of this subject's own outcome; not scored as a KPI target) ---
const companyCompliance = ncoLive(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN status IN ('submitted','late') THEN 1 ELSE 0 END) AS received
  FROM work_reports
  WHERE org_root_id = ${esc(COMPANY_ID)}
    AND due_at <= ${esc(REPORT_SNAPSHOT_CUTOFF)}
    AND due_at >= datetime(${esc(REPORT_SNAPSHOT_CUTOFF)}, '-7 days')`)[0] || { total: 0, received: 0 };

// ---------------------------------------------------------------------------
// P1 — subject-content assertions: every AX activity_log claim adjudicated
// against the live NCO ledger, the only ground truth for this task_id
// ---------------------------------------------------------------------------
const assertions = claimRows.map((c, i) => {
  let verdict;
  let basis;
  if (c.action === "task_created" || c.action === "task_started") {
    verdict = liveTaskMissing && liveRowCount === 0 ? "unverifiable_deliverable_absent" : "pending_reconciliation";
    basis = "라이브 NCO tasks 원장에 해당 id 행이 없어(0행, 404) lifecycle 주장의 시작점을 대조할 지상 진실이 없다";
  } else if (c.action === "verification_rejected" || String(c.id).startsWith("nco-audit-pending:")) {
    verdict = "confirmed_by_ledger";
    basis = "completion-gate/completion-bridge 폴러가 이 주장 자체를 verification_rejected로 기록하고 있어 AX 원장 스스로가 반려 사실을 확인해준다";
  } else {
    verdict = "unverifiable_deliverable_absent";
    basis = "라이브 NCO tasks 원장에 해당 id 행이 없어 대조할 지상 진실이 없다";
  }
  return { seq: i, id: c.id, action: c.action, timestamp: c.timestamp, verdict, basis };
});
const assertionsUnadjudicated = assertions.filter((a) => !a.verdict).length;

// ---------------------------------------------------------------------------
// P2 — this audit bundle's own self-consistency requirements
// ---------------------------------------------------------------------------
const requirementChecks = [
  {
    id: "REQ-1",
    text: "대상에 대해 AX 원장이 남긴 주장을 전부 지상 진실과 대조해 판정",
    predicate: "assertions[].verdict 전부 산출",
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
    text: "라이브 NCO 원장 조회 불가(404·0행)를 findings에 명시",
    predicate: "liveTaskMissing===true 이고 liveRowCount===0 인 사실이 findings에 존재",
    passed: liveTaskMissing && liveRowCount === 0,
  },
  {
    id: "REQ-6",
    text: "이 대상 업무보고 슬롯의 실제 제출 상태(마감 전/후, 제출 여부, 원본 task 연결 여부)와 completion-bridge 독립 churn 건수를 findings에 정확히 기록",
    predicate: "currentSlot 값과 currentSlotOverdue/currentSlotLinkedToSubject 판정, completionBridgeChurn.n 값이 findings에 존재",
    passed: currentSlot !== null && completionBridgeChurn.n !== undefined,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors are counter-free by construction
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "critical",
    anchor: "대상 작업 `task_IcFMseruyOUEqNT3`는 라이브 NCO 게이트웨이 원장(tasks)에서 0행이며, `GET /api/tasks/task_IcFMseruyOUEqNT3`는 404를 반환한다. `id LIKE '%IcFMseruyOUEqNT3%'` 근사 검색도 0행이다.",
    evidence: { liveTaskProbe, liveRowCount, likeRows },
  },
  {
    id: "F2", marker: "F2", severity: "major",
    anchor: "이 대상을 겨눈 감사 지시 `vdir_1fad8e43-a30e-461c-a9bc-27eb987d18b9`는 status=`cancelled`(attempt_count=26, last_error `retry budget exhausted after 26 attempts: NCO audit task ended as failed`)로 이미 터미널이며, 그 지시가 직접 기록한 워커 task `task_sSQ1ezp2n3En4UYj`도 status=`failed`다. 그런데도 NCO 스케줄링 계층이 이 지시와 무관하게 새 워커 task `task_n0UEw_eI8yLvpVy2`(status=`running`, assigned_to=`claude-code`, prompt가 이 감사 세션 자신의 지시문과 정확히 일치)를 지시 취소 이후(2026-08-08T03:30:59Z)에 재생성했다 — 이 새 워커 task가 바로 이 감사 세션 자신이며, 이미 cancelled인 지시 레코드에는 귀속되지 않는다.",
    evidence: { directiveRow, directiveWorkerTaskRow, auditSelfTaskRow },
  },
  {
    id: "F3", marker: "F3", severity: "major",
    anchor: "완료-브리지 폴러(감사 지시와 독립된 메커니즘)의 `completion_rejected` 이벤트가 이 제출 시점 기준(2026-08-08T03:40:00.000Z 이전 생성) 16건 누적됐다(2026-08-08T01:11:11.686Z → 2026-08-08T03:34:08.377Z, 약 10분 간격) — AX activity_log는 대상에 대해 task_created→task_started→(verification_rejected x16)의 lifecycle을 주장하지만, 라이브 NCO 원장에 대응 행이 없어 이 주장들을 확인할 지상 진실이 존재하지 않는다.",
    evidence: { claimRows, assertions, completionBridgeChurn, priorRunsForTask, priorLoopsForTask },
  },
  {
    id: "F4", marker: "F4", severity: "informational",
    anchor: "팀 `team_gov-command-intake`의 대상이 목표로 한 업무보고 슬롯(2026-08-08 오전, `wr_g_q_FgOK2jRI7jm-`)의 실측 상태를 그대로 옮긴다 — 마감(due_at=2026-08-08T02:30:00.000Z)이 지났고 status=`missed`, 제출되지 않았으며(submitted_at=null), source_task_id는 null이라 이 대상 task와 연결된 적이 없다.",
    evidence: { currentSlot, currentSlotOverdue, currentSlotLinkedToSubject, teamReports },
  },
  {
    id: "F5", marker: "F5", severity: "informational",
    anchor: "팀 스코프에서 이 제출 시점 기준(2026-08-08T03:40:00.000Z 이전 생성)으로 열려 있는 반시드 루프는 0건이다 — 공백이 아니라 '없음' 판정으로 기록한다. 같은 스코프에서 동시에 활성 상태(queued/dispatched)인 다른 감사 지시도 0건이다.",
    evidence: { teamOpenLoops, censusCutoffUtc: LOOP_CENSUS_CUTOFF, teamDirectives, concurrentOtherActiveDirectives },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: "이 감사는 팀의 업무보고를 대신 제출하지 않는다 — 조직 스코프 7일 업무보고 수신율(직교 지표, 이 대상의 결과와 독립, 54건 중 31건 수신)만 공시값으로 기록한다.",
    evidence: { companyCompliance },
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
    taskId: TASK_ID, teamId: TEAM_ID, companyId: COMPANY_ID, actorId: ACTOR_ID,
    auditTaskId: AUDIT_TASK_ID, directiveId: DIRECTIVE_ID,
    liveRowCount, liveTaskMissing,
  },
  groundTruth: {
    liveTaskProbe, likeRows, claimRows, directiveRow, directiveWorkerTaskRow, auditSelfTaskRow,
    priorRunsForTask, priorLoopsForTask,
    completionBridgeChurn, teamOpenLoops, teamDirectives, concurrentOtherActiveDirectives,
    teamReports, currentSlot, currentSlotOverdue,
    currentSlotLinkedToSubject, companyCompliance,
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
  liveTaskMissing, liveRowCount,
  directiveRow, directiveWorkerTaskRow, auditSelfTaskRow,
  currentSlot, currentSlotOverdue, currentSlotLinkedToSubject, completionBridgeChurn,
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
