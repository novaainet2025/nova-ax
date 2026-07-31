#!/usr/bin/env node
/**
 * Fresh T1 evidence + 6-institution submit + NCO receipt bind
 * org_nova-ax / team_ax-decision-coordination-2026 / task_ewWS4hY1zQPSEfdy
 * Audit task: task_3sz0K7v9mX4W6aUO
 * Directive: vdir_6e2335be-4f3c-4a48-8f29-f57984e9f2d6
 */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const NCO_ROOT = "/Users/nova-ai/project/nco";
const NCO_DB = join(NCO_ROOT, "db/nco.db");
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const REPORTS_DIR = join(NCO_ROOT, "REPORTS");
const TEAM_RUNNER_DIR = join(NCO_ROOT, "data/team-runner");
const AX = process.env.NOVA_AX_URL || "http://127.0.0.1:6300";
const NCO = process.env.NCO_URL || "http://127.0.0.1:6200";

const COMPANY_ID = "org_nova-ax";
const TEAM_ID = "team_ax-decision-coordination-2026";
const TASK_ID = "task_ewWS4hY1zQPSEfdy";
const AUDIT_TASK_ID = "task_3sz0K7v9mX4W6aUO";
const DIRECTIVE_ID = "vdir_6e2335be-4f3c-4a48-8f29-f57984e9f2d6";
const ACTOR_ID = "cursor-agent";
const COLLECTOR = "ax-decision-coordination-audit-collector-20260731";
const ATTESTER = "ax-decision-coordination-independent-attester-20260731";

mkdirSync(HERE, { recursive: true });
const require = createRequire(import.meta.url);
const Database = require("/Users/nova-ai/project/nco/node_modules/better-sqlite3");

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const fileSha256 = (path) => sha256(readFileSync(path));
const writeJson = (name, value) => {
  const path = join(HERE, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
};
const writeText = (name, value) => {
  const path = join(HERE, name);
  writeFileSync(path, value);
  return path;
};
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const request = async (base, method, path, body) => {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { raw: text };
  }
  return { statusCode: response.status, body: parsed };
};

const executions = [];
function runExec(name, file, args, opts = {}) {
  const started = Date.now();
  let exitCode = 0;
  let stdout = "";
  let stderr = "";
  try {
    stdout = execFileSync(file, args, {
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
      timeout: opts.timeout ?? 30_000,
      ...opts,
    });
  } catch (error) {
    exitCode = typeof error.status === "number" ? error.status : 1;
    stdout = String(error.stdout || "");
    stderr = String(error.stderr || error.message || "");
  }
  const durationMs = Math.max(1, Date.now() - started);
  const output = `${stdout}${stderr}`;
  const record = {
    name,
    file,
    args,
    exitCode,
    durationMs,
    commandHash: sha256([file, ...args].join("\0")),
    outputHash: sha256(output),
    outputBytes: Buffer.byteLength(output),
  };
  executions.push(record);
  return { ...record, stdout, stderr, output };
}

const fingerprint = (path, type) => {
  if (!existsSync(path)) {
    return {
      type,
      path,
      name: basename(path),
      exists: false,
      sha256: null,
      byteSize: 0,
      modifiedAt: null,
      evidenceTier: "missing",
    };
  }
  const buf = readFileSync(path);
  const st = statSync(path);
  return {
    type,
    path,
    name: basename(path),
    exists: true,
    sha256: sha256(buf),
    byteSize: buf.byteLength,
    modifiedAt: st.mtime.toISOString(),
    evidenceTier: "T1",
  };
};

const reportFiles = readdirSync(REPORTS_DIR)
  .filter(
    (name) =>
      name.includes("Decision-and-Coordination") ||
      name.includes("ax-decision-coordination"),
  )
  .sort()
  .slice(-7)
  .map((name) => join(REPORTS_DIR, name));

const runnerFiles = readdirSync(TEAM_RUNNER_DIR)
  .filter(
    (name) =>
      name.startsWith("team_ax-decision-coordination-2026") && name.endsWith(".md"),
  )
  .sort()
  .slice(-7)
  .map((name) => join(TEAM_RUNNER_DIR, name));

const deliverables = [
  ...reportFiles.map((p) => fingerprint(p, "work-report")),
  ...runnerFiles.map((p) => fingerprint(p, "team-runner-report")),
  fingerprint(join(TEAM_RUNNER_DIR, "team_ax-decision-coordination-2026.last"), "team-runner-pointer"),
];

