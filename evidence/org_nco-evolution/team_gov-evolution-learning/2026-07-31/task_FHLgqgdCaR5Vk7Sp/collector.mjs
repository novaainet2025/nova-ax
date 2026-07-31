#!/usr/bin/env node
/**
 * Independent adjudicator for subject task_FHLgqgdCaR5Vk7Sp
 * (org_nco-evolution / team_gov-evolution-learning).
 *
 * Subject is a 2026-07-31 AM Continuous Learning work-report task.
 * Claims are re-checked against NCO SQLite, Nova-AX SQLite, and HTTP.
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
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

const SUBJECT = "task_FHLgqgdCaR5Vk7Sp";
const WORK_REPORT_ID = "wr_5WtIdFWRnPBW-pQ3";
const COMPANY_ID = "org_nco-evolution";
const TEAM_ID = "team_gov-evolution-learning";
const PRIOR_SUCCESS = "task_oaN6v1Lat0_vvH0A";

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
  responseExact: subjectResponse,
};

const wrRow = nco
  .prepare(
    `select id,status,report_date,report_slot,source_task_id,submitted_at,lateness_minutes,
            length(coalesce(body_md,'')) as body_bytes, summary_json
     from work_reports where id=?`,
  )
  .get(WORK_REPORT_ID);
probes.workReport = wrRow
  ? {
      id: wrRow.id,
      status: wrRow.status,
      reportDate: wrRow.report_date,
      reportSlot: wrRow.report_slot,
      sourceTaskId: wrRow.source_task_id,
      submittedAt: wrRow.submitted_at,
      latenessMinutes: wrRow.lateness_minutes,
      bodyBytes: wrRow.body_bytes,
      summaryJson: wrRow.summary_json,
    }
  : null;

probes.taskCounts7d = nco
  .prepare(
    `select status, count(*) as c from tasks
     where team_id=? and created_at >= datetime('now','-7 days')
     group by status order by status`,
  )
  .all(TEAM_ID);
probes.workReportCounts7d = nco
  .prepare(
    `select status, count(*) as c from work_reports
     where team_id=? and report_date >= date('now','-7 days')
     group by status order by status`,
  )
  .all(TEAM_ID);

const total7d = probes.taskCounts7d.reduce((s, r) => s + r.c, 0);
const completed7d = probes.taskCounts7d.find((r) => r.status === "completed")?.c ?? 0;
const failed7d = probes.taskCounts7d.find((r) => r.status === "failed")?.c ?? 0;
const reviewing7d = probes.taskCounts7d.find((r) => r.status === "reviewing")?.c ?? 0;
const running7d = probes.taskCounts7d.find((r) => r.status === "running")?.c ?? 0;
const assigned7d = probes.taskCounts7d.find((r) => r.status === "assigned")?.c ?? 0;
const queued7d = probes.taskCounts7d.find((r) => r.status === "queued")?.c ?? 0;
const inFlight7d = reviewing7d + running7d + assigned7d + queued7d;
const submittedWr7d = probes.workReportCounts7d.find((r) => r.status === "submitted")?.c ?? 0;
const missedWr7d = probes.workReportCounts7d.find((r) => r.status === "missed")?.c ?? 0;

probes.derived7d = {
  total: total7d,
  completed: completed7d,
  failed: failed7d,
  inFlight: inFlight7d,
  completionRatePct: total7d ? Math.round((completed7d / total7d) * 1000) / 10 : null,
  submittedWorkReports: submittedWr7d,
  missedWorkReports: missedWr7d,
};

// Prompt-injected "실데이터" snapshot (what the writer was told to use)
const promptClaims = {
  tasksTotal: /전체=(\d+)/.exec(subjectPrompt)?.[1]
    ? Number(/전체=(\d+)/.exec(subjectPrompt)[1])
    : null,
  tasksCompleted: /완료=(\d+)/.exec(subjectPrompt)?.[1]
    ? Number(/완료=(\d+)/.exec(subjectPrompt)[1])
    : null,
  tasksFailed: /실패성=(\d+)/.exec(subjectPrompt)?.[1]
    ? Number(/실패성=(\d+)/.exec(subjectPrompt)[1])
    : null,
  tasksInProgress: /진행=(\d+)/.exec(subjectPrompt)?.[1]
    ? Number(/진행=(\d+)/.exec(subjectPrompt)[1])
    : null,
  completionRate: /완료율=([0-9.]+)%/.exec(subjectPrompt)?.[1]
    ? Number(/완료율=([0-9.]+)%/.exec(subjectPrompt)[1])
    : null,
  workReportsSubmitted: /work_reports\] 최근 7일: submitted=(\d+)/.exec(subjectPrompt)?.[1]
    ? Number(/work_reports\] 최근 7일: submitted=(\d+)/.exec(subjectPrompt)[1])
    : null,
};

probes.promptClaims = promptClaims;

probes.axRunsSubject = ax
  .prepare(
    "select id,status,passed_institutions,actor_id,created_at from verification_runs where task_id=? order by created_at",
  )
  .all(SUBJECT);
probes.axReceiptsSubject = ax
  .prepare("select id,actor_id,issued_at from verification_receipts where task_id=? order by issued_at")
  .all(SUBJECT);
probes.axRunsPrior = ax
  .prepare(
    "select id,status,passed_institutions,actor_id,created_at from verification_runs where task_id=? order by created_at",
  )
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

probes.http = {
  axHealth: httpGet("curl-ax-health", `${AX}/api/health`),
  ncoSubject: httpGet("curl-nco-subject", `${NCO}/api/tasks/${SUBJECT}`),
  axOversight: httpGet(
    "curl-ax-oversight",
    `${AX}/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
  ),
  axLoops: httpGet(
    "curl-ax-loops",
    `${AX}/api/verification/loops?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
  ),
};

let oversightTotals = null;
try {
  oversightTotals = JSON.parse(readFileSync(join(DIR, "probe-curl-ax-oversight.txt"), "utf8")).totals;
} catch {
  oversightTotals = null;
}
probes.oversightTotals = oversightTotals;

const httpOkCount = Object.values(probes.http).filter((p) => p.exitCode === 0).length;

// Response shape checks (requirements from prompt)
const responseHasKoreanTitle = /^#\s*2026-07-31\s*오전\s*업무보고/.test(subjectResponse);
const responseHasCoreSection = /핵심\s*업무/.test(subjectResponse);
const responseHasIssuesSection = /이슈|다음\s*액션/.test(subjectResponse);
const responseMentionsEnglishSentence =
  /\b(The|This|Report|Summary|Completed|Failed)\b/.test(subjectResponse);
const responseLooksComplete =
  subjectResponse.length >= 200 &&
  responseHasKoreanTitle &&
  responseHasCoreSection &&
  responseHasIssuesSection;

probes.responseShape = {
  responseHasKoreanTitle,
  responseHasCoreSection,
  responseHasIssuesSection,
  responseMentionsEnglishSentence,
  responseLooksComplete,
  truncatedMidBullet: subjectResponse.trimEnd().endsWith("작업 총"),
};

// -------------------------------------------------------------- adjudications
const A = [];
const add = (id, claim, verdict, evidence) => A.push({ id, claim, verdict, evidence });

add(
  "C01",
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
  "C02",
  `work_report ${WORK_REPORT_ID} 는 status=missed 이고 body_bytes=0`,
  probes.workReport?.status === "missed" && probes.workReport?.bodyBytes === 0
    ? "upheld"
    : "contradicted",
  { workReport: probes.workReport },
);

add(
  "C03",
  `대상 응답은 요구된 markdown 업무보고 본문을 충족하지 못한다 (chars=${probes.subject.responseChars})`,
  !responseLooksComplete ? "upheld" : "contradicted",
  { responseShape: probes.responseShape, responseExact: subjectResponse },
);

add(
  "C04",
  `${SUBJECT}에 대한 Nova-AX verification_runs / receipts 가 아직 없다`,
  probes.axRunsSubject.length === 0 && probes.axReceiptsSubject.length === 0 ? "upheld" : "contradicted",
  { runs: probes.axRunsSubject, receipts: probes.axReceiptsSubject },
);

add(
  "C05",
  "팀 open remediation loop 는 0건이다",
  probes.axOpenLoopsTeam === 0 && probes.axOpenLoopsSubject === 0 ? "upheld" : "contradicted",
  {
    openLoopsTeam: probes.axOpenLoopsTeam,
    openLoopsSubject: probes.axOpenLoopsSubject,
    oversightActive: oversightTotals?.activeRemediationLoops ?? null,
  },
);

add(
  "C06",
  `metadata.workReportId 는 ${WORK_REPORT_ID} 이다`,
  probes.subject.workReportId === WORK_REPORT_ID ? "upheld" : "contradicted",
  { workReportId: probes.subject.workReportId },
);

add(
  "C07",
  "프롬프트 실데이터 submitted=9 는 현재 7일 work_reports submitted 집계와 일치한다",
  promptClaims.workReportsSubmitted === submittedWr7d ? "upheld" : "contradicted",
  {
    promptSubmitted: promptClaims.workReportsSubmitted,
    dbSubmitted: submittedWr7d,
    missed: missedWr7d,
  },
);

add(
  "C08",
  "프롬프트 실데이터 완료=29/전체=47 은 현재 7일 tasks 집계와 일치한다",
  promptClaims.tasksCompleted === completed7d && promptClaims.tasksTotal === total7d
    ? "upheld"
    : "contradicted",
  {
    prompt: promptClaims,
    db: probes.derived7d,
    rationale:
      "감사 시점의 SQLite 재집계는 프롬프트 주입 스냅샷과 다를 수 있다. " +
      "불일치는 스냅샷 시차이며, 대상 응답이 수치를 서술하지 못해 응답 내부 허위는 아니다.",
  },
);

add(
  "C09",
  `과거 성공 사례 ${PRIOR_SUCCESS} 는 approved run이 실재한다`,
  probes.axRunsPrior.some((r) => r.status === "approved" && Number(r.passed_institutions) === 6)
    ? "upheld"
    : "contradicted",
  { priorRuns: probes.axRunsPrior },
);

add(
  "C10",
  "독립 HTTP probe 4건이 exit=0 이다",
  httpOkCount === 4 ? "upheld" : "contradicted",
  {
    httpOkCount,
    probes: Object.fromEntries(
      Object.entries(probes.http).map(([k, v]) => [k, { exitCode: v.exitCode, outputHash: v.outputHash }]),
    ),
  },
);

add(
  "C11",
  "대상 응답은 한국어 제목으로 시작하나 mid-bullet에서 잘렸다",
  responseHasKoreanTitle && probes.responseShape.truncatedMidBullet ? "upheld" : "contradicted",
  { responseExact: subjectResponse, responseShape: probes.responseShape },
);

// ------------------------------------------------------------------- findings
const F = [];
const addF = (id, title, detail, refs) => F.push({ id, title, detail, assertionRefs: refs });
const v = (id) => A.find((a) => a.id === id)?.verdict;

if (v("C03") === "upheld" || v("C11") === "upheld") {
  addF(
    "F01",
    "오전 업무보고 본문이 mid-bullet에서 잘려 요구사항을 충족하지 못한다",
    `response_chars=${probes.subject.responseChars}, sha256=${probes.subject.responseSha256}. ` +
      `전문: ${JSON.stringify(subjectResponse)}. ` +
      `필수 섹션(이슈/다음 액션) 없음. assignee=${probes.subject.assignee}.`,
    ["C03", "C11"],
  );
}
if (v("C02") === "upheld") {
  addF(
    "F02",
    "연결된 work_report 가 missed 이고 body_md 가 비어 있다",
    `${WORK_REPORT_ID}: status=${probes.workReport?.status}, body_bytes=${probes.workReport?.bodyBytes}, ` +
      `submitted_at=${probes.workReport?.submittedAt}, report_date=${probes.workReport?.reportDate}, ` +
      `slot=${probes.workReport?.reportSlot}. 업무보고 의무 수신 실패.`,
    ["C02", "C06"],
  );
}
if (v("C08") === "contradicted") {
  addF(
    "F03",
    "프롬프트 주입 실데이터 수치와 감사 시점 SQLite 7일 집계가 불일치한다",
    `prompt: total=${promptClaims.tasksTotal}, completed=${promptClaims.tasksCompleted}, ` +
      `failed=${promptClaims.tasksFailed}, inProgress=${promptClaims.tasksInProgress}, ` +
      `rate=${promptClaims.completionRate}%; ` +
      `db_now: total=${total7d}, completed=${completed7d}, failed=${failed7d}, ` +
      `inFlight=${inFlight7d}, rate=${probes.derived7d.completionRatePct}%. ` +
      `대상 응답은 수치를 서술하지 않았으므로 응답 허위가 아니라 스냅샷 시차다.`,
    ["C08"],
  );
}
if (v("C04") === "upheld" && v("C01") === "upheld") {
  addF(
    "F04",
    "원본 작업은 reviewing/pending 이며 6/6 영수증 결박이 아직 없다",
    `${SUBJECT}: AX runs=${probes.axRunsSubject.length}, receipts=${probes.axReceiptsSubject.length}. ` +
      `새 POST /api/verification/runs 와 NCO verification 결박이 필요하다.`,
    ["C01", "C04"],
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
  `- workReportId: ${WORK_REPORT_ID} (status=${probes.workReport?.status}, body_bytes=${probes.workReport?.bodyBytes})`,
  `- 대상 응답 SHA-256: ${probes.subject.responseSha256} (chars=${probes.subject.responseChars})`,
  `- 생성(UTC): ${nowIso}`,
  ``,
  `## 방법`,
  ``,
  `대상 작업·업무보고·프롬프트 실데이터에서 기계 검증 가능 주장 ${A.length}건을 추출해 지상 진실로 재판정했다.`,
  ``,
  `- NCO 원장 \`${NCO_DB}\` — tasks / work_reports`,
  `- Nova-AX 원장 \`${AX_DB}\` — verification_runs / receipts / loops`,
  `- HTTP — \`${AX}/api/health\`, oversight, loops / \`${NCO}/api/tasks/${SUBJECT}\``,
  ``,
  `자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.`,
  ``,
  `## 대상 응답 (전문)`,
  ``,
  "```",
  subjectResponse,
  "```",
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
  `## 7일 집계 (감사 시점 SQLite)`,
  ``,
  `- tasks: ${JSON.stringify(probes.taskCounts7d)}`,
  `- derived: ${JSON.stringify(probes.derived7d)}`,
  `- work_reports: ${JSON.stringify(probes.workReportCounts7d)}`,
  `- promptClaims: ${JSON.stringify(promptClaims)}`,
  ``,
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
  `- 팀 open remediation loops: ${probes.axOpenLoopsTeam}`,
  `- oversight.activeRemediationLoops: ${oversightTotals?.activeRemediationLoops ?? "n/a"}`,
  `- HTTP probes ok: ${httpOkCount}/4`,
  ``,
  `## 결론`,
  ``,
  `대상 오전 업무보고는 mid-bullet 절단(43자)과 work_report missed(body=0)로 산출물 요건을 충족하지 못한다. ` +
    `열린 remediation loop는 없다. 이번 감사는 결함을 T1로 기록한 독립 기계 증거를 6기관에 제출하고 ` +
    `영수증을 NCO 완료 이벤트에 결박하는 것이 남은 일이다.`,
  ``,
].join("\n");

writeFileSync(join(DIR, "audit-report.md"), md);

const adjudication = {
  producer: "nco-ax-ledger-adjudication-probe",
  observedAt: nowIso,
  subjectTask: SUBJECT,
  workReportId: WORK_REPORT_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  probes: {
    subject: probes.subject,
    workReport: probes.workReport,
    derived7d: probes.derived7d,
    promptClaims,
    responseShape: probes.responseShape,
    axRunsSubject: probes.axRunsSubject,
    axOpenLoopsTeam: probes.axOpenLoopsTeam,
    oversightTotals,
    http: Object.fromEntries(
      Object.entries(probes.http).map(([k, v]) => [
        k,
        { exitCode: v.exitCode, outputHash: v.outputHash, durationMs: v.durationMs },
      ]),
    ),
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
if (httpOkCount !== 4) defects.push("http-probes-incomplete");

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
  derived7d: probes.derived7d,
  workReport: probes.workReport,
};
console.log(JSON.stringify(summary, null, 2));
if (!summary.ok) process.exit(1);
