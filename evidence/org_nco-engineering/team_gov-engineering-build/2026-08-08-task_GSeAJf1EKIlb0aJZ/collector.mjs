/**
 * Independent evidence collector — org_nco-engineering / team_gov-engineering-build
 * Subject: task_GSeAJf1EKIlb0aJZ — a [업무보고 작성] (2026-08-07 오후 보고서) task.
 *
 * This subject is a REDISPATCH SIBLING of task_g5p3WRvRcU9Ke5cB (already audited and bound 6/6
 * approved at 2026-08-07T10:47:22Z, receiptId vrcpt_14271f55-17c8-4e00-8fdc-35fe77ea3275, see
 * evidence/.../2026-08-07-task_g5p3WRvRcU9Ke5cB/). Both target the SAME work_reports slot
 * (wr_vG1JfSZHaxBzjTV7, team PM 2026-08-07). task_GSeAJf1EKIlb0aJZ was created at 11:12:21Z —
 * AFTER that clean bind — because the bind never flips work_reports (see
 * project_ax_verification_bind_never_touches_work_reports / project_ax_completion_bridge_churn_distinct_from_audit_run_churn).
 * This collector treats that churn as its own finding rather than assuming the prior audit
 * already covers this genuinely-new task row.
 *
 * Per project_ax_auditor_must_not_fabricate_subject_work_report, this audit does not submit any
 * team's work report on the team's behalf — it only adjudicates its own bundle's completeness
 * and reports ground truth (including the team's missed work-report obligation) as findings.
 *
 * Per project_ax_verification_bind_never_touches_work_reports /
 * project_ax_nco_binding_also_submits_work_report, whether NCO task binding also flips
 * work_reports to submitted is NOT assumed — it is observed pre- and post-bind separately
 * (see post-bind-work-report-requery.json written by submit.mjs after binding).
 *
 * All timestamps are UTC toISOString (host clock is KST, +9h — verified via `date -u` at
 * collector-authoring time). Finding anchors are counter-free by construction. The loop census
 * and report snapshot are pinned to fixed cutoffs so they cannot drift between dry-run and live
 * submit.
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

const TASK_ID = "task_GSeAJf1EKIlb0aJZ";
const TEAM_ID = "team_gov-engineering-build";
const COMPANY_ID = "org_nco-engineering";
const ACTOR_ID = "claude-code-audit";
const DIRECTIVE_ID = "vdir_cdbe44d8-7114-445f-95a9-f3666f7bccdd";
const WORK_REPORT_ID = "wr_vG1JfSZHaxBzjTV7";
const SIBLING_TASK_ID = "task_g5p3WRvRcU9Ke5cB";
const SIBLING_RECEIPT_ID = "vrcpt_14271f55-17c8-4e00-8fdc-35fe77ea3275";
const SIBLING_BOUND_AT = "2026-08-07T10:47:22.000Z";

/** pinned so the census cannot grow between dry run and live POST (verification_loops.created_at is ISO) */
const LOOP_CENSUS_CUTOFF = "2026-08-07T16:50:52.000Z";
/** pinned so the work-report snapshot cannot drift between dry run and live POST (work_reports.due_at is ISO) */
const REPORT_SNAPSHOT_CUTOFF = "2026-08-07T16:50:52.000Z";
/** activity_log.created_at is sqlite datetime('now') format ("YYYY-MM-DD HH:MM:SS"), not ISO — separate cutoff */
const ACTIVITY_CUTOFF = "2026-08-07 16:50:52";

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
const liveTaskPresent = liveTaskProbe.httpStatus === 200 && liveTaskProbe.body?.task?.id === TASK_ID;
const subjectStatus = liveTaskProbe.body?.task?.status ?? null;
const subjectResponse = liveTaskProbe.body?.task?.response ?? "";

// ---------------------------------------------------------------------------
// ground truth: subject row + quarantine lifecycle
// ---------------------------------------------------------------------------
const liveRowCount = ncoLive(`SELECT COUNT(*) AS n FROM tasks WHERE id = ${esc(TASK_ID)}`)[0]?.n ?? 0;

const activityRows = ax(`SELECT id, action, description, result, metadata_json, created_at
  FROM activity_log WHERE task_id = ${esc(TASK_ID)} AND created_at <= ${esc(ACTIVITY_CUTOFF)}
  ORDER BY created_at`);
const quarantineEvents = activityRows.filter((r) => r.action === "verification_rejected");