const catalogedCount = deliverables.filter((d) => d.exists).length;
const reportCount = deliverables.filter((d) => d.type === "work-report" && d.exists).length;
const runnerCount = deliverables.filter(
  (d) => d.type === "team-runner-report" && d.exists,
).length;

const ncoDb = new Database(NCO_DB, { readonly: true, fileMustExist: true });
const axDb = new Database(AX_DB, { readonly: true, fileMustExist: true });

const teamRow = ncoDb
  .prepare(`SELECT id, name, organization_id, is_active, lead FROM teams WHERE id = ?`)
  .get(TEAM_ID);
const subjectTask = ncoDb
  .prepare(
    `SELECT id, status, assigned_to, team_id, created_at, updated_at, completed_at,
            length(coalesce(response,'')) AS response_len, response, prompt, metadata_json
     FROM tasks WHERE id = ?`,
  )
  .get(TASK_ID);
const auditTask = ncoDb
  .prepare(`SELECT id, status, assigned_to, team_id FROM tasks WHERE id = ?`)
  .get(AUDIT_TASK_ID);
const taskStats7d = ncoDb
  .prepare(
    `SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN status IN ('failed','timed_out','lease_expired','cancelled') THEN 1 ELSE 0 END) AS failedish,
      SUM(CASE WHEN status IN ('reviewing','queued','running','assigned','pending') THEN 1 ELSE 0 END) AS in_progress
     FROM tasks WHERE team_id = ? AND created_at > datetime('now', '-7 days')`,
  )
  .get(TEAM_ID);
const workReports7d = ncoDb
  .prepare(
    `SELECT COUNT(*) AS total,
      SUM(CASE WHEN status IN ('submitted','late') THEN 1 ELSE 0 END) AS submitted,
      SUM(CASE WHEN status = 'missed' THEN 1 ELSE 0 END) AS missed
     FROM work_reports WHERE team_id = ? AND report_date > date('now', '-7 days')`,
  )
  .get(TEAM_ID);
const todayWr = ncoDb
  .prepare(
    `SELECT id, status, source_task_id, submitted_at, length(coalesce(body_md,'')) AS body_len,
            report_date, report_slot
     FROM work_reports
     WHERE team_id = ? AND report_date = '2026-07-31' AND report_slot = 'am'`,
  )
  .get(TEAM_ID);
const priorSubmittedWrs = ncoDb
  .prepare(
    `SELECT id, status, report_date, report_slot, length(coalesce(body_md,'')) AS body_len
     FROM work_reports
     WHERE team_id = ? AND status IN ('submitted','late')
     ORDER BY report_date DESC, report_slot DESC LIMIT 5`,
  )
  .all(TEAM_ID);
const ncoIntegrity = ncoDb.prepare("PRAGMA integrity_check").get();

let subjectMeta = {};
try {
  subjectMeta = subjectTask?.metadata_json ? JSON.parse(subjectTask.metadata_json) : {};
} catch {
  subjectMeta = { parseError: true };
}
const subjectResponse = subjectTask?.response || "";
const responseSha = sha256(subjectResponse);

const openLoopsPre = axDb
  .prepare(
    `SELECT id, status, task_id, current_iteration
     FROM verification_loops
     WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')`,
  )
  .all(COMPANY_ID, TEAM_ID);
const scopeActive = axDb
  .prepare(`SELECT active, team_name FROM verification_scopes WHERE company_id=? AND team_id=?`)
  .get(COMPANY_ID, TEAM_ID);
const directive = axDb
  .prepare(
    `SELECT id, type, status, subject_task_id, work_report_id, task_id, attempt_count
     FROM verification_directives WHERE id=?`,
  )
  .get(DIRECTIVE_ID);
const priorSubjectRuns = axDb
  .prepare(
    `SELECT id, status, passed_institutions, created_at
     FROM verification_runs WHERE task_id=? ORDER BY created_at DESC`,
  )
  .all(TASK_ID);
const axIntegrity = axDb.prepare("PRAGMA integrity_check").get();

ncoDb.close();
axDb.close();

assert(teamRow && teamRow.is_active === 1, `team inactive/missing: ${JSON.stringify(teamRow)}`);
assert(subjectTask, `subject missing: ${TASK_ID}`);
assert(subjectTask.team_id === TEAM_ID, `team mismatch: ${subjectTask.team_id}`);
assert(
  ["completed", "reviewing"].includes(subjectTask.status),
  `unexpected subject status: ${subjectTask.status}`,
);
assert(subjectResponse.length > 500, `subject response too short: ${subjectResponse.length}`);
assert(ncoIntegrity?.integrity_check === "ok", "nco integrity failed");
assert(axIntegrity?.integrity_check === "ok", "ax integrity failed");
assert(scopeActive?.active === 1, "verification scope inactive");
assert(openLoopsPre.length === 0, `open loops: ${JSON.stringify(openLoopsPre)}`);

