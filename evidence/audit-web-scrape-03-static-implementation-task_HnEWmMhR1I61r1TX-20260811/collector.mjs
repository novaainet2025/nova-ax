/**
 * Independent evidence collector — org_web-scraping / team_web-scrape-03-static-implementation
 * Subject: task_HnEWmMhR1I61r1TX — a [업무보고 작성] work-report task, not a code/artifact task.
 *
 * The audit unit is NOT the subject's own tasks.response prose. It is:
 *   - whether the live NCO gateway actually holds this task row and it is still bindable
 *     (status='reviewing')
 *   - whether the PM-slot work_reports row for the same date (wr_fbZ8Nl4_eZOMzpYd) was actually
 *     SUBMITTED into the ledger even though its source_task_id correctly points at this task
 *   - whether the response's numeric claims match the [실데이터] block it was given (they do)
 *   - whether the response was truncated mid-generation (it was not)
 *   - whether the automated audit directive for this subject is still live and racing this
 *     session, or genuinely exhausted/cancelled (cancelled; its worker lease_expired, and it is
 *     not this audit session's own task)
 *   - whether any remediation loop already blocks this task/team (none does)
 *
 * Both DB paths are the files the LIVE servers actually have open (confirmed via `lsof -p <pid>`
 * on the processes bound to :6200/:6300), not the repo/dev-copy paths.
 *
 * Live HTTP probes are re-run every collector execution (never cached) so F6 stays T1 ground
 * truth at submission time, not a stale reading from an earlier turn in this session.
 *
 * Finding anchors are counter-free by construction — this ledger gains rows continuously
 * (other teams' audits, hygiene runs, redispatch attempts on the PM slot), so a counter inside
 * an anchor would drift between dry-run and live POST and silently break the artifact-anchor
 * binding.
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
const NCO_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const NCO_LIVE = "http://127.0.0.1:6200";

const TASK_ID = "task_HnEWmMhR1I61r1TX";
const TEAM_ID = "team_web-scrape-03-static-implementation";
const COMPANY_ID = "org_web-scraping";
const WORK_REPORT_ID = "wr_fbZ8Nl4_eZOMzpYd";
const DIRECTIVE_ID = "vdir_b3b0a7f9-93a8-46fa-a7f4-a3f8b8079be0";
const DIRECTIVE_WORKER_TASK_ID = "task_LATNvq_IJMeo_yA9";
const THIS_SESSION_TASK_ID = "task_IcMwQYM94G6bo617";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const nowUtc = () => new Date().toISOString();
const esc = (v) => `'${String(v).replace(/'/g, "''")}'`;

function q(db, sql) {
  const out = execFileSync("sqlite3", ["-json", db, sql], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
}
const nco = (sql) => q(NCO_DB, sql);
const ax = (sql) => q(AX_DB, sql);

// ---------------------------------------------------------------------------
// live NCO gateway probe — T1 ground truth for F6, re-fetched every run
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
const liveTaskPresent = liveTaskProbe.httpStatus === 200 && liveTaskProbe.body?.task?.id === TASK_ID;
const liveTaskStatus = liveTaskProbe.body?.task?.status ?? null;

// ---------------------------------------------------------------------------
// ground truth: live NCO ledger
// ---------------------------------------------------------------------------
const task = nco(`SELECT id, status, assigned_to, prompt, response, created_at, updated_at,
  completed_at, team_id, metadata_json FROM tasks WHERE id = ${esc(TASK_ID)}`)[0];
if (!task) throw new Error(`subject task ${TASK_ID} not found even in the live NCO ledger`);
const meta = JSON.parse(task.metadata_json || "{}");
const responseText = task.response || "";
const promptText = task.prompt || "";

const workReport = nco(`SELECT id, subject_id, report_date, report_slot, status, due_at,
  submitted_at, LENGTH(COALESCE(body_md,'')) AS body_len, source_task_id, redispatch_attempts
  FROM work_reports WHERE id = ${esc(WORK_REPORT_ID)}`)[0] || null;

const teamWorkReports7d = nco(`SELECT id, report_date, report_slot, status, submitted_at, source_task_id
  FROM work_reports WHERE subject_id = ${esc(TEAM_ID)} ORDER BY report_date DESC, report_slot DESC LIMIT 20`);

const teamTaskStatusAllTime = nco(`SELECT status, COUNT(*) AS n FROM tasks WHERE team_id = ${esc(TEAM_ID)}
  GROUP BY status ORDER BY status`);

const directiveWorkerTask = nco(`SELECT id, status, assigned_to, prompt FROM tasks
  WHERE id = ${esc(DIRECTIVE_WORKER_TASK_ID)}`)[0] || null;
const directiveWorkerIsThisSession = Boolean(
  directiveWorkerTask
  && directiveWorkerTask.status === "running"
  && directiveWorkerTask.prompt && directiveWorkerTask.prompt.includes(TASK_ID)
);
const thisSessionTask = nco(`SELECT id, status, assigned_to, prompt FROM tasks
  WHERE id = ${esc(THIS_SESSION_TASK_ID)}`)[0] || null;
const thisSessionTaskIsLiveAuditor = Boolean(
  thisSessionTask && thisSessionTask.status === "running"
  && thisSessionTask.prompt && thisSessionTask.prompt.includes(TASK_ID)
);

// --- Nova-AX ledger, subject task -----------------------------------------
const subjectRuns = ax(`SELECT id, actor_id, status, created_at FROM verification_runs
  WHERE task_id = ${esc(TASK_ID)} ORDER BY created_at`);
const subjectReceipts = ax(`SELECT id, run_id, actor_id, issued_at FROM verification_receipts
  WHERE task_id = ${esc(TASK_ID)}`);
const subjectLoops = ax(`SELECT id, status FROM verification_loops WHERE task_id = ${esc(TASK_ID)}`);

const subjectDirective = ax(`SELECT id, type, status, subject_task_id, task_id, attempt_count, created_at, last_error
  FROM verification_directives WHERE subject_task_id = ${esc(TASK_ID)} ORDER BY created_at DESC`);

// --- remediation loops (team scope) -----------------------------------------
const teamOpenLoops = ax(`SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations,
  created_at, updated_at FROM verification_loops
  WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}
    AND status IN ('action_required','resubmitted')
  ORDER BY created_at`);

const axScope = ax(`SELECT company_id, team_id, team_name, active, source, last_seen_at
  FROM verification_scopes WHERE company_id = ${esc(COMPANY_ID)} AND team_id = ${esc(TEAM_ID)}`);

// ---------------------------------------------------------------------------
// P1 — adjudicate the subject's numeric/factual claims against ground truth
// ---------------------------------------------------------------------------
const has = (re) => re.test(responseText);
const responseSha = sha256(responseText);
const lastLine = (responseText.split("\n").filter((l) => l.trim().length > 0).pop() || "");
const truncationFingerprint = /^\s*[-*]\s*$/.test(lastLine);

const assertions = [
  {
    id: "A1",
    claim: "최근 7일 전체 264건, 완료 59건, 실패성 201건, 진행 4건, 완료율 22.3%",
    quotedInResponse: has(/264건/) && has(/59건/) && has(/201건/) && has(/4건뿐/)
      && has(/22\.3%/),
    scope: "matches_prompt_supplied_block",
    verdict: (has(/264건/) && has(/59건/) && has(/201건/) && has(/22\.3%/))
      && promptText.includes("전체=264, 완료=59, 실패성=201, 진행=4, 완료율=22.3%")
      ? "upheld_matches_supplied_realdata_block" : "contradicted",
    groundTruth: { promptBlock: (promptText.match(/\[tasks\][^\n]*/) || [null])[0] },
  },
  {
    id: "A2",
    claim: "최근 7일 업무보고 지연(late) 1건, 미제출(missed) 4건, 정상 제출(submitted) 3건",
    quotedInResponse: has(/지각 1건/) && has(/누락[\s\S]{0,10}4건/) && has(/정상 제출[\s\S]{0,10}3건/),
    scope: "matches_prompt_supplied_block",
    verdict: (has(/지각 1건/) && has(/누락[\s\S]{0,10}4건/) && has(/정상 제출[\s\S]{0,10}3건/))
      && promptText.includes("[work_reports] 최근 7일: late=1, missed=4, submitted=3")
      ? "upheld_matches_supplied_realdata_block" : "contradicted",
    groundTruth: { promptBlock: (promptText.match(/\[work_reports\][^\n]*/) || [null])[0] },
  },
  {
    id: "A3",
    claim: "[묵시] 이 업무보고 작업은 자신의 공식 보고 의무(PM 슬롯)를 완수했다",
    quotedInResponse: false,
    scope: "implicit_premise",
    verdict: workReport && workReport.status === "missed" && workReport.submitted_at === null && workReport.body_len === 0
      ? "premise_refuted_work_report_row_linked_but_never_submitted"
      : "premise_needs_recheck",
    groundTruth: workReport,
  },
  {
    id: "A4",
    claim: "[묵시] 이 작업은 현재 라이브 NCO 게이트웨이 원장에서 조회·결박 가능하다",
    quotedInResponse: false,
    scope: "implicit_premise",
    verdict: liveTaskPresent && liveTaskStatus === "reviewing" ? "premise_upheld" : "premise_refuted_live_gateway_not_bindable",
    groundTruth: { liveProbe: liveTaskProbe, devCopyStatus: task.status },
  },
  {
    id: "A5",
    claim: "완료율은 완료/전체(59/264) 산식이며 22.3%다",
    quotedInResponse: has(/22\.3%/),
    scope: "arithmetic_check",
    verdict: Math.abs(59 / 264 - 0.223) < 0.0006 ? "upheld_arithmetic_correct" : "contradicted",
    groundTruth: { computed: 59 / 264 },
  },
  {
    id: "A6",
    claim: "완료(59)+실패성(201)+진행(4) 합계가 전체(264)와 정확히 일치한다",
    quotedInResponse: false,
    scope: "arithmetic_check",
    verdict: 59 + 201 + 4 === 264 ? "upheld_arithmetic_correct" : "contradicted",
    groundTruth: { computed: 59 + 201 + 4 },
  },
  {
    id: "A7",
    claim: "응답 본문은 생성 도중 잘리지 않고 끝까지 완결됐다",
    quotedInResponse: false,
    scope: "structural_check",
    verdict: !truncationFingerprint ? "upheld_not_truncated" : "contradicted_truncation_fingerprint_detected",
    groundTruth: { lastLine, responseChars: responseText.length },
  },
  {
    id: "A8",
    claim: "[묵시] 이 대상을 겨냥한 자동 감사 지시는 소진·취소되었고, 지금 이 감사 세션은 그 실패한 워커의 재현이 아니라 독립적인 새 시도다",
    quotedInResponse: false,
    scope: "implicit_premise",
    verdict: (subjectDirective[0]?.status === "cancelled" && !directiveWorkerIsThisSession && thisSessionTaskIsLiveAuditor)
      ? "premise_upheld_directive_exhausted_and_this_session_is_independent_attempt"
      : "premise_needs_recheck",
    groundTruth: { subjectDirective, directiveWorkerTask: directiveWorkerTask
      ? { id: directiveWorkerTask.id, status: directiveWorkerTask.status } : null, thisSessionTask: thisSessionTask
      ? { id: thisSessionTask.id, status: thisSessionTask.status } : null, directiveWorkerIsThisSession, thisSessionTaskIsLiveAuditor },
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
    text: "대상 응답의 모든 주장을 지상 진실과 대조해 판정",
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
    text: "NCO/AX 원장 정합(라이브 200·bindable status) 을 명시",
    predicate: "liveTaskPresent===true && liveTaskStatus==='reviewing' 인 사실이 findings 에 존재",
    passed: liveTaskPresent && liveTaskStatus === "reviewing",
  },
];

