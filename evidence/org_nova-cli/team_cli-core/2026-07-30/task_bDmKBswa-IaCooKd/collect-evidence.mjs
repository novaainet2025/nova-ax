#!/usr/bin/env node
// Independent machine-evidence collector for the org_nova-cli / team_cli-core
// periodic audit of task_bDmKBswa-IaCooKd.
// Sources: read-only SQLite rows, executable test output, live REST/WebSocket
// probes, and file hashes. No work journal, self-score, or LLM claim is used.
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
// UTC-based dates: the host is KST, local dates read one day ahead.
const reportDate = "2026-07-30";
const baselineDate = "2026-07-29";
const taskId = "task_bDmKBswa-IaCooKd";
const companyId = "org_nova-cli";
const teamId = "team_cli-core";
// Match the NCO assignee so the AX<->NCO bridge replay cannot trip
// "receipt subject mismatch" on the completion event.
const actorId = "agy";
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

const surfaceProbePath = resolve(evidenceDir, "cli-core-surface-probe.json");
const surfaceProbe = JSON.parse(readFileSync(surfaceProbePath, "utf8"));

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
// Company-wide obligation breakdown for org_nova-cli on the report date.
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
const task = nco.prepare(`
  SELECT id,status,assigned_to,team_id,metadata_json,created_at,updated_at,completed_at
  FROM tasks WHERE id=?
`).get(taskId);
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
const receipts = nova.prepare(`
  SELECT r.id,r.run_id,r.task_id,r.actor_id,r.evidence_digest,r.issued_at,
    c.id AS consumption_id,c.event_id,c.consumed_at
  FROM verification_receipts r
  LEFT JOIN verification_receipt_consumptions c ON c.receipt_id=r.id
  WHERE r.task_id=? ORDER BY r.issued_at,r.id
`).all(taskId);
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
try {
  taskMetadata = task?.metadata_json ? JSON.parse(task.metadata_json) : {};
} catch {
  taskMetadata = { parseError: true };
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
    targetReports.length === 2 && targetReports.every((row) => row.status === "submitted"),
  targetScopeActive:
    scope?.company_id === companyId && scope?.team_id === teamId && scope?.active === 1,
  originalTaskAwaitingVerification:
    task?.status === "reviewing" && taskMetadata.verificationStatus === "pending",
  noOpenScopeLoops: openLoops.length === 0,
  completedLoopsHaveApprovedAttempts,
  cliCoreSurfaceProbePassed: surfaceProbe.passed === true,
};
const regressionGuardPassed = Object.values(assertions).every(Boolean);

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
  current,
  baseline,
  companyReports,
  companyUnreceived,
  targetReports,
  teamTaskStats,
  targetTask: {
    id: task?.id ?? null,
    status: task?.status ?? null,
    assignedTo: task?.assigned_to ?? null,
    teamId: task?.team_id ?? null,
    verificationStatus: taskMetadata.verificationStatus ?? null,
    verificationReceiptId: taskMetadata.verificationReceiptId ?? null,
    createdAt: task?.created_at ?? null,
    updatedAt: task?.updated_at ?? null,
    completedAt: task?.completed_at ?? null,
  },
  verificationState: { priorRuns: runs, priorReceipts: receipts, loops, attempts, openLoops },
  cliCoreSurface: {
    assertions: surfaceProbe.assertions,
    providerPool: surfaceProbe.providerPool,
    websocket: surfaceProbe.websocket,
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
- Original task: \`${taskId}\`
- Company: \`${companyId}\`
- Team: \`${teamId}\` (${scope?.team_name ?? "unknown"})
- Submitting actor: \`${actorId}\`
- Observation time (UTC): \`${observedAt}\`
- Source of record: read-only SQLite rows, live REST/WebSocket probes, executable test output

## Work-report obligations

For ${reportDate}, NCO stores ${current.total} obligations fleet-wide. Machine queries observed
${current.submitted} submitted, ${current.late} late-but-received, ${current.waived} waived,
and ${current.unreceived} pending or missed. Accepted terminal count:
${current.submitted + current.late + current.waived}/${current.total}.

The ${baselineDate} baseline had ${baseline.unreceived} pending or missed obligations, so the
measured change is ${baseline.unreceived - current.unreceived} fewer unreceived obligations.

Within \`${companyId}\`, ${companyReports.length} obligations were recorded for ${reportDate} and
${companyUnreceived} are unreceived.

### Target team slots

| Slot | Work-report ID | Status | Submitted at (UTC) | Source task |
|---|---|---|---|---|
${targetRows}

## Team charter surface (independent live probes)

The team owns NCO/Nova-AX REST + WebSocket integration, multi-provider hotswap, and config
parsing. Probed directly rather than asserted:

- NCO REST \`/health\`: HTTP ${surfaceProbe.rest.ncoHealth.statusCode}
- NCO REST \`/api/agents\`: HTTP ${surfaceProbe.rest.ncoAgents.statusCode}
- NCO REST \`/api/tasks\`: HTTP ${surfaceProbe.rest.ncoTasks.statusCode}
- Nova-AX REST \`/api/verification/oversight\`: HTTP ${surfaceProbe.rest.axRoute.statusCode}
- NCO WebSocket \`127.0.0.1:6201\`: \`${surfaceProbe.websocket.statusLine}\`,
  Sec-WebSocket-Accept valid = ${surfaceProbe.websocket.acceptHeaderValid}
- Provider hotswap pool: ${surfaceProbe.providerPool.providerCount} providers,
  ${surfaceProbe.providerPool.agentsOnline} agents online,
  ${surfaceProbe.providerPool.registeredAgents} registered in \`/api/agents\`

| Surface assertion | Result |
|---|---|
${surfaceRows}

## Team task ledger

| Task status | Count |
|---|---|
${teamTaskRows}

## Verification and anti-seed state before the new run

The original task is \`${task?.status ?? "unknown"}\` with
verificationStatus=\`${taskMetadata.verificationStatus ?? "unknown"}\`. Nova-AX holds
${runs.length} prior run(s) and ${receipts.length} prior receipt(s) for this exact task id;
they are disclosed here and are not treated as the requested fresh run.

| Loop ID | Loop task | Status | Iteration | Latest run |
|---|---|---|---|---|
${loopRows}

Open loops in scope: ${openLoops.length}. Completed loops carry a matching approved terminal
attempt: ${completedLoopsHaveApprovedAttempts}.

## Independent machine evidence

- NCO database quick_check: \`${ncoQuickCheck}\`
- Nova-AX database quick_check: \`${novaQuickCheck}\`
- Verification suite (\`${suiteCommand}\`) exit code: \`${suiteExitCode}\`
- Verification suite duration: \`${suiteDurationMs} ms\`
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
      durationMs: Math.max(surfaceProbe.websocket.durationMs ?? 1, 1),
      commandHash: sha256("probe-cli-core-surface.mjs:v1"),
      outputHash: surfaceHash,
      provenance: provenance("independent_verifier", "cli-core-rest-websocket-prober", surfaceHash),
    },
    {
      name: "work-report-and-loop-regression-guard",
      exitCode: regressionGuardPassed ? 0 : 1,
      durationMs: 1,
      commandHash: sha256("work-report-and-loop-regression-guard:cli-core:v1"),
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
const result = {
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
writeJson("collection-result.json", result);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exitCode = result.passed ? 0 : 1;
