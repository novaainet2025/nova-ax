#!/usr/bin/env node
/**
 * Independent evidence collector — org_ui-inspection / team_ui-function-design
 * Subject: task_RPusvqZSRGW_d_re (AM work report, 2026-07-31)
 *
 * Producers: /usr/bin/sqlite3, /usr/bin/curl, /usr/bin/shasum.
 * Submitting actor produces none of the evidence values.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const DIR = path.dirname(new URL(import.meta.url).pathname);
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-function-design";
const SUBJECT = "task_RPusvqZSRGW_d_re";
const AUDIT_TASK = "task_7efZQV9otmF5qlK9";
const DIRECTIVE = "vdir_23dc48fc-bdf7-4e52-8a0e-eae6e8fd63d8";
const WORK_REPORT = "wr_srmQOMYuhWrSLEhf";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const executions = [];

async function exec(name, file, args) {
  const started = process.hrtime.bigint();
  let stdout = "", stderr = "", exitCode = 0;
  try {
    const r = await run(file, args, { maxBuffer: 64 * 1024 * 1024 });
    stdout = r.stdout;
    stderr = r.stderr;
  } catch (error) {
    stdout = error.stdout || "";
    stderr = error.stderr || String(error);
    exitCode = typeof error.code === "number" ? error.code : 1;
  }
  const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
  const commandLine = [file, ...args].join(" ");
  const record = {
    name,
    commandLine,
    exitCode,
    durationMs: Math.max(1, Math.round(durationMs)),
    commandHash: sha256(commandLine),
    outputHash: sha256(stdout),
    outputBytes: Buffer.byteLength(stdout),
    observedAt: new Date().toISOString(),
  };
  executions.push(record);
  return { ...record, stdout, stderr };
}

const q = (db, sql) =>
  exec(`sqlite3 ${path.basename(db)}: ${sql.slice(0, 56)}`, "/usr/bin/sqlite3", [
    db,
    "-json",
    sql,
  ]);
const parseJson = (s) => {
  try {
    return JSON.parse(s || "[]");
  } catch {
    return [];
  }
};

async function main() {
  await fs.mkdir(DIR, { recursive: true });

  const teamsHttp = await exec("curl nco /api/teams", "/usr/bin/curl", [
    "-sS",
    "-m",
    "15",
    "http://127.0.0.1:6200/api/teams",
  ]);
  const allTeams = parseJson(teamsHttp.stdout);
  const teamList = Array.isArray(allTeams)
    ? allTeams
    : allTeams.teams || allTeams.data || [];
  const team = teamList.find((t) => t.id === TEAM) || null;

  const subjectHttp = await exec("curl nco subject task", "/usr/bin/curl", [
    "-sS",
    "-m",
    "15",
    `http://127.0.0.1:6200/api/tasks/${SUBJECT}`,
  ]);
  const subjectApi = parseJson(subjectHttp.stdout);
  const subjectTaskApi = subjectApi.task || subjectApi;

  const oversightHttp = await exec("curl ax oversight", "/usr/bin/curl", [
    "-sS",
    "-m",
    "15",
    `http://127.0.0.1:6300/api/verification/oversight?companyId=${COMPANY}&teamId=${TEAM}`,
  ]);
  const oversight = parseJson(oversightHttp.stdout);

  const subjectRes = await q(
    NCO_DB,
    `SELECT id, status, assigned_to, team_id, created_at, updated_at, completed_at,
      length(coalesce(prompt,'')) AS prompt_bytes,
      length(coalesce(response,'')) AS response_bytes,
      metadata_json, prompt, response
     FROM tasks WHERE id='${SUBJECT}'`
  );
  const subjectRow = parseJson(subjectRes.stdout)[0] || null;
  if (!subjectRow) throw new Error("subject task row missing from NCO DB");

  const auditRes = await q(
    NCO_DB,
    `SELECT id, status, assigned_to, team_id, created_at, metadata_json
     FROM tasks WHERE id='${AUDIT_TASK}'`
  );
  const auditRow = parseJson(auditRes.stdout)[0] || null;

  const wrRes = await q(
    NCO_DB,
    `SELECT id, status, report_date, report_slot, subject_id, source_task_id,
      length(coalesce(body_md,'')) AS body_bytes, submitted_at, updated_at
     FROM work_reports WHERE id='${WORK_REPORT}' OR source_task_id='${SUBJECT}'`
  );
  const workReports = parseJson(wrRes.stdout);

  const tasksRes = await q(
    NCO_DB,
    `SELECT id, status, assigned_to, created_at, completed_at,
      length(coalesce(response,'')) AS response_bytes,
      length(coalesce(result_json,'')) AS result_bytes
     FROM tasks WHERE team_id='${TEAM}' ORDER BY created_at ASC`
  );
  const tasks = parseJson(tasksRes.stdout);

  const deliverablesRes = await q(
    NCO_DB,
    `SELECT id, status, assigned_to, completed_at, response
     FROM tasks WHERE team_id='${TEAM}' AND coalesce(response,'') <> ''
     ORDER BY created_at ASC`
  );
  const deliverableRows = parseJson(deliverablesRes.stdout);
  const deliverables = deliverableRows.map((row) => ({
    taskId: row.id,
    status: row.status,
    actor: row.assigned_to,
    completedAt: row.completed_at,
    responseBytes: Buffer.byteLength(row.response || ""),
    responseSha256: sha256(row.response || ""),
  }));

  const subjectResponsePath = path.join(DIR, "subject-response.txt");
  await fs.writeFile(subjectResponsePath, subjectRow.response || "", "utf8");
  const subjectPromptPath = path.join(DIR, "subject-prompt.txt");
  await fs.writeFile(subjectPromptPath, subjectRow.prompt || "", "utf8");
  const subjectResponseSha = sha256(subjectRow.response || "");
  const subjectPromptSha = sha256(subjectRow.prompt || "");

  const metricLiterals = [
    "전체=50",
    "완료=10",
    "실패성=36",
    "진행=4",
    "완료율=20.0%",
    "opencode/code",
    "80.8%",
    "68.47",
    "33154.73",
    "codex/code",
    "46.7%",
    "46.27",
    "46602.67",
    "opencode/design",
    "100.0%",
    "82.57",
    "50112",
  ];
  const responseText = subjectRow.response || "";
  const promptText = subjectRow.prompt || "";
  const metricChecks = metricLiterals.map((literal) => ({
    literal,
    inPrompt: promptText.includes(literal),
    inResponse: responseText.includes(literal.replace(/=/g, " ").includes("전체")
      ? literal
      : literal),
  }));
  // Remap response checks for Korean report phrasing of counts
  const responseMetricMap = [
    { id: "tasks_total_50", prompt: "전체=50", responseNeedles: ["전체 작업 50건", "전체=50"] },
    { id: "tasks_done_10", prompt: "완료=10", responseNeedles: ["완료 10건", "완료=10"] },
    { id: "tasks_failed_36", prompt: "실패성=36", responseNeedles: ["실패성 36건", "실패성=36"] },
    { id: "tasks_progress_4", prompt: "진행=4", responseNeedles: ["진행 4건", "진행=4", "진행 중인 작업은 4건"] },
    { id: "completion_rate_20", prompt: "완료율=20.0%", responseNeedles: ["완료율 20.0%", "완료율=20.0%"] },
    { id: "opencode_code_80_8", prompt: "80.8%", responseNeedles: ["80.8%"] },
    { id: "opencode_code_quality", prompt: "68.47", responseNeedles: ["68.47"] },
    { id: "opencode_code_ms", prompt: "33154.73", responseNeedles: ["33154.73"] },
    { id: "codex_code_46_7", prompt: "46.7%", responseNeedles: ["46.7%"] },
    { id: "codex_code_quality", prompt: "46.27", responseNeedles: ["46.27"] },
    { id: "codex_code_ms", prompt: "46602.67", responseNeedles: ["46602.67"] },
    { id: "opencode_design_100", prompt: "100.0%", responseNeedles: ["100.0%"] },
    { id: "opencode_design_quality", prompt: "82.57", responseNeedles: ["82.57"] },
    { id: "opencode_design_ms", prompt: "50112", responseNeedles: ["50112"] },
  ];
  const fidelityChecks = responseMetricMap.map((item) => ({
    id: item.id,
    promptContains: promptText.includes(item.prompt),
    responseContains: item.responseNeedles.some((n) => responseText.includes(n)),
  }));

  const sectionChecks = [
    { id: "section_core_work", satisfied: /오늘 핵심 업무/.test(responseText) },
    { id: "section_issues", satisfied: /진행 중 이슈/.test(responseText) },
    { id: "section_next_actions", satisfied: /다음 액션/.test(responseText) },
    { id: "korean_markdown_body", satisfied: responseText.includes("# 2026년 7월 31일 오전 업무보고") },
    {
      id: "no_empty_response",
      satisfied: (subjectRow.response_bytes || 0) > 200,
    },
  ];

  const runsRes = await q(
    AX_DB,
    `SELECT id, task_id, actor_id, status, passed_institutions, created_at
     FROM verification_runs WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
     ORDER BY created_at ASC`
  );
  const priorRuns = parseJson(runsRes.stdout);
  const subjectRuns = priorRuns.filter((r) => r.task_id === SUBJECT);

  const loopsRes = await q(
    AX_DB,
    `SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations
     FROM verification_loops WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
     ORDER BY created_at ASC`
  );
  const loops = parseJson(loopsRes.stdout);
  const openLoops = loops.filter(
    (l) => l.status === "action_required" || l.status === "resubmitted"
  );

  const scopeRes = await q(
    AX_DB,
    `SELECT company_id, team_id, team_name, active, source, last_seen_at
     FROM verification_scopes WHERE company_id='${COMPANY}' AND team_id='${TEAM}'`
  );
  const scope = parseJson(scopeRes.stdout)[0] || null;

  const directiveRes = await q(
    AX_DB,
    `SELECT id, type, status, work_report_id, task_id, subject_task_id, created_at
     FROM verification_directives WHERE id='${DIRECTIVE}'`
  );
  const directive = parseJson(directiveRes.stdout)[0] || null;

  const integrityNco = await exec("sqlite3 nco integrity", "/usr/bin/sqlite3", [
    NCO_DB,
    "PRAGMA integrity_check;",
  ]);
  const integrityAx = await exec("sqlite3 ax integrity", "/usr/bin/sqlite3", [
    AX_DB,
    "PRAGMA integrity_check;",
  ]);

  const statusCounts = tasks.reduce((acc, t) => {
    acc[t.status] = (acc[t.status] || 0) + 1;
    return acc;
  }, {});
  const deliverableBytes = deliverables.reduce((sum, d) => sum + d.responseBytes, 0);
  const probedSources = [
    "nco-http-6200",
    "nova-ax-http-6300",
    "sqlite3-nco-db",
    "sqlite3-nova-ax-db",
  ];

  const fidelityPassed = fidelityChecks.filter(
    (c) => c.promptContains && c.responseContains
  ).length;
  const sectionPassed = sectionChecks.filter((c) => c.satisfied).length;
  const contractChecks = [
    ...sectionChecks,
    ...fidelityChecks.map((c) => ({
      id: c.id,
      satisfied: c.promptContains && c.responseContains,
    })),
    {
      id: "subject_awaiting_verification",
      satisfied:
        subjectRow.status === "reviewing" &&
        String(subjectRow.metadata_json || "").includes('"verificationStatus":"pending"'),
    },
    {
      id: "audit_directive_bound",
      satisfied:
        !!directive &&
        directive.subject_task_id === SUBJECT &&
        directive.task_id === AUDIT_TASK,
    },
    {
      id: "no_open_remediation_loop",
      satisfied: openLoops.length === 0,
    },
    {
      id: "subject_zero_prior_runs",
      satisfied: subjectRuns.length === 0,
    },
    {
      id: "nco_db_integrity_ok",
      satisfied: integrityNco.stdout.trim() === "ok" && integrityNco.exitCode === 0,
    },
    {
      id: "ax_db_integrity_ok",
      satisfied: integrityAx.stdout.trim() === "ok" && integrityAx.exitCode === 0,
    },
  ];
  const passedContract = contractChecks.filter((c) => c.satisfied).length;

  const bundle = {
    schema: "nova-ax.independent-evidence-bundle/v1",
    generatedAt: new Date().toISOString(),
    companyId: COMPANY,
    teamId: TEAM,
    subjectTaskId: SUBJECT,
    auditTaskId: AUDIT_TASK,
    directiveId: DIRECTIVE,
    teamName: team?.name ?? scope?.team_name ?? null,
    collectorProducers: ["sqlite3-cli", "curl-http-probe", "node-crypto-hasher", "shasum-256"],
    statement:
      "All values below were read from live processes and databases by the commands recorded in executions[].",
    scopeRegistry: scope,
    teamRegistry: team && {
      id: team.id,
      organizationId: team.organizationId,
      name: team.name,
      lead: team.lead,
      isActive: team.isActive,
      members: team.members,
    },
    subject: {
      id: subjectRow.id,
      status: subjectRow.status,
      assignedTo: subjectRow.assigned_to,
      teamId: subjectRow.team_id,
      createdAt: subjectRow.created_at,
      updatedAt: subjectRow.updated_at,
      completedAt: subjectRow.completed_at,
      promptBytes: subjectRow.prompt_bytes,
      responseBytes: subjectRow.response_bytes,
      promptSha256: subjectPromptSha,
      responseSha256: subjectResponseSha,
      responsePath: subjectResponsePath,
      promptPath: subjectPromptPath,
      apiStatus: subjectTaskApi?.status ?? null,
      workReports,
    },
    auditWorker: auditRow && {
      id: auditRow.id,
      status: auditRow.status,
      assignedTo: auditRow.assigned_to,
      teamId: auditRow.team_id,
    },
    directive,
    contract: {
      totalChecks: contractChecks.length,
      passedChecks: passedContract,
      failedChecks: contractChecks.length - passedContract,
      passed: passedContract === contractChecks.length,
      checks: contractChecks,
      fidelityPassed,
      fidelityTotal: fidelityChecks.length,
      sectionPassed,
      sectionTotal: sectionChecks.length,
    },
    workResults: {
      taskCount: tasks.length,
      statusCounts,
      tasks,
      deliverableCount: deliverables.length,
      deliverableBytes,
      deliverables,
    },
    novaAxState: {
      priorRuns,
      priorRunCount: priorRuns.length,
      approvedRunCount: priorRuns.filter((r) => r.status === "approved").length,
      subjectRunCount: subjectRuns.length,
      subjectRuns,
      loops,
      openLoopCount: openLoops.length,
      openLoops,
      oversightTotals: oversight?.totals ?? null,
    },
    counters: {
      workResultRecordsCollected: tasks.length,
      deliverablesHashed: deliverables.length,
      deliverableBytesHashed: deliverableBytes,
      independentSourcesProbed: probedSources.length,
      probedSources,
      contractChecksPassed: passedContract,
      contractChecksTotal: contractChecks.length,
      openRemediationLoops: openLoops.length,
    },
    executions,
  };

  const bundlePath = path.join(DIR, "evidence-bundle.json");
  await fs.writeFile(bundlePath, `${JSON.stringify(bundle, null, 2)}\n`, "utf8");

  const shasumRes = await exec("shasum -a 256 evidence-bundle.json", "/usr/bin/shasum", [
    "-a",
    "256",
    bundlePath,
  ]);
  const shasumHash = shasumRes.stdout.trim().split(/\s+/)[0];
  const nodeHash = sha256(await fs.readFile(bundlePath));

  const attestation = {
    bundlePath,
    nodeCryptoSha256: nodeHash,
    shasumBinarySha256: shasumHash,
    agree: nodeHash === shasumHash,
    shasumExitCode: shasumRes.exitCode,
    observedAt: new Date().toISOString(),
  };
  await fs.writeFile(
    path.join(DIR, "integrity-attestation.json"),
    `${JSON.stringify(attestation, null, 2)}\n`,
    "utf8"
  );

  const summary = {
    bundlePath,
    bundleSha256: nodeHash,
    hashAgreement: attestation.agree,
    counters: bundle.counters,
    contract: bundle.contract,
    openLoopCount: openLoops.length,
    subjectStatus: subjectRow.status,
    executions: executions.map((e) => ({
      name: e.name,
      exitCode: e.exitCode,
      durationMs: e.durationMs,
      commandHash: e.commandHash,
      outputHash: e.outputHash,
    })),
  };
  await fs.writeFile(
    path.join(DIR, "collection-summary.json"),
    `${JSON.stringify(summary, null, 2)}\n`,
    "utf8"
  );
  console.log(JSON.stringify(summary, null, 2));
  if (!bundle.contract.passed) process.exitCode = 2;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