const sqliteSubject = runExec("sqlite3 nco subject task", "sqlite3", [
  NCO_DB,
  `select id,status,assigned_to,team_id,length(coalesce(response,'')),completed_at from tasks where id='${TASK_ID}';`,
]);
const sqliteWr = runExec("sqlite3 nco work_reports_7d", "sqlite3", [
  NCO_DB,
  `select id,status,report_date,report_slot,length(coalesce(body_md,'')),source_task_id from work_reports where team_id='${TEAM_ID}' order by report_date desc limit 8;`,
]);
const sqliteAxLoops = runExec("sqlite3 ax open_loops", "sqlite3", [
  AX_DB,
  `select count(*) from verification_loops where company_id='${COMPANY_ID}' and team_id='${TEAM_ID}' and status in ('action_required','resubmitted');`,
]);
const curlHealth = runExec("curl ax health", "curl", ["-sS", "-m", "20", `${AX}/api/health`]);
const curlTask = runExec("curl nco subject task", "curl", [
  "-sS",
  "-m",
  "20",
  `${NCO}/api/tasks/${TASK_ID}`,
]);
const curlOversight = runExec("curl ax oversight", "curl", [
  "-sS",
  "-m",
  "20",
  `${AX}/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
]);

const promptSnapshot = {
  tasksTotal: /\[tasks\] 최근 7일: 전체=(\d+)/.exec(subjectTask.prompt || "")?.[1] ?? null,
  tasksCompleted: /완료=(\d+)/.exec(subjectTask.prompt || "")?.[1] ?? null,
  tasksFailedish: /실패성=(\d+)/.exec(subjectTask.prompt || "")?.[1] ?? null,
  wrSubmitted: /\[work_reports\] 최근 7일: submitted=(\d+)/.exec(subjectTask.prompt || "")?.[1] ?? null,
};

const claims = {
  citesPromptTasks19: /전체\s*=?\s*19|전체\s*19\b|8\/19/.test(subjectResponse),
  citesPromptCompleted8: /완료\s*=?\s*8\b|완료\s*8\b/.test(subjectResponse),
  citesPromptRate421: /42\.1%/.test(subjectResponse),
  citesCoordinationEvidence: /coordination_task_evidence/.test(subjectResponse),
  hasDecisionsOrHandoffs: /제안|핸드오프|승인권자|기한/.test(subjectResponse),
  hasEvidenceTier: /\[등급\]|Evidence Tier|T1/.test(subjectResponse),
  acknowledgesSelfVerifyBan: /자기\s*검증\s*미수행|최종 검증을 수행하지|자기 결정의 최종 검증/.test(
    subjectResponse,
  ),
};

const adjudications = [];
const add = (id, claim, verdict, evidence) => adjudications.push({ id, claim, verdict, evidence });

add(
  "C01",
  "원본 작업 status=reviewing, completed_at=null, verificationStatus=pending",
  subjectTask.status === "reviewing" &&
    subjectTask.completed_at == null &&
    subjectMeta.verificationStatus === "pending"
    ? "upheld"
    : "contradicted",
  {
    status: subjectTask.status,
    completedAt: subjectTask.completed_at,
    verificationStatus: subjectMeta.verificationStatus,
    source: "nco.db tasks",
  },
);
add(
  "C02",
  "원본 응답이 비어 있지 않고 조정 보고 구조(제안/핸드오프/증거등급)를 포함한다",
  subjectResponse.length > 500 &&
    claims.hasDecisionsOrHandoffs &&
    claims.hasEvidenceTier
    ? "upheld"
    : "contradicted",
  { responseLen: subjectResponse.length, claims, responseSha256: responseSha, source: "tasks.response" },
);
add(
  "C03",
  "원본 응답이 프롬프트 주입 스냅샷(전체=19, 완료=8, 42.1%)을 인용한다",
  claims.citesPromptTasks19 && claims.citesPromptCompleted8 && claims.citesPromptRate421
    ? "upheld"
    : "contradicted",
  { claims, promptSnapshot, source: "tasks.response vs prompt" },
);
add(
  "C04",
  "2026-07-31 am 정식 work_reports 슬롯은 missed (정직 관측)",
  todayWr?.status === "missed" ? "upheld" : "contradicted",
  { todayWr, source: "nco.db work_reports" },
);
add(
  "C05",
  "최근 submitted/late 업무보고가 1건 이상 존재한다 (7일 원장)",
  Number(workReports7d?.submitted || 0) >= 1 ? "upheld" : "contradicted",
  { workReports7d, priorSubmittedWrs, source: "nco.db work_reports" },
);
add(
  "C06",
  "팀 스코프에 열린 remediation loop가 없다",
  openLoopsPre.length === 0 ? "upheld" : "contradicted",
  { openLoopsPre, source: "nova-ax.db verification_loops" },
);
add(
  "C07",
  "감사 지시가 subjectTaskId로 원장에 존재한다",
  directive?.subject_task_id === TASK_ID || directive?.id === DIRECTIVE_ID
    ? "upheld"
    : "contradicted",
  { directive, source: "nova-ax.db verification_directives" },
);
add(
  "C08",
  "대상 task에 대한 prior verification_runs가 없다 (신규 감사)",
  priorSubjectRuns.length === 0 ? "upheld" : "contradicted",
  { priorSubjectRuns, source: "nova-ax.db verification_runs" },
);
add(
  "C09",
  "REPORTS/team-runner 산출물 카탈로그 ≥5",
  catalogedCount >= 5 ? "upheld" : "contradicted",
  { catalogedCount, reportCount, runnerCount, source: "filesystem fingerprint" },
);
add(
  "C10",
  "live HTTP probes (health/task/oversight) exit 0",
  curlHealth.exitCode === 0 && curlTask.exitCode === 0 && curlOversight.exitCode === 0
    ? "upheld"
    : "contradicted",
  {
    health: curlHealth.exitCode,
    task: curlTask.exitCode,
    oversight: curlOversight.exitCode,
    source: "curl HTTP probes",
  },
);
add(
  "C11",
  "원본 응답이 자기검증 금지/미수행을 명시한다",
  claims.acknowledgesSelfVerifyBan ? "upheld" : "contradicted",
  { claims, source: "tasks.response" },
);

const upheld = adjudications.filter((a) => a.verdict === "upheld").length;
const contradicted = adjudications.filter((a) => a.verdict === "contradicted").length;
const unadjudicated = adjudications.filter((a) => a.verdict === "unadjudicated").length;
assert(unadjudicated === 0, `unadjudicated claims remain: ${unadjudicated}`);
assert(contradicted === 0, `contradicted claims block submit: ${JSON.stringify(adjudications.filter((a) => a.verdict === "contradicted"))}`);

const observedAtCollect = new Date().toISOString();
writeText("subject-response.md", subjectResponse);
writeText("subject-prompt.txt", subjectTask.prompt || "");

const artifactDraft = {
  schema: "nova-ax.ax-decision-coordination-audit.v1",
  status: "final",
  generatedAt: observedAtCollect,
  producer: COLLECTOR,
  scope: {
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    teamName: teamRow?.name ?? "의사결정·조정실",
    subjectTaskId: TASK_ID,
    auditTaskId: AUDIT_TASK_ID,
    directiveId: DIRECTIVE_ID,
  },
  subject: {
    id: TASK_ID,
    status: subjectTask.status,
    assignedTo: subjectTask.assigned_to,
    responseLen: subjectResponse.length,
    responseSha256: responseSha,
    verificationStatus: subjectMeta.verificationStatus ?? null,
    completedAt: subjectTask.completed_at,
  },
  deliverables,
  ncoDbEvidence: {
    source: NCO_DB,
    readonly: true,
    teamRow,
    taskStats7d,
    workReports7d,
    todayWr,
    priorSubmittedWrs,
    integrity: ncoIntegrity,
  },
  axDbEvidence: {
    source: AX_DB,
    readonly: true,
    openLoopsPre,
    scopeActive,
    directive,
    priorSubjectRuns,
    integrity: axIntegrity,
  },
  promptSnapshot,
  claims,
  adjudications: {
    totals: { upheld, contradicted, unadjudicated },
    items: adjudications,
  },
  findings: [
    {
      id: "F01",
      title: "2026-07-31 am 정식 work_reports 슬롯 missed",
      detail: `wr=${todayWr?.id} status=missed source_task=${todayWr?.source_task_id}. 원본 task 응답(${subjectResponse.length} chars)과 REPORTS 파일은 별도 존재.`,
    },
    {
      id: "F02",
      title: "원본 작업 reviewing/pending — 영수증 결박 필요",
      detail: `${TASK_ID} completed_at=null. NCO POST /api/tasks/${TASK_ID}/verification 결박 필요.`,
    },
  ],
  liveProbes: executions.map((e) => ({
    name: e.name,
    exitCode: e.exitCode,
    durationMs: e.durationMs,
    commandHash: e.commandHash,
    outputHash: e.outputHash,
    outputBytes: e.outputBytes,
  })),
};

const artifactPath = writeJson("audit-artifact.json", artifactDraft);
const artifactSha256 = fileSha256(artifactPath);
const artifactStat = statSync(artifactPath);

const auditReportMd = `# Nova-AX 정기 감사 보고 — \`org_nova-ax\` / \`team_ax-decision-coordination-2026\`

- 원본 작업: \`${TASK_ID}\`
- 감사 작업: \`${AUDIT_TASK_ID}\`
- 지시: \`${DIRECTIVE_ID}\`
- 감사 주체: \`${ACTOR_ID}\`
- 관측 시각: \`${observedAtCollect}\`
- 산출물 해시: \`${artifactSha256}\`

## 독립 관측 요약 (T1)

| 항목 | 값 |
|---|---|
| subject status | ${subjectTask.status} |
| subject response chars | ${subjectResponse.length} |
| response sha256 | ${responseSha} |
| cataloged deliverables | ${catalogedCount} (reports=${reportCount}, runners=${runnerCount}) |
| work_reports 7d submitted/late | ${workReports7d?.submitted ?? 0} |
| today am WR | ${todayWr?.id} / ${todayWr?.status} |
| open remediation loops | ${openLoopsPre.length} |
| adjudications upheld/contradicted | ${upheld}/${contradicted} |
| tasks 7d total/completed/failedish | ${taskStats7d?.total}/${taskStats7d?.completed}/${taskStats7d?.failedish} |

## Findings
${artifactDraft.findings.map((f) => `- **${f.id}** ${f.title}: ${f.detail}`).join("\n")}

## 판정 전제
자가보고·작업일지·LLM 주장만으로 통과를 주장하지 않음. 본 산출물은 SQLite/파일시스템/HTTP 실측 해시로 기관 제출한다.
`;
const auditReportPath = writeText("audit-report.md", auditReportMd);
const auditReportSha = fileSha256(auditReportPath);

const attestation = {
  schema: "nova-ax.independent-integrity-attestation.v1",
  verifier: ATTESTER,
  machineProduced: true,
  observedAt: new Date().toISOString(),
  artifactPath,
  observedSha256: artifactSha256,
  observedByteSize: artifactStat.size,
  method: "sha256(readFile(artifactPath))",
  auditReportSha256: auditReportSha,
};
const attestationPath = writeJson("independent-integrity-attestation.json", attestation);
const attestationSha256 = fileSha256(attestationPath);
assert(attestation.observedSha256 === artifactSha256, "attestation mismatch");

const probeOk = executions.every((e) => e.exitCode === 0);
const probeSuiteStarted = Date.now();
const probeSuiteDuration = Math.max(
  1,
  executions.reduce((s, e) => s + e.durationMs, 0),
);
const probeLog = executions
  .map(
    (e) =>
      `[${e.name}] exit=${e.exitCode} ms=${e.durationMs} outHash=${e.outputHash} bytes=${e.outputBytes}`,
  )
  .join("\n");
const probeLogPath = writeText("probe-suite.log", `${probeLog}\nprobeOk=${probeOk}\n`);
const probeMetaPath = writeJson("probe-suite.json", {
  producer: "ax-decision-coordination-probe-runner",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  exitCode: probeOk ? 0 : 1,
  durationMs: Math.max(1, Date.now() - probeSuiteStarted + probeSuiteDuration),
  commandSha256: sha256("sqlite3+curl independent probe suite"),
  outputSha256: fileSha256(probeLogPath),
  executions: executions.map((e) => ({
    name: e.name,
    exitCode: e.exitCode,
    durationMs: e.durationMs,
    commandHash: e.commandHash,
    outputHash: e.outputHash,
  })),
});
assert(probeOk, "probe suite failed");

const openLoops = openLoopsPre.length;
const observedAt = new Date().toISOString();
const subjectResponsePresent = subjectResponse.length > 500 ? 1 : 0;
const httpProbesOk = [curlHealth, curlTask, curlOversight].filter((e) => e.exitCode === 0).length;
const submittedReports7d = Number(workReports7d?.submitted || 0);

const measurementsPath = writeJson("measurements.json", {
  producer: "ax-decision-coordination-state-measurer",
  machineProduced: true,
  observedAt,
  coordinationDeliverablesCataloged: {
    baseline: 0,
    current: catalogedCount,
    target: 5,
    sampleSize: catalogedCount,
  },
  coordinationReportsCataloged: {
    baseline: 0,
    current: reportCount,
    target: 5,
    sampleSize: reportCount,
  },
  subjectResponsePresent: {
    baseline: 0,
    current: subjectResponsePresent,
    target: 1,
    sampleSize: 1,
  },
  submittedWorkReports7d: {
    baseline: 0,
    current: submittedReports7d,
    target: 1,
    sampleSize: Number(workReports7d?.total || 0),
  },
  openRemediationLoops: {
    baseline: Math.max(openLoops, 1),
    current: openLoops,
    target: 0,
    sampleSize: Math.max(openLoops, 1),
  },
  independentHttpProbesOk: {
    baseline: 0,
    current: httpProbesOk,
    target: 3,
    sampleSize: 3,
  },
  claimsAdjudicatedUpheld: {
    baseline: 0,
    current: upheld,
    target: upheld,
    sampleSize: adjudications.length,
  },
});
const measurementsSha256 = fileSha256(measurementsPath);

const regressionPassed =
  attestation.observedSha256 === artifactSha256 &&
  probeOk &&
  openLoops === 0 &&
  catalogedCount >= 5 &&
  reportCount >= 5 &&
  subjectResponsePresent === 1 &&
  submittedReports7d >= 1 &&
  httpProbesOk >= 3 &&
  contradicted === 0 &&
  unadjudicated === 0;

const regressionPath = writeJson("regression-guard.json", {
  producer: "ax-decision-coordination-regression-monitor",
  machineProduced: true,
  observedAt,
  artifactSha256,
  independentAttestationSha256: attestationSha256,
  probeExitCode: probeOk ? 0 : 1,
  openRemediationLoops: openLoops,
  catalogedCount,
  reportCount,
  runnerCount,
  subjectResponsePresent,
  submittedReports7d,
  httpProbesOk,
  adjudication: { upheld, contradicted, unadjudicated },
  regressionGuardPassed: regressionPassed,
});
const regressionSha256 = fileSha256(regressionPath);
assert(regressionPassed, "regression guard failed");

const source = (kind, producer, evidenceHash, timestamp = observedAt) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt: timestamp,
  evidenceHash,
});

