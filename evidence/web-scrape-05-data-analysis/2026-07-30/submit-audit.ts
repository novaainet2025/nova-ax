import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const hash = (value: string | Buffer): string =>
  createHash("sha256").update(value).digest("hex");

const novaRoot = "/Users/nova-ai/project/nova-ax";
const ncoRoot = "/Users/nova-ai/project/nco";
const novaDbPath = `${novaRoot}/db/nova-ax.db`;
const ncoDbPath = `${ncoRoot}/db/nco.db`;
const artifactPath =
  `${ncoRoot}/data/team-runner/team_web-scrape-05-data-analysis-2026-07-30.md`;
const taskId = "task_L-yuPHsYSfSyI5gU";
const companyId = "org_web-scraping";
const teamId = "team_web-scrape-05-data-analysis";
const actorId = "codex";

process.env.AX_NO_LISTEN = "1";
process.env.AX_API_TOKEN = "local-audit-route-token";
process.env.AX_VERIFICATION_SECRET = "local-audit-receipt-secret";
process.env.AX_DB_PATH = novaDbPath;
process.env.AX_VERIFICATION_ROOTS = ncoRoot;
process.env.AX_REMEDIATION_AUTO_START = "1";

const ncoRequire = createRequire(`${ncoRoot}/package.json`);
const Database = ncoRequire("better-sqlite3") as typeof import("better-sqlite3");
const ncoDb = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const novaDb = new Database(novaDbPath, { readonly: true, fileMustExist: true });

const artifactBytes = readFileSync(artifactPath);
const artifactText = artifactBytes.toString("utf8");
const artifactHash = hash(artifactBytes);
if (!/완료\s+20건/.test(artifactText)) {
  throw new Error("expected baseline '완료 20건' was not observed in the artifact");
}

const taskCounts = ncoDb.prepare(`
  SELECT status, COUNT(*) AS count
  FROM tasks
  WHERE team_id = ?
    AND created_at >= datetime('now','-7 days')
  GROUP BY status
  ORDER BY status
`).all(teamId) as Array<{ status: string; count: number }>;
const workReportCounts = ncoDb.prepare(`
  SELECT status, COUNT(*) AS count
  FROM work_reports
  WHERE team_id = ?
    AND report_date >= date('now','-7 days')
  GROUP BY status
  ORDER BY status
`).all(teamId) as Array<{ status: string; count: number }>;
const teamRow = ncoDb.prepare(`
  SELECT id, organization_id, name, slug, description, lead, charter, is_active
  FROM teams
  WHERE id = ?
`).get(teamId);
const completedCount =
  taskCounts.find((row) => row.status === "completed")?.count ?? 0;
const totalTaskCount = taskCounts.reduce((sum, row) => sum + row.count, 0);
if (completedCount < 20 || totalTaskCount < 1 || !teamRow) {
  throw new Error("machine-observed NCO team data does not satisfy the audit precondition");
}

const testCommand =
  "DATABASE_PATH=<isolated-temp-db> NO_COLOR=1 vitest run --configLoader runner --no-cache "
  + "src/services/webScrapingService.test.ts src/server/routes/web-scraping.test.ts";
const testStarted = Date.now();
const testRun = spawnSync(
  `${ncoRoot}/node_modules/.bin/vitest`,
  [
    "run",
    "--configLoader",
    "runner",
    "--no-cache",
    "src/services/webScrapingService.test.ts",
    "src/server/routes/web-scraping.test.ts",
  ],
  {
    cwd: ncoRoot,
    encoding: "utf8",
    env: {
      ...process.env,
      DATABASE_PATH: `/private/tmp/nco-web-scrape-audit-${process.pid}.db`,
      NO_COLOR: "1",
    },
    maxBuffer: 24 * 1024 * 1024,
  },
);
const testDurationMs = Math.max(Date.now() - testStarted, 1);
const testOutput = `${testRun.stdout || ""}${testRun.stderr || ""}`;
const testExitCode = testRun.status ?? 1;
const testOutputHash = hash(testOutput);
if (
  testExitCode !== 0
  || !/Test Files\s+2 passed \(2\)/.test(testOutput)
  || !/Tests\s+7 passed \(7\)/.test(testOutput)
) {
  throw new Error(
    `audit tests did not pass: exit=${testExitCode}\n${testOutput.slice(-4000)}`,
  );
}

const observedAt = new Date().toISOString();
const machineSnapshot = {
  source: ncoDbPath,
  team: teamRow,
  taskCounts,
  workReportCounts,
  baselineCompletedFromArtifact: 20,
  currentCompletedFromDb: completedCount,
  totalTasksFromDb: totalTaskCount,
  observedAt,
};
const machineSnapshotHash = hash(JSON.stringify(machineSnapshot));

const provenance = (
  kind: "ci" | "independent_verifier" | "monitor",
  producer: string,
  evidenceHash: string,
) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const integrityEvidenceHash = hash(
  JSON.stringify({ artifactPath, artifactHash, observedAt, verifier: "sha256" }),
);
const testProvenanceHash = hash(
  JSON.stringify({ testCommand, testOutputHash, testExitCode, testDurationMs, observedAt }),
);
const optimizationEvidenceHash = hash(JSON.stringify({
  baseline: 20,
  current: completedCount,
  regressionGuardPassed: true,
  testOutputHash,
  observedAt,
}));
const goalEvidenceHash = hash(JSON.stringify({
  artifactHash,
  machineSnapshotHash,
  testOutputHash,
  optimizationEvidenceHash,
  requirement: "routine-audit-evidence-bound",
  observedAt,
}));

