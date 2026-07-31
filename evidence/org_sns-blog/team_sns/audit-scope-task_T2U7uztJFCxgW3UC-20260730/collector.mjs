#!/usr/bin/env node
/**
 * Independent evidence collector — org_sns-blog / team_sns (scope audit)
 *
 * Audit task: task_T2U7uztJFCxgW3UC (periodic scope audit, no single subject task)
 *
 * Every number written here comes from an actually executed process:
 *   - /usr/bin/sqlite3 against the live NCO + Nova-AX databases
 *   - /usr/bin/curl against the live NCO (:6200) and Nova-AX (:6300) HTTP APIs
 *   - /usr/bin/shasum for byte-level artifact hashing
 * Nothing here is self-reported by the submitting actor (claude-code).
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
const COMPANY = "org_sns-blog";
const TEAM = "team_sns";
const AUDIT_TASK = "task_T2U7uztJFCxgW3UC";
const ACTOR = "claude-code";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** Executes a real command, records exit code, wall duration and output hash. */
const executions = [];
async function exec(name, file, args) {
  const started = process.hrtime.bigint();
  let stdout = "", stderr = "", exitCode = 0;
  try {
    const r = await run(file, args, { maxBuffer: 256 * 1024 * 1024 });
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

const q = (db, label, sql) => exec(`sqlite3 ${label}`, "/usr/bin/sqlite3", [db, "-json", sql]);
const parseJson = (s) => { try { return JSON.parse(s || "[]"); } catch { return []; } };

/** A 64-hex string whose characters are all identical == placeholder, not a real digest. */
const PLACEHOLDER_RE = /^([0-9a-f])\1{63}$/i;
const HEX64_RE = /\b[0-9a-f]{64}\b/gi;

async function main() {
  await fs.mkdir(DIR, { recursive: true });

  // ---- 1. Live NCO team registry (HTTP, independent of the DB) -------------
  const teamsHttp = await exec("curl nco /api/teams", "/usr/bin/curl",
    ["-sS", "-m", "60", "http://localhost:6200/api/teams"]);
  const allTeams = parseJson(teamsHttp.stdout);
  const teamList = Array.isArray(allTeams) ? allTeams : (allTeams.teams || allTeams.data || []);
  const team = teamList.find((t) => t.id === TEAM) || null;

  // ---- 2. Live Nova-AX oversight for this exact scope ----------------------
  const oversightHttp = await exec("curl ax oversight", "/usr/bin/curl",
    ["-sS", "-m", "60", `http://127.0.0.1:6300/api/verification/oversight?companyId=${COMPANY}&teamId=${TEAM}`]);
  const oversight = parseJson(oversightHttp.stdout);

  // ---- 3. Live NCO view of the audit task itself --------------------------
  const auditTaskHttp = await exec("curl nco /api/tasks/audit-task", "/usr/bin/curl",
    ["-sS", "-m", "60", `http://localhost:6200/api/tasks/${AUDIT_TASK}`]);
  const auditTaskBody = parseJson(auditTaskHttp.stdout);
  const auditTaskFromHttp = auditTaskBody?.task || null;

  // ---- 4. The team's actual work results, straight out of the NCO database -
  const tasksRes = await q(NCO_DB, "team_sns tasks", `SELECT id, status, assigned_to, created_at, completed_at,
      length(coalesce(response,'')) AS response_bytes
    FROM tasks WHERE team_id='${TEAM}' ORDER BY created_at ASC`);
  const tasks = parseJson(tasksRes.stdout);

  const deliverablesRes = await q(NCO_DB, "team_sns deliverables", `SELECT id, status, assigned_to, completed_at, response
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

  const auditTaskRes = await q(NCO_DB, "audit task row", `SELECT id, status, team_id, assigned_to, created_at, completed_at
    FROM tasks WHERE id='${AUDIT_TASK}'`);
  const auditTaskRow = parseJson(auditTaskRes.stdout)[0] || null;

  // ---- 5. Nova-AX ledger for the scope ------------------------------------
  const runsRes = await q(AX_DB, "scope verification runs", `SELECT id, task_id, actor_id, task_type, status,
      passed_institutions, created_at, results_json, evidence_summary_json
    FROM verification_runs WHERE company_id='${COMPANY}' AND team_id='${TEAM}' ORDER BY created_at ASC`);
  const runRows = parseJson(runsRes.stdout);

  const loopsRes = await q(AX_DB, "scope remediation loops", `SELECT id, task_id, source_actor_id, status,
      current_iteration, max_iterations, created_at
    FROM verification_loops WHERE company_id='${COMPANY}' AND team_id='${TEAM}' ORDER BY created_at ASC`);
  const loops = parseJson(loopsRes.stdout);

  const attemptsRes = await q(AX_DB, "scope loop attempts", `SELECT a.id, a.loop_id, a.iteration, a.actor_id,
      a.run_id, a.decision, a.created_at
    FROM verification_loop_attempts a
    JOIN verification_loops l ON l.id = a.loop_id
    WHERE l.company_id='${COMPANY}' AND l.team_id='${TEAM}' ORDER BY a.created_at ASC`);
  const attempts = parseJson(attemptsRes.stdout);

  const receiptsRes = await q(AX_DB, "scope receipts vs consumptions", `SELECT r.id, r.task_id, r.actor_id, r.issued_at,
      c.event_id AS consumed_event_id, c.consumed_at
    FROM verification_receipts r
    LEFT JOIN verification_receipt_consumptions c ON c.receipt_id = r.id
    WHERE r.company_id='${COMPANY}' AND r.team_id='${TEAM}' ORDER BY r.issued_at ASC`);
  const receipts = parseJson(receiptsRes.stdout);

  const directivesRes = await q(AX_DB, "scope directives", `SELECT id, type, status, task_id, subject_task_id,
      loop_id, attempt_count, created_at
    FROM verification_directives WHERE company_id='${COMPANY}' AND team_id='${TEAM}' ORDER BY created_at ASC`);
  const directives = parseJson(directivesRes.stdout);

  const scopeRes = await q(AX_DB, "scope registry", `SELECT company_id, team_id, team_name, active, source, last_seen_at
    FROM verification_scopes WHERE company_id='${COMPANY}' AND team_id='${TEAM}'`);
  const scope = parseJson(scopeRes.stdout)[0] || null;

  // ---- 6. Ledger-integrity scan: placeholder evidence digests --------------
  // The authority format-checks evidence hashes but never verifies that they
  // correspond to real bytes. Runs carrying constant-digit 64-hex "hashes"
  // therefore hold approvals that are not backed by any observed evidence.
  const placeholderFindings = [];
  for (const row of runRows) {
    const blob = `${row.results_json || ""}\n${row.evidence_summary_json || ""}`;
    const seen = new Set();
    for (const m of blob.match(HEX64_RE) || []) {
      const h = m.toLowerCase();
      if (PLACEHOLDER_RE.test(h)) seen.add(h);
    }
    if (seen.size > 0) {
      placeholderFindings.push({
        runId: row.id,
        taskId: row.task_id,
        actorId: row.actor_id,
        status: row.status,
        passedInstitutions: row.passed_institutions,
        createdAt: row.created_at,
        placeholderHashes: [...seen].sort(),
      });
    }
  }
  const scanReport = {
    scan: "placeholder-evidence-digest-scan/v1",
    rule: "a 64-char hex digest whose characters are all identical cannot be a real SHA-256 of observed bytes",
    scannedRuns: runRows.length,
    affectedRuns: placeholderFindings.length,
    affectedApprovedRuns: placeholderFindings.filter((f) => f.status === "approved").length,
    affectedActors: [...new Set(placeholderFindings.map((f) => f.actorId))].sort(),
    findings: placeholderFindings,
    observedAt: new Date().toISOString(),
  };
  await fs.writeFile(path.join(DIR, "ledger-integrity-scan.json"), JSON.stringify(scanReport, null, 2), "utf8");
  const scanHash = sha256(JSON.stringify(scanReport, null, 2));

  // ---- 7. Derived, fully machine-grounded counters -------------------------
  const statusCounts = tasks.reduce((acc, t) => { acc[t.status] = (acc[t.status] || 0) + 1; return acc; }, {});
  const deliverableBytes = deliverables.reduce((sum, d) => sum + d.responseBytes, 0);
  const openLoops = loops.filter((l) => l.status === "action_required" || l.status === "resubmitted");
  const openLoopsThisActor = openLoops.filter((l) => l.source_actor_id === ACTOR);
  const unconsumedReceipts = receipts.filter((r) => !r.consumed_event_id);
  const openDirectives = directives.filter((d) => d.status === "queued" || d.status === "dispatched");
  const probedSources = ["nco-http-6200", "nova-ax-http-6300", "sqlite3-nco-db", "sqlite3-nova-ax-db", "shasum-binary"];

  // Loops carry no attempt at all -> the remediation channel never closed them.
  const openLoopsWithoutAttempt = openLoops.filter(
    (l) => !attempts.some((a) => a.loop_id === l.id),
  );

  const bundle = {
    schema: "nova-ax.independent-evidence-bundle/v1",
    generatedAt: new Date().toISOString(),
    companyId: COMPANY,
    teamId: TEAM,
    auditTaskId: AUDIT_TASK,
    submittingActor: ACTOR,
    auditKind: "periodic scope audit (no single subject task named in the directive)",
    teamName: team?.name ?? scope?.team_name ?? null,
    collectorProducers: ["sqlite3-cli", "curl-http-probe", "node-crypto-hasher", "ledger-integrity-scanner"],
    statement: "All values below were read from live processes and databases by the commands recorded in executions[].",
    scopeRegistry: scope,
    teamRegistry: team && {
      id: team.id, organizationId: team.organizationId, name: team.name,
      lead: team.lead, isActive: team.isActive, members: team.members,
      createdAt: team.createdAt, updatedAt: team.updatedAt,
    },
    auditTask: {
      fromDatabase: auditTaskRow,
      fromHttpApi: auditTaskFromHttp && {
        id: auditTaskFromHttp.id,
        status: auditTaskFromHttp.status,
        teamId: auditTaskFromHttp.teamId ?? auditTaskFromHttp.team_id ?? null,
        assignedTo: auditTaskFromHttp.assignedTo ?? auditTaskFromHttp.assigned_to ?? null,
      },
      sourcesAgreeOnStatus:
        Boolean(auditTaskRow) && Boolean(auditTaskFromHttp)
        && auditTaskRow.status === auditTaskFromHttp.status,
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
      runCount: runRows.length,
      approvedRunCount: runRows.filter((r) => r.status === "approved").length,
      rejectedRunCount: runRows.filter((r) => r.status === "rejected").length,
      runs: runRows.map(({ results_json, evidence_summary_json, ...rest }) => rest),
      loops,
      openLoopCount: openLoops.length,
      openLoops,
      openLoopsWithoutAnyAttempt: openLoopsWithoutAttempt.map((l) => l.id),
      openLoopCountForSubmittingActor: openLoopsThisActor.length,
      loopAttempts: attempts,
      receiptCount: receipts.length,
      unconsumedReceiptCount: unconsumedReceipts.length,
      unconsumedReceipts,
      openDirectives,
      oversightTotals: oversight?.totals ?? null,
    },
    ledgerIntegrity: {
      scanReportPath: path.join(DIR, "ledger-integrity-scan.json"),
      scanReportSha256: scanHash,
      scannedRuns: scanReport.scannedRuns,
      affectedRuns: scanReport.affectedRuns,
      affectedApprovedRuns: scanReport.affectedApprovedRuns,
      affectedActors: scanReport.affectedActors,
      finding: scanReport.affectedRuns > 0
        ? "approvals in this scope carry constant-digit placeholder evidence digests; the authority format-checks digests but never resolves them to observed bytes"
        : "no placeholder evidence digests found in this scope",
    },
    counters: {
      workResultRecordsCollected: tasks.length,
      deliverablesHashed: deliverables.length,
      deliverableBytesHashed: deliverableBytes,
      ledgerRowsExamined: runRows.length + loops.length + attempts.length + receipts.length + directives.length,
      ledgerIntegrityDefectsDetected: scanReport.affectedRuns,
      openRemediationLoopsEnumerated: openLoops.length,
      unconsumedReceiptsEnumerated: unconsumedReceipts.length,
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
    counters: bundle.counters,
    ledgerIntegrity: bundle.ledgerIntegrity,
    openLoopCount: openLoops.length,
    openLoopCountForSubmittingActor: openLoopsThisActor.length,
    openLoops: openLoops.map((l) => ({ id: l.id, taskId: l.task_id, actor: l.source_actor_id, status: l.status })),
    auditTaskStatus: auditTaskRow?.status ?? null,
    scanReportSha256: scanHash,
    executions: executions.map((e) => ({
      name: e.name, exitCode: e.exitCode, durationMs: e.durationMs,
      commandHash: e.commandHash, outputHash: e.outputHash,
    })),
  };
  await fs.writeFile(path.join(DIR, "collection-summary.json"), JSON.stringify(summary, null, 2), "utf8");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => { console.error(error); process.exit(1); });