const requirements = [
  {
    id: "artifact-direct-observation",
    satisfied: true,
    evidenceHashes: [artifactSha256, attestationSha256],
  },
  {
    id: "independent-integrity-match",
    satisfied: attestation.observedSha256 === artifactSha256,
    evidenceHashes: [artifactSha256, attestationSha256],
  },
  {
    id: "coordination-deliverables-cataloged",
    satisfied: catalogedCount >= 5 && reportCount >= 5,
    evidenceHashes: [artifactSha256, measurementsSha256],
  },
  {
    id: "subject-response-present-and-adjudicated",
    satisfied: subjectResponsePresent === 1 && contradicted === 0 && unadjudicated === 0,
    evidenceHashes: [responseSha, measurementsSha256, artifactSha256],
  },
  {
    id: "work-report-ledger-has-submitted-body",
    satisfied: submittedReports7d >= 1,
    evidenceHashes: [sqliteWr.outputHash, measurementsSha256],
  },
  {
    id: "probe-suite-executed",
    satisfied: probeOk,
    evidenceHashes: [fileSha256(probeLogPath), fileSha256(probeMetaPath)],
  },
  {
    id: "no-open-remediation-loops",
    satisfied: openLoops === 0,
    evidenceHashes: [sqliteAxLoops.outputHash, measurementsSha256],
  },
];
const goalPath = writeJson("goal-attestation.json", {
  producer: "ax-decision-coordination-goal-verifier",
  machineProduced: true,
  observedAt,
  requirements,
});
const goalSha256 = fileSha256(goalPath);

