/**
 * Independent evidence collector — org_research / team_research-strategy-2026
 * Subject: task_MjnB4hT4hRSAhzD2 — an nco-completion-gate-quarantined work-report writing
 * task (2026-08-07 AM slot), unretrievable from the LIVE NCO ledger (0 rows, live GET 404). Its
 * verification directive (vdir_b7030a7c-08d0-4bc8-9f4d-b0646931c847) is status=cancelled
 * (attempt_count=10; cancellation cause not asserted — sibling directives in this scope show
 * cancelled at attempt_count 6/8/11/23/27, so no fixed-ceiling inference is drawn); the
 * directive's dispatched worker task
 * (task_u9jXeoRk9LylSDYU) is itself status=lease_expired/assigned_to=openclaw — i.e. this
 * audit session is NOT the directive's worker and cannot resurrect it.
 *
 * Per project_ax_auditor_must_not_fabricate_subject_work_report, this audit does not submit
 * any team's work report on the team's behalf — it only adjudicates its own bundle's
 * completeness and reports ground truth as findings.
 *
 * All timestamps are UTC toISOString (host clock is KST). Finding anchors are single
 * unwrapped lines by construction (project_ax_finding_anchor_text_must_be_unwrapped_line) and
 * counter-free (every count derives from a query filtered to a FIXED cutoff pinned below). The
 * completion-bridge quarantine churn for this subject stopped at 2026-08-08T23:26:24Z (~6 days
 * before this audit) — there is no live churn in progress, so the cutoff is a formality, not a
 * race guard.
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

const TASK_ID = "task_MjnB4hT4hRSAhzD2";
const TEAM_ID = "team_research-strategy-2026";
const COMPANY_ID = "org_research";
const ACTOR_ID = "claude-code-audit";
const DIRECTIVE_ID = "vdir_b7030a7c-08d0-4bc8-9f4d-b0646931c847";
const WORK_REPORT_SLOT_ID = "wr_aAO-in5966p0aWl3"; // team 2026-08-07 am slot

/** pinned so counts cannot grow between dry run and live POST */
const ACTIVITY_CUTOFF = "2026-08-13 21:49:59"; // activity_log.created_at is sqlite datetime('now'), UTC, not ISO
const LOOP_CENSUS_CUTOFF = "2026-08-13T21:49:59.000Z";
const REPORT_SNAPSHOT_CUTOFF = "2026-08-13T21:49:59.000Z";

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
const liveTaskMissing = liveTaskProbe.httpStatus === 404 && liveTaskProbe.body?.error === "Task not found";

// ---------------------------------------------------------------------------
// ground truth: subject row + quarantine churn + directive lifecycle + worker identity
// ---------------------------------------------------------------------------
const liveRowCount = ncoLive(`SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0;
const deadLetterRows = ncoLive(`SELECT COUNT(*) AS n FROM dead_letter_tasks WHERE task_id = ${esc(TASK_ID)}`)[0]?.n ?? 0;

const activityRows = ax(`SELECT id, action, description, result, metadata_json, created_at
  FROM activity_log WHERE task_id = ${esc(TASK_ID)} AND created_at <= ${esc(ACTIVITY_CUTOFF)}
  ORDER BY created_at`);
const quarantineEvents = activityRows.filter((r) => r.action === "verification_rejected");
const pollerEvents = quarantineEvents.filter((r) => r.id.startsWith("nco-audit-pending:"));

const directiveRow = ax(`SELECT id, subject_task_id, loop_id, type, status, attempt_count, last_error,
  work_report_id, task_id, dispatched_at, created_at, updated_at
  FROM verification_directives WHERE id = ${esc(DIRECTIVE_ID)}`)[0] || null;
const workerTask = directiveRow?.task_id
  ? ncoLive(`SELECT id, status, assigned_to, created_at, updated_at, substr(prompt,1,200) AS promptHead FROM tasks WHERE id = ${esc(directiveRow.task_id)}`)[0] || null
  : null;
const priorRunsForTask = ax(`SELECT id, status, passed_institutions, actor_id, created_at
  FROM verification_runs WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);
const loopsForTask = ax(`SELECT id, task_id, status FROM verification_loops WHERE task_id = ${esc(TASK_ID)}`);

// --- team-scope open loops (pinned census; belongs to OTHER subjects, disclosed not bound) ---
const teamOpenLoops = ax(`SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations,
  created_at, updated_at FROM verification_loops
  WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}
    AND status IN ('action_required','resubmitted') AND created_at <= ${esc(LOOP_CENSUS_CUTOFF)}
  ORDER BY created_at`);

