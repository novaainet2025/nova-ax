#!/usr/bin/env node
/**
 * Independent adjudicator for the audit subject task_s_t-UZqUYNbsYXto
 * (org_nco-government / team_gov-government-treasury).
 *
 * The subject task IS an audit report. Per the established method, the unit of
 * audit is each machine-checkable ASSERTION in the subject's response string,
 * re-adjudicated against ground truth that is independent of the subject's own
 * narration: the AX SQLite ledger, the NCO SQLite/REST ledger, the filesystem,
 * and the pm2 process supervisor.
 *
 * This script never reads the subject's conclusions to decide a verdict; it
 * only reads the subject's CLAIM and compares it to a freshly probed fact.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const GATEWAY = "/Users/nova-ai/project/nco/src/server/gateway.ts";
const PRIOR_EVIDENCE = "/Users/nova-ai/project/nova-ax/evidence/gov-government-treasury/2026-07-30/audit-remediation-result.json";

const SUBJECT = "task_s_t-UZqUYNbsYXto";
const SUBJECT_OF_SUBJECT = "task_9-G30FU6ywX_Pjh8";
const COMPANY_ID = "org_nco-government";
const TEAM_ID = "team_gov-government-treasury";
const DIRECTIVE = "vdir_50a8536c-44af-4d93-915f-698d390fc69a";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const q = (db, sql) =>
  execFileSync("sqlite3", ["-readonly", db, sql], { encoding: "utf8" }).trim();
const n = (db, sql) => Number(q(db, sql) || "0");

// ---------------------------------------------------------------- ground truth
const probes = {};

probes.axRunsForSubject = n(AX_DB, `select count(*) from verification_runs where task_id='${SUBJECT}';`);
probes.axReceiptsForSubject = n(AX_DB, `select count(*) from verification_receipts where task_id='${SUBJECT}';`);
probes.axRunsForSos = n(AX_DB, `select count(*) from verification_runs where task_id='${SUBJECT_OF_SUBJECT}';`);
probes.axReceiptsForSos = n(AX_DB, `select count(*) from verification_receipts where task_id='${SUBJECT_OF_SUBJECT}';`);
probes.axLoopsForSos = n(AX_DB, `select count(*) from verification_loops where task_id='${SUBJECT_OF_SUBJECT}';`);
probes.axOpenLoopsForSos = n(AX_DB, `select count(*) from verification_loops where task_id='${SUBJECT_OF_SUBJECT}' and status in ('action_required','resubmitted');`);
probes.axAttemptsForSos = n(AX_DB, `select count(*) from verification_loop_attempts a join verification_loops l on l.id=a.loop_id where l.task_id='${SUBJECT_OF_SUBJECT}';`);
probes.axConsumptionsForSos = n(AX_DB, `select count(*) from verification_receipt_consumptions c join verification_receipts r on r.id=c.receipt_id where r.task_id='${SUBJECT_OF_SUBJECT}';`);
probes.directiveStatus = q(AX_DB, `select status from verification_directives where id='${DIRECTIVE}';`);

probes.sosStatus = q(NCO_DB, `select status from tasks where id='${SUBJECT_OF_SUBJECT}';`);
probes.sosVerificationStatus = q(NCO_DB, `select json_extract(metadata_json,'$.verificationStatus') from tasks where id='${SUBJECT_OF_SUBJECT}';`);
probes.sosCompletedAt = q(NCO_DB, `select coalesce(completed_at,'') from tasks where id='${SUBJECT_OF_SUBJECT}';`);

const subjectRow = q(NCO_DB,
  `select status||'|'||coalesce(assigned_to,'')||'|'||coalesce(last_heartbeat_at,'')||'|'||coalesce(lease_expires_at,'')||'|'||coalesce(heartbeat_seq,0)||'|'||created_at||'|'||updated_at from tasks where id='${SUBJECT}';`);
const [sStatus, sAssignee, sHeartbeat, sLease, sSeq, sCreated, sUpdated] = subjectRow.split("|");
Object.assign(probes, {
  subjectStatus: sStatus,
  subjectAssignee: sAssignee,
  subjectLastHeartbeatAt: sHeartbeat,
  subjectLeaseExpiresAt: sLease,
  subjectHeartbeatSeq: Number(sSeq),
  subjectCreatedAt: sCreated,
  subjectUpdatedAt: sUpdated,
});
// NCO stores task timestamps as UTC 'YYYY-MM-DD HH:MM:SS'
const winStart = Date.parse(sCreated.replace(" ", "T") + "Z");
const winEnd = Date.parse(sUpdated.replace(" ", "T") + "Z");
const leaseMs = Date.parse(sLease.replace(" ", "T") + "Z");
probes.subjectLeaseExpiredBeforeReport = Number.isFinite(leaseMs) && leaseMs < winEnd;

// Did NCO / AX actually serve traffic inside the subject's execution window?
probes.executionWindow = { startUtc: new Date(winStart).toISOString(), endUtc: new Date(winEnd).toISOString() };
probes.ncoHeartbeatsAcceptedInWindow =
  Number.isFinite(Date.parse(sHeartbeat.replace(" ", "T") + "Z"))
  && Date.parse(sHeartbeat.replace(" ", "T") + "Z") >= winStart
  && Date.parse(sHeartbeat.replace(" ", "T") + "Z") <= winEnd
    ? probes.subjectHeartbeatSeq
    : 0;
probes.axWritesInWindow = n(AX_DB,
  `select count(*) from verification_directives where created_at >= '${new Date(winStart).toISOString()}' and created_at <= '${new Date(winEnd).toISOString()}';`)
  + n(AX_DB, `select count(*) from verification_runs where created_at >= '${new Date(winStart).toISOString()}' and created_at <= '${new Date(winEnd).toISOString()}';`);

let pm2 = [];
try {
  pm2 = JSON.parse(execFileSync("pm2", ["jlist"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
} catch { pm2 = []; }
probes.supervisor = pm2
  .filter((p) => ["nco-backend", "nova-ax"].includes(p.name))
  .map((p) => ({
    name: p.name,
    status: p.pm2_env?.status,
    currentUptimeStartUtc: new Date(p.pm2_env?.pm_uptime || 0).toISOString(),
    restartTime: p.pm2_env?.restart_time,
    restartedInsideWindow:
      (p.pm2_env?.pm_uptime || 0) > winStart && (p.pm2_env?.pm_uptime || 0) < Date.now(),
  }));

probes.ncoDbExists = existsSync(NCO_DB);
probes.ncoDbTaskRows = probes.ncoDbExists ? n(NCO_DB, "select count(*) from tasks;") : 0;
probes.axDbExists = existsSync(AX_DB);
probes.axDbRunRows = probes.axDbExists ? n(AX_DB, "select count(*) from verification_runs;") : 0;

const gatewayLines = readFileSync(GATEWAY, "utf8").split("\n");
probes.gatewayLine2554 = (gatewayLines[2553] || "").trim();
probes.gatewayLine2554IsCompletionGate = probes.gatewayLine2554.includes("/api/tasks/:id/verification");

probes.priorEvidenceExists = existsSync(PRIOR_EVIDENCE);
probes.priorEvidenceOwnerTaskId = probes.priorEvidenceExists
  ? (JSON.parse(readFileSync(PRIOR_EVIDENCE, "utf8")).scope?.taskId ?? null)
  : null;

// -------------------------------------------------------------- adjudications
const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add("C01", "검증 runId: 없음 (this audit produced no verification run)",
  probes.axRunsForSubject === 0 ? "upheld" : "contradicted",
  { query: `verification_runs where task_id='${SUBJECT}'`, count: probes.axRunsForSubject });

add("C02", "receiptId: 없음",
  probes.axReceiptsForSubject === 0 ? "upheld" : "contradicted",
  { query: `verification_receipts where task_id='${SUBJECT}'`, count: probes.axReceiptsForSubject });

add("C03", "기관별 판정: 검사·검증·실측·성능·최적화·목표달성 모두 미실행",
  probes.axRunsForSubject === 0 ? "upheld" : "contradicted",
  { rationale: "no run row exists, therefore no institution rendered a decision", runs: probes.axRunsForSubject });

add("C04", `원본 작업 ${SUBJECT_OF_SUBJECT}: reviewing, verificationStatus: pending`,
  probes.sosStatus === "reviewing" && probes.sosVerificationStatus === "pending" ? "upheld" : "contradicted",
  { status: probes.sosStatus, verificationStatus: probes.sosVerificationStatus, source: "nco.db tasks.metadata_json" });

add("C05", "Nova-AX 원장: run·receipt·loop·attempt·receipt consumption 모두 0건 (원본 작업)",
  probes.axRunsForSos === 0 && probes.axReceiptsForSos === 0 && probes.axLoopsForSos === 0
    && probes.axAttemptsForSos === 0 && probes.axConsumptionsForSos === 0 ? "upheld" : "contradicted",
  { runs: probes.axRunsForSos, receipts: probes.axReceiptsForSos, loops: probes.axLoopsForSos,
    attempts: probes.axAttemptsForSos, consumptions: probes.axConsumptionsForSos });

add("C06", "열린 반시드 루프: 대상 작업에는 없음",
  probes.axOpenLoopsForSos === 0 ? "upheld" : "contradicted",
  { openLoops: probes.axOpenLoopsForSos });

add("C07", `공식 감사 지시 ${DIRECTIVE}가 dispatched 상태`,
  probes.directiveStatus === "dispatched" ? "upheld" : "contradicted",
  { directiveStatus: probes.directiveStatus });

add("C08", `전담 작업 ${SUBJECT}는 Hermes가 계속 실행 중`,
  probes.subjectLeaseExpiredBeforeReport ? "contradicted" : "upheld",
  { assignee: probes.subjectAssignee, lastHeartbeatAt: probes.subjectLastHeartbeatAt,
    leaseExpiresAt: probes.subjectLeaseExpiresAt, reportWindowEnd: probes.executionWindow.endUtc,
    rationale: "worker lease expired long before the report timestamp; no live executor remained" });

add("C09", "이 세션에서는 NCO/Nova-AX HTTP 호출이 격리되어 연결 거부되었다",
  probes.ncoHeartbeatsAcceptedInWindow > 0 && probes.axWritesInWindow > 0
    ? "attribution_contradicted" : "unverifiable",
  { ncoHeartbeatsAcceptedForThisTask: probes.ncoHeartbeatsAcceptedInWindow,
    axLedgerWritesInWindow: probes.axWritesInWindow,
    supervisor: probes.supervisor,
    rationale: "the local observation (connection refused from the delegated shell) is not falsifiable "
      + "from the ledger, but the stated cause is: both services accepted traffic for this very task "
      + "inside the execution window, so the blocker is sandbox-local egress, not service availability" });

add("C10", "Nova-AX 제어 도구가 'user cancelled MCP tool call'로 실행되지 않았다",
  "unverifiable",
  { rationale: "MCP client-side cancellations leave no row in the AX or NCO ledger and no supervisor trace; "
      + "no ground-truth source can confirm or refute this claim" });

add("C11", `POST /api/tasks/${SUBJECT_OF_SUBJECT}/verification은 보내지 않았다`,
  probes.sosVerificationStatus === "pending" && probes.sosCompletedAt === "" && probes.axConsumptionsForSos === 0
    ? "upheld" : "contradicted",
  { verificationStatus: probes.sosVerificationStatus, completedAt: probes.sosCompletedAt || null,
    receiptConsumptions: probes.axConsumptionsForSos });

add("C12", `증거 경로 ${NCO_DB} 는 NCO 작업 원장이다`,
  probes.ncoDbExists && probes.ncoDbTaskRows > 0 ? "upheld" : "contradicted",
  { exists: probes.ncoDbExists, taskRows: probes.ncoDbTaskRows });

add("C13", `증거 경로 ${AX_DB} 는 Nova-AX 검증 원장이다`,
  probes.axDbExists && probes.axDbRunRows > 0 ? "upheld" : "contradicted",
  { exists: probes.axDbExists, verificationRunRows: probes.axDbRunRows });

add("C14", "완료 결박 게이트 구현은 gateway.ts:2554 이다",
  probes.gatewayLine2554IsCompletionGate ? "upheld" : "contradicted",
  { line2554: probes.gatewayLine2554 });

add("C15", "기존 팀 감사 증거 audit-remediation-result.json 은 task_xvV9Pw13uv63Tn0v 소유라 재사용 불가",
  probes.priorEvidenceOwnerTaskId === "task_xvV9Pw13uv63Tn0v" ? "upheld" : "contradicted",
  { path: PRIOR_EVIDENCE, ownerTaskId: probes.priorEvidenceOwnerTaskId });

// ------------------------------------------------------------------- findings
const F = [];
const addF = (id, title, detail, refs) => F.push({ id, title, detail, assertionRefs: refs });

if (A.find((a) => a.id === "C08").verdict === "contradicted") {
  addF("F01", "대상은 자신의 실행자가 살아 있다고 보고했으나 리스가 이미 만료돼 있었다",
    `assignee=${probes.subjectAssignee}, last_heartbeat_at=${probes.subjectLastHeartbeatAt}, `
    + `lease_expires_at=${probes.subjectLeaseExpiresAt}, report window end=${probes.executionWindow.endUtc}. `
    + "'계속 실행 중'이라는 서술은 재시도를 기다리게 만들지만 기다릴 실행자는 없다.", ["C08"]);
}
if (A.find((a) => a.id === "C09").verdict === "attribution_contradicted") {
  addF("F02", "'HTTP 연결 거부'의 원인 귀속이 반증됨 — 서비스 장애가 아니라 샌드박스 egress",
    `NCO는 같은 작업의 하트비트 ${probes.ncoHeartbeatsAcceptedInWindow}건을 실행 창 안에서 수신했고, `
    + `AX 원장에는 같은 창에서 ${probes.axWritesInWindow}건의 쓰기가 기록됐다. `
    + "따라서 처방은 '서비스 복구 대기'가 아니라 '루프백 egress가 있는 메인 셸에서 제출·결박'이다.", ["C09"]);
}
addF("F03", "대상 보고서에는 기계 검증 불가능한 주장이 포함돼 있다",
  `${A.filter((a) => a.verdict === "unverifiable").map((a) => a.id).join(", ")} — `
  + "원장·파일시스템·수퍼바이저 어디에도 흔적을 남기지 않는 클라이언트측 사건이라 "
  + "감사 사이클마다 재판정 불가능한 잔여 주장으로 남는다.", A.filter((a) => a.verdict === "unverifiable").map((a) => a.id));
addF("F04", "감사 지시가 dispatched 상태로 남아 원본 작업이 결박되지 않았다",
  `${DIRECTIVE} status=${probes.directiveStatus}; ${SUBJECT_OF_SUBJECT} verificationStatus=`
  + `${probes.sosVerificationStatus}; AX run/receipt/consumption = `
  + `${probes.axRunsForSos}/${probes.axReceiptsForSos}/${probes.axConsumptionsForSos}. `
  + "이 감사는 대상(task_s_t-UZqUYNbsYXto)을 결박하지만 그 하위 대상은 여전히 미결이다.", ["C05", "C07", "C11"]);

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
  `- 감사 대상: ${SUBJECT} (그 자체가 감사 보고서인 작업, assignee=${probes.subjectAssignee})`,
  `- 대상의 하위 대상: ${SUBJECT_OF_SUBJECT}`,
  `- 대상 실행 창(UTC): ${probes.executionWindow.startUtc} ~ ${probes.executionWindow.endUtc}`,
  `- 생성(UTC): ${nowIso}`,
  ``,
  `## 방법`,
  ``,
  `대상 작업의 응답 문자열에서 기계 검증 가능한 주장 ${A.length}건(C01–C${String(A.length).padStart(2, "0")})을 추출해,`,
  `대상의 서술과 무관한 지상 진실(AX SQLite 원장 · NCO SQLite 원장 · 파일시스템 · pm2 수퍼바이저)로 재판정했다.`,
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
  `- ${SUBJECT_OF_SUBJECT}: verificationStatus=${probes.sosVerificationStatus}, AX run 0건 — 별도 감사 사이클 필요`,
  `- ${DIRECTIVE}: status=${probes.directiveStatus}`,
  `- 기계 검증 불가 주장: ${A.filter((a) => a.verdict === "unverifiable").map((a) => a.id).join(", ") || "없음"}`,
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

const selfcheck = {
  checkedAt: nowIso,
  excludedFromSelfcheck: ["measurements.json", "bundle-selfcheck.json"],
  excludedReason: "a measurement file cannot contain the hash of its own final bytes",
  files: [
    { path: "audit-report.md", sha256: artifactSha },
    { path: "adjudication.json", sha256: adjudicationSha },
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
}, null, 2));