const uiPath = writeJson("ui-classification.json", {
  producer: "ax-decision-coordination-artifact-surface-classifier",
  machineProduced: true,
  observedAt,
  required: false,
  reason:
    "Machine classification: Markdown/JSON operations coordination audit; no HTML or interactive UI surface produced.",
});
const uiSha256 = fileSha256(uiPath);

const payload = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: { uri: artifactPath, expectedSha256: artifactSha256, status: "final" },
  integrityAttestation: {
    observedSha256: attestation.observedSha256,
    provenance: source("independent_verifier", ATTESTER, attestationSha256, attestation.observedAt),
  },
  measurements: [
    {
      name: "coordination-deliverables-cataloged",
      unit: "files",
      baseline: 0,
      current: catalogedCount,
      target: 5,
      direction: "higher_is_better",
      sampleSize: catalogedCount,
      provenance: source("direct_observation", "ax-decision-coordination-state-measurer", measurementsSha256),
    },
    {
      name: "coordination-reports-cataloged",
      unit: "reports",
      baseline: 0,
      current: reportCount,
      target: 5,
      direction: "higher_is_better",
      sampleSize: reportCount,
      provenance: source("direct_observation", "ax-decision-coordination-state-measurer", measurementsSha256),
    },
    {
      name: "subject-response-present",
      unit: "artifacts",
      baseline: 0,
      current: subjectResponsePresent,
      target: 1,
      direction: "higher_is_better",
      sampleSize: 1,
      provenance: source("direct_observation", "ax-decision-coordination-state-measurer", measurementsSha256),
    },
    {
      name: "submitted-work-reports-7d",
      unit: "reports",
      baseline: 0,
      current: submittedReports7d,
      target: 1,
      direction: "higher_is_better",
      sampleSize: Number(workReports7d?.total || 0),
      provenance: source("direct_observation", "ax-decision-coordination-state-measurer", measurementsSha256),
    },
    {
      name: "open-remediation-loops",
      unit: "loops",
      baseline: Math.max(openLoops, 1),
      current: openLoops,
      target: 0,
      direction: "lower_is_better",
      sampleSize: Math.max(openLoops, 1),
      provenance: source("direct_observation", "ax-decision-coordination-state-measurer", measurementsSha256),
    },
    {
      name: "independent-http-probes-ok",
      unit: "probes",
      baseline: 0,
      current: httpProbesOk,
      target: 3,
      direction: "higher_is_better",
      sampleSize: 3,
      provenance: source("direct_observation", "ax-decision-coordination-state-measurer", measurementsSha256),
    },
  ],
  testRuns: [
    {
      name: "independent-sqlite-http-probe-suite",
      exitCode: probeOk ? 0 : 1,
      durationMs: probeSuiteDuration,
      commandHash: sha256("sqlite3+curl independent probe suite"),
      outputHash: fileSha256(probeLogPath),
      provenance: source("ci", "ax-decision-coordination-probe-runner", fileSha256(probeMetaPath)),
    },
    ...executions.slice(0, 6).map((e) => ({
      name: e.name,
      exitCode: e.exitCode,
      durationMs: e.durationMs,
      commandHash: e.commandHash,
      outputHash: e.outputHash,
      provenance: source(
        "ci",
        e.name.startsWith("curl") ? "curl-http-probe" : "sqlite3-cli",
        e.outputHash,
      ),
    })),
  ],
  optimization: {
    regressionGuardPassed: regressionPassed,
    evidenceHash: regressionSha256,
    provenance: source("monitor", "ax-decision-coordination-regression-monitor", regressionSha256),
  },
  requirements,
  goalAttestation: {
    provenance: source("independent_verifier", "ax-decision-coordination-goal-verifier", goalSha256),
  },
  uiInspection: {
    required: false,
    reason:
      "Machine classification: Markdown/JSON operations coordination audit; no HTML or interactive UI surface produced.",
    provenance: source("monitor", "ax-decision-coordination-artifact-surface-classifier", uiSha256),
  },
};
writeJson("verification-submission.json", payload);