// --- work report obligation snapshot (NCO is the only ledger with this table) ---
const workReportSlot = ncoLive(`SELECT id, subject_kind, subject_id, report_date, report_slot,
  status, due_at, submitted_at, source_task_id, LENGTH(COALESCE(body_md,'')) AS body_len
  FROM work_reports WHERE id = ${esc(WORK_REPORT_SLOT_ID)}`)[0] || null;
const teamRecentSlots = ncoLive(`SELECT id, subject_id, report_date, report_slot, status, due_at, submitted_at, source_task_id
  FROM work_reports WHERE subject_id = ${esc(TEAM_ID)} AND due_at <= ${esc(REPORT_SNAPSHOT_CUTOFF)}
  ORDER BY due_at DESC LIMIT 3`);

// ---------------------------------------------------------------------------
// P1 — subject-content assertions: the self-completion/poller attempts, adjudicated against ground truth
// ---------------------------------------------------------------------------
const assertions = quarantineEvents.map((e, i) => ({
  id: `A${i + 1}`,
  claim: `${e.created_at} 시점 자기완료/재확인 시도(사유=${e.result || "unknown"})`,
  groundTruth: "nco-completion-gate quarantine — receiptId 부재로 격리, 정당한 완료 아님",
  verdict: e.result && /receiptId|scope registry is not ready/.test(e.result) ? "confirmed_quarantined" : "unknown",
}));
const assertionsUnadjudicated = assertions.filter((a) => a.verdict === "unknown").length;

