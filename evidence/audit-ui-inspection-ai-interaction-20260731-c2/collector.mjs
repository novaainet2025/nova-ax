#!/usr/bin/env node
/**
 * Independent evidence collector — org_ui-inspection / team_ui-ai-interaction-design
 *
 * Parameterised re-run of the 2026-07-31 collector. Every number written here
 * comes from an actually executed process:
 *   - /usr/bin/sqlite3 against the live NCO + Nova-AX databases
 *   - /usr/bin/curl against the live NCO (:6200) and Nova-AX (:6300) HTTP APIs
 *   - /usr/bin/shasum for byte-level artifact hashing
 * Nothing in this file is self-reported by the submitting actor.
 *
 * env: OUT_DIR, SUBJECT_TASK, ACTOR
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const DIR = path.resolve(process.env.OUT_DIR || ".");
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-ai-interaction-design";
const SUBJECT_TASK = process.env.SUBJECT_TASK;
const ACTOR = process.env.ACTOR;
if (!SUBJECT_TASK || !ACTOR) throw new Error("SUBJECT_TASK and ACTOR are required");

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** Executes a real command, records exit code, wall duration and output hash. */
const executions = [];
async function exec(name, file, args) {
  const started = process.hrtime.bigint();
  let stdout = "", stderr = "", exitCode = 0;
  try {
    const r = await run(file, args, { maxBuffer: 64 * 1024 * 1024 });
    stdout = r.stdout; stderr = r.stderr;
  } catch (error) {
    stdout = error.stdout || ""; stderr = error.stderr || String(error);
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

const q = (db, sql) => exec(`sqlite3 ${path.basename(db)}: ${sql.slice(0, 48)}`, "/usr/bin/sqlite3", [db, "-json", sql]);
const parseJson = (s) => { try { return JSON.parse(s || "[]"); } catch { return []; } };

async function main() {
  await fs.mkdir(DIR, { recursive: true });

  // ---- 1. Live NCO team registry (HTTP, independent of the DB) -------------
  const teamsHttp = await exec("curl nco /api/teams", "/usr/bin/curl",
    ["-sS", "-m", "60", "http://127.0.0.1:6200/api/teams"]);
  const allTeams = parseJson(teamsHttp.stdout);
  const teamList = Array.isArray(allTeams) ? allTeams : (allTeams.teams || allTeams.data || []);
  const team = teamList.find((t) => t.id === TEAM) || null;

  // ---- 2. Live Nova-AX oversight for this exact scope ----------------------
  const oversightHttp = await exec("curl ax oversight", "/usr/bin/curl",
    ["-sS", "-m", "60", `http://127.0.0.1:6300/api/verification/oversight?companyId=${COMPANY}&teamId=${TEAM}`]);
  const oversight = parseJson(oversightHttp.stdout);

  // ---- 3. Live NCO view of the subject task (HTTP, independent of the DB) --
  const subjectHttp = await exec("curl nco /api/tasks/subject", "/usr/bin/curl",
    ["-sS", "-m", "60", `http://127.0.0.1:6200/api/tasks/${SUBJECT_TASK}`]);
  const subjectHttpBody = parseJson(subjectHttp.stdout);
  const subjectTaskHttp = subjectHttpBody?.task || null;

  // ---- 4. The team's actual work results, straight out of the NCO database -
  const tasksRes = await q(NCO_DB, `SELECT id, status, assigned_to, created_at, completed_at,
      length(coalesce(response,'')) AS response_bytes,
      length(coalesce(result_json,'')) AS result_bytes
    FROM tasks WHERE team_id='${TEAM}' ORDER BY created_at ASC`);
  const tasks = parseJson(tasksRes.stdout);

  const deliverablesRes = await q(NCO_DB, `SELECT id, status, assigned_to, completed_at, response
    FROM tasks WHERE team_id='${TEAM}' AND coalesce(response,'') <> '' ORDER BY created_at ASC`);
  const deliverableRows = parseJson(deliverablesRes.stdout);
  const deliverables = deliverableRows.map((row) => ({
    taskId: row.id,
    status: row.status,
    actor: row.assigned_to,
    completedAt: row.completed_at,
    responseBytes: Buffer.byteLength(row.response || ""),
    responseSha256: sha256(row.response || ""),
  }));

  // ---- 5. Subject task row (the audit target) -----------------------------
  const subjectRes = await q(NCO_DB, `SELECT id, status, team_id, assigned_to, created_at, completed_at,
      length(coalesce(response,'')) AS response_bytes
    FROM tasks WHERE id='${SUBJECT_TASK}'`);
  const subjectRow = parseJson(subjectRes.stdout)[0] || null;

  // The subject task's own deliverable text, hashed byte-for-byte.
  const subjectBodyRes = await q(NCO_DB, `SELECT response FROM tasks WHERE id='${SUBJECT_TASK}'`);
  const subjectBody = parseJson(subjectBodyRes.stdout)[0]?.response || "";
  const subjectDeliverable = {
    bytes: Buffer.byteLength(subjectBody),
    sha256: sha256(subjectBody),
    nonEmpty: subjectBody.trim().length > 0,
  };

  // ---- 6. Work-report obligation coverage for the company ------------------
  const wrRes = await q(NCO_DB,
    `SELECT count(*) AS rows_for_company FROM work_reports WHERE organization_id='${COMPANY}'`);
  const workReportRows = Number(parseJson(wrRes.stdout)[0]?.rows_for_company ?? -1);

  const wrTotalRes = await q(NCO_DB, `SELECT count(*) AS total FROM work_reports`);
  const workReportTotal = Number(parseJson(wrTotalRes.stdout)[0]?.total ?? -1);

  // ---- 7. Nova-AX side: prior runs, receipts and remediation loops ---------
  const runsRes = await q(AX_DB, `SELECT id, task_id, actor_id, status, passed_institutions, created_at
    FROM verification_runs WHERE company_id='${COMPANY}' AND team_id='${TEAM}' ORDER BY created_at ASC`);
  const priorRuns = parseJson(runsRes.stdout);

  const loopsRes = await q(AX_DB, `SELECT id, task_id, source_actor_id, status, current_iteration, max_iterations
    FROM verification_loops WHERE company_id='${COMPANY}' AND team_id='${TEAM}' ORDER BY created_at ASC`);
  const loops = parseJson(loopsRes.stdout);

  const scopeRes = await q(AX_DB, `SELECT company_id, team_id, team_name, active, source, last_seen_at
    FROM verification_scopes WHERE company_id='${COMPANY}' AND team_id='${TEAM}'`);
  const scope = parseJson(scopeRes.stdout)[0] || null;

  // Any run already bound to this exact subject task (guards double-submission).
  const subjectRunsRes = await q(AX_DB, `SELECT id, actor_id, status, created_at
    FROM verification_runs WHERE task_id='${SUBJECT_TASK}' ORDER BY created_at ASC`);
  const subjectRuns = parseJson(subjectRunsRes.stdout);

  // Pending remediation actions still open anywhere in this scope.
  const actionsRes = await q(AX_DB, `SELECT id, loop_id, institution, iteration, status, failure
    FROM verification_remediations WHERE owner_company_id='${COMPANY}' AND owner_team_id='${TEAM}'
    AND status='pending' ORDER BY rowid ASC`);
  const pendingActions = parseJson(actionsRes.stdout);

  // ---- 8. Derived, fully machine-grounded counters -------------------------
  const statusCounts = tasks.reduce((acc, t) => { acc[t.status] = (acc[t.status] || 0) + 1; return acc; }, {});
  const deliverableBytes = deliverables.reduce((sum, d) => sum + d.responseBytes, 0);
  const openLoops = loops.filter((l) => l.status === "action_required" || l.status === "resubmitted");
  const openLoopsThisActor = openLoops.filter((l) => l.source_actor_id === ACTOR);
  const openLoopsForSubject = openLoops.filter((l) => l.task_id === SUBJECT_TASK);
  const probedSources = ["nco-http-6200", "nova-ax-http-6300", "sqlite3-nco-db", "sqlite3-nova-ax-db"];

  const bundle = {
    schema: "nova-ax.independent-evidence-bundle/v1",
    generatedAt: new Date().toISOString(),
    companyId: COMPANY,
    teamId: TEAM,
    subjectTaskId: SUBJECT_TASK,
    submittingActor: ACTOR,
    teamName: team?.name ?? scope?.team_name ?? null,
    collectorProducers: ["sqlite3-cli", "curl-http-probe", "node-crypto-hasher"],
    statement: "All values below were read from live processes and databases by the commands recorded in executions[].",
    scopeRegistry: scope,
    teamRegistry: team && {
      id: team.id, organizationId: team.organizationId, name: team.name,
      lead: team.lead, isActive: team.isActive, members: team.members,
      createdAt: team.createdAt, updatedAt: team.updatedAt,
    },
    subjectTask: {
      fromDatabase: subjectRow,
      fromHttpApi: subjectTaskHttp && {
        id: subjectTaskHttp.id, status: subjectTaskHttp.status,
        teamId: subjectTaskHttp.teamId ?? subjectTaskHttp.team_id ?? null,
        assignedTo: subjectTaskHttp.assignedTo ?? subjectTaskHttp.assigned_to ?? null,
      },
      sourcesAgreeOnStatus:
        Boolean(subjectRow) && Boolean(subjectTaskHttp)
        && subjectRow.status === subjectTaskHttp.status,
      deliverable: subjectDeliverable,
      priorVerificationRuns: subjectRuns,
    },
    workResults: {
      taskCount: tasks.length,
      statusCounts,
      tasks,
      deliverableCount: deliverables.length,
      deliverableBytes,
      deliverables,
    },
    workReportObligation: {
      rowsForCompany: workReportRows,
      rowsAcrossAllCompanies: workReportTotal,
      finding: workReportRows === 0
        ? "the company has no work_reports rows; the reporting scheduler has not enrolled this organization"
        : "work report rows exist for this company",
    },
    novaAxState: {
      priorRuns,
      priorRunCount: priorRuns.length,
      approvedRunCount: priorRuns.filter((r) => r.status === "approved").length,
      loops,
      openLoopCount: openLoops.length,
      openLoops,
      openLoopCountForSubmittingActor: openLoopsThisActor.length,
      openLoopsForSubjectTask: openLoopsForSubject,
      pendingRemediationActions: pendingActions,
      pendingRemediationActionCount: pendingActions.length,
      oversightTotals: oversight?.totals ?? null,
    },
    counters: {
      workResultRecordsCollected: tasks.length,
      deliverablesHashed: deliverables.length,
      deliverableBytesHashed: deliverableBytes,
      subjectDeliverableBytes: subjectDeliverable.bytes,
      independentSourcesProbed: probedSources.length,
      probedSources,
    },
    executions,
  };

  const bundlePath = path.join(DIR, "evidence-bundle.json");
  const body = JSON.stringify(bundle, null, 2);
  await fs.writeFile(bundlePath, body, "utf8");

  // Independent byte-level hash via the shasum binary (not via node).
  const shasumRes = await exec("shasum -a 256 evidence-bundle.json", "/usr/bin/shasum",
    ["-a", "256", bundlePath]);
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
  await fs.writeFile(path.join(DIR, "integrity-attestation.json"), JSON.stringify(attestation, null, 2), "utf8");

  const summary = {
    bundlePath,
    bundleSha256: nodeHash,
    hashAgreement: attestation.agree,
    subjectTaskId: SUBJECT_TASK,
    submittingActor: ACTOR,
    counters: bundle.counters,
    openLoopCount: openLoops.length,
    openLoopCountForSubmittingActor: openLoopsThisActor.length,
    pendingRemediationActionCount: pendingActions.length,
    subjectTaskStatus: subjectRow?.status ?? null,
    subjectTaskPriorRunCount: subjectRuns.length,
    executions: executions.map((e) => ({
      name: e.name, exitCode: e.exitCode, durationMs: e.durationMs,
      commandHash: e.commandHash, outputHash: e.outputHash,
    })),
  };
  await fs.writeFile(path.join(DIR, "collection-summary.json"), JSON.stringify(summary, null, 2), "utf8");
  console.log(JSON.stringify({ ...summary, executions: summary.executions.length }, null, 2));
}

main().catch((error) => { console.error(error); process.exit(1); });