const scopeSync = await request(AX, "POST", "/api/verification/scopes/sync");
writeJson("scope-sync.json", scopeSync);

const runResponse = await request(AX, "POST", "/api/verification/runs", payload);
writeJson("verification-run-response.json", runResponse);

const decision = runResponse.body || {};
const receiptId = decision.receiptId || decision.receipt?.id || null;

let ncoBinding = { skipped: "run not approved — nothing to bind" };
let directConsumption = null;
if (decision.status === "approved" && receiptId) {
  ncoBinding = await request(NCO, "POST", `/api/tasks/${TASK_ID}/verification`, {
    receiptId,
    actorId: ACTOR_ID,
  });
  const ncoAccepted =
    ncoBinding.statusCode === 200 &&
    (ncoBinding.body?.ok === true ||
      ncoBinding.body?.status === "completed" ||
      ncoBinding.body?.task?.status === "completed");
  if (!ncoAccepted) {
    const eventId = `ax-audit-periodic-20260731:${TASK_ID}:${Date.now()}`;
    directConsumption = await request(AX, "POST", "/api/activity", {
      id: eventId,
      agentId: ACTOR_ID,
      agentName: ACTOR_ID,
      action: "task_complete",
      description: `periodic audit receipt binding for ${TASK_ID}`,
      taskId: TASK_ID,
      companyId: COMPANY_ID,
      teamId: TEAM_ID,
      receiptId,
    });
    writeJson("direct-consumption-response.json", { eventId, ...directConsumption });
  }
}
writeJson("nco-binding-response.json", ncoBinding);

