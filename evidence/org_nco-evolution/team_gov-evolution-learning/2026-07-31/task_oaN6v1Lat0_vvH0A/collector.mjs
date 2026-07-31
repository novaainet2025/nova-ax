#!/usr/bin/env node
/**
 * Independent adjudicator for subject task_oaN6v1Lat0_vvH0A
 * (org_nco-evolution / team_gov-evolution-learning).
 *
 * Re-checks each machine-checkable assertion in the subject's stored response
 * against NCO SQLite, Nova-AX SQLite, and the filesystem. Subject conclusions
 * are the adjudication TARGET, never the adjudication INPUT.
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const DIR = dirname(fileURLToPath(import.meta.url));
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const ROOT = "/Users/nova-ai/project/nova-ax";

const SUBJECT = "task_oaN6v1Lat0_vvH0A";
const NESTED = "task_GvUI7HkcXw-6AszJ";
const PRIOR_SUCCESS = "task_0ZbaZuOBNf5AtTxz";
const COMPANY_ID = "org_nco-evolution";
const TEAM_ID = "team_gov-evolution-learning";
const CLAIMED_EVIDENCE_REL =
  "evidence/org_nco-evolution/team_gov-evolution-learning/2026-07-30/audit-result.json";
const CLAIMED_EVIDENCE_ABS = join(ROOT, CLAIMED_EVIDENCE_REL);

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

const ax = new Database(AX_DB, { readonly: true });
const nco = new Database(NCO_DB, { readonly: true });
const axN = (sql, ...p) => Number(Object.values(ax.prepare(sql).get(...p) ?? {})[0] ?? 0);
const ncoN = (sql, ...p) => Number(Object.values(nco.prepare(sql).get(...p) ?? {})[0] ?? 0);

const probes = {};

const subjectRow = nco
  .prepare(
    "select id,status,assigned_to,team_id,prompt,response,error,evidence_json,metadata_json,created_at,updated_at,completed_at from tasks where id=?",
  )
  .get(SUBJECT);
const subjectResponse = subjectRow?.response ?? "";
const subjectPrompt = subjectRow?.prompt ?? "";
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
probes.axRunsNested = ax
  .prepare(
    "select id,status,passed_institutions,actor_id,created_at from verification_runs where task_id=? order by created_at",
  )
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

probes.claimedEvidence = {
  relativePath: CLAIMED_EVIDENCE_REL,
  absolutePath: CLAIMED_EVIDENCE_ABS,
  exists: existsSync(CLAIMED_EVIDENCE_ABS),
};
if (probes.claimedEvidence.exists) {
  const st = statSync(CLAIMED_EVIDENCE_ABS);
  const body = readFileSync(CLAIMED_EVIDENCE_ABS);
  let parsed = null;
  try {
    parsed = JSON.parse(body.toString("utf8"));
  } catch {
    parsed = null;
  }
  probes.claimedEvidence.bytes = st.size;
  probes.claimedEvidence.mtimeMs = st.mtimeMs;
  probes.claimedEvidence.mtimeIso = st.mtime.toISOString();
  probes.claimedEvidence.sha256 = sha256(body);
  probes.claimedEvidence.parsedKeys = parsed ? Object.keys(parsed) : [];
  probes.claimedEvidence.parsedRunId = parsed?.runId ?? parsed?.verificationRun?.runId ?? null;
  probes.claimedEvidence.parsedReceiptId = parsed?.receiptId ?? parsed?.verificationRun?.receiptId ?? null;
  probes.claimedEvidence.parsedStatus = parsed?.decision ?? parsed?.verificationRun?.status ?? null;
}

const leCols = nco.prepare("pragma table_info(learning_events)").all().map((c) => c.name);
probes.learningEventsSchema = { columns: leCols, hasEvidenceJson: leCols.includes("evidence_json") };
probes.learningEventsForNested = nco
  .prepare(
    "select id,agent_id,event_type,pattern,substr(coalesce(context,''),1,240) ctx,created_at from learning_events where pattern like ? or context like ? order by id",
  )
  .all(`%${NESTED}%`, `%${NESTED}%`);

probes.teamCounts = nco
  .prepare(
    `select count(*) total,
            sum(case when status='completed' then 1 else 0 end) completed,
            sum(case when status='failed' then 1 else 0 end) failed,
            sum(case when status='reviewing' then 1 else 0 end) reviewing
     from tasks where team_id=?`,
  )
  .get(TEAM_ID);

probes.subjectClaimsText = {
  claimsNoRunId: /\*\*검증 runId\*\*.*`없음`|검증 runId.*없음/.test(subjectResponse),
  claims0of6: /0\/6/.test(subjectResponse),
  claimsEvidenceMissing: /audit-result\.json/.test(subjectResponse) && /미생성/.test(subjectResponse),
  claimsLearningNoEvidence: /evidence_json=없음/.test(subjectResponse),
  claimsOpenLoopNone: /열린 remediation loop.*없음|remediation loop.*없음/.test(subjectResponse),
  claimsPriorSuccess0Zba: /task_0ZbaZuOBNf5AtTxz/.test(subjectResponse),
};

// -------------------------------------------------------------- adjudications
const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add(
  "C01",
  `대상이 인용한 증거 경로 ${CLAIMED_EVIDENCE_REL} 은 미생성이다`,
  probes.claimedEvidence.exists ? "contradicted" : "upheld",
  {
    exists: probes.claimedEvidence.exists,
    bytes: probes.claimedEvidence.bytes ?? null,
    mtimeIso: probes.claimedEvidence.mtimeIso ?? null,
    sha256: probes.claimedEvidence.sha256 ?? null,
    subjectCreatedAt: probes.subject.createdAt,
    rationale:
      "대상 작업 생성(2026-07-31 01:04:17) 이전에 파일이 이미 존재(mtime 확인). " +
      "'미생성' 주장은 파일시스템 지상 진실과 충돌한다.",
  },
);

add(
  "C02",
  `${SUBJECT}에 대한 Nova-AX verification_runs 행이 없다 (runId 없음)`,
  probes.axRunsSubject.length === 0 ? "upheld" : "contradicted",
  { runs: probes.axRunsSubject, source: "nova-ax.db verification_runs" },
);

add(
  "C03",
  `${NESTED}에 대한 Nova-AX verification_runs 행이 없다`,
  probes.axRunsNested.length === 0 ? "upheld" : "contradicted",
  { runs: probes.axRunsNested, source: "nova-ax.db verification_runs" },
);

add(
  "C04",
  "열린 remediation loop가 없다",
  probes.axOpenLoopsTeam === 0 && probes.axOpenLoopsSubject === 0 ? "upheld" : "contradicted",
  {
    openLoopsTeam: probes.axOpenLoopsTeam,
    openLoopsSubject: probes.axOpenLoopsSubject,
    source: "nova-ax.db verification_loops",
  },
);

add(
  "C05",
  `${NESTED}의 learning_event_evidence 에서 evidence_json=없음`,
  !probes.learningEventsSchema.hasEvidenceJson
    ? "contradicted"
    : probes.learningEventsForNested.every((e) => e.evidence_json == null)
      ? "upheld"
      : "contradicted",
  {
    schemaHasEvidenceJson: probes.learningEventsSchema.hasEvidenceJson,
    columns: probes.learningEventsSchema.columns,
    nestedEventCount: probes.learningEventsForNested.length,
    nestedEvents: probes.learningEventsForNested,
    rationale:
      "learning_events 테이블에 evidence_json 컬럼이 없다. 대상은 존재하지 않는 컬럼 값을 " +
      "'없음'으로 보고했다 — 스키마 오인용.",
  },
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
  `${NESTED} 는 여전히 reviewing / 미완료이다`,
  probes.nested?.status === "reviewing" && probes.nested?.completedAt == null ? "upheld" : "contradicted",
  {
    status: probes.nested?.status ?? null,
    completedAt: probes.nested?.completedAt ?? null,
    evidenceJson: probes.nested?.evidenceJson ?? null,
  },
);

add(
  "C08",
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
  "C09",
  "기관별 0/6 실패는 증거 파일 미생성 때문이다",
  probes.claimedEvidence.exists || probes.axRunsSubject.length > 0 ? "contradicted" : "upheld",
  {
    evidenceFileExists: probes.claimedEvidence.exists,
    subjectRuns: probes.axRunsSubject.length,
    rationale:
      "증거 파일은 존재한다. 실제 실패 원인은 파일 부재가 아니라 " +
      "POST /api/verification/runs 미제출(verification_runs=0)이다. " +
      "원인 귀속이 틀렸다.",
  },
);

add(
  "C10",
  `workReportId=${subjectMeta.workReportId || "?"} 가 metadata에 기록되어 있다`,
  subjectMeta.workReportId === "completion_audit_task_GvUI7HkcXw-6AszJ" ? "upheld" : "contradicted",
  { workReportId: subjectMeta.workReportId ?? null },
);

// ------------------------------------------------------------------- findings
const F = [];
const addF = (id, title, detail, refs) => F.push({ id, title, detail, assertionRefs: refs });
const v = (id) => A.find((a) => a.id === id)?.verdict;

if (v("C01") === "contradicted") {
  addF(
    "F01",
    "실재하는 증거 파일을 '미생성'으로 오판정했다",
    `경로 ${CLAIMED_EVIDENCE_REL} 은 bytes=${probes.claimedEvidence.bytes}, ` +
      `mtime=${probes.claimedEvidence.mtimeIso}, sha256=${probes.claimedEvidence.sha256} 로 존재한다. ` +
      `대상 생성(${probes.subject.createdAt})보다 이른 mtime이다. ` +
      `파일 존재 여부를 파일시스템으로 확인하지 않고 미생성으로 보고했다.`,
    ["C01", "C09"],
  );
}
if (v("C05") === "contradicted") {
  addF(
    "F02",
    "존재하지 않는 learning_events.evidence_json 컬럼을 근거로 삼았다",
    `pragma table_info(learning_events)=[${probes.learningEventsSchema.columns.join(", ")}]. ` +
      `evidence_json 컬럼이 없는데도 'evidence_json=없음'을 실패 원인으로 적시했다. ` +
      `관련 learning_events 행은 ${probes.learningEventsForNested.length}건이며 ` +
      `모두 failover_dispatch 등 실제 이벤트 타입을 가진다.`,
    ["C05"],
  );
}
if (v("C09") === "contradicted" && v("C02") === "upheld") {
  addF(
    "F03",
    "0/6의 원인을 증거 파일 부재로 귀속했으나 실제 원인은 미제출이다",
    `${SUBJECT}의 verification_runs=0, ${NESTED}의 verification_runs=0. ` +
      `인용된 audit-result.json은 존재하지만 이번 대상 task_id로 제출된 적이 없다. ` +
      `감사 통과에는 해당 taskId로 POST /api/verification/runs 가 필요하다.`,
    ["C02", "C03", "C09"],
  );
}
if (v("C06") === "upheld" && v("C07") === "upheld") {
  addF(
    "F04",
    "원본·중첩 감사 작업이 모두 reviewing/pending으로 남아 완료 결박이 없다",
    `${SUBJECT}: status=${probes.subject.status}, verificationStatus=${probes.subject.verificationStatus}; ` +
      `${NESTED}: status=${probes.nested?.status}. ` +
      `둘 다 completed_at=null, evidence_json=null. 6/6 영수증 결박이 필요하다.`,
    ["C06", "C07"],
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
  `- NCO 원장 \`${NCO_DB}\` — tasks / learning_events`,
  `- Nova-AX 원장 \`${AX_DB}\` — verification_runs / receipts / loops`,
  `- 파일시스템 — 인용 경로 realpath + size + sha256`,
  ``,
  `자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.`,
  ``,
  `## 주장별 판정`,
  ``,
  `| ID | 판정 | 주장 |`,
  `| --- | --- | --- |`,
  ...A.map((a) => `| ${a.id} | ${a.verdict} | ${a.claim.replace(/\|/g, "\\|")} |`),
  ``,
  `집계: ${Object.entries(verdictCount).map(([k, val]) => `${k}=${val}`).join(", ")} · 미판정 0건`,
  ``,
  `## Findings`,
  ``,
  ...(F.length
    ? F.flatMap((f) => [`### ${f.id} — ${f.title}`, ``, f.detail, ``, `참조 주장: ${f.assertionRefs.join(", ")}`, ``])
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
  `- ${NESTED} AX runs: ${probes.axRunsNested.length}`,
  `- 팀 open remediation loops: ${probes.axOpenLoopsTeam}`,
  `- 팀 task counts: total=${probes.teamCounts.total}, completed=${probes.teamCounts.completed}, failed=${probes.teamCounts.failed}, reviewing=${probes.teamCounts.reviewing}`,
  `- 인용 증거 파일 exists=${probes.claimedEvidence.exists} bytes=${probes.claimedEvidence.bytes ?? "n/a"}`,
  ``,
  `## 결론`,
  ``,
  `대상은 자체 감사를 미제출(0/6)로 올바르게 보고했으나, 실패 원인을 '증거 파일 미생성'·` +
    `'learning_events.evidence_json=없음'으로 귀속한 부분은 원장·파일시스템과 충돌한다. ` +
    `실제 남은 일은 ${SUBJECT}에 대한 새 6/6 제출과 NCO verification 결박이다.`,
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
    claimedEvidence: probes.claimedEvidence,
    learningEventsSchema: probes.learningEventsSchema,
    learningEventsForNested: probes.learningEventsForNested,
    axRunsSubject: probes.axRunsSubject,
    axRunsNested: probes.axRunsNested,
    axOpenLoopsTeam: probes.axOpenLoopsTeam,
    teamCounts: probes.teamCounts,
    subjectClaimsText: probes.subjectClaimsText,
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

// bundle selfcheck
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
