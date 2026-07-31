#!/usr/bin/env node
/**
 * Remediation evidence collector for task_K6j93jd2kiyoIOO3 / vloop_773bcbc8.
 * Producers: sqlite3, shasum. Submitting actor produces none of the values.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const DIR = path.dirname(new URL(import.meta.url).pathname);
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-accessibility";
const TASK_ID = "task_K6j93jd2kiyoIOO3";
const REPORT_ID = "wr_2iYppPPAH5DnmN2W";
const LOOP_ID = "vloop_773bcbc8-7f7d-49ac-b78e-1121b1ef1ac6";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const executions = [];

async function execute(name, file, args) {
  const start = process.hrtime.bigint();
  let stdout = "";
  let stderr = "";
  let exitCode = 0;
  try {
    const result = await run(file, args, { maxBuffer: 64 * 1024 * 1024 });
    stdout = result.stdout;
    stderr = result.stderr;
  } catch (error) {
    stdout = error.stdout || "";
    stderr = error.stderr || String(error);
    exitCode = typeof error.code === "number" ? error.code : 1;
  }
  const durationMs = Math.max(1, Math.round(Number(process.hrtime.bigint() - start) / 1e6));
  const commandLine = [file, ...args].join(" ");
  const record = {
    name,
    commandLine,
    exitCode,
    durationMs,
    commandHash: sha256(commandLine),
    outputHash: sha256(stdout),
    outputBytes: Buffer.byteLength(stdout),
    observedAt: new Date().toISOString(),
  };
  executions.push(record);
  return { ...record, stdout, stderr };
}

const query = (name, database, sql) =>
  execute(name, "/usr/bin/sqlite3", [database, "-json", sql]);
const parseRows = (text) => JSON.parse(text || "[]");

await fs.mkdir(DIR, { recursive: true });

const taskResult = await query(
  "nco subject task row",
  NCO_DB,
  `SELECT id, status, assigned_to, team_id, length(coalesce(response,'')) AS response_bytes,
      created_at, updated_at, completed_at
   FROM tasks WHERE id='${TASK_ID}'`,
);
const task = parseRows(taskResult.stdout)[0] || null;

const reportResult = await query(
  "nco work report obligation row",
  NCO_DB,
  `SELECT id, organization_id, team_id, status, due_at, submitted_at, title,
      length(coalesce(body_md,'')) AS body_bytes, updated_at
   FROM work_reports WHERE id='${REPORT_ID}'`,
);
const workReport = parseRows(reportResult.stdout)[0] || null;

const loopResult = await query(
  "nova ax open remediation loop row",
  AX_DB,
  `SELECT id, original_run_id, task_id, source_actor_id, status,
      current_iteration, max_iterations, latest_run_id, created_at, updated_at
   FROM verification_loops WHERE id='${LOOP_ID}'`,
);
const loop = parseRows(loopResult.stdout)[0] || null;

const priorRunsResult = await query(
  "nova ax prior verification runs for subject",
  AX_DB,
  `SELECT id, actor_id, status, passed_institutions, created_at
   FROM verification_runs WHERE task_id='${TASK_ID}' ORDER BY created_at`,
);
const priorRuns = parseRows(priorRunsResult.stdout);

const scopeResult = await query(
  "nova ax verification scope row",
  AX_DB,
  `SELECT company_id, team_id, team_name, active, source, last_seen_at
   FROM verification_scopes
   WHERE company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}'`,
);
const scope = parseRows(scopeResult.stdout)[0] || null;

const taskResponsePath = path.join(DIR, "actual-task-response.md");
await fs.writeFile(taskResponsePath, task?.response || "", "utf8");
// Re-fetch full response
const fullTask = await query(
  "nco subject task response",
  NCO_DB,
  `SELECT response FROM tasks WHERE id='${TASK_ID}'`,
);
const fullResponse = parseRows(fullTask.stdout)[0]?.response || "";
await fs.writeFile(taskResponsePath, fullResponse, "utf8");
const responseHash = sha256(await fs.readFile(taskResponsePath));

const workReportReceived = Boolean(
  workReport
  && workReport.submitted_at
  && Number(workReport.body_bytes) > 0
  && ["submitted", "late"].includes(workReport.status),
);

const bundle = {
  schema: "nova-ax.independent-evidence-bundle/v1",
  purpose: "remediation-for-open-loop",
  generatedAt: new Date().toISOString(),
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  subjectTaskId: TASK_ID,
  loopId: LOOP_ID,
  collectorProducers: ["sqlite3-cli", "node-crypto", "shasum-256"],
  subjectTask: task,
  actualTaskResponse: {
    path: taskResponsePath,
    bytes: Buffer.byteLength(fullResponse),
    sha256: responseHash,
  },
  workReportObligation: {
    report: workReport,
    received: workReportReceived,
  },
  openLoop: loop,
  priorRuns,
  scope,
  factualChecks: {
    subjectExists: Boolean(task),
    actualResponsePresent: Number(task?.response_bytes || 0) > 0 || fullResponse.length > 0,
    workReportReceived,
    openLoopIsActionRequired: loop?.status === "action_required",
    openLoopActorIsCodex: loop?.source_actor_id === "codex",
  },
  executions,
};

const bundlePath = path.join(DIR, "evidence-bundle.json");
await fs.writeFile(bundlePath, JSON.stringify(bundle, null, 2), "utf8");

const shasumResult = await execute(
  "shasum evidence bundle",
  "/usr/bin/shasum",
  ["-a", "256", bundlePath],
);
const shasumHash = shasumResult.stdout.trim().split(/\s+/)[0];
const nodeHash = sha256(await fs.readFile(bundlePath));

const attestation = {
  bundlePath,
  nodeCryptoSha256: nodeHash,
  shasumBinarySha256: shasumHash,
  agree: nodeHash === shasumHash,
  shasumExitCode: shasumResult.exitCode,
  observedAt: new Date().toISOString(),
};
await fs.writeFile(
  path.join(DIR, "integrity-attestation.json"),
  JSON.stringify(attestation, null, 2),
  "utf8",
);

const summary = {
  bundlePath,
  bundleSha256: nodeHash,
  hashAgreement: attestation.agree,
  taskStatus: task?.status ?? null,
  taskResponseBytes: Buffer.byteLength(fullResponse),
  workReportStatus: workReport?.status ?? null,
  workReportBodyBytes: Number(workReport?.body_bytes || 0),
  workReportReceived,
  loopStatus: loop?.status ?? null,
  priorRunCount: priorRuns.length,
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
  JSON.stringify(summary, null, 2),
  "utf8",
);
process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
if (!workReportReceived) process.exitCode = 2;