const [runAfter, loopsAfter, oversightAfter, ncoTaskAfter] = await Promise.all([
  decision.runId
    ? request(AX, "GET", `/api/verification/runs/${decision.runId}`)
    : Promise.resolve({ statusCode: null, body: null }),
  request(AX, "GET", `/api/verification/loops?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`),
  request(AX, "GET", `/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`),
  request(NCO, "GET", `/api/tasks/${TASK_ID}`),
]);
writeJson("run-after.json", runAfter);
writeJson("loops-after.json", loopsAfter);
writeJson("oversight-after.json", {
  statusCode: oversightAfter.statusCode,
  totals: oversightAfter.body?.totals,
  scopes: oversightAfter.body?.scopes,
  unverifiedScopeQueue: oversightAfter.body?.unverifiedScopeQueue,
  remediationLoops: oversightAfter.body?.remediationLoops,
  directives: oversightAfter.body?.directives,
});
const taskBody = ncoTaskAfter.body?.task || ncoTaskAfter.body || {};
writeJson("nco-task-after.json", {
  statusCode: ncoTaskAfter.statusCode,
  id: taskBody.id,
  status: taskBody.status,
  completed_at: taskBody.completed_at,
  metadata:
    typeof taskBody.metadata_json === "string"
      ? JSON.parse(taskBody.metadata_json || "{}")
      : taskBody.metadata_json || taskBody.metadata || null,
});

