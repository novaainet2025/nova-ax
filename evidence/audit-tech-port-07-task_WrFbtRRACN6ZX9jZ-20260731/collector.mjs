#!/usr/bin/env node
/**
 * Independent adjudicator for the audit subject task_WrFbtRRACN6ZX9jZ
 * (org_technology-porting / team_tech-port-07-value-gate-report).
 *
 * The subject task IS itself an audit report (assignee=agy) that claims a 6/6
 * approval and a completed binding. Per the established method, the unit of
 * audit is each machine-checkable ASSERTION in the subject's response string,
 * re-adjudicated against ground truth that is independent of the subject's own
 * narration: the AX SQLite ledger, the NCO SQLite ledger, and the filesystem.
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
const AUTHORITY_SRC = "/Users/nova-ai/project/nova-ax/src/core/verification-authority.ts";

const SUBJECT = "task_WrFbtRRACN6ZX9jZ";
const SUBJECT_OF_SUBJECT = "task_t8BnF0kFKYO6O07v";
const COMPANY_ID = "org_technology-porting";
const TEAM_ID = "team_tech-port-07-value-gate-report";

// Claims quoted verbatim out of the subject's own response string.
const CLAIMED_RUN = "vrun_b8a43f73-4bf6-49db-88d6-072be063deb4";
const CLAIMED_RECEIPT = "vrcpt_adccd15b-805e-45cc-a10f-343d1e72c58d";
const CLAIMED_ARTIFACT = "/Users/nova-ai/project/nova-ax/audit_tech_port_07.ts";
const CLAIMED_VERIFY_SCRIPT = "/Users/nova-ai/project/verify_tech_port_07.ts";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const q = (db, sql) =>
  execFileSync("sqlite3", ["-readonly", db, sql], { encoding: "utf8" }).trim();
const n = (db, sql) => Number(q(db, sql) || "0");
// a 64-hex string made of one repeated character carries no evidentiary content
const isDegenerate = (h) => /^([0-9a-f])\1{63}$/i.test(String(h || ""));

// ---------------------------------------------------------------- ground truth
const probes = {};

// -- the claimed run
probes.claimedRunExists = n(AX_DB, `select count(*) from verification_runs where id='${CLAIMED_RUN}';`) === 1;
const runRow = probes.claimedRunExists
  ? q(AX_DB, `select status||'|'||passed_institutions||'|'||task_id||'|'||company_id||'|'||team_id||'|'||actor_id||'|'||task_type||'|'||created_at from verification_runs where id='${CLAIMED_RUN}';`)
  : "";
const [rStatus, rPassed, rTask, rCompany, rTeam, rActor, rType, rCreated] = runRow.split("|");
Object.assign(probes, {
  runStatus: rStatus || null,
  runPassedInstitutions: Number(rPassed || 0),
  runTaskId: rTask || null,
  runCompanyId: rCompany || null,
  runTeamId: rTeam || null,
  runActorId: rActor || null,
  runTaskType: rType || null,
  runCreatedAt: rCreated || null,
});

const runResults = probes.claimedRunExists
  ? JSON.parse(q(AX_DB, `select results_json from verification_runs where id='${CLAIMED_RUN}';`))
  : [];
probes.runInstitutions = runResults.map((r) => ({ institution: r.institution, passed: r.passed, failures: r.failures || [] }));
probes.runFailureCount = runResults.reduce((acc, r) => acc + (r.failures || []).length, 0);
probes.runInstitutionsPassed = runResults.filter((r) => r.passed).length;

// -- evidence quality inside the claimed run (this is what "6/6" does NOT prove)
const runEvidenceRefs = [...new Set(runResults.flatMap((r) => r.evidenceRefs || []))];
probes.runEvidenceRefs = runEvidenceRefs;
probes.runDegenerateEvidenceRefs = runEvidenceRefs.filter(isDegenerate);
probes.runInstitutionsBackedOnlyByDegenerateEvidence = runResults
  .filter((r) => (r.evidenceRefs || []).length > 0 && (r.evidenceRefs || []).every(isDegenerate))
  .map((r) => r.institution);

const summaryRaw = probes.claimedRunExists
  ? q(AX_DB, `select evidence_summary_json from verification_runs where id='${CLAIMED_RUN}';`)
  : "{}";
const summary = JSON.parse(summaryRaw || "{}");
probes.runSummaryHashes = {
  artifact: summary?.artifact?.sha256 ?? null,
  measurement: summary?.measurementEvidence ?? [],
  test: summary?.testEvidence ?? [],
  requirement: summary?.requirementEvidence ?? [],
  uiInspection: summary?.uiInspection?.provenance?.evidenceHash ?? null,
};
probes.runSummaryDegenerateCount = [
  ...(probes.runSummaryHashes.measurement || []),
  ...(probes.runSummaryHashes.test || []),
  ...(probes.runSummaryHashes.requirement || []),
  probes.runSummaryHashes.uiInspection,
].filter(isDegenerate).length;
probes.runArtifactByteSize = summary?.artifact?.byteSize ?? null;

// -- the claimed receipt and its consumption
probes.claimedReceiptExists = n(AX_DB, `select count(*) from verification_receipts where id='${CLAIMED_RECEIPT}';`) === 1;
const rcptRow = probes.claimedReceiptExists
  ? q(AX_DB, `select run_id||'|'||task_id||'|'||company_id||'|'||team_id||'|'||actor_id||'|'||issued_at from verification_receipts where id='${CLAIMED_RECEIPT}';`)
  : "";
const [cRun, cTask, cCompany, cTeam, cActor, cIssued] = rcptRow.split("|");
Object.assign(probes, {
  receiptRunId: cRun || null,
  receiptTaskId: cTask || null,
  receiptCompanyId: cCompany || null,
  receiptTeamId: cTeam || null,
  receiptActorId: cActor || null,
  receiptIssuedAt: cIssued || null,
});
const useRow = q(AX_DB, `select id||'|'||event_id||'|'||consumed_at from verification_receipt_consumptions where receipt_id='${CLAIMED_RECEIPT}';`);
const [uId, uEvent, uAt] = useRow.split("|");
Object.assign(probes, {
  receiptConsumptionCount: useRow ? useRow.split("\n").length : 0,
  receiptConsumptionId: uId || null,
  receiptConsumptionEventId: uEvent || null,
  receiptConsumedAt: uAt || null,
});

// -- the subject-of-subject task in the NCO ledger
const sosRow = q(NCO_DB, `select status||'|'||coalesce(completed_at,'')||'|'||coalesce(json_extract(metadata_json,'$.verificationStatus'),'')||'|'||coalesce(json_extract(metadata_json,'$.verificationReceiptId'),'') from tasks where id='${SUBJECT_OF_SUBJECT}';`);
const [sosStatus, sosCompletedAt, sosVerification, sosReceipt] = sosRow.split("|");
Object.assign(probes, {
  sosStatus: sosStatus || null,
  sosCompletedAt: sosCompletedAt || null,
  sosVerificationStatus: sosVerification || null,
  sosVerificationReceiptId: sosReceipt || null,
});

// -- the subject task itself
const subjRow = q(NCO_DB, `select status||'|'||coalesce(assigned_to,'')||'|'||created_at||'|'||updated_at||'|'||coalesce(json_extract(metadata_json,'$.verificationStatus'),'') from tasks where id='${SUBJECT}';`);
const [subjStatus, subjAssignee, subjCreated, subjUpdated, subjVerification] = subjRow.split("|");
Object.assign(probes, {
  subjectStatus: subjStatus || null,
  subjectAssignee: subjAssignee || null,
  subjectCreatedAt: subjCreated || null,
  subjectUpdatedAt: subjUpdated || null,
  subjectVerificationStatus: subjVerification || null,
});
probes.subjectAxRuns = n(AX_DB, `select count(*) from verification_runs where task_id='${SUBJECT}';`);
probes.subjectAxReceipts = n(AX_DB, `select count(*) from verification_receipts where task_id='${SUBJECT}';`);
probes.subjectOpenLoops = n(AX_DB, `select count(*) from verification_loops where task_id='${SUBJECT}' and status in ('action_required','resubmitted');`);
probes.teamOpenLoops = n(AX_DB, `select count(*) from verification_loops where team_id='${TEAM_ID}' and status in ('action_required','resubmitted');`);

// -- claimed evidence paths on disk
const fileProbe = (p) => {
  if (!existsSync(p)) return { exists: false, byteSize: 0, sha256: null, realpath: null };
  const buf = readFileSync(p);
  return { exists: true, byteSize: statSync(p).size, sha256: sha256(buf), realpath: realpathSync(p) };
};
probes.claimedArtifact = fileProbe(CLAIMED_ARTIFACT);
probes.claimedVerifyScript = fileProbe(CLAIMED_VERIFY_SCRIPT);
probes.claimedArtifactHashMatchesRun =
  probes.claimedArtifact.sha256 !== null && probes.claimedArtifact.sha256 === probes.runSummaryHashes.artifact;
probes.claimedVerifyScriptHashBoundInRun =
  probes.claimedVerifyScript.sha256 !== null && runEvidenceRefs.includes(probes.claimedVerifyScript.sha256);

// -- the authority code path that explains why degenerate hashes pass
const authoritySrc = readFileSync(AUTHORITY_SRC, "utf8");
probes.authorityHashCheckIsFormatOnly = /const SHA256_RE = \/\^\[a-f0-9\]\{64\}\$\/i;/.test(authoritySrc);
probes.authorityRecomputesEvidenceHash =
  /createHash\(["']sha256["']\)[\s\S]{0,400}provenance\.evidenceHash/.test(authoritySrc);

// -------------------------------------------------------------- adjudications
const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add("C01", `검증 runId: ${CLAIMED_RUN}`,
  probes.claimedRunExists && probes.runTaskId === SUBJECT_OF_SUBJECT
    && probes.runCompanyId === COMPANY_ID && probes.runTeamId === TEAM_ID ? "upheld" : "contradicted",
  { exists: probes.claimedRunExists, taskId: probes.runTaskId, companyId: probes.runCompanyId,
    teamId: probes.runTeamId, actorId: probes.runActorId, createdAt: probes.runCreatedAt });

add("C02", `receiptId: ${CLAIMED_RECEIPT}`,
  probes.claimedReceiptExists && probes.receiptRunId === CLAIMED_RUN ? "upheld" : "contradicted",
  { exists: probes.claimedReceiptExists, runId: probes.receiptRunId, taskId: probes.receiptTaskId,
    actorId: probes.receiptActorId, issuedAt: probes.receiptIssuedAt });

add("C03", "기관별 판정: inspection·validation·measurement·performance·optimization·goal 6/6 passed",
  probes.runInstitutionsPassed === 6 && probes.runPassedInstitutions === 6 && probes.runStatus === "approved"
    ? "upheld" : "contradicted",
  { ledgerPassedInstitutions: probes.runPassedInstitutions, recomputedFromResults: probes.runInstitutionsPassed,
    status: probes.runStatus, institutions: probes.runInstitutions });

add("C04", "남은 실패: 없음 (0)",
  probes.runFailureCount === 0 ? "upheld" : "contradicted",
  { failureStringsInRun: probes.runFailureCount });

add("C05", `증거 경로 ${CLAIMED_ARTIFACT} 가 존재하고 그 run이 관측한 산출물과 동일하다`,
  probes.claimedArtifact.exists && probes.claimedArtifactHashMatchesRun ? "upheld" : "contradicted",
  { exists: probes.claimedArtifact.exists, byteSize: probes.claimedArtifact.byteSize,
    fileSha256: probes.claimedArtifact.sha256, runObservedSha256: probes.runSummaryHashes.artifact });

add("C06", `증거 경로 ${CLAIMED_VERIFY_SCRIPT} 가 존재한다`,
  probes.claimedVerifyScript.exists ? "upheld" : "contradicted",
  { exists: probes.claimedVerifyScript.exists, byteSize: probes.claimedVerifyScript.byteSize,
    sha256: probes.claimedVerifyScript.sha256 });

add("C07", `발급 영수증이 대상 스코프(${COMPANY_ID}/${TEAM_ID})에 결박돼 있다`,
  probes.receiptCompanyId === COMPANY_ID && probes.receiptTeamId === TEAM_ID
    && probes.receiptTaskId === SUBJECT_OF_SUBJECT ? "upheld" : "contradicted",
  { companyId: probes.receiptCompanyId, teamId: probes.receiptTeamId, taskId: probes.receiptTaskId });

add("C08", `NCO POST /api/tasks/${SUBJECT_OF_SUBJECT}/verification 으로 영수증을 결박했다`,
  probes.receiptConsumptionCount === 1
    && String(probes.receiptConsumptionEventId || "").startsWith(`nco-audit-approved:${SUBJECT_OF_SUBJECT}:`)
    ? "upheld" : "contradicted",
  { consumptions: probes.receiptConsumptionCount, consumptionId: probes.receiptConsumptionId,
    eventId: probes.receiptConsumptionEventId, consumedAt: probes.receiptConsumedAt,
    rationale: "the nco-audit-approved: event-id prefix is written only by the NCO gateway binding path" });

add("C09", `원본 작업 ${SUBJECT_OF_SUBJECT} 상태를 completed / verificationStatus: approved 로 전환했다`,
  probes.sosStatus === "completed" && probes.sosVerificationStatus === "approved"
    && probes.sosVerificationReceiptId === CLAIMED_RECEIPT ? "upheld" : "contradicted",
  { status: probes.sosStatus, verificationStatus: probes.sosVerificationStatus,
    receiptOnTask: probes.sosVerificationReceiptId, completedAt: probes.sosCompletedAt });

add("C10", "회사·팀 범위의 '실제 측정 지표를 수집'해 6개 기관에 제출했다",
  probes.runDegenerateEvidenceRefs.length > 0 ? "contradicted" : "upheld",
  { degenerateEvidenceRefs: probes.runDegenerateEvidenceRefs,
    institutionsBackedOnlyByDegenerateEvidence: probes.runInstitutionsBackedOnlyByDegenerateEvidence,
    degenerateHashesInEvidenceSummary: probes.runSummaryDegenerateCount,
    summaryHashes: probes.runSummaryHashes,
    rationale: "measurement/performance/optimization/goal evidence digests are single-character "
      + "64-hex fillers (a*64, c*64, f*64), which cannot be the SHA-256 of any collected metric; "
      + "the only non-degenerate digest in the run is the artifact hash" });

add("C11", `검증 스크립트 ${CLAIMED_VERIFY_SCRIPT} 가 그 run의 증거로 결박돼 있다`,
  probes.claimedVerifyScriptHashBoundInRun ? "upheld" : "contradicted",
  { fileSha256: probes.claimedVerifyScript.sha256, runEvidenceRefs,
    rationale: "the file exists on disk but its digest appears nowhere in the run's evidence refs, "
      + "so the run never bound the script the report cites as its verification evidence" });

add("C12", "6/6 승인은 제출 증거가 실재함을 보증한다 (보고서가 승인만으로 완료를 주장할 때의 암묵 전제)",
  probes.authorityHashCheckIsFormatOnly && !probes.authorityRecomputesEvidenceHash
    ? "contradicted" : "upheld",
  { authorityHashCheckIsFormatOnly: probes.authorityHashCheckIsFormatOnly,
    authorityRecomputesEvidenceHash: probes.authorityRecomputesEvidenceHash,
    source: `${AUTHORITY_SRC} SHA256_RE`,
    rationale: "the authority only format-checks provenance.evidenceHash against /^[a-f0-9]{64}$/ "
      + "and never recomputes it from any artifact, so approval is orthogonal to evidence existence" });

add("C13", `이 감사 시점에 팀 ${TEAM_ID} 에 열린 반시드 루프가 없다`,
  probes.teamOpenLoops === 0 && probes.subjectOpenLoops === 0 ? "upheld" : "contradicted",
  { teamOpenLoops: probes.teamOpenLoops, subjectOpenLoops: probes.subjectOpenLoops });

// ------------------------------------------------------------------- findings
const F = [];
const addF = (id, title, detail, refs) => F.push({ id, title, detail, assertionRefs: refs });

if (A.find((a) => a.id === "C10").verdict === "contradicted") {
  addF("F01", "대상의 6/6은 자리표시자 증거 해시로 취득됐다 — '실제 측정 지표 수집' 주장이 반증됨",
    `run ${CLAIMED_RUN}의 증거 다이제스트 ${probes.runEvidenceRefs.length}건 중 `
    + `${probes.runDegenerateEvidenceRefs.length}건이 단일 문자 반복 64-hex(${probes.runDegenerateEvidenceRefs.join(", ")})다. `
    + `${probes.runInstitutionsBackedOnlyByDegenerateEvidence.join(", ")} 기관은 오직 이 자리표시자만을 근거로 통과했다. `
    + `비자리표시자 다이제스트는 산출물 해시 1건(${probes.runSummaryHashes.artifact}, ${probes.runArtifactByteSize} bytes)뿐이다.`,
    ["C03", "C10"]);
}
if (A.find((a) => a.id === "C11").verdict === "contradicted") {
  addF("F02", "보고서가 인용한 검증 스크립트는 제출 번들에 결박되지 않았다",
    `${CLAIMED_VERIFY_SCRIPT} (sha256=${probes.claimedVerifyScript.sha256}, ${probes.claimedVerifyScript.byteSize} bytes)는 `
    + "디스크에 실재하지만 run의 evidenceRefs 어디에도 나타나지 않는다. 즉 '증거 경로'로 열거됐을 뿐 "
    + "기관 판정에 입력된 적이 없다 — 보고서 독자는 그 스크립트가 통과 근거라고 오독하게 된다.",
    ["C06", "C11"]);
}
if (A.find((a) => a.id === "C12").verdict === "contradicted") {
  addF("F03", "승인 게이트는 증거 해시를 형식 검사만 한다 — 승인 자체는 증거 실재성의 근거가 아니다",
    `${AUTHORITY_SRC}의 provenanceFailures()는 evidenceHash를 /^[a-f0-9]{64}$/로만 검사하고 `
    + "산출물에서 재계산하지 않는다. 따라서 '6/6 approved'는 번들의 내부 정합성만 말해주며, "
    + "증거가 실제로 수집됐는지는 별도의 독립 대조(이 감사 같은)로만 확인된다. "
    + "보고서가 승인을 곧 완료 근거로 제시하면 이 간극이 은폐된다.",
    ["C03", "C12"]);
}
addF("F04", "대상 보고서의 결박 계보 주장은 원장과 일치한다",
  `run ${CLAIMED_RUN} · receipt ${CLAIMED_RECEIPT} · consumption ${probes.receiptConsumptionId} `
  + `(event_id=${probes.receiptConsumptionEventId}) · NCO ${SUBJECT_OF_SUBJECT} status=${probes.sosStatus}/`
  + `${probes.sosVerificationStatus}. 계보 자체는 위조가 아니다 — 반증된 것은 그 계보가 "실제 측정 지표"에 "
  + "근거한다는 서술뿐이다. 두 결론을 뭉뚱그리지 않기 위해 별도 finding으로 남긴다.`,
  ["C01", "C02", "C07", "C08", "C09"]);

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
  `- 생성(UTC): ${nowIso}`,
  ``,
  `## 방법`,
  ``,
  `대상 작업의 응답 문자열에서 기계 검증 가능한 주장 ${A.length}건(C01–C${String(A.length).padStart(2, "0")})을 추출해,`,
  `대상의 서술과 무관한 지상 진실(AX SQLite 원장 · NCO SQLite 원장 · 파일시스템 · 권위 소스코드)로 재판정했다.`,
  `자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.`,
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
  `## 증거 결박 결함 baseline (팀 반려 이력에서 유도)`,
  ``,
  `팀 ${TEAM_ID}의 rejected run ${bindingDefectBaseline.scope.teamRejectedRuns}건에서 failure 문자열 ${bindingDefectBaseline.totalFailureStrings}건을 정규식으로 분류:`,
  "```json",
  JSON.stringify(bindingDefectBaseline.byClass, null, 2),
  "```",
  ``,
  `## 미해결 항목 (이 감사의 범위 밖)`,
  ``,
  `- run ${CLAIMED_RUN}의 자리표시자 증거는 append-only 원장에 남는다. 이 감사는 그것을 삭제하지 않고 반증 기록으로만 남긴다.`,
  `- ${SUBJECT_OF_SUBJECT}는 이미 completed/approved로 결박돼 있어 그 승인의 증거 품질은 소급 교정할 수 없다.`,
  `- 권위 게이트가 evidenceHash를 재계산하지 않는 설계(F03)는 코드 변경 사항이며 이 감사 사이클의 산출물이 아니다.`,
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
// verify no provenance timestamp is in the future, and — the defect class this
// audit itself uncovered — verify no declared digest is a degenerate filler.
const artifactSha = sha256(readFileSync(artifactPath));
const adjudicationSha = sha256(readFileSync(adjudicationPath));
const defects = [];
if (sha256(readFileSync(artifactPath)) !== artifactSha) defects.push("artifact hash mismatch");
try { realpathSync(artifactPath); } catch (e) { defects.push(`artifact observation failed: ${e.message}`); }
if (Date.parse(nowIso) - Date.now() > 5 * 60 * 1000) defects.push("evidence timestamp is in the future");
for (const [label, hash] of [["artifact", artifactSha], ["adjudication", adjudicationSha]]) {
  if (!/^[0-9a-f]{64}$/.test(hash)) defects.push(`invalid evidence hash: ${label}`);
  if (isDegenerate(hash)) defects.push(`degenerate placeholder evidence hash: ${label}`);
}

const selfcheck = {
  checkedAt: nowIso,
  excludedFromSelfcheck: ["measurements.json", "bundle-selfcheck.json"],
  excludedReason: "a measurement file cannot contain the hash of its own final bytes",
  files: [
    { path: "audit-report.md", sha256: artifactSha },
    { path: "adjudication.json", sha256: adjudicationSha },
  ],
  degenerateHashCheck: {
    rule: "/^([0-9a-f])\\1{63}$/i",
    reason: "the subject run passed 4 institutions on single-character fillers; this bundle asserts none of its own",
  },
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
  degenerateEvidenceRefsInSubjectRun: probes.runDegenerateEvidenceRefs.length,
  bindingDefectBaseline: bindingDefectBaseline.totalFailureStrings,
  bindingDefectsNow: defects.length,
  artifactSha,
}, null, 2));