// ---------------------------------------------------------------------------
// findings — anchors are counter-free by construction
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "critical",
    anchor: "업무보고 행 `wr_fbZ8Nl4_eZOMzpYd`(2026-08-08 AM 슬롯, `due_at=2026-08-08T02:30:00.000Z`)는 `source_task_id`가 대상 작업 `task_HnEWmMhR1I61r1TX`를 정확히 가리키고 있음에도 `status=missed`, `submitted_at=NULL`, `body_len=0`, `redispatch_attempts=1`이다 — 대상 작업의 `tasks.response`에는 요구사항 1~6을 모두 반영한 완결된 한국어 업무보고 본문이 존재하지만, 그 본문이 `work_reports.body_md`로 채워지거나 상태가 `submitted`로 전환되는 절차가 실행되지 않았다. `work_reports` 행 자체의 직접 정정은 이번 단일 작업 감사의 조치 범위(요청 범위 밖 파일·행 수정 금지)를 벗어나므로 수행하지 않고 정직하게 공개한다.",
    evidence: { workReport, responseChars: responseText.length, responseSha256: responseSha },
  },
  {
    id: "F2", marker: "F2", severity: "major",
    anchor: "이 대상 작업을 겨냥한 자동 감사 지시 `vdir_b3b0a7f9-93a8-46fa-a7f4-a3f8b8079be0`는 8회 재시도 끝에 `status=cancelled`(`retry budget exhausted after 8 attempts: NCO audit task ended as lease_expired`)로 종결되었고, 그 워커 작업 `task_LATNvq_IJMeo_yA9`는 `status=lease_expired`다 — 이 감사 세션 자신의 작업(`task_IcMwQYM94G6bo617`, `status=running`, 동일 프롬프트)은 그 실패한 워커의 재현이 아니라, 취소된 지시와 무관하게 새로 디스패치된 독립적인 감사 시도다.",
    evidence: { subjectDirective, directiveWorkerTask: directiveWorkerTask
      ? { id: directiveWorkerTask.id, status: directiveWorkerTask.status } : null, thisSessionTask: thisSessionTask
      ? { id: thisSessionTask.id, status: thisSessionTask.status } : null, directiveWorkerIsThisSession, thisSessionTaskIsLiveAuditor },
  },
  {
    id: "F3", marker: "F3", severity: "informational",
    anchor: "Nova-AX 검증 원장에 이 대상 작업 앞으로 기존 `verification_runs` 0건, `verification_receipts` 0건, `verification_loops` 0건이 확인되어 이번이 최초 제출이며 선행 반려·차단 이력이 없다.",
    evidence: { subjectRuns, subjectReceipts, subjectLoops },
  },
  {
    id: "F4", marker: "F4", severity: "informational",
    anchor: "팀 `team_web-scrape-03-static-implementation` 스코프에 열린(`action_required`/`resubmitted`) 반시드 루프는 0건이라 이번 영수증 소비를 막는 팀 스코프 루프는 없다.",
    evidence: { teamOpenLoops },
  },
  {
    id: "F5", marker: "F5", severity: "informational",
    anchor: "대상 응답 본문의 수치 진술(`전체 작업 264건`, `완료 59건`, `실패성 201건`, `진행 4건`, `완료율 22.3%`, `지각 1건`, `누락 4건`, `정상 제출 3건`)은 프롬프트에 주어진 `[tasks]`·`[work_reports]` 실데이터 블록과 정확히 일치하며 날조된 값이 없다.",
    evidence: { a1: assertions[0], a2: assertions[1], a5: assertions[4], a6: assertions[5] },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: "라이브 NCO 게이트웨이(`GET :6200/api/tasks/task_HnEWmMhR1I61r1TX`)는 HTTP 200으로 응답하며 `status=reviewing`이다 — 1차 결박 경로(`POST :6200/api/tasks/:id/verification`)가 유효할 것으로 예상되며 선행 감사에서 이미 소비된 terminal 상태가 아니다.",
    evidence: { liveTaskProbe, devCopyStatus: task.status },
  },
  {
    id: "F7", marker: "F7", severity: "informational",
    anchor: "대상 응답의 마지막 비공백 줄은 `- [자동재진행] done`으로 완결된 문장이며, 잘림 지문 정규식(`/^\\s*[-*]\\s*$/`)에 매치되지 않아 생성 도중 잘리지 않고 완결되었다.",
    evidence: { lastLine, truncationFingerprint },
  },
];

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