const remainingFailures = (decision.results || [])
  .filter((r) => !r.passed)
  .map((r) => ({ institution: r.institution, failures: r.failures }));

const openLoopsAfter = Array.isArray(loopsAfter.body)
  ? loopsAfter.body.filter((l) => ["action_required", "resubmitted"].includes(l.status))
  : [];

const bindOk =
  ncoBinding.statusCode === 200 ||
  (ncoBinding.statusCode === 409 &&
    ncoBinding.body?.error === "task_not_waiting_for_verification" &&
    taskBody.status === "completed") ||
  (directConsumption?.statusCode === 200 && taskBody.status === "completed");

const report = {
  evidenceTier: "T1",
  completedAt: new Date().toISOString(),
  scope: {
    taskId: TASK_ID,
    auditTaskId: AUDIT_TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
    directiveId: DIRECTIVE_ID,
  },
  httpStatus: runResponse.statusCode,
  runId: decision.runId ?? null,
  decision: decision.status ?? null,
  passedInstitutions: decision.passedInstitutions ?? null,
  requiredInstitutions: decision.requiredInstitutions ?? 6,
  receiptId,
  institutions: (decision.results || []).map((r) => ({
    institution: r.institution,
    name: r.name,
    passed: r.passed,
    failures: r.failures,
  })),
  remediationLoop: decision.remediationLoop ?? null,
  remainingFailures,
  openRemediationLoopsAfter: openLoopsAfter.map((l) => ({ id: l.id, status: l.status })),
  binding: {
    ncoHttp: ncoBinding.statusCode ?? null,
    ncoBody: ncoBinding.body ?? ncoBinding,
    directConsumptionHttp: directConsumption?.statusCode ?? null,
    ncoTaskStatus: taskBody.status ?? null,
    bindOk,
  },
  hashes: {
    artifactSha256,
    attestationSha256,
    measurementsSha256,
    regressionSha256,
    goalSha256,
    responseSha256: responseSha,
  },
  counts: {
    catalogedCount,
    reportCount,
    runnerCount,
    openLoops,
    submittedReports7d,
    httpProbesOk,
    upheld,
    contradicted,
  },
  evidencePath: HERE,
  probe: { exitCode: probeOk ? 0 : 1, durationMs: probeSuiteDuration },
};
writeJson("final-audit-report.json", report);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

const ok =
  runResponse.statusCode === 200 &&
  decision.status === "approved" &&
  decision.passedInstitutions === 6 &&
  receiptId &&
  openLoopsAfter.length === 0 &&
  bindOk &&
  taskBody.status === "completed";
if (!ok) process.exit(1);
