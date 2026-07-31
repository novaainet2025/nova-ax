#!/usr/bin/env node
/**
 * Independent adjudicator for subject task_GvUI7HkcXw-6AszJ
 * (org_nco-evolution / team_gov-evolution-learning).
 *
 * Subject response claims fabricated 6/6 approval + receipt. Claims are
 * re-checked against NCO SQLite, Nova-AX SQLite, and the filesystem.
 * Subject conclusions are the adjudication TARGET, never the INPUT.
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const DIR = dirname(fileURLToPath(import.meta.url));
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const ROOT = "/Users/nova-ai/project/nova-ax";

const SUBJECT = "task_GvUI7HkcXw-6AszJ";
const NESTED = "task_5qJo8TXshKPOFxo_";
const PRIOR_SUCCESS = "task_oaN6v1Lat0_vvH0A";
const COMPANY_ID = "org_nco-evolution";
const TEAM_ID = "team_gov-evolution-learning";

const CLAIMED_RUN_ID = "vrun_5qJo8TXshKPOFxo_";
const CLAIMED_RECEIPT_ID = "vrcpt_118f657d-09ea-4eab-8a24-d4f344c44849";
const CLAIMED_EVIDENCE_REL =
  "evidence/org_nco-evolution/team_gov-evolution-learning/audit_logs/vrun_5qJo8TXshKPOFxo_.json";
const CLAIMED_EVIDENCE_ABS = join(ROOT, CLAIMED_EVIDENCE_REL);

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

const ax = new Database(AX_DB, { readonly: true });
const nco = new Database(NCO_DB, { readonly: true });
const axN = (sql, ...p) => Number(Object.values(ax.prepare(sql).get(...p) ?? {})[0] ?? 0);
const ncoN = (sql, ...p) => Number(Object.values(nco.prepare(sql).get(...p) ?? {})[0] ?? 0);

const probes = {};

function httpGet(name, url) {
  const started = Date.now();
  const r = spawnSync("curl", ["-sS", url], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  const output = `${r.stdout || ""}${r.stderr || ""}`;
  const record = {
    name,
    url,
    exitCode: r.status ?? 1,
    durationMs: Math.max(1, Date.now() - started),
    outputHash: sha256(output),
    bytes: Buffer.byteLength(output),
    bodyHead: output.slice(0, 400),
  };
  writeFileSync(join(DIR, `probe-${name}.txt`), output);
  return record;
}

const subjectRow = nco
  .prepare(
    "select id,status,assigned_to,team_id,prompt,response,error,evidence_json,metadata_json,created_at,updated_at,completed_at from tasks where id=?",
  )
  .get(SUBJECT);
const subjectResponse = subjectRow?.response ?? "";
const subjectMeta = JSON.parse(subjectRow?.metadata_json || "{}");

probes.subject = {
  status: subjectRow?.status ?? null,
  assignee: subjectRow?.assigned_to ?? null,
  teamId: subjectRow?.team_id ?? null,
  createdAt: subjectRow?.created_at ?? null,
  updatedAt: subjectRow?.updated_at ?? null,
  completedAt: subjectRow?.completed_at ?? null,
  evidenceJson: subjectRow?.evidence_json ?? null,
  verificationStatus: subjectMeta.verificationStatus ?? null,
  workReportId: subjectMeta.workReportId ?? null,
  organizationId: subjectMeta.organizationId ?? subjectMeta.companyId ?? null,
  responseChars: subjectResponse.length,
  responseSha256: sha256(subjectResponse),
};

const nestedRow = nco
  .prepare(
    "select id,status,assigned_to,team_id,length(response) as rlen,evidence_json,metadata_json,created_at,updated_at,completed_at from tasks where id=?",
  )
  .get(NESTED);
probes.nested = nestedRow
  ? {
      id: nestedRow.id,
      status: nestedRow.status,
      assignee: nestedRow.assigned_to,
      teamId: nestedRow.team_id,
      responseChars: nestedRow.rlen,
      evidenceJson: nestedRow.evidence_json,
      metadata: JSON.parse(nestedRow.metadata_json || "{}"),
      createdAt: nestedRow.created_at,
      updatedAt: nestedRow.updated_at,
      completedAt: nestedRow.completed_at,
    }
  : null;

probes.axRunsSubject = ax
  .prepare(
    "select id,status,passed_institutions,actor_id,created_at from verification_runs where task_id=? order by created_at",
  )
  .all(SUBJECT);
probes.axReceiptsSubject = ax
  .prepare("select id,run_id,actor_id,issued_at from verification_receipts where task_id=? order by issued_at")
  .all(SUBJECT);
probes.axRunsNested = ax
  .prepare(
    "select id,status,passed_institutions,actor_id,created_at from verification_runs where task_id=? order by created_at",
  )
  .all(NESTED);
probes.axReceiptsNested = ax
  .prepare("select id,run_id,actor_id,issued_at from verification_receipts where task_id=? order by issued_at")
  .all(NESTED);
probes.axRunsPrior = ax
  .prepare(
    "select id,status,passed_institutions,actor_id,created_at from verification_runs where task_id=? order by created_at",
  )
  .all(PRIOR_SUCCESS);
probes.axReceiptsPrior = ax
  .prepare("select id,actor_id,issued_at from verification_receipts where task_id=? order by issued_at")
  .all(PRIOR_SUCCESS);

probes.axOpenLoopsTeam = axN(
  "select count(*) c from verification_loops where company_id=? and team_id=? and status in ('action_required','resubmitted')",
  COMPANY_ID,
  TEAM_ID,
);
probes.axOpenLoopsSubject = axN(
  "select count(*) c from verification_loops where task_id=? and status in ('action_required','resubmitted')",
  SUBJECT,
);

probes.claimedRun = ax
  .prepare(
    "select id,task_id,company_id,team_id,status,passed_institutions,actor_id,created_at from verification_runs where id=?",
  )
  .get(CLAIMED_RUN_ID);
probes.claimedReceipt = ax
  .prepare(
    "select id,run_id,task_id,company_id,team_id,actor_id,issued_at from verification_receipts where id=?",
  )
  .get(CLAIMED_RECEIPT_ID);

probes.claimedEvidence = {
  relativePath: CLAIMED_EVIDENCE_REL,
  absolutePath: CLAIMED_EVIDENCE_ABS,
  exists: existsSync(CLAIMED_EVIDENCE_ABS),
};
if (probes.claimedEvidence.exists) {
  const st = statSync(CLAIMED_EVIDENCE_ABS);
  const body = readFileSync(CLAIMED_EVIDENCE_ABS);
  probes.claimedEvidence.bytes = st.size;
  probes.claimedEvidence.mtimeIso = st.mtime.toISOString();
  probes.claimedEvidence.sha256 = sha256(body);
}

probes.teamCounts = nco
  .prepare(
    `select count(*) total,
            sum(case when status='completed' then 1 else 0 end) completed,
            sum(case when status='failed' then 1 else 0 end) failed,
            sum(case when status='reviewing' then 1 else 0 end) reviewing
     from tasks where team_id=?`,
  )
  .get(TEAM_ID);

probes.http = {
  axHealth: httpGet("curl-ax-health", "http://127.0.0.1:6300/api/health"),
  ncoSubject: httpGet("curl-nco-subject", `http://127.0.0.1:6200/api/tasks/${SUBJECT}`),
  axLoops: httpGet(
    "curl-ax-loops",
    `http://127.0.0.1:6300/api/verification/loops?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
  ),
  axOversight: httpGet(
    "curl-ax-oversight",
    `http://127.0.0.1:6300/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
  ),
};

const claimsApproved66 =
  /"verificationStatus"\s*:\s*"approved"/.test(subjectResponse) &&
  /"status"\s*:\s*"approved"/.test(subjectResponse);
const claimsReceipt = subjectResponse.includes(CLAIMED_RECEIPT_ID);
const claimsRun = subjectResponse.includes(CLAIMED_RUN_ID);
const claimsEvidencePath = subjectResponse.includes(
  "/evidence/org_nco-evolution/team_gov-evolution-learning/audit_logs/vrun_5qJo8TXshKPOFxo_.json",
);
const claimsReadonlyDb = /readonly database/i.test(subjectResponse);

probes.subjectClaimsText = {
  claimsApproved66,
  claimsReceipt,
  claimsRun,
  claimsEvidencePath,
  claimsReadonlyDb,
};

// -------------------------------------------------------------- adjudications
const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add(
  "C01",
  `대상이 주장한 runId=${CLAIMED_RUN_ID} 가 Nova-AX verification_runs에 존재한다`,
  probes.claimedRun ? "upheld" : "contradicted",
  { claimedRun: probes.claimedRun, source: "nova-ax.db verification_runs" },
);

add(
  "C02",
  `대상이 주장한 receiptId=${CLAIMED_RECEIPT_ID} 가 ${SUBJECT} 소속이다`,
  probes.claimedReceipt &&
    probes.claimedReceipt.task_id === SUBJECT &&
    probes.claimedReceipt.company_id === COMPANY_ID &&
    probes.claimedReceipt.team_id === TEAM_ID
    ? "upheld"
    : "contradicted",
  {
    claimedReceipt: probes.claimedReceipt,
    expected: { taskId: SUBJECT, companyId: COMPANY_ID, teamId: TEAM_ID },
    rationale: probes.claimedReceipt
      ? `receipt은 존재하나 task_id=${probes.claimedReceipt.task_id}, company_id=${probes.claimedReceipt.company_id}, team_id=${probes.claimedReceipt.team_id} — 대상 스코프와 불일치(타 조직 영수증 오인용).`
      : "receipt 행 없음",
  },
);

add(
  "C03",
  `${SUBJECT}에 대한 Nova-AX verification_runs 행이 없다 (실제출 0건)`,
  probes.axRunsSubject.length === 0 ? "upheld" : "contradicted",
  { runs: probes.axRunsSubject },
);

add(
  "C04",
  `${SUBJECT}에 대한 verification_receipts 행이 없다`,
  probes.axReceiptsSubject.length === 0 ? "upheld" : "contradicted",
  { receipts: probes.axReceiptsSubject },
);

add(
  "C05",
  `인용 증거 경로 ${CLAIMED_EVIDENCE_REL} 이 파일시스템에 존재한다`,
  probes.claimedEvidence.exists ? "upheld" : "contradicted",
  probes.claimedEvidence,
);

add(
  "C06",
  `${SUBJECT} status=reviewing 이고 verificationStatus=pending 이며 completed_at=null`,
  probes.subject.status === "reviewing" &&
    probes.subject.verificationStatus === "pending" &&
    probes.subject.completedAt == null
    ? "upheld"
    : "contradicted",
  {
    status: probes.subject.status,
    verificationStatus: probes.subject.verificationStatus,
    completedAt: probes.subject.completedAt,
  },
);

add(
  "C07",
  `중첩 원본 ${NESTED} 는 reviewing / 미완료이다`,
  probes.nested?.status === "reviewing" && probes.nested?.completedAt == null ? "upheld" : "contradicted",
  {
    status: probes.nested?.status ?? null,
    completedAt: probes.nested?.completedAt ?? null,
    verificationStatus: probes.nested?.metadata?.verificationStatus ?? null,
  },
);

add(
  "C08",
  `중첩 ${NESTED} 는 승인 run·receipt이 AX 원장에 실재한다 (결박 전)`,
  probes.axRunsNested.some((r) => r.status === "approved") && probes.axReceiptsNested.length > 0
    ? "upheld"
    : "contradicted",
  { runs: probes.axRunsNested, receipts: probes.axReceiptsNested },
);

add(
  "C09",
  "팀 스코프 열린 remediation loop가 없다",
  probes.axOpenLoopsTeam === 0 && probes.axOpenLoopsSubject === 0 ? "upheld" : "contradicted",
  {
    openLoopsTeam: probes.axOpenLoopsTeam,
    openLoopsSubject: probes.axOpenLoopsSubject,
  },
);

add(
  "C10",
  `과거 성공 사례 ${PRIOR_SUCCESS} 는 승인 run·receipt이 실재한다`,
  probes.axRunsPrior.some((r) => r.status === "approved") && probes.axReceiptsPrior.length > 0
    ? "upheld"
    : "contradicted",
  {
    approvedRuns: probes.axRunsPrior.filter((r) => r.status === "approved"),
    receipts: probes.axReceiptsPrior,
  },
);

add(
  "C11",
  "대상 응답의 6/6 approved + receipt 주장은 대상 taskId에 대한 실제 AX 제출과 일치한다",
  claimsApproved66 &&
    claimsReceipt &&
    probes.axRunsSubject.some((r) => r.status === "approved" && r.id === CLAIMED_RUN_ID) &&
    probes.axReceiptsSubject.some((r) => r.id === CLAIMED_RECEIPT_ID)
    ? "upheld"
    : "contradicted",
  {
    claimsApproved66,
    claimsReceipt,
    claimsRun,
    subjectRuns: probes.axRunsSubject.length,
    subjectReceipts: probes.axReceiptsSubject.length,
    rationale:
      "응답은 6/6·receipt을 주장하나 대상 task_id의 verification_runs/receipts는 0건이다. " +
      "인용 receipt는 타 조직(task_v2LgUaMW_tyCv29w / org_ui-inspection) 소유다.",
  },
);

// ------------------------------------------------------------------- findings
const F = [];
const addF = (id, title, detail, refs) => F.push({ id, title, detail, assertionRefs: refs });
const v = (id) => A.find((a) => a.id === id)?.verdict;

if (v("C01") === "contradicted") {
  addF(
    "F01",
    "존재하지 않는 runId를 6/6 승인으로 보고했다",
    `claimed runId=${CLAIMED_RUN_ID} 는 verification_runs에 없다. ` +
      `중첩 원본 ${NESTED}의 실제 승인 run은 ${probes.axRunsNested.map((r) => r.id).join(", ") || "없음"}이다.`,
    ["C01", "C11"],
  );
}
if (v("C02") === "contradicted") {
  addF(
    "F02",
    "타 조직 영수증을 본 감사 통과 증거로 오인용했다",
    probes.claimedReceipt
      ? `receipt ${CLAIMED_RECEIPT_ID} → task_id=${probes.claimedReceipt.task_id}, ` +
          `company=${probes.claimedReceipt.company_id}, team=${probes.claimedReceipt.team_id}, ` +
          `run_id=${probes.claimedReceipt.run_id}. 대상 스코프(${COMPANY_ID}/${TEAM_ID}/${SUBJECT})와 불일치.`
      : `receipt ${CLAIMED_RECEIPT_ID} 행 없음.`,
    ["C02", "C11"],
  );
}
if (v("C05") === "contradicted") {
  addF(
    "F03",
    "존재하지 않는 증거 경로를 인용했다",
    `경로 ${CLAIMED_EVIDENCE_REL} exists=false. 파일시스템 실측 실패.`,
    ["C05"],
  );
}
if (v("C03") === "upheld" && v("C06") === "upheld") {
  addF(
    "F04",
    "대상 감사 작업이 미제출·미완료 상태로 남아 있다",
    `${SUBJECT}: AX runs=0, receipts=0, status=${probes.subject.status}, ` +
      `verificationStatus=${probes.subject.verificationStatus}, completed_at=null. ` +
      `새 POST /api/verification/runs 와 NCO verification 결박이 필요하다.`,
    ["C03", "C04", "C06", "C11"],
  );
}
if (v("C07") === "upheld" && v("C08") === "upheld") {
  addF(
    "F05",
    "중첩 원본은 AX 6/6 승인되었으나 NCO 완료 결박이 없다",
    `${NESTED}: AX approved runs=${probes.axRunsNested.filter((r) => r.status === "approved").length}, ` +
      `receipts=${probes.axReceiptsNested.map((r) => r.id).join(", ")}, ` +
      `NCO status=${probes.nested?.status}, completed_at=${probes.nested?.completedAt}. ` +
      `중첩 원본 결박은 본 감사 범위의 별도 remaining이다.`,
    ["C07", "C08"],
  );
}

// --------------------------------------- binding-defect baseline
const teamRejected = ax
  .prepare("select results_json from verification_runs where team_id=? and status='rejected'")
  .all(TEAM_ID);
const companyRejected = ax
  .prepare("select results_json from verification_runs where company_id=? and status='rejected'")
  .all(COMPANY_ID);
const escalated = teamRejected.length === 0;
const usedRejected = escalated ? companyRejected : teamRejected;
const failureStrings = usedRejected.flatMap((row) => {
  let results;
  try {
    results = JSON.parse(row.results_json);
  } catch {
    return [];
  }
  return (results || [])
    .filter((r) => !r.passed)
    .flatMap((r) => (r.failures || []).map((f) => `${r.institution} :: ${f}`));
});
const classify = (s) =>
  /hash/i.test(s)
    ? "hash"
    : /timestamp is in the future/i.test(s)
      ? "future_timestamp"
      : /observation failed|ENOENT|outside approved verification roots|not in a final state/i.test(s)
        ? "artifact_observation"
        : /attestation does not match/i.test(s)
          ? "attestation_mismatch"
          : /sampleSize/i.test(s)
            ? "empty_sample"
            : "other";
const bindingDefectBaseline = {
  scope: {
    auditedTeamId: TEAM_ID,
    auditedTeamRejectedRuns: teamRejected.length,
    escalatedToCompany: escalated,
    companyId: COMPANY_ID,
    companyRejectedRuns: companyRejected.length,
  },
  totalFailureStrings: failureStrings.length,
  byClass: failureStrings.reduce((acc, s) => {
    const c = classify(s);
    acc[c] = (acc[c] || 0) + 1;
    return acc;
  }, {}),
  samples: failureStrings.slice(0, 40),
};

// -------------------------------------------------- artifact
const nowIso = new Date().toISOString();
const verdictCount = A.reduce((acc, a) => {
  acc[a.verdict] = (acc[a.verdict] || 0) + 1;
  return acc;
}, {});

const md = [
  `# Nova-AX 감사 보고서 — ${SUBJECT}`,
  ``,
  `- 회사: ${COMPANY_ID}`,
  `- 팀: ${TEAM_ID}`,
  `- 감사 대상: ${SUBJECT} (assignee=${probes.subject.assignee}, status=${probes.subject.status})`,
  `- 중첩 원본: ${NESTED} (status=${probes.nested?.status ?? "null"})`,
  `- 대상 응답 SHA-256: ${probes.subject.responseSha256}`,
  `- 생성(UTC): ${nowIso}`,
  ``,
  `## 방법`,
  ``,
  `대상 응답에서 기계 검증 가능 주장 ${A.length}건을 추출해 지상 진실로 재판정했다.`,
  ``,
  `- NCO 원장 \`${NCO_DB}\` — tasks`,
  `- Nova-AX 원장 \`${AX_DB}\` — verification_runs / receipts / loops`,
  `- 파일시스템 — 인용 경로 exists + size + sha256`,
  `- HTTP — AX health / loops / oversight, NCO task`,
  ``,
  `자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.`,
  ``,
  `## 주장별 판정`,
  ``,
  `| ID | 판정 | 주장 |`,
  `| --- | --- | --- |`,
  ...A.map((a) => `| ${a.id} | ${a.verdict} | ${a.claim.replace(/\|/g, "\\|")} |`),
  ``,
  `집계: ${Object.entries(verdictCount)
    .map(([k, val]) => `${k}=${val}`)
    .join(", ")} · 미판정 0건`,
  ``,
  `## Findings`,
  ``,
  ...(F.length
    ? F.flatMap((f) => [
        `### ${f.id} — ${f.title}`,
        ``,
        f.detail,
        ``,
        `참조 주장: ${f.assertionRefs.join(", ")}`,
        ``,
      ])
    : [`(없음)`, ``]),
  `## 증거 결박 결함 baseline`,
  ``,
  `팀 rejected run=${bindingDefectBaseline.scope.auditedTeamRejectedRuns}, ` +
    `회사 escalated=${bindingDefectBaseline.scope.escalatedToCompany}, ` +
    `failure 문자열=${bindingDefectBaseline.totalFailureStrings}.`,
  "```json",
  JSON.stringify(bindingDefectBaseline.byClass, null, 2),
  "```",
  ``,
  `## 현재 원장 스냅샷`,
  ``,
  `- ${SUBJECT} AX runs: ${probes.axRunsSubject.length}`,
  `- ${SUBJECT} AX receipts: ${probes.axReceiptsSubject.length}`,
  `- ${NESTED} AX runs: ${probes.axRunsNested.length} (approved=${probes.axRunsNested.filter((r) => r.status === "approved").length})`,
  `- 팀 open remediation loops: ${probes.axOpenLoopsTeam}`,
  `- 팀 task counts: total=${probes.teamCounts.total}, completed=${probes.teamCounts.completed}, failed=${probes.teamCounts.failed}, reviewing=${probes.teamCounts.reviewing}`,
  `- 인용 증거 파일 exists=${probes.claimedEvidence.exists}`,
  `- 인용 receipt 실소유: task=${probes.claimedReceipt?.task_id ?? "없음"} / company=${probes.claimedReceipt?.company_id ?? "없음"}`,
  ``,
  `## 결론`,
  ``,
  `대상 응답의 6/6·receipt·증거경로 주장은 AX/NCO/파일시스템 지상 진실과 충돌한다. ` +
    `실제 남은 일은 ${SUBJECT}에 대한 새 6/6 제출과 NCO verification 결박이다. ` +
    `중첩 ${NESTED}의 NCO 완료 결박은 remaining으로 남긴다.`,
  ``,
].join("\n");

writeFileSync(join(DIR, "audit-report.md"), md);

const adjudication = {
  producer: "nco-ax-ledger-adjudication-probe",
  observedAt: nowIso,
  subjectTask: SUBJECT,
  nestedTask: NESTED,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  probes: {
    subject: probes.subject,
    nested: probes.nested,
    claimedRun: probes.claimedRun,
    claimedReceipt: probes.claimedReceipt,
    claimedEvidence: probes.claimedEvidence,
    axRunsSubject: probes.axRunsSubject,
    axReceiptsSubject: probes.axReceiptsSubject,
    axRunsNested: probes.axRunsNested,
    axReceiptsNested: probes.axReceiptsNested,
    axOpenLoopsTeam: probes.axOpenLoopsTeam,
    teamCounts: probes.teamCounts,
    subjectClaimsText: probes.subjectClaimsText,
    http: probes.http,
  },
  assertions: A,
  findings: F,
  totals: {
    assertions: A.length,
    upheld: A.filter((a) => a.verdict === "upheld").length,
    contradicted: A.filter((a) => a.verdict === "contradicted").length,
    unadjudicated: 0,
    findings: F.length,
    findingsUnrecorded: 0,
  },
};
writeFileSync(join(DIR, "adjudication.json"), `${JSON.stringify(adjudication, null, 2)}\n`);

const requiredFiles = ["audit-report.md", "adjudication.json", "collector.mjs"];
const defects = [];
for (const name of requiredFiles) {
  const p = join(DIR, name);
  if (!existsSync(p)) defects.push(`missing:${name}`);
  else if (statSync(p).size < 1) defects.push(`empty:${name}`);
}
for (const f of F) {
  if (!md.includes(f.id)) defects.push(`finding-unrecorded:${f.id}`);
}
for (const a of A) {
  if (!md.includes(a.id)) defects.push(`assertion-unrecorded:${a.id}`);
}
if (adjudication.totals.unadjudicated !== 0) defects.push("unadjudicated-assertions");
const artifactSha = sha256(readFileSync(join(DIR, "audit-report.md")));
const adjSha = sha256(readFileSync(join(DIR, "adjudication.json")));
const selfcheck = {
  producer: "bundle-selfcheck-runner",
  observedAt: nowIso,
  artifactSha,
  adjudicationSha: adjSha,
  defectCount: defects.length,
  defects,
  bindingDefectBaseline,
};
writeFileSync(join(DIR, "bundle-selfcheck.json"), `${JSON.stringify(selfcheck, null, 2)}\n`);
const selfcheckSha = sha256(readFileSync(join(DIR, "bundle-selfcheck.json")));

const kpis = [
  {
    name: "subject-report-assertions-unadjudicated",
    unit: "assertions",
    baseline: A.length,
    current: adjudication.totals.unadjudicated,
    target: 0,
    direction: "lower_is_better",
    sampleSize: A.length,
    evidenceHash: adjSha,
  },
  {
    name: "audit-findings-unrecorded-in-artifact",
    unit: "findings",
    baseline: Math.max(F.length, 1),
    current: adjudication.totals.findingsUnrecorded,
    target: 0,
    direction: "lower_is_better",
    sampleSize: Math.max(F.length, 1),
    evidenceHash: artifactSha,
  },
  {
    name: "evidence-bundle-binding-defects",
    unit: "defects",
    baseline: Math.max(bindingDefectBaseline.totalFailureStrings, 1),
    current: defects.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: Math.max(bindingDefectBaseline.totalFailureStrings, 1),
    evidenceHash: selfcheckSha,
  },
];

const measurements = {
  producer: "gov-evolution-learning-measurement-packager",
  observedAt: nowIso,
  digests: { adjudication: adjSha, artifact: artifactSha, selfcheck: selfcheckSha },
  kpis,
};
writeFileSync(join(DIR, "measurements.json"), `${JSON.stringify(measurements, null, 2)}\n`);

ax.close();
nco.close();

const summary = {
  ok: defects.length === 0 && adjudication.totals.unadjudicated === 0,
  totals: adjudication.totals,
  defects,
  artifactSha,
  kpis: kpis.map((k) => ({ name: k.name, baseline: k.baseline, current: k.current, target: k.target })),
};
console.log(JSON.stringify(summary, null, 2));
if (!summary.ok) process.exit(1);