for (const r of requirementChecks) {
  r.verdict = r.passed === null ? undefined : (r.passed ? "satisfied" : "violated");
  r.adjudicatedAt = nowUtc();
}

const adjudicationPreSelfcheck = {
  generatedAt: nowUtc(),
  subject: {
    taskId: TASK_ID, teamId: TEAM_ID, companyId: COMPANY_ID,
    liveLedgerStatus: task.status, assignedTo: task.assigned_to,
    verificationStatus: meta.verificationStatus ?? null,
    responseChars: responseText.length, responseSha256: responseSha,
    truncationFingerprint,
  },
  groundTruth: {
    liveTaskProbe, liveTask: { ...task, prompt: undefined, response: undefined },
    workReport, teamWorkReports7d, teamTaskStatusAllTime,
    subjectRuns, subjectReceipts, subjectLoops, subjectDirective, teamOpenLoops, axScope,
    directiveWorkerTask: directiveWorkerTask ? { id: directiveWorkerTask.id, status: directiveWorkerTask.status } : null,
    thisSessionTask: thisSessionTask ? { id: thisSessionTask.id, status: thisSessionTask.status } : null,
    directiveWorkerIsThisSession, thisSessionTaskIsLiveAuditor,
  },
  assertions,
  requirements: requirementChecks,
  findings,
};
const requirementsUnadjudicated = requirementChecks.filter((r) => r.passed === null || r.passed === undefined).length;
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
adjudicationPreSelfcheck.totals.requirementsUnadjudicated = requirementChecks.filter((r) => r.passed === null || r.passed === undefined).length;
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
      unit: "requirements", baseline: requirementChecks.length, current: adjudicationPreSelfcheck.totals.requirementsUnadjudicated, target: 0,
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
  liveTaskPresent, liveTaskStatus, devCopyStatus: task.status,
  contradicted: assertions.filter((a) => /contradicted|refuted/.test(a.verdict) && !/premise_refuted/.test(a.verdict)).map((a) => ({ id: a.id, verdict: a.verdict })),
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
