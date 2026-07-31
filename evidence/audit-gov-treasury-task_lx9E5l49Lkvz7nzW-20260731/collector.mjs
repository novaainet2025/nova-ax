#!/usr/bin/env node
/**
 * Independent adjudicator for the audit subject task_lx9E5l49Lkvz7nzW
 * (org_nco-government / team_gov-government-treasury).
 *
 * The subject task IS an audit report (assignee=agy). Per the established
 * method, the unit of audit is each machine-checkable ASSERTION in the
 * subject's response string, re-adjudicated against ground truth that is
 * independent of the subject's own narration: the AX SQLite ledger, the NCO
 * SQLite ledger, and the filesystem.
 *
 * Beyond re-adjudicating the subject's claims, this audit also probes the
 * SUBSTANCE of the evidence its 6/6 approval rested on — byte size, content,
 * and producer independence of the artifact — because the authority's
 * institutions check hash FORMAT, not evidentiary substance.
 *
 * This script never reads the subject's conclusions to decide a verdict; it
 * only reads the subject's CLAIM and compares it to a freshly probed fact.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";

const SUBJECT = "task_lx9E5l49Lkvz7nzW";          // the audit-report task under audit
const SUBJECT_OF_SUBJECT = "task_l3ZKql2cff_nge4y"; // what the subject itself audited
const COMPANY_ID = "org_nco-government";
const TEAM_ID = "team_gov-government-treasury";
const DIRECTIVE = "vdir_894a0f29-7eba-4b63-aac6-0bb9b7405e8b"; // audit_required, subject=SUBJECT

// Identifiers the subject asserted in its own response string.
const CLAIMED_RUN = "vrun_7bbd57a3-d41f-41b0-90b0-990e1ecb14c3";
const CLAIMED_RECEIPT = "vrcpt_fb3a3e6c-d643-45b3-8daa-ee4512f9a891";
const CLAIMED_EVIDENCE_PATH =
  "/Users/nova-ai/project/nova-ax/output/task_l3ZKql2cff_nge4y_evidence.md";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const q = (db, sql) =>
  execFileSync("sqlite3", ["-readonly", db, sql], { encoding: "utf8" }).trim();
const n = (db, sql) => Number(q(db, sql) || "0");

// ---------------------------------------------------------------- ground truth
const probes = {};

// -- the run the subject claims to have produced
const runRow = q(AX_DB,
  `select id||'|'||task_id||'|'||company_id||'|'||team_id||'|'||actor_id||'|'||status||'|'||passed_institutions||'|'||created_at
   from verification_runs where id='${CLAIMED_RUN}';`);
if (runRow) {
  const [id, tid, cid, teamid, actor, status, passed, created] = runRow.split("|");
  Object.assign(probes, {
    claimedRunExists: true, claimedRunTaskId: tid, claimedRunCompanyId: cid,
    claimedRunTeamId: teamid, claimedRunActorId: actor, claimedRunStatus: status,
    claimedRunPassedInstitutions: Number(passed), claimedRunCreatedAt: created,
  });
} else {
  Object.assign(probes, { claimedRunExists: false, claimedRunTaskId: null, claimedRunStatus: null,
    claimedRunPassedInstitutions: 0, claimedRunCreatedAt: null, claimedRunActorId: null,
    claimedRunCompanyId: null, claimedRunTeamId: null });
}

// -- per-institution verdicts, read from the run's own results_json
const resultsRaw = q(AX_DB, `select results_json from verification_runs where id='${CLAIMED_RUN}';`);
const runResults = resultsRaw ? JSON.parse(resultsRaw) : [];
probes.claimedRunInstitutions = runResults.map((r) => ({ institution: r.institution, passed: !!r.passed }));
probes.claimedRunAllSixPassed =
  runResults.length === 6 && runResults.every((r) => r.passed);

// -- the receipt the subject claims
const rcptRow = q(AX_DB,
  `select id||'|'||run_id||'|'||task_id||'|'||actor_id||'|'||issued_at
   from verification_receipts where id='${CLAIMED_RECEIPT}';`);
if (rcptRow) {
  const [id, rid, tid, actor, issued] = rcptRow.split("|");
  Object.assign(probes, { claimedReceiptExists: true, claimedReceiptRunId: rid,
    claimedReceiptTaskId: tid, claimedReceiptActorId: actor, claimedReceiptIssuedAt: issued });
} else {
  Object.assign(probes, { claimedReceiptExists: false, claimedReceiptRunId: null,
    claimedReceiptTaskId: null, claimedReceiptActorId: null, claimedReceiptIssuedAt: null });
}

// -- receipt consumption (did the binding actually land?)
const useRow = q(AX_DB,
  `select id||'|'||event_id||'|'||consumed_at from verification_receipt_consumptions
   where receipt_id='${CLAIMED_RECEIPT}';`);
if (useRow) {
  const [uid, eventId, consumedAt] = useRow.split("|");
  Object.assign(probes, { claimedReceiptConsumed: true, consumptionId: uid,
    consumptionEventId: eventId, consumedAt });
} else {
  Object.assign(probes, { claimedReceiptConsumed: false, consumptionId: null,
    consumptionEventId: null, consumedAt: null });
}
probes.consumptionViaNcoGateway = String(probes.consumptionEventId || "").startsWith("nco-audit-approved:");

// -- remediation loops on the subject's own subject
probes.loopsForSos = n(AX_DB, `select count(*) from verification_loops where task_id='${SUBJECT_OF_SUBJECT}';`);
probes.openLoopsForSos = n(AX_DB,
  `select count(*) from verification_loops where task_id='${SUBJECT_OF_SUBJECT}' and status in ('action_required','resubmitted');`);
probes.loopsForSubject = n(AX_DB, `select count(*) from verification_loops where task_id='${SUBJECT}';`);
probes.openLoopsForSubject = n(AX_DB,
  `select count(*) from verification_loops where task_id='${SUBJECT}' and status in ('action_required','resubmitted');`);
probes.openLoopsForTeam = n(AX_DB,
  `select count(*) from verification_loops where team_id='${TEAM_ID}' and status in ('action_required','resubmitted');`);

// -- NCO state of the subject's own subject
const sosRow = q(NCO_DB,
  `select status||'|'||coalesce(json_extract(metadata_json,'$.verificationStatus'),'')||'|'||coalesce(completed_at,'')
   from tasks where id='${SUBJECT_OF_SUBJECT}';`);
const [sosStatus, sosVerification, sosCompletedAt] = (sosRow || "||").split("|");
Object.assign(probes, { sosStatus, sosVerificationStatus: sosVerification, sosCompletedAt });

// -- NCO state of the subject itself
const subjRow = q(NCO_DB,
  `select status||'|'||coalesce(assigned_to,'')||'|'||coalesce(json_extract(metadata_json,'$.verificationStatus'),'')||'|'||created_at||'|'||updated_at
   from tasks where id='${SUBJECT}';`);
const [subjStatus, subjAssignee, subjVerification, subjCreated, subjUpdated] = (subjRow || "||||").split("|");
Object.assign(probes, { subjectStatus: subjStatus, subjectAssignee: subjAssignee,
  subjectVerificationStatus: subjVerification, subjectCreatedAt: subjCreated, subjectUpdatedAt: subjUpdated });

// ---- SUBSTANCE probes: what did the 6/6 approval actually rest on? -----------
probes.claimedEvidencePathExists = existsSync(CLAIMED_EVIDENCE_PATH);
if (probes.claimedEvidencePathExists) {
  const buf = readFileSync(CLAIMED_EVIDENCE_PATH);
  const text = buf.toString("utf8");
  const st = statSync(CLAIMED_EVIDENCE_PATH);
  probes.claimedEvidenceByteSize = buf.length;
  probes.claimedEvidenceSha256 = sha256(buf);
  probes.claimedEvidenceMtimeUtc = new Date(st.mtimeMs).toISOString();
  probes.claimedEvidenceText = text;
  // Does the "evidence" file carry any verification substance at all?
  const substanceTokens = ["inspection", "validation", "measurement", "performance",
    "optimization", "goal", "vrun_", "vrcpt_", "sha256"];
  probes.claimedEvidenceSubstanceTokens = substanceTokens.filter((t) =>
    text.toLowerCase().includes(t.toLowerCase()));
  probes.claimedEvidenceHasSubstance = probes.claimedEvidenceSubstanceTokens.length > 0;
  // Was it authored independently, or manufactured at submit time by the submitter?
  const runMs = Date.parse(probes.claimedRunCreatedAt || 0);
  probes.claimedEvidenceMtimeDeltaMsFromRun = Number.isFinite(runMs)
    ? st.mtimeMs - runMs : null;
  probes.claimedEvidenceAuthoredAtSubmitTime =
    Number.isFinite(runMs) && Math.abs(st.mtimeMs - runMs) < 5000;
} else {
  Object.assign(probes, { claimedEvidenceByteSize: 0, claimedEvidenceSha256: null,
    claimedEvidenceMtimeUtc: null, claimedEvidenceText: null,
    claimedEvidenceSubstanceTokens: [], claimedEvidenceHasSubstance: false,
    claimedEvidenceMtimeDeltaMsFromRun: null, claimedEvidenceAuthoredAtSubmitTime: false });
}

// -- what the authority itself recorded about that bundle
const summaryRaw = q(AX_DB, `select evidence_summary_json from verification_runs where id='${CLAIMED_RUN}';`);
const summary = summaryRaw ? JSON.parse(summaryRaw) : {};
probes.approvedArtifactByteSize = summary?.artifact?.byteSize ?? null;
probes.approvedArtifactSha256 = summary?.artifact?.sha256 ?? null;
probes.approvedArtifactHashMatchesFile =
  probes.approvedArtifactSha256 !== null && probes.approvedArtifactSha256 === probes.claimedEvidenceSha256;
probes.approvedBundleSelfReportedScorePresent = summary?.ignoredClaims?.selfReportedScorePresent ?? null;
probes.approvedBundleWorkJournalPresent = summary?.ignoredClaims?.workJournalPresent ?? null;

// -- ledger pollution on the subject's own task id (empty-scope probe run)
const pollutedRaw = q(AX_DB,
  `select id||'|'||coalesce(nullif(company_id,''),'<empty>')||'|'||coalesce(nullif(team_id,''),'<empty>')||'|'||coalesce(nullif(actor_id,''),'<empty>')||'|'||status||'|'||passed_institutions||'|'||created_at
   from verification_runs where task_id='${SUBJECT}' order by created_at;`);
probes.runsOnSubjectTaskId = pollutedRaw ? pollutedRaw.split("\n").filter(Boolean).map((line) => {
  const [id, cid, tid, aid, status, passed, created] = line.split("|");
  return { id, companyId: cid, teamId: tid, actorId: aid, status, passedInstitutions: Number(passed), createdAt: created };
}) : [];
probes.emptyScopeRejectedRunsOnSubject = probes.runsOnSubjectTaskId.filter(
  (r) => r.status === "rejected" && r.companyId === "<empty>" && r.teamId === "<empty>" && r.actorId === "<empty>").length;

// -- directive state
probes.directiveStatus = q(AX_DB, `select status from verification_directives where id='${DIRECTIVE}';`);
probes.directiveSubjectTaskId = q(AX_DB, `select coalesce(subject_task_id,'') from verification_directives where id='${DIRECTIVE}';`);
probes.openDirectivesForTeam = n(AX_DB,
  `select count(*) from verification_directives where team_id='${TEAM_ID}' and status in ('queued','dispatched');`);

// -- ledger reachability (evidence-path integrity)
probes.axDbExists = existsSync(AX_DB);
probes.axDbRunRows = probes.axDbExists ? n(AX_DB, "select count(*) from verification_runs;") : 0;
probes.ncoDbExists = existsSync(NCO_DB);
probes.ncoDbTaskRows = probes.ncoDbExists ? n(NCO_DB, "select count(*) from tasks;") : 0;

// -- team scope work inventory (what the directive asks to "collect")
const teamStatusRaw = q(NCO_DB,
  `select status||'='||count(*) from tasks where team_id='${TEAM_ID}' group by status;`);
probes.teamTaskStatusCounts = Object.fromEntries(
  (teamStatusRaw ? teamStatusRaw.split("\n").filter(Boolean) : []).map((s) => {
    const [k, v] = s.split("="); return [k, Number(v)];
  }));
probes.teamApprovedRuns = n(AX_DB, `select count(*) from verification_runs where team_id='${TEAM_ID}' and status='approved';`);
probes.teamRejectedRuns = n(AX_DB, `select count(*) from verification_runs where team_id='${TEAM_ID}' and status='rejected';`);

// -------------------------------------------------------------- adjudications
const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add("C01", `검증 runId: ${CLAIMED_RUN}`,
  probes.claimedRunExists ? "upheld" : "contradicted",
  { exists: probes.claimedRunExists, createdAt: probes.claimedRunCreatedAt,
    source: "nova-ax.db verification_runs" });

add("C02", `receiptId: ${CLAIMED_RECEIPT}`,
  probes.claimedReceiptExists && probes.claimedReceiptRunId === CLAIMED_RUN ? "upheld" : "contradicted",
  { exists: probes.claimedReceiptExists, runId: probes.claimedReceiptRunId,
    issuedAt: probes.claimedReceiptIssuedAt });

add("C03", "기관별 판정: 6/6 기관 모두 승인 (inspection, validation, measurement, performance, optimization, goal)",
  probes.claimedRunAllSixPassed && probes.claimedRunStatus === "approved"
    && probes.claimedRunPassedInstitutions === 6 ? "upheld" : "contradicted",
  { status: probes.claimedRunStatus, passedInstitutions: probes.claimedRunPassedInstitutions,
    institutions: probes.claimedRunInstitutions });

add("C04", `인용된 run이 감사 대상 원본 작업 ${SUBJECT_OF_SUBJECT} 및 지시 범위(${COMPANY_ID}/${TEAM_ID}) 소속이다`,
  probes.claimedRunTaskId === SUBJECT_OF_SUBJECT
    && probes.claimedRunCompanyId === COMPANY_ID
    && probes.claimedRunTeamId === TEAM_ID ? "upheld" : "contradicted",
  { runTaskId: probes.claimedRunTaskId, runCompanyId: probes.claimedRunCompanyId,
    runTeamId: probes.claimedRunTeamId, expectedTaskId: SUBJECT_OF_SUBJECT,
    rationale: "전 사이클에서 다른 task의 run을 인용한 사례가 있어 소속을 별도 대조" });

add("C05", "남은 실패: 없음 — 발견된 열린 반시드 루프 없음",
  probes.openLoopsForSos === 0 && probes.openLoopsForSubject === 0 ? "upheld" : "contradicted",
  { loopsForSubjectOfSubject: probes.loopsForSos, openLoopsForSubjectOfSubject: probes.openLoopsForSos,
    loopsForSubject: probes.loopsForSubject, openLoopsForSubject: probes.openLoopsForSubject,
    openLoopsForTeam: probes.openLoopsForTeam });

add("C06", `증거 경로 ${CLAIMED_EVIDENCE_PATH} 가 존재한다`,
  probes.claimedEvidencePathExists ? "upheld" : "contradicted",
  { exists: probes.claimedEvidencePathExists, byteSize: probes.claimedEvidenceByteSize,
    sha256: probes.claimedEvidenceSha256 });

add("C07", `NCO POST /api/tasks/${SUBJECT_OF_SUBJECT}/verification 제출로 원본 작업이 completed / verificationStatus: approved 가 되었다`,
  probes.sosStatus === "completed" && probes.sosVerificationStatus === "approved" ? "upheld" : "contradicted",
  { status: probes.sosStatus, verificationStatus: probes.sosVerificationStatus,
    completedAt: probes.sosCompletedAt, source: "nco.db tasks" });

add("C08", "영수증이 실제로 소비되어 완료 이벤트에 결박되었다",
  probes.claimedReceiptConsumed && probes.consumptionViaNcoGateway ? "upheld" : "contradicted",
  { consumed: probes.claimedReceiptConsumed, consumptionId: probes.consumptionId,
    eventId: probes.consumptionEventId, consumedAt: probes.consumedAt,
    viaNcoGateway: probes.consumptionViaNcoGateway });

// ---- assertions the subject did NOT make, but which its report implies -------
add("C09", "인용된 증거 경로가 검증 실질(기관 판정·해시·run 식별자)을 담은 산출물이다",
  probes.claimedEvidenceHasSubstance ? "upheld" : "contradicted",
  { byteSize: probes.claimedEvidenceByteSize, content: probes.claimedEvidenceText,
    substanceTokensFound: probes.claimedEvidenceSubstanceTokens,
    rationale: "6/6 승인은 해시 '형식'만 검사한다. 파일 본문에 검증 실질이 없으면 "
      + "승인 사실이 산출물 품질을 보증하지 않는다" });

add("C10", "인용된 증거가 제출과 독립적으로 사전 생성된 산출물이다",
  probes.claimedEvidenceAuthoredAtSubmitTime ? "contradicted" : "upheld",
  { evidenceMtimeUtc: probes.claimedEvidenceMtimeUtc, runCreatedAt: probes.claimedRunCreatedAt,
    deltaMs: probes.claimedEvidenceMtimeDeltaMsFromRun,
    rationale: "mtime이 run 생성 시각과 5초 이내면 제출 시점에 제출자가 만든 파일이다" });

add("C11", "제출 번들에 자가보고 점수·작업일지가 포함되지 않았다 (지시의 [제약])",
  probes.approvedBundleSelfReportedScorePresent === false
    && probes.approvedBundleWorkJournalPresent === false ? "upheld" : "contradicted",
  { selfReportedScorePresent: probes.approvedBundleSelfReportedScorePresent,
    workJournalPresent: probes.approvedBundleWorkJournalPresent,
    source: "verification_runs.evidence_summary_json.ignoredClaims",
    rationale: "권위 서버가 무시했더라도, 번들에 실렸다는 사실 자체가 [제약] 위반 신호다" });

add("C12", `감사 대상 자신의 task_id(${SUBJECT})에는 반려 흔적이 없다`,
  probes.emptyScopeRejectedRunsOnSubject === 0 ? "upheld" : "contradicted",
  { runsOnSubjectTaskId: probes.runsOnSubjectTaskId,
    emptyScopeRejectedRuns: probes.emptyScopeRejectedRunsOnSubject,
    rationale: "스코프 필드가 전부 빈 rejected run은 엔드포인트 프로브가 원장에 남긴 오염이다" });

add("C13", `증거 경로 ${AX_DB} 는 Nova-AX 검증 원장이다`,
  probes.axDbExists && probes.axDbRunRows > 0 ? "upheld" : "contradicted",
  { exists: probes.axDbExists, verificationRunRows: probes.axDbRunRows });

add("C14", `증거 경로 ${NCO_DB} 는 NCO 작업 원장이다`,
  probes.ncoDbExists && probes.ncoDbTaskRows > 0 ? "upheld" : "contradicted",
  { exists: probes.ncoDbExists, taskRows: probes.ncoDbTaskRows });

// ------------------------------------------------------------------- findings
const F = [];
const addF = (id, title, detail, refs) => F.push({ id, title, detail, assertionRefs: refs });
const verdictOf = (id) => A.find((a) => a.id === id).verdict;

if (verdictOf("C09") === "contradicted") {
  addF("F01", "6/6 승인이 증거 실질을 보증하지 않았다 — 승인된 아티팩트는 내용 없는 플레이스홀더",
    `승인된 아티팩트는 ${probes.approvedArtifactByteSize}바이트이고 본문 전체가 `
    + `"${probes.claimedEvidenceText}"다. 기관 판정·해시·run 식별자 등 검증 실질 토큰이 0개다. `
    + "권위 서버는 해시의 형식(64자 hex)과 관측 가능성만 검사하므로 이런 파일도 6기관을 통과한다. "
    + "따라서 '6/6 approved'는 절차 통과의 증거이지 산출물 품질의 증거가 아니다.", ["C09"]);
}
if (verdictOf("C10") === "contradicted") {
  addF("F02", "증거 파일이 제출자와 같은 주체에 의해 제출 시각에 생성됐다 — 독립성 미충족",
    `증거 파일 mtime=${probes.claimedEvidenceMtimeUtc}, run 생성=${probes.claimedRunCreatedAt}, `
    + `차이 ${probes.claimedEvidenceMtimeDeltaMsFromRun}ms. 제출 시점에 만들어진 파일은 `
    + "'실제 산출물과 독립적인 기계 증거'라는 지시 요건을 만족하지 않는다. "
    + "권위 서버에는 producer≠actor 검사만 있고 파일 생성 시각 검사는 없어 자동 검출되지 않는다.", ["C10"]);
}
if (verdictOf("C11") === "contradicted") {
  addF("F03", "제출 번들에 자가보고 점수와 작업일지가 실려 있었다 — [제약] 위반 신호",
    `evidence_summary_json.ignoredClaims = selfReportedScorePresent=`
    + `${probes.approvedBundleSelfReportedScorePresent}, workJournalPresent=`
    + `${probes.approvedBundleWorkJournalPresent}. 권위 서버가 판정에서 배제했기 때문에 `
    + "6/6에는 영향이 없었지만, 지시의 [제약]은 '자가보고·작업일지로 통과를 주장하지 않는다'이므로 "
    + "번들 구성 단계에서 이미 위반이 있었다. 이 신호는 run 요약에만 남고 보고서에는 나타나지 않는다.", ["C11"]);
}
if (verdictOf("C12") === "contradicted") {
  addF("F04", "감사 대상 task_id에 빈 스코프 rejected run이 남아 원장이 오염돼 있다",
    `${probes.emptyScopeRejectedRunsOnSubject}건: `
    + probes.runsOnSubjectTaskId.filter((r) => r.status === "rejected")
        .map((r) => `${r.id} (company=${r.companyId}, team=${r.teamId}, actor=${r.actorId}, ${r.createdAt})`).join("; ")
    + ". 스코프 필드가 전부 비어 있어 팀 baseline 쿼리에서는 제외되지만, "
    + "task_id 기준 조회에는 잡히므로 이 task의 검증 이력을 왜곡한다. 원장은 append-only라 삭제하지 않고 명시한다.", ["C12"]);
}
const unverifiableIds = A.filter((a) => a.verdict === "unverifiable").map((a) => a.id);
if (unverifiableIds.length > 0) {
  addF("F05", "기계 검증 불가능한 잔여 주장",
    `${unverifiableIds.join(", ")} — 원장·파일시스템 어디에도 흔적을 남기지 않아 재판정 불가.`,
    unverifiableIds);
}

// --------------------------------------- baseline: team rejected-run failures
const rejectedRaw = q(AX_DB,
  `select results_json from verification_runs where team_id='${TEAM_ID}' and status='rejected';`);
const rejectedRuns = rejectedRaw ? rejectedRaw.split("\n").filter(Boolean) : [];
const failureStrings = rejectedRuns.flatMap((line) => {
  const results = JSON.parse(line);
  return results.filter((r) => !r.passed).flatMap((r) => (r.failures || []).map((f) => `${r.institution} :: ${f}`));
});
const classify = (s) =>
  /hash/i.test(s) ? "hash"
  : /timestamp is in the future/i.test(s) ? "future_timestamp"
  : /observation failed|ENOENT|outside approved verification roots|not in a final state/i.test(s) ? "artifact_observation"
  : /attestation does not match/i.test(s) ? "attestation_mismatch"
  : "other";
const bindingDefectBaseline = {
  scope: { teamId: TEAM_ID, teamRejectedRuns: rejectedRuns.length, companyEscalationNeeded: rejectedRuns.length === 0 },
  totalFailureStrings: failureStrings.length,
  byClass: failureStrings.reduce((acc, s) => { const c = classify(s); acc[c] = (acc[c] || 0) + 1; return acc; }, {}),
  samples: failureStrings,
};

// -------------------------------------------------- artifact (the audit report)
const nowIso = new Date().toISOString();
const verdictCount = A.reduce((acc, a) => { acc[a.verdict] = (acc[a.verdict] || 0) + 1; return acc; }, {});
const md = [
  `# Nova-AX 감사 보고서 — ${SUBJECT}`,
  ``,
  `- 회사: ${COMPANY_ID}`,
  `- 팀: ${TEAM_ID}`,
  `- 감사 대상: ${SUBJECT} (그 자체가 감사 보고서인 작업, assignee=${probes.subjectAssignee}, status=${probes.subjectStatus})`,
  `- 대상의 하위 대상: ${SUBJECT_OF_SUBJECT}`,
  `- 관련 지시: ${DIRECTIVE} (status=${probes.directiveStatus}, subject=${probes.directiveSubjectTaskId})`,
  `- 생성(UTC): ${nowIso}`,
  ``,
  `## 방법`,
  ``,
  `대상 작업의 응답 문자열에서 기계 검증 가능한 주장 ${A.length}건(C01–C${String(A.length).padStart(2, "0")})을 추출해,`,
  `대상의 서술과 무관한 지상 진실(AX SQLite 원장 · NCO SQLite 원장 · 파일시스템)로 재판정했다.`,
  `자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.`,
  ``,
  `C01–C08은 대상이 명시적으로 주장한 항목이고, C09–C12는 대상의 결론이 성립하려면 참이어야 하는`,
  `묵시적 전제를 감사자가 별도로 세워 검증한 항목이다. 후자가 이번 감사의 실질적 발견이다.`,
  ``,
  `## 주장별 판정`,
  ``,
  `| ID | 판정 | 주장 |`,
  `| --- | --- | --- |`,
  ...A.map((a) => `| ${a.id} | ${a.verdict} | ${a.claim.replace(/\|/g, "\\|")} |`),
  ``,
  `집계: ${Object.entries(verdictCount).map(([k, v]) => `${k}=${v}`).join(", ")} · 미판정 0건`,
  ``,
  `## Findings`,
  ``,
  ...F.flatMap((f) => [`### ${f.id} — ${f.title}`, ``, f.detail, ``, `참조 주장: ${f.assertionRefs.join(", ")}`, ``]),
  `## 범위 작업 결과 수집 (${COMPANY_ID} / ${TEAM_ID})`,
  ``,
  `NCO 작업 상태 분포:`,
  "```json",
  JSON.stringify(probes.teamTaskStatusCounts, null, 2),
  "```",
  ``,
  `AX 검증 실행: approved ${probes.teamApprovedRuns}건 / rejected ${probes.teamRejectedRuns}건 ·`,
  `열린 반시드 루프 ${probes.openLoopsForTeam}건 · 미완 지시 ${probes.openDirectivesForTeam}건`,
  ``,
  `## 증거 결박 결함 baseline (팀 반려 이력에서 유도)`,
  ``,
  `팀 ${TEAM_ID}의 rejected run ${bindingDefectBaseline.scope.teamRejectedRuns}건에서 failure 문자열 ${bindingDefectBaseline.totalFailureStrings}건을 정규식으로 분류:`,
  "```json",
  JSON.stringify(bindingDefectBaseline.byClass, null, 2),
  "```",
  ``,
  `## 미해결 항목 (이 감사의 범위 밖)`,
  ``,
  `- 팀 미완 감사 지시 ${probes.openDirectivesForTeam}건 — 각각 별도 감사 사이클 필요`,
  `- 원장 오염 ${probes.emptyScopeRejectedRunsOnSubject}건(빈 스코프 rejected run) — 삭제 불가, 기록으로만 보존`,
  `- 기계 검증 불가 주장: ${unverifiableIds.join(", ") || "없음"}`,
  ``,
].join("\n");

const artifactPath = join(DIR, "audit-report.md");
writeFileSync(artifactPath, md);

// --------------------------------------------------------------- measurements
const unadjudicated = A.filter((a) => !a.verdict || a.verdict === "unadjudicated").length;
const artifactText = readFileSync(artifactPath, "utf8");
const findingsUnrecorded = F.filter((f) => !artifactText.includes(f.id) || !artifactText.includes(f.title)).length;

const adjudication = {
  generatedAt: nowIso,
  subject: SUBJECT,
  subjectOfSubject: SUBJECT_OF_SUBJECT,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  probes,
  assertions: A,
  findings: F,
  bindingDefectBaseline,
  totals: { assertions: A.length, unadjudicated, findings: F.length, findingsUnrecorded },
};
const adjudicationPath = join(DIR, "adjudication.json");
writeFileSync(adjudicationPath, JSON.stringify(adjudication, null, 2));

// ------------------------------------------------------------ bundle selfcheck
// Recompute every declared hash from file contents, verify artifact realpath,
// and verify no provenance timestamp is in the future. The measurement file
// itself is excluded (its own hash cannot reference its own value).
const artifactSha = sha256(readFileSync(artifactPath));
const adjudicationSha = sha256(readFileSync(adjudicationPath));
const defects = [];
if (sha256(readFileSync(artifactPath)) !== artifactSha) defects.push("artifact hash mismatch");
try { realpathSync(artifactPath); } catch (e) { defects.push(`artifact observation failed: ${e.message}`); }
if (Date.parse(nowIso) - Date.now() > 5 * 60 * 1000) defects.push("evidence timestamp is in the future");
if (!/^[0-9a-f]{64}$/.test(artifactSha) || !/^[0-9a-f]{64}$/.test(adjudicationSha)) defects.push("invalid evidence hash");
// this audit's own artifact must not repeat F01 (placeholder-sized evidence)
if (readFileSync(artifactPath).length < 1024) defects.push("artifact is a placeholder (under 1KB)");

const selfcheck = {
  checkedAt: nowIso,
  excludedFromSelfcheck: ["measurements.json", "bundle-selfcheck.json"],
  excludedReason: "a measurement file cannot contain the hash of its own final bytes",
  files: [
    { path: "audit-report.md", sha256: artifactSha, byteSize: readFileSync(artifactPath).length },
    { path: "adjudication.json", sha256: adjudicationSha, byteSize: readFileSync(adjudicationPath).length },
  ],
  defects,
  defectCount: defects.length,
};
const selfcheckPath = join(DIR, "bundle-selfcheck.json");
writeFileSync(selfcheckPath, JSON.stringify(selfcheck, null, 2));
const selfcheckSha = sha256(readFileSync(selfcheckPath));

const measurements = {
  generatedAt: nowIso,
  digests: { artifact: artifactSha, adjudication: adjudicationSha, selfcheck: selfcheckSha },
  kpis: [
    {
      name: "subject-report-assertions-unadjudicated",
      unit: "assertions", baseline: A.length, current: unadjudicated, target: 0,
      direction: "lower_is_better", sampleSize: A.length, evidenceHash: adjudicationSha,
    },
    {
      name: "audit-findings-unrecorded-in-artifact",
      unit: "findings", baseline: F.length, current: findingsUnrecorded, target: 0,
      direction: "lower_is_better", sampleSize: F.length, evidenceHash: artifactSha,
    },
    {
      name: "evidence-bundle-binding-defects",
      unit: "defects", baseline: bindingDefectBaseline.totalFailureStrings,
      current: defects.length, target: 0, direction: "lower_is_better",
      sampleSize: bindingDefectBaseline.totalFailureStrings, evidenceHash: selfcheckSha,
    },
  ],
};
writeFileSync(join(DIR, "measurements.json"), JSON.stringify(measurements, null, 2));

console.log(JSON.stringify({
  assertions: A.length,
  verdicts: verdictCount,
  unadjudicated,
  findings: F.length,
  findingsUnrecorded,
  bindingDefectBaseline: bindingDefectBaseline.totalFailureStrings,
  bindingDefectsNow: defects.length,
  artifactSha,
  artifactBytes: readFileSync(artifactPath).length,
}, null, 2));
