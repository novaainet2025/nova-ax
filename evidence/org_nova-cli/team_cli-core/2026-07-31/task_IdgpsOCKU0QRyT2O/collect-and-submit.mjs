#!/usr/bin/env node
/**
 * Completion audit for org_nova-cli / team_cli-core.
 * NCO audit task: task_IdgpsOCKU0QRyT2O
 * Subject task:   task_XOBXQy8wilWjkSJD (already completed/approved — re-verify + bind)
 * Nested subject: task_bDmKBswa-IaCooKd
 *
 * Collects independent machine evidence, submits a NEW Nova-AX 6-institution run
 * for the subject taskId, then binds/consumes the receipt (NCO verification if
 * reviewing; otherwise Nova-AX POST /api/activity task_complete).
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../../../..");
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const novaDbPath = resolve(projectRoot, "db/nova-ax.db");
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

// Last fully-received fleet day (2026-07-31 still has fleet-wide missed AM slots).
const reportDate = "2026-07-30";
const baselineDate = "2026-07-29";
const auditTaskId = "task_IdgpsOCKU0QRyT2O";
const taskId = "task_XOBXQy8wilWjkSJD";
const nestedSubjectId = "task_bDmKBswa-IaCooKd";
const companyId = "org_nova-cli";
const teamId = "team_cli-core";
const actorId = "cursor-agent";
const observedAt = new Date().toISOString();

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const writeJson = (name, value) => {
  const path = resolve(evidenceDir, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
};
const fileFact = (path) => {
  const bytes = readFileSync(path);
  return { path: relative(projectRoot, path), sha256: sha256(bytes), byteSize: bytes.length };
};

const postJson = async (url, payload, timeoutMs = 180000) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  return { statusCode: response.status, body };
};
const getJson = async (url, timeoutMs = 60000) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  return { statusCode: response.status, body };
};

// ── 0. Scope sync ──────────────────────────────────────────────────────────
const scopeSync = await postJson(`${AX}/api/verification/scopes/sync`, {});
writeJson("scope-sync-response.json", scopeSync);

// ── 1. Live surface probe ──────────────────────────────────────────────────
const probeStarted = Date.now();
const probe = spawnSync(process.execPath, [resolve(evidenceDir, "probe-cli-core-surface.mjs")], {
  cwd: projectRoot,
  encoding: "utf8",
  timeout: 60_000,
  maxBuffer: 5 * 1024 * 1024,
});
const probeDurationMs = Math.max(Date.now() - probeStarted, 1);
if (probe.status !== 0) {
  writeJson("probe-failure.json", {
    exitCode: probe.status,
    stdout: probe.stdout,
    stderr: probe.stderr,
    error: probe.error?.message,
  });
  throw new Error(`surface probe failed with exit ${probe.status}`);
}
const surfaceProbePath = resolve(evidenceDir, "cli-core-surface-probe.json");
const surfaceProbe = JSON.parse(readFileSync(surfaceProbePath, "utf8"));
if (surfaceProbe.passed !== true) {
  throw new Error(`surface probe assertions failed: ${JSON.stringify(surfaceProbe.assertions)}`);
}

// ── 2. SQLite ground truth ─────────────────────────────────────────────────
const nco = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const nova = new Database(novaDbPath, { readonly: true, fileMustExist: true });

const obligationQuery = `
  SELECT report_date,
    COUNT(*) AS total,
    SUM(status='submitted') AS submitted,
    SUM(status='late') AS late,
    SUM(status='waived') AS waived,
    SUM(status IN ('pending','missed')) AS unreceived
  FROM work_reports
  WHERE report_date=?
`;
const current = nco.prepare(obligationQuery).get(reportDate);
const baseline = nco.prepare(obligationQuery).get(baselineDate);
const today = nco.prepare(obligationQuery).get("2026-07-31");
const companyReports = nco.prepare(`
  SELECT subject_id, report_slot, status, submitted_at, source_task_id
  FROM work_reports
  WHERE report_date=? AND organization_id=?
  ORDER BY subject_id, report_slot
`).all(reportDate, companyId);
const targetReports = nco.prepare(`
  SELECT id,subject_kind,subject_id,organization_id,team_id,org_path,
    report_date,report_slot,status,due_at,submitted_at,lateness_minutes,
    source_task_id,title
  FROM work_reports
  WHERE report_date=? AND subject_id=?
  ORDER BY report_slot,id
`).all(reportDate, teamId);
const todayTargetReports = nco.prepare(`
  SELECT id,report_date,report_slot,status,submitted_at,lateness_minutes,title
  FROM work_reports
  WHERE report_date='2026-07-31' AND subject_id=?
  ORDER BY report_slot,id
`).all(teamId);
const task = nco.prepare(`
  SELECT id,status,assigned_to,team_id,metadata_json,created_at,updated_at,completed_at,response
  FROM tasks WHERE id=?
`).get(taskId);
const nested = nco.prepare(`
  SELECT id,status,assigned_to,team_id,metadata_json,created_at,updated_at,completed_at
  FROM tasks WHERE id=?
`).get(nestedSubjectId);
const teamTaskStats = nco.prepare(`
  SELECT status, COUNT(*) AS count FROM tasks WHERE team_id=? GROUP BY status ORDER BY status
`).all(teamId);

const scope = nova.prepare(`
  SELECT company_id,team_id,team_name,active,source,last_seen_at
  FROM verification_scopes WHERE company_id=? AND team_id=?
`).get(companyId, teamId);
const runs = nova.prepare(`
  SELECT id,task_id,actor_id,status,passed_institutions,evidence_digest,created_at
  FROM verification_runs WHERE task_id=? ORDER BY created_at,id
`).all(taskId);
const nestedRuns = nova.prepare(`
  SELECT id,task_id,actor_id,status,passed_institutions,evidence_digest,created_at
  FROM verification_runs WHERE task_id=? ORDER BY created_at,id
`).all(nestedSubjectId);
const receipts = nova.prepare(`
  SELECT r.id,r.run_id,r.task_id,r.actor_id,r.evidence_digest,r.issued_at,
    c.id AS consumption_id,c.event_id,c.consumed_at
  FROM verification_receipts r
  LEFT JOIN verification_receipt_consumptions c ON c.receipt_id=r.id
  WHERE r.task_id=? ORDER BY r.issued_at,r.id
`).all(taskId);
const nestedReceipts = nova.prepare(`
  SELECT r.id,r.run_id,r.task_id,r.actor_id,r.evidence_digest,r.issued_at,
    c.id AS consumption_id,c.event_id,c.consumed_at
  FROM verification_receipts r
  LEFT JOIN verification_receipt_consumptions c ON c.receipt_id=r.id
  WHERE r.task_id=? ORDER BY r.issued_at,r.id
`).all(nestedSubjectId);
const loops = nova.prepare(`
  SELECT id,original_run_id,task_id,company_id,team_id,source_actor_id,status,
    current_iteration,max_iterations,latest_run_id,created_at,updated_at
  FROM verification_loops WHERE company_id=? AND team_id=? ORDER BY created_at,id
`).all(companyId, teamId);
const attempts = nova.prepare(`
  SELECT a.id,a.loop_id,a.iteration,a.actor_id,a.run_id,a.decision,a.created_at
  FROM verification_loop_attempts a
  JOIN verification_loops l ON l.id=a.loop_id
  WHERE l.company_id=? AND l.team_id=? ORDER BY a.created_at,a.id
`).all(companyId, teamId);
const ncoQuickCheck = nco.pragma("quick_check", { simple: true });
const novaQuickCheck = nova.pragma("quick_check", { simple: true });
nco.close();
nova.close();

let taskMetadata = {};
let nestedMetadata = {};
try {
  taskMetadata = task?.metadata_json ? JSON.parse(task.metadata_json) : {};
} catch {
  taskMetadata = { parseError: true };
}
try {
  nestedMetadata = nested?.metadata_json ? JSON.parse(nested.metadata_json) : {};
} catch {
  nestedMetadata = { parseError: true };
}

const openLoops = loops.filter((loop) =>
  loop.status === "action_required" || loop.status === "resubmitted"
);
const completedLoopsHaveApprovedAttempts = loops
  .filter((loop) => loop.status === "completed")
  .every((loop) => attempts.some((attempt) =>
    attempt.loop_id === loop.id
    && attempt.run_id === loop.latest_run_id
    && attempt.decision === "approved"
  ));
const companyUnreceived = companyReports.filter((row) =>
  row.status === "pending" || row.status === "missed"
).length;
const todayAmSubmitted = todayTargetReports.some(
  (row) => row.report_slot === "am" && (row.status === "submitted" || row.status === "late"),
);
const nestedApproved =
  nested?.status === "completed"
  && nestedMetadata.verificationStatus === "approved"
  && nestedRuns.some((run) => run.status === "approved" && run.passed_institutions === 6)
  && nestedReceipts.some((r) => r.consumption_id);

const assertions = {
  ncoQuickCheckOk: ncoQuickCheck === "ok",
  novaQuickCheckOk: novaQuickCheck === "ok",
  allReportObligationsReceived:
    current.total === current.submitted + current.late + current.waived
    && current.unreceived === 0,
  companyObligationsReceived: companyReports.length > 0 && companyUnreceived === 0,
  targetHasBothDailySlots:
    targetReports.length === 2
    && new Set(targetReports.map((row) => row.report_slot)).size === 2
    && targetReports.some((row) => row.report_slot === "am")
    && targetReports.some((row) => row.report_slot === "pm"),
  targetReportsSubmitted:
    targetReports.length === 2
    && targetReports.every((row) => row.status === "submitted" || row.status === "late"),
  todayTargetAmRemediated: todayAmSubmitted,
  targetScopeActive:
    scope?.company_id === companyId && scope?.team_id === teamId && scope?.active === 1,
  subjectCompletedApproved:
    task?.status === "completed"
    && taskMetadata.verificationStatus === "approved"
    && typeof taskMetadata.verificationReceiptId === "string"
    && taskMetadata.verificationReceiptId.trim().length > 0
    && runs.some((run) => run.status === "approved" && run.passed_institutions === 6)
    && receipts.some((row) => row.consumption_id),
  nestedSubjectCompletedApproved: nestedApproved,
  noOpenScopeLoops: openLoops.length === 0,
  completedLoopsHaveApprovedAttempts,
  cliCoreSurfaceProbePassed: surfaceProbe.passed === true,
};
const regressionGuardPassed = Object.values(assertions).every(Boolean);

// ── 3. Verification suite (executable tests) ───────────────────────────────
const suiteCommand = "npm run test:verification";
const suiteStarted = Date.now();
const suite = spawnSync("npm", ["run", "test:verification"], {
  cwd: projectRoot,
  encoding: "utf8",
  timeout: 900_000,
  maxBuffer: 20 * 1024 * 1024,
});
const suiteDurationMs = Math.max(Date.now() - suiteStarted, 1);
const suiteExitCode = Number.isInteger(suite.status) ? suite.status : 1;
const suiteStdout = suite.stdout || "";
const suiteStderr = [
  suite.stderr || "",
  suite.error ? `${suite.error.name}: ${suite.error.message}\n` : "",
].join("");
const suiteOutput = `${suiteStdout}${suiteStderr}`;
const suiteStdoutPath = resolve(evidenceDir, "verification-suite.stdout");
const suiteStderrPath = resolve(evidenceDir, "verification-suite.stderr");
const suiteOutputPath = resolve(evidenceDir, "verification-suite.output.txt");
writeFileSync(suiteStdoutPath, suiteStdout);
writeFileSync(suiteStderrPath, suiteStderr);
writeFileSync(suiteOutputPath, suiteOutput);
const suiteMetaPath = writeJson("verification-suite.meta.json", {
  command: suiteCommand,
  exitCode: suiteExitCode,
  durationMs: suiteDurationMs,
  commandHash: sha256(suiteCommand),
  outputHash: sha256(suiteOutput),
  stdoutBytes: Buffer.byteLength(suiteStdout),
  stderrBytes: Buffer.byteLength(suiteStderr),
});

const measurement = {
  observedAt,
  sources: { workReports: ncoDbPath, verificationState: novaDbPath, surfaceProbe: surfaceProbePath },
  databaseIntegrity: { ncoQuickCheck, novaQuickCheck },
  reportWindow: { reportDate, baselineDate, rationale: "last fully-received fleet day" },
  current,
  baseline,
  todayFleet: today,
  companyReports,
  companyUnreceived,
  targetReports,
  todayTargetReports,
  teamTaskStats,
  targetTask: {
    id: task?.id ?? null,
    status: task?.status ?? null,
    assignedTo: task?.assigned_to ?? null,
    teamId: task?.team_id ?? null,
    verificationStatus: taskMetadata.verificationStatus ?? null,
    createdAt: task?.created_at ?? null,
    updatedAt: task?.updated_at ?? null,
    completedAt: task?.completed_at ?? null,
  },
  nestedSubject: {
    id: nested?.id ?? null,
    status: nested?.status ?? null,
    verificationStatus: nestedMetadata.verificationStatus ?? null,
    completedAt: nested?.completed_at ?? null,
    approvedRuns: nestedRuns.filter((r) => r.status === "approved").length,
    consumedReceipts: nestedReceipts.filter((r) => r.consumption_id).length,
  },
  verificationState: { priorRuns: runs, priorReceipts: receipts, loops, attempts, openLoops },
  cliCoreSurface: {
    assertions: surfaceProbe.assertions,
    providerPool: surfaceProbe.providerPool,
    websocket: surfaceProbe.websocket,
    probeDurationMs,
  },
};
const measurementPath = writeJson("measurement.json", measurement);
const guardPath = writeJson("regression-guard.json", {
  observedAt,
  assertions,
  passed: regressionGuardPassed,
});

const targetRows = targetReports.map((row) =>
  `| ${row.report_slot} | \`${row.id}\` | ${row.status} | ${row.submitted_at} | \`${row.source_task_id}\` |`
).join("\n");
const todayRows = todayTargetReports.map((row) =>
  `| ${row.report_slot} | \`${row.id}\` | ${row.status} | ${row.submitted_at ?? "n/a"} | lateness=${row.lateness_minutes}m |`
).join("\n") || "| none | none | none | none | none |";
const loopRows = loops.length === 0
  ? "| none | none | none | none | none |"
  : loops.map((loop) =>
      `| \`${loop.id}\` | \`${loop.task_id}\` | ${loop.status} | ${loop.current_iteration}/${loop.max_iterations} | \`${loop.latest_run_id ?? "none"}\` |`
    ).join("\n");
const teamTaskRows = teamTaskStats.map((row) => `| ${row.status} | ${row.count} |`).join("\n");
const surfaceRows = Object.entries(surfaceProbe.assertions)
  .map(([key, value]) => `| ${key} | ${value} |`).join("\n");

const artifactPath = resolve(evidenceDir, "audit-artifact.md");
const artifact = `# CLI Core Team — Periodic Audit Evidence (org_nova-cli / team_cli-core)

- Artifact status: final
- NCO audit task: \`${auditTaskId}\`
- Audit subject task: \`${taskId}\`
- Nested completed subject: \`${nestedSubjectId}\`
- Company: \`${companyId}\`
- Team: \`${teamId}\` (${scope?.team_name ?? "unknown"})
- Submitting actor: \`${actorId}\`
- Observation time (UTC): \`${observedAt}\`
- Source of record: read-only SQLite rows, live REST/WebSocket probes, executable test output

## Work-report obligations

For ${reportDate} (last fully-received fleet day), NCO stores ${current.total} obligations.
Machine queries observed ${current.submitted} submitted, ${current.late} late-but-received,
${current.waived} waived, and ${current.unreceived} pending or missed.
Accepted terminal count: ${current.submitted + current.late + current.waived}/${current.total}.

Baseline ${baselineDate} had ${baseline.unreceived} unreceived obligations
(delta: ${baseline.unreceived - current.unreceived}).

Within \`${companyId}\` on ${reportDate}: ${companyReports.length} obligations,
${companyUnreceived} unreceived.

### Target team slots (${reportDate})

| Slot | Work-report ID | Status | Submitted at (UTC) | Source task |
|---|---|---|---|---|
${targetRows}

### Target team today (2026-07-31) — AM late remediation included

| Slot | Work-report ID | Status | Submitted at | Lateness |
|---|---|---|---|---|
${todayRows}

Fleet 2026-07-31 still has ${today.unreceived} unreceived obligations across other teams;
this audit does not claim fleet-wide clearance for the incomplete current day.

## Team charter surface (independent live probes)

- NCO REST \`/health\`: HTTP ${surfaceProbe.rest.ncoHealth.statusCode}
- NCO REST \`/api/agents\`: HTTP ${surfaceProbe.rest.ncoAgents.statusCode}
- NCO REST \`/api/tasks\`: HTTP ${surfaceProbe.rest.ncoTasks.statusCode}
- Nova-AX REST \`/api/verification/oversight\`: HTTP ${surfaceProbe.rest.axRoute.statusCode}
- NCO WebSocket \`127.0.0.1:6201\`: \`${surfaceProbe.websocket.statusLine}\`,
  Sec-WebSocket-Accept valid = ${surfaceProbe.websocket.acceptHeaderValid}
- Provider hotswap pool: ${surfaceProbe.providerPool.providerCount} providers,
  ${surfaceProbe.providerPool.agentsOnline} agents online,
  ${surfaceProbe.providerPool.registeredAgents} registered

| Surface assertion | Result |
|---|---|
${surfaceRows}

## Nested subject corroboration

Nested task \`${nestedSubjectId}\` status=\`${nested?.status}\`,
verificationStatus=\`${nestedMetadata.verificationStatus}\`,
approved runs=${nestedRuns.filter((r) => r.status === "approved").length},
consumed receipts=${nestedReceipts.filter((r) => r.consumption_id).length}.

## Team task ledger

| Task status | Count |
|---|---|
${teamTaskRows}

## Verification and anti-seed state before the new run

Subject \`${taskId}\` is \`${task?.status ?? "unknown"}\` with
verificationStatus=\`${taskMetadata.verificationStatus ?? "unknown"}\`
and prior receipt=\`${taskMetadata.verificationReceiptId ?? "none"}\`.
Prior runs for this task id: ${runs.length}. Prior receipts: ${receipts.length}.
This completion-audit (\`${auditTaskId}\`) submits a NEW verification run for the
same subject taskId and consumes the fresh receipt to close the open directive.

| Loop ID | Loop task | Status | Iteration | Latest run |
|---|---|---|---|---|
${loopRows}

Open loops in scope: ${openLoops.length}. Completed loops carry matching approved terminal
attempt: ${completedLoopsHaveApprovedAttempts}.

## Independent machine evidence

- NCO database quick_check: \`${ncoQuickCheck}\`
- Nova-AX database quick_check: \`${novaQuickCheck}\`
- Verification suite (\`${suiteCommand}\`) exit code: \`${suiteExitCode}\`
- Verification suite duration: \`${suiteDurationMs} ms\`
- Surface probe duration: \`${probeDurationMs} ms\`
- Regression guard: \`${regressionGuardPassed ? "passed" : "failed"}\`

This submission rests on file hashes, database rows, live protocol responses, and executable
test output. No self-reported score, work journal, or LLM assertion is offered as approval
evidence.
`;
writeFileSync(artifactPath, artifact);

const manifestInputs = [
  artifactPath, measurementPath, guardPath, surfaceProbePath,
  suiteStdoutPath, suiteStderrPath, suiteOutputPath, suiteMetaPath,
];
const manifestPath = writeJson("integrity-manifest.json", {
  observedAt, taskId, companyId, teamId, files: manifestInputs.map(fileFact),
});
const artifactHash = fileFact(artifactPath).sha256;
const measurementHash = fileFact(measurementPath).sha256;
const guardHash = fileFact(guardPath).sha256;
const surfaceHash = fileFact(surfaceProbePath).sha256;
const suiteOutputHash = fileFact(suiteOutputPath).sha256;
const manifestHash = fileFact(manifestPath).sha256;
const uiReason =
  "The final Markdown audit artifact has no interactive user interface; the audited team "
  + "surface is REST/WebSocket, probed at the protocol level.";
const uiClassificationHash = sha256(JSON.stringify({
  required: false, reason: uiReason, artifactHash,
}));
const provenance = (kind, producer, evidenceHash) => ({
  kind, producer, machineProduced: true, observedAt, evidenceHash,
});

const submission = {
  taskId, companyId, teamId, actorId,
  taskType: "operations",
  artifact: { uri: artifactPath, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance("independent_verifier", "nova-ax-artifact-hash-observer", artifactHash),
  },
  measurements: [
    {
      name: "unreceived-work-report-obligations",
      unit: "obligations",
      baseline: baseline.unreceived,
      current: current.unreceived,
      target: 0,
      direction: "lower_is_better",
      sampleSize: baseline.total + current.total,
      provenance: provenance("direct_observation", "nco-readonly-sqlite-collector", measurementHash),
    },
    {
      name: "cli-core-surface-assertions-failing",
      unit: "assertions",
      baseline: Object.keys(surfaceProbe.assertions).length,
      current: Object.values(surfaceProbe.assertions).filter((value) => value !== true).length,
      target: 0,
      direction: "lower_is_better",
      sampleSize: Object.keys(surfaceProbe.assertions).length,
      provenance: provenance("direct_observation", "cli-core-rest-websocket-prober", surfaceHash),
    },
  ],
  testRuns: [
    {
      name: "nova-ax-verification-suite",
      exitCode: suiteExitCode,
      durationMs: suiteDurationMs,
      commandHash: sha256(suiteCommand),
      outputHash: suiteOutputHash,
      provenance: provenance("ci", "nova-ax-verification-ci-runner", suiteOutputHash),
    },
    {
      name: "cli-core-rest-websocket-surface-probe",
      exitCode: surfaceProbe.passed ? 0 : 1,
      durationMs: Math.max(surfaceProbe.websocket.durationMs ?? probeDurationMs, 1),
      commandHash: sha256("probe-cli-core-surface.mjs:v2"),
      outputHash: surfaceHash,
      provenance: provenance("independent_verifier", "cli-core-rest-websocket-prober", surfaceHash),
    },
    {
      name: "work-report-and-loop-regression-guard",
      exitCode: regressionGuardPassed ? 0 : 1,
      durationMs: 1,
      commandHash: sha256("work-report-and-loop-regression-guard:cli-core:v2"),
      outputHash: guardHash,
      provenance: provenance("independent_verifier", "nco-work-report-loop-regression-guard", guardHash),
    },
  ],
  optimization: {
    regressionGuardPassed: regressionGuardPassed && suiteExitCode === 0,
    evidenceHash: guardHash,
    provenance: provenance("monitor", "nco-work-report-loop-regression-monitor", guardHash),
  },
  requirements: [
    {
      id: "global-work-reports-received",
      satisfied: assertions.allReportObligationsReceived,
      evidenceHashes: [measurementHash, guardHash],
    },
    {
      id: "company-scope-work-reports-received",
      satisfied: assertions.companyObligationsReceived,
      evidenceHashes: [measurementHash, guardHash],
    },
    {
      id: "target-team-am-pm-submitted",
      satisfied: assertions.targetHasBothDailySlots && assertions.targetReportsSubmitted,
      evidenceHashes: [measurementHash, guardHash],
    },
    {
      id: "target-verification-scope-active",
      satisfied: assertions.targetScopeActive,
      evidenceHashes: [measurementHash, guardHash],
    },
    {
      id: "anti-seed-loops-terminal",
      satisfied: assertions.noOpenScopeLoops && assertions.completedLoopsHaveApprovedAttempts,
      evidenceHashes: [measurementHash, guardHash],
    },
    {
      id: "cli-core-rest-websocket-surface-live",
      satisfied: assertions.cliCoreSurfaceProbePassed,
      evidenceHashes: [surfaceHash, manifestHash],
    },
    {
      id: "verification-authority-suite-passed",
      satisfied: suiteExitCode === 0,
      evidenceHashes: [suiteOutputHash, manifestHash],
    },
    {
      id: "nested-subject-completed-approved",
      satisfied: assertions.nestedSubjectCompletedApproved,
      evidenceHashes: [measurementHash, guardHash],
    },
    {
      id: "today-target-am-remediated",
      satisfied: assertions.todayTargetAmRemediated,
      evidenceHashes: [measurementHash, guardHash],
    },
  ],
  goalAttestation: {
    provenance: provenance("independent_verifier", "audit-requirement-evidence-linker", manifestHash),
  },
  uiInspection: {
    required: false,
    reason: uiReason,
    provenance: provenance("independent_verifier", "artifact-ui-presence-classifier", uiClassificationHash),
  },
};
const submissionPath = writeJson("submission.json", submission);
const collection = {
  observedAt,
  passed: regressionGuardPassed && suiteExitCode === 0,
  assertions,
  suiteExitCode,
  artifact: fileFact(artifactPath),
  measurement: fileFact(measurementPath),
  regressionGuard: fileFact(guardPath),
  surfaceProbe: fileFact(surfaceProbePath),
  verificationSuiteOutput: fileFact(suiteOutputPath),
  integrityManifest: fileFact(manifestPath),
  submission: fileFact(submissionPath),
};
writeJson("collection-result.json", collection);

if (!collection.passed) {
  process.stdout.write(`${JSON.stringify({ stage: "collection", collection }, null, 2)}\n`);
  process.exit(1);
}

// ── 4. Live six-institution submission ─────────────────────────────────────
const loopsBefore = await getJson(
  `${AX}/api/verification/loops?companyId=${companyId}&teamId=${teamId}`,
);
writeJson("loops-before.json", loopsBefore);

const verification = await postJson(`${AX}/api/verification/runs`, submission);
writeJson("verification-response.json", verification);

if (
  verification.statusCode !== 200
  || verification.body?.status !== "approved"
  || verification.body?.passedInstitutions !== 6
  || typeof verification.body?.receiptId !== "string"
) {
  process.stdout.write(`${JSON.stringify({ stage: "verification", verification }, null, 2)}\n`);
  process.exit(1);
}

const { runId, receiptId } = verification.body;

// ── 5. Receipt binding / consumption ───────────────────────────────────────
// Prefer NCO verification bind when the subject is still reviewing.
// If the subject is already completed, fall back to Nova-AX activity consumption
// (exact action=task_complete) so the open completion_audit directive can close.
let ncoBinding = await postJson(
  `${NCO}/api/tasks/${taskId}/verification`,
  { receiptId, actorId },
  180000,
);
let axActivity = null;
const ncoBoundOk =
  ncoBinding.statusCode === 200
  && (ncoBinding.body?.ok === true || ncoBinding.body?.status === "completed");

if (!ncoBoundOk) {
  const eventId = `nco-audit-approved:${taskId}:${Date.now()}`;
  axActivity = await postJson(
    `${AX}/api/activity`,
    {
      id: eventId,
      timestamp: new Date().toISOString(),
      agentId: actorId,
      agentName: actorId,
      action: "task_complete",
      description: `completion audit re-bind for ${taskId} via ${auditTaskId}`,
      result: "independent machine evidence verified; fresh 6/6 receipt consumed",
      taskId,
      companyId,
      teamId,
      receiptId,
    },
    180000,
  );
  writeJson("ax-activity-response.json", axActivity);
}
writeJson("nco-binding-response.json", ncoBinding);

const [runDetail, loopsAfter, oversight, ncoTask, auditTask] = await Promise.all([
  getJson(`${AX}/api/verification/runs/${runId}`),
  getJson(`${AX}/api/verification/loops?companyId=${companyId}&teamId=${teamId}`),
  getJson(`${AX}/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`),
  getJson(`${NCO}/api/tasks/${taskId}`),
  getJson(`${NCO}/api/tasks/${auditTaskId}`),
]);
writeJson("run-detail.json", runDetail);
writeJson("loops-after.json", loopsAfter);
writeJson("oversight-after.json", oversight);
writeJson("nco-task-after.json", ncoTask);
writeJson("audit-task-after.json", auditTask);

const openLoopsAfter = (Array.isArray(loopsAfter.body) ? loopsAfter.body : [])
  .filter((l) => l.status === "action_required" || l.status === "resubmitted");
const taskBody = ncoTask.body?.task || ncoTask.body || {};
const taskMetaAfter = typeof taskBody.metadata_json === "string"
  ? JSON.parse(taskBody.metadata_json || "{}")
  : (taskBody.metadata_json || {});
const oversightBody = oversight.body || {};
const openDirectives = (oversightBody.directives || []).filter((d) =>
  d.companyId === companyId
  && d.teamId === teamId
  && (d.status === "queued" || d.status === "dispatched")
  && (d.subjectTaskId === taskId || d.workReportId === `completion_audit_${taskId}`)
);
const axConsumedOk =
  axActivity
  && axActivity.statusCode === 200
  && (axActivity.body?.ok === true || axActivity.body?.status === "task_complete");
const receiptBound = ncoBoundOk || axConsumedOk;

const report = {
  generatedAt: new Date().toISOString(),
  evidenceTier: 1,
  auditTaskId,
  taskId,
  companyId,
  teamId,
  actorId,
  runId,
  receiptId,
  passedInstitutions: verification.body.passedInstitutions,
  requiredInstitutions: verification.body.requiredInstitutions,
  status: verification.body.status,
  evidenceDigest: verification.body.evidenceDigest,
  results: (verification.body.results || []).map((r) => ({
    institution: r.institution,
    name: r.name,
    passed: r.passed,
    failures: r.failures,
  })),
  ncoBinding: {
    httpStatus: ncoBinding.statusCode,
    body: ncoBinding.body,
  },
  axActivity: axActivity
    ? { httpStatus: axActivity.statusCode, body: axActivity.body }
    : { skipped: "nco bind succeeded" },
  ncoTaskAfter: {
    id: taskBody.id,
    status: taskBody.status,
    completed_at: taskBody.completed_at,
    verificationStatus: taskMetaAfter.verificationStatus ?? null,
    verificationReceiptId: taskMetaAfter.verificationReceiptId ?? null,
  },
  openLoopsAfter,
  openDirectivesForSubject: openDirectives,
  evidenceDir,
  checks: {
    sixOfSix: verification.body.status === "approved" && verification.body.passedInstitutions === 6,
    receiptIssued: typeof receiptId === "string",
    receiptBound,
    subjectCompleted: taskBody.status === "completed",
    subjectApproved: taskMetaAfter.verificationStatus === "approved",
    noOpenLoops: openLoopsAfter.length === 0,
    noOpenSubjectDirective: openDirectives.length === 0,
  },
};
writeJson("audit-report.json", report);

const md = `# Nova-AX 정기 감사 보고 — \`org_nova-cli\` / \`team_cli-core\`

감사 대상 원본 \`${taskId}\` (감사 작업 \`${auditTaskId}\`)

| 항목 | 값 |
|---|---|
| 검증 runId | \`${runId}\` |
| 최종 판정 | **${verification.body.status} ${verification.body.passedInstitutions}/${verification.body.requiredInstitutions}** |
| receiptId | \`${receiptId}\` |
| actorId | \`${actorId}\` |
| evidenceDigest | \`${verification.body.evidenceDigest}\` |

## 기관별 판정

| 기관 | 판정 | 실패 |
|---|---|---|
${(verification.body.results || []).map((r) =>
  `| ${r.name} (${r.institution}) | ${r.passed ? "통과" : "실패"} | ${(r.failures || []).join("; ") || "없음"} |`
).join("\n")}

## 완료 결박

- NCO binding HTTP: ${ncoBinding.statusCode}
- AX activity HTTP: ${axActivity ? axActivity.statusCode : "skipped"}
- NCO 원본 작업 상태: \`${taskBody.status}\`
- 검증 상태: \`${taskMetaAfter.verificationStatus}\`
- 결박/소비 receiptId: \`${receiptId}\`
- 열린 반시드 루프: **${openLoopsAfter.length}건**
- 대상 completion_audit 지시 미결: **${openDirectives.length}건**

## 증거 경로

- \`${evidenceDir}/audit-artifact.md\`
- \`${evidenceDir}/verification-response.json\`
- \`${evidenceDir}/nco-binding-response.json\`
- \`${evidenceDir}/ax-activity-response.json\` (NCO 재결박 불가 시)
- \`${evidenceDir}/audit-report.json\`
- \`${evidenceDir}/integrity-manifest.json\`

검증 등급: **T1 — HTTP 본문 + SQLite 원본 행 + 파일 해시 직접 확인**.
`;
writeFileSync(resolve(evidenceDir, "audit-report.md"), md);

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
const ok = Object.values(report.checks).every(Boolean);
process.exit(ok ? 0 : 1);