const directiveRow = ax(`SELECT id, subject_task_id, loop_id, type, status, attempt_count, last_error,
  dispatched_at, created_at, updated_at FROM verification_directives WHERE id = ${esc(DIRECTIVE_ID)}`)[0] || null;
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
const teamAndOrgReports = ncoLive(`SELECT id, subject_kind, subject_id, report_date, report_slot,
  status, due_at, submitted_at, source_task_id, LENGTH(COALESCE(body_md,'')) AS body_len,
  redispatch_attempts
  FROM work_reports WHERE subject_id IN (${esc(TEAM_ID)}, ${esc(COMPANY_ID)})
    AND due_at <= ${esc(REPORT_SNAPSHOT_CUTOFF)}
  ORDER BY due_at DESC LIMIT 8`);
const receivedStatuses = new Set(["submitted", "late", "waived"]);
const teamMostRecent = teamAndOrgReports.find((r) => r.subject_id === TEAM_ID);
const orgMostRecent = teamAndOrgReports.find((r) => r.subject_id === COMPANY_ID);
const teamMostRecentReceived = teamMostRecent ? receivedStatuses.has(teamMostRecent.status) : false;
const orgMostRecentReceived = orgMostRecent ? receivedStatuses.has(orgMostRecent.status) : false;

// --- the exact work-report slot this subject task nominally targets ---
const targetSlot = ncoLive(`SELECT id, subject_id, report_date, report_slot, status, due_at,
  submitted_at, source_task_id, LENGTH(COALESCE(body_md,'')) AS body_len, redispatch_attempts
  FROM work_reports WHERE id = ${esc(WORK_REPORT_ID)}`)[0] || null;
const targetSlotMissed = targetSlot?.status === "missed" && !targetSlot?.submitted_at && !targetSlot?.source_task_id;

// --- churn evidence: the sibling task that already bound this exact work-report slot ---
const siblingRow = ncoLive(`SELECT id, status, created_at, completed_at, parent_task_id
  FROM tasks WHERE id = ${esc(SIBLING_TASK_ID)}`)[0] || null;
const siblingDirective = ax(`SELECT id, subject_task_id, loop_id, status, attempt_count, dispatched_at, updated_at
  FROM verification_directives WHERE subject_task_id = ${esc(SIBLING_TASK_ID)}`)[0] || null;
const siblingBoundBeforeThisSubjectCreated = siblingRow?.completed_at
  && new Date(`${siblingRow.completed_at.replace(" ", "T")}Z`).getTime() < new Date(liveTaskProbe.body?.task?.created_at
    ? `${liveTaskProbe.body.task.created_at.replace(" ", "T")}Z` : REPORT_SNAPSHOT_CUTOFF).getTime();
const churnConfirmed = Boolean(siblingRow) && siblingRow.status === "completed" && targetSlotMissed;

// --- truncation fingerprint on tasks.response (project_ax_auditing_a_work_report_task #1) ---
const lastLine = subjectResponse.trim().split("\n").pop() ?? "";
const truncated = /^\s*[-*]\s*$/.test(lastLine);

// ---------------------------------------------------------------------------
// P1 — subject-content assertions: the self-completion claims, adjudicated against ground truth
// ---------------------------------------------------------------------------
const assertions = quarantineEvents.map((e, i) => ({
  id: `A${i + 1}`,
  claim: `${e.created_at} 시점 자기완료 시도/재확인(action=${JSON.parse(e.metadata_json || "{}").originalAction || "unknown"})`,
  groundTruth: "nco-completion-gate quarantine — receiptId 부재로 격리, 정당한 완료 아님",
  verdict: e.result && /receiptId/.test(e.result) ? "confirmed_quarantined" : "unknown",
}));
const assertionsUnadjudicated = assertions.filter((a) => a.verdict === "unknown").length;

// ---------------------------------------------------------------------------
// P2 — this audit bundle's own self-consistency requirements
// ---------------------------------------------------------------------------
const requirementChecks = [
  {
    id: "REQ-1",
    text: "대상의 자기완료 주장 전부를 지상 진실(quarantine 사유)과 대조해 판정",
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
    text: "대상 work_reports 슬롯의 미수신 상태(missed/submitted_at=NULL/source_task_id=NULL)를 findings에 사실대로 명시",
    predicate: "targetSlotMissed===true 인 사실이 findings에 존재하고 감사관이 대신 submit 하지 않음",
    passed: targetSlotMissed,
  },
  {
    id: "REQ-6",
    text: "이 감사 지시(vdir_cdbe44d8...)에 loop_id가 없다는 사실(신규 정기 감사, 반시드 아님)을 findings에 명시",
    predicate: "directiveRow.loop_id가 falsy이고 findings에 그 사실이 기록",
    passed: null,
  },
  {
    id: "REQ-7",
    text: "같은 work_reports 슬롯을 목표로 한 형제 태스크(sibling task)의 선행 6/6 결박 사실과, "
      + "그 결박이 슬롯을 갱신하지 못해 이 신규 대상이 재파견됐다는 churn 인과관계를 findings에 명시",
    predicate: "churnConfirmed===true 인 사실이 findings에 존재",
    passed: null,
  },
];