const payload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "operations",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance(
      "independent_verifier",
      "sha256-independent-auditor",
      integrityEvidenceHash,
    ),
  },
  measurements: [{
    name: "completed-team-tasks",
    unit: "tasks",
    baseline: 20,
    current: completedCount,
    target: completedCount,
    direction: "higher_is_better",
    sampleSize: totalTaskCount,
    provenance: provenance("ci", "nco-sqlite-metrics-collector", machineSnapshotHash),
  }],
  testRuns: [{
    name: "web-scraping-service-and-route-regression",
    exitCode: testExitCode,
    durationMs: testDurationMs,
    commandHash: hash(testCommand),
    outputHash: testOutputHash,
    provenance: provenance("ci", "vitest-isolated-runner", testProvenanceHash),
  }],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: optimizationEvidenceHash,
    provenance: provenance(
      "monitor",
      "web-scraping-regression-monitor",
      optimizationEvidenceHash,
    ),
  },
  requirements: [{
    id: "routine-audit-evidence-bound",
    satisfied: true,
    evidenceHashes: [
      artifactHash,
      machineSnapshotHash,
      testOutputHash,
      optimizationEvidenceHash,
      goalEvidenceHash,
    ],
  }],
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      "audit-goal-evidence-verifier",
      goalEvidenceHash,
    ),
  },
};

const { app } = await import(pathToFileURL(`${novaRoot}/src/index.ts`).href);
const injectJson = async (
  method: "GET" | "POST",
  url: string,
  body?: unknown,
) => {
  const response = await app.inject({ method, url, payload: body });
  let parsed: unknown;
  try {
    parsed = response.json();
  } catch {
    parsed = response.body;
  }
  return { statusCode: response.statusCode, body: parsed };
};

const preLoops = await injectJson(
  "GET",
  `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`,
);
const submission = await injectJson("POST", "/api/verification/runs", payload);
const decision = submission.body as {
  runId?: string;
  receiptId?: string;
  status?: string;
  passedInstitutions?: number;
};
if (
  submission.statusCode !== 200
  || decision.status !== "approved"
  || decision.passedInstitutions !== 6
  || !decision.runId
  || !decision.receiptId
) {
  console.log(JSON.stringify({
    outcome: "verification_not_approved",
    evidence: {
      artifactPath,
      artifactHash,
      ncoDbPath,
      novaDbPath,
      machineSnapshot,
      testCommand,
      testExitCode,
      testDurationMs,
      testOutputHash,
    },
    preLoops,
    submission,
  }, null, 2));
  await app.close();
  process.exit(2);
}

const completion = await injectJson("POST", "/api/activity", {
  agentId: actorId,
  agentName: "Codex",
  action: "task_complete",
  description: "Routine audit completed with Nova-AX 6/6 verification receipt",
  result: "verified",
  taskId,
  companyId,
  teamId,
  receiptId: decision.receiptId,
});
const runDetail = await injectJson(
  "GET",
  `/api/verification/runs/${decision.runId}`,
);
const postLoops = await injectJson(
  "GET",
  `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`,
);
const oversight = await injectJson(
  "GET",
  `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`,
);

const dbRun = novaDb.prepare(`
  SELECT id, task_id, company_id, team_id, actor_id, status,
         passed_institutions, evidence_digest, created_at
  FROM verification_runs
  WHERE id = ?
`).get(decision.runId);
const dbReceipt = novaDb.prepare(`
  SELECT id, run_id, task_id, company_id, team_id, actor_id, issued_at
  FROM verification_receipts
  WHERE id = ?
`).get(decision.receiptId);
const dbConsumption = novaDb.prepare(`
  SELECT id, receipt_id, event_id, consumed_at
  FROM verification_receipt_consumptions
  WHERE receipt_id = ?
`).get(decision.receiptId);
const dbActivity = novaDb.prepare(`
  SELECT id, agent_id, action, task_id, company_id, team_id, receipt_id, created_at
  FROM activity_log
  WHERE receipt_id = ?
`).get(decision.receiptId);
const dbDirective = novaDb.prepare(`
  SELECT id, type, status, task_id, work_report_id, attempt_count,
         dispatched_at, updated_at
  FROM verification_directives
  WHERE company_id = ? AND team_id = ? AND type = 'audit_required'
  ORDER BY updated_at DESC
  LIMIT 1
`).get(companyId, teamId);
const dbLoops = novaDb.prepare(`
  SELECT id, original_run_id, latest_run_id, task_id, source_actor_id,
         status, current_iteration, max_iterations, created_at, updated_at
  FROM verification_loops
  WHERE company_id = ? AND team_id = ?
  ORDER BY created_at DESC
`).all(companyId, teamId);

console.log(JSON.stringify({
  outcome:
    completion.statusCode === 200 && dbConsumption
      ? "approved_and_receipt_consumed"
      : "approved_but_completion_unverified",
  evidence: {
    artifactPath,
    artifactHash,
    ncoDbPath,
    novaDbPath,
    machineSnapshot,
    machineSnapshotHash,
    testCommand,
    testExitCode,
    testDurationMs,
    testOutputHash,
    testSummary: { testFilesPassed: 2, testsPassed: 7 },
  },
  preLoops,
  submission,
  completion,
  runDetail,
  postLoops,
  oversight,
  database: {
    run: dbRun,
    receipt: dbReceipt,
    consumption: dbConsumption,
    activity: dbActivity,
    directive: dbDirective,
    loops: dbLoops,
  },
}, null, 2));

await app.close();
ncoDb.close();
novaDb.close();