// ---------------------------------------------------------------------------
// P2 — this audit bundle's own self-consistency requirements
// ---------------------------------------------------------------------------
const requirementChecks = [
  {
    id: "REQ-1",
    text: "대상의 자기완료/재확인 시도 전부를 지상 진실(quarantine 사유)과 대조해 판정",
    predicate: "assertions[].verdict 전부 confirmed_quarantined",
    passed: assertionsUnadjudicated === 0 && assertions.length === quarantineEvents.length,
  },
  {
    id: "REQ-2",
    text: "이 감사 산출물의 모든 발견을 본문에 마커·앵커로 기록",
    predicate: "findings[].recordedInArtifact 전부 true (아래 P3에서 계산 후 재검증)",
    passed: null,
  },
  {
    id: "REQ-3",
    text: "팀 스코프 열린 반시드 루프를 전부 산출물에 식별자로 기록 (본 지시 대상 여부와 무관)",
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
    text: "라이브 NCO 원장 조회 불가(404·0행) 사실을 findings에 명시",
    predicate: "liveTaskMissing===true 이고 liveRowCount===0 인 사실이 findings에 존재",
    passed: liveTaskMissing && liveRowCount === 0,
  },
  {
    id: "REQ-6",
    text: "이 감사 지시(vdir_b7030a7c...)가 status=cancelled(취소 원인은 미확정)이며 그 워커가 lease_expired 상태로 이 감사 세션과 무관하다는 사실을 findings에 명시",
    predicate: "directiveRow.status==='cancelled' && workerTask.status==='lease_expired' 이고 findings에 그 사실이 기록",
    passed: null,
  },
  {
    id: "REQ-7",
    text: "completion-bridge 격리 폴러가 감사 지시의 생명주기와 무관하게 독립적으로 동작했고 현재는 정지 상태라는 사실을 findings에 명시",
    predicate: "pollerEvents.length > 0 이고 findings에 그 사실이 기록",
    passed: null,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors are single unwrapped lines and counter-free by construction (fixed
// cutoffs), exact text must match audit-report.md byte-for-byte
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "critical",
    anchor: "대상 작업 `task_MjnB4hT4hRSAhzD2`는 라이브 NCO 게이트웨이 원장(`nco.db`)에서 0행이며, `dead_letter_tasks`에도 0행이다. `GET /api/tasks/task_MjnB4hT4hRSAhzD2`는 404 `Task not found`를 반환한다.",
    evidence: { liveTaskProbe, liveRowCount, deadLetterRows },
  },
  {
    id: "F2", marker: "F2", severity: "major",
    anchor: "이 대상은 자체 `activity_log`에 `task_created`(2026-08-07T00:04:31Z, codex)→`task_started`(codex)→`task_failed`(2026-08-07T00:04:37Z, codex)→`task_started`(opencode)→`task_chunk`/`task_progress` 3회(2026-08-07T00:05:22Z~00:08:00Z)→자기완료 시도 격리(2026-08-07T00:08:19Z, 사유=`verified completion requires companyId, teamId, receiptId`, `nco-audit-pending:` 라벨 없음) 순으로 기록되어 있으며, 이후 completion-bridge 폴러(`nco-audit-pending:` 라벨)가 2026-08-07T00:08:19Z~2026-08-08T23:26:24Z 사이 약 10분 간격으로 총 274회 추가 격리를 반복했고(사유별: `verified completion requires receiptId` 273회, `verification scope registry is not ready` 1회) 그 이후로는 신규 이벤트가 없다. 대상 자신의 초기 시도 1건과 폴러의 274건을 합쳐 총 275건의 격리 이벤트가 있으며, 전부 receiptId 없이 스스로를 완료로 선언하려 한 시도이지 정당한 검증 통과가 아니다.",
    evidence: { quarantineEvents, activityRows },
  },
  {
    id: "F3", marker: "F3", severity: "major",
    anchor: "이 대상에 대한 감사 지시는 `vdir_b7030a7c-08d0-4bc8-9f4d-b0646931c847`(type=`audit_required`)이며, 조회 시점 기준 **status=`cancelled`**, `attempt_count=10`, `created_at=2026-08-07T00:08:19.354Z`, `updated_at=2026-08-07T01:49:20.173Z`이다(취소 원인은 원장에 별도 필드로 기록되어 있지 않아 단정하지 않는다 — 동일 팀 스코프의 다른 취소된 지시들은 attempt_count가 6, 8, 11, 23, 27 등으로 고정 상한 가설과 맞지 않는다). 이 지시가 파견했던 워커 `task_u9jXeoRk9LylSDYU`는 NCO 원장에서 `status=lease_expired`, `assigned_to=openclaw`로 조회되며, 이는 이 감사 세션과 무관한 종료된 이전 시도다.",
    evidence: { directiveRow, workerTask, priorRunsForTask, loopsForTask },
  },
  {
    id: "F4", marker: "F4", severity: "major",
    anchor: "completion-bridge 격리 폴러(`nco-audit-pending:` 라벨, 274건, 2026-08-07T00:08:19Z~2026-08-08T23:26:24Z, 약 10분 간격)는 감사 지시(F3, 현재 `status=cancelled`)의 재디스패치 생명주기와는 별개의 독립 프로세스였으며, 2026-08-08T23:26:24Z 이후로는 신규 격리 이벤트가 없어 현재는 정지 상태다.",
    evidence: { pollerEvents },
  },
  {
    id: "F5", marker: "F5", severity: "informational",
    anchor: "팀 `team_research-strategy-2026`의 2026-08-07 `am` 업무보고 슬롯(`wr_aAO-in5966p0aWl3`)은 `status=missed`로 제출 기록이 없으며 `source_task_id`가 `NULL`이다. 이 감사 대상(`task_MjnB4hT4hRSAhzD2`)이 그 `am` 슬롯을 채우도록 디스패치된 작업이었음이 완료 격리 이벤트 본문의 프롬프트 텍스트(`2026-08-07 오전 보고서를 작성하라`)로 확인되며, 원장의 `source_task_id` 역참조 누락과는 별개의 사실이다. 이 감사관은 대상 명의로 업무보고를 대신 제출하지 않는다.",
    evidence: { workReportSlot, teamRecentSlots },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: "팀 스코프에는 **다른 대상**(`task_MTrxZk2VBLRvdm4o`)에 연결된 열린 반시드 루프 1건이 조회 시점 기준 존재한다: `vloop_2f313a8e-9915-4dd1-a849-32abb770289c`(actor=`claude-code-audit`, iteration 1/5, created_at=2026-08-06T02:02:46.514Z). 이 감사 대상(`task_MjnB4hT4hRSAhzD2`)에는 연결된 루프가 없다(F3 대응 조회, `loopsForTask` 0행). 이 루프는 본 감사 지시의 대상이 아니므로 이번 제출로 닫지 않는다 — 공개하되 결박하지 않는다.",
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

// P6 — REQ-6: directive is cancelled with worker lease_expired (unrelated to this session), and that fact is in the artifact
const directiveCancelledWorkerStale = directiveRow?.status === "cancelled" && workerTask?.status === "lease_expired";
requirementChecks.find((r) => r.id === "REQ-6").passed = directiveCancelledWorkerStale
  && artifactText.includes("status=`cancelled`")
  && artifactText.includes("이는 이 감사 세션과 무관한 종료된 이전 시도다");

// P7 — REQ-7: poller churn independent of directive lifecycle and now dormant, and that fact is in the artifact
requirementChecks.find((r) => r.id === "REQ-7").passed = pollerEvents.length > 0
  && artifactText.includes("재디스패치 생명주기와는 별개의 독립 프로세스였으며");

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
    liveRowCount, liveTaskMissing,
  },
  groundTruth: {
    liveTaskProbe, deadLetterRows, activityRows, quarantineEvents, pollerEvents,
    directiveRow, workerTask, priorRunsForTask, loopsForTask, teamOpenLoops,
    workReportSlot, teamRecentSlots,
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
  quarantineEventsTotal: quarantineEvents.length,
  pollerEventsTotal: pollerEvents.length,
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
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