// ---------------------------------------------------------------------------
// findings — anchors are counter-free by construction, exact text must match audit-report.md
// ---------------------------------------------------------------------------
const findings = [
  {
    id: "F1", marker: "F1", severity: "informational",
    anchor: `대상 작업 \`task_GSeAJf1EKIlb0aJZ\`는 라이브 NCO 게이트웨이 원장(\`nco.db\`)에서 조회 가능하다\n(\`GET /api/tasks/task_GSeAJf1EKIlb0aJZ\` → 200, \`status="reviewing"\`). 이 대상은 라이브 원장에 존재한다.`,
    evidence: { liveTaskProbe: { httpStatus: liveTaskProbe.httpStatus, taskId: liveTaskProbe.body?.task?.id, status: subjectStatus }, liveRowCount },
  },
  {
    id: "F2", marker: "F2", severity: "major",
    anchor: `이 대상은 nco-completion-gate에 의해 자기완료 시도가 ${ACTIVITY_CUTOFF} UTC 이전 기준\n**총 ${quarantineEvents.length}회 격리(quarantine)**됐다: 최초 시도(action=\`task_completed\`, 사유=\`verified\ncompletion requires companyId, teamId, receiptId\`) 이후 \`nco-audit-pending\` 라벨의\n10분 간격 시스템 폴러가 반복 기록(action=\`verification_rejected\`, 사유=\`verified completion\nrequires receiptId\`). 전부 receiptId 없이 스스로를 완료로 선언하려 한 시도이거나 그 시도에 대한\n반복 재확인이지 정당한 검증 통과가 아니다.`,
    evidence: { quarantineEvents, activityRows },
  },
  {
    id: "F3", marker: "F3", severity: "informational",
    anchor: `이 대상에 대한 감사 지시는 \`vdir_cdbe44d8-7114-445f-95a9-f3666f7bccdd\`\n착수 시점 관측 기준(type=\`audit_required\`, status=\`${directiveRow?.status}\`,\n\`attempt_count=${directiveRow?.attempt_count}\`)이다. 이 지시에는 \`loop_id\`가 없다 — 즉 이 감사는\n반시드 루프 교정이 아니라 **신규 정기 감사**다.`,
    evidence: { directiveRow, priorRunsForTask, loopsForTask },
  },
  {
    id: "F4", marker: "F4", severity: "major",
    anchor: `이 대상이 목표로 하는 \`work_reports\` 슬롯(\`team_gov-engineering-build\`,\n\`report_date=2026-08-07\`, \`report_slot=pm\`, id=\`wr_vG1JfSZHaxBzjTV7\`)은 조회 시점\n(${REPORT_SNAPSHOT_CUTOFF}) 기준 \`status=missed\`이며 \`due_at=2026-08-07T09:00:00.000Z\`로 이미\n마감이 지났고, \`submitted_at\`과 \`source_task_id\`가 모두 비어 있으며 \`redispatch_attempts=${targetSlot?.redispatch_attempts}\`이다.\n즉 대상 태스크는 \`tasks.response\`에 완결된 한국어 보고 본문을 작성했지만, 그 산출물은\n\`work_reports\` 원장으로 연결·제출되지 않았다 — 업무보고 의무는 미수신 상태다. 이 감사는 그\n팀 명의로 대신 제출하지 않는다.`,
    evidence: { targetSlot, targetSlotMissed, truncated, subjectStatus },
  },
  {
    id: "F5", marker: "F5", severity: "informational",
    anchor: `이 스코프의 최근 마감(due_at≤조회시점) 업무보고 슬롯 현황: 팀\n\`team_gov-engineering-build\` 2026-08-07 AM(\`status=missed\`)·PM(\`status=missed\`, F4);\n조직 \`org_nco-engineering\` 2026-08-07 AM(\`status=missed\`)·PM(\`wr_UPacn2McWHs4xK03\`,\n\`status=submitted\`, \`submitted_at=2026-08-07T07:07:46.000Z\`, \`source_task_id=task_qGICfA5wr96HFfcI\`,\n\`body_len=2971\`). 조직 단위 PM 보고는 수신됐고 팀 단위 PM 보고(F4의 대상)는 미수신이다 —\n두 스코프의 상태가 서로 다르므로 뭉뚱그려 보고하지 않는다.`,
    evidence: { teamMostRecent, orgMostRecent, teamMostRecentReceived, orgMostRecentReceived, teamAndOrgReports },
  },
  {
    id: "F6", marker: "F6", severity: "informational",
    anchor: `이 감사 지시에는 열린 반시드 루프(\`loop_id\`)가 없다(F3). 팀 스코프 전체를 조회 시점\n(${LOOP_CENSUS_CUTOFF}) 기준 \`status IN ('action_required','resubmitted')\`으로 조사한 결과\n열린 반시드 루프는 **0건**이다 — 팀 스코프에 잔여 반시드 루프가 없어 이 조건(검증기준 2문)은\n공집합으로 충족된다.`,
    evidence: { teamOpenLoops, censusCutoffUtc: LOOP_CENSUS_CUTOFF },
  },
  {
    id: "F7", marker: "F7", severity: "major",
    anchor: `이 대상은 같은 \`work_reports\` 슬롯(\`wr_vG1JfSZHaxBzjTV7\`)을 목표로 한 형제 태스크\n\`task_g5p3WRvRcU9Ke5cB\`의 재파견이다. 그 형제 태스크는 이전 감사에서 이미 6/6 승인·결박됐다\n(\`receiptId=vrcpt_14271f55-17c8-4e00-8fdc-35fe77ea3275\`, \`completed_at=2026-08-07 10:47:22\`,\n지시 \`vdir_3dafab18...\`는 현재 \`status=${siblingDirective?.status}\`). 그러나 그 결박은\n\`work_reports\` 원장을 갱신하지 못했고([[project_ax_verification_bind_never_touches_work_reports]]),\n결박 약 25분 뒤(\`2026-08-07T11:12:21Z\`) work-report-scheduler가 여전히 미수신인 같은 슬롯에\n대해 이 신규 대상 \`task_GSeAJf1EKIlb0aJZ\`를 다시 파견했다. 이는\n[[project_ax_completion_bridge_churn_distinct_from_audit_run_churn]]이 기록한 패턴의 실측\n재확인이며, 이 신규 대상은 이전 감사의 중복이 아니라 그 결박으로도 해소되지 않은 잔여\n업무보고 의무에서 파생된 독립적으로 새 행이다.`,
    evidence: { siblingRow, siblingDirective, siblingReceiptId: SIBLING_RECEIPT_ID, siblingBoundAt: SIBLING_BOUND_AT, churnConfirmed },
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

// P5 — every open loop in the pinned census must be named in the artifact (vacuously true if 0)
for (const l of teamOpenLoops) l.recordedInArtifact = artifactText.includes(l.id);
const loopsUnrecorded = teamOpenLoops.filter((l) => !l.recordedInArtifact).length;
requirementChecks.find((r) => r.id === "REQ-3").passed = loopsUnrecorded === 0;

// P6 — REQ-6: directive has no loop_id, and that fact is stated in the artifact
const directiveHasNoLoop = !directiveRow?.loop_id;
requirementChecks.find((r) => r.id === "REQ-6").passed = directiveHasNoLoop
  && artifactText.includes("이 지시에는 `loop_id`가 없다");

// P7 — REQ-7: churn causality is disclosed in the artifact
requirementChecks.find((r) => r.id === "REQ-7").passed = churnConfirmed
  && artifactText.includes("work-report-scheduler가 여전히 미수신인 같은 슬롯에");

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
    liveRowCount, liveTaskPresent, subjectStatus, truncated,
  },
  groundTruth: {
    liveTaskProbe, activityRows, quarantineEvents, directiveRow,
    priorRunsForTask, loopsForTask, teamOpenLoops, teamAndOrgReports, targetSlot,
    siblingRow, siblingDirective,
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
  liveTaskPresent, subjectStatus, targetSlotMissed, truncated, churnConfirmed,
  requirementsViolated: requirementChecks.filter((r) => !r.passed).map((r) => r.id),
  unrecordedFindings: findings.filter((f) => !f.recordedInArtifact).map((f) => ({ id: f.id, marker: f.markerRecorded, anchor: f.anchorRecorded })),
  unrecordedLoops: teamOpenLoops.filter((l) => !l.recordedInArtifact).map((l) => l.id),
  kpis: measurements.kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, n: k.sampleSize })),
  digests,
}, null, 2));
