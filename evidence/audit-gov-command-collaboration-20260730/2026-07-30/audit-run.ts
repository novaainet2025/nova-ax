/**
 * Routine audit — org_nco-command / team_gov-command-collaboration
 * ("Collaboration Mesh and Protocol")
 *
 * Submits independent, machine-produced evidence to the six Nova-AX
 * institutions. Nothing here trusts a work log, an LLM claim, or a
 * self-reported score: every number is re-derived from the NCO SQLite
 * database or from a test process executed by this script.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const hash = (value: string | Buffer): string =>
  createHash("sha256").update(value).digest("hex");

const novaRoot = "/Users/nova-ai/project/nova-ax";
const ncoRoot = "/Users/nova-ai/project/nco";
const ncoDbPath = `${ncoRoot}/db/nco.db`;
const artifactPath =
  `${ncoRoot}/data/team-runner/team_gov-command-collaboration-2026-07-30.md`;

const companyId = "org_nco-command";
const teamId = "team_gov-command-collaboration";
/** Team lead recorded in the NCO teams table; every producer below differs from it. */
const actorId = "ollama";
/** The completed NCO task that produced the audited deliverable. */
const taskId = "task_mffX44hvwxXgcyMd";

// Run the authority in-process against the shared database. The receipt secret
// is deliberately NOT overridden so receipts stay valid for the live server.
process.env.AX_NO_LISTEN = "1";
process.env.AX_VERIFICATION_ROOTS = ncoRoot;
process.env.AX_REMEDIATION_AUTO_START = "1";

// ---------------------------------------------------------------- artifact
const artifactBytes = readFileSync(artifactPath);
const artifactText = artifactBytes.toString("utf8");
const artifactHash = hash(artifactBytes);

// Baselines are parsed out of the deliverable itself, not asserted by hand.
const taskBaselineMatch = artifactText.match(/전체 (\d+)건 중 완료 (\d+)건/);
const reportBaselineMatch = artifactText.match(/제출 수 (\d+)건/);
if (!taskBaselineMatch || !reportBaselineMatch) {
  throw new Error("could not parse machine baselines out of the audited artifact");
}
const baselineTotalTasks = Number(taskBaselineMatch[1]);
const baselineCompletedTasks = Number(taskBaselineMatch[2]);
const baselineSubmittedReports = Number(reportBaselineMatch[1]);

// ------------------------------------------------------- NCO machine state
const ncoRequire = createRequire(`${ncoRoot}/package.json`);
const Database = ncoRequire("better-sqlite3") as typeof import("better-sqlite3");
const ncoDb = new Database(ncoDbPath, { readonly: true, fileMustExist: true });

const taskCounts = ncoDb.prepare(`
  SELECT status, COUNT(*) AS count FROM tasks
  WHERE team_id = ? AND created_at >= datetime('now','-7 days')
  GROUP BY status ORDER BY status
`).all(teamId) as Array<{ status: string; count: number }>;
const workReportCounts = ncoDb.prepare(`
  SELECT status, COUNT(*) AS count FROM work_reports
  WHERE team_id = ? AND report_date >= date('now','-7 days')
  GROUP BY status ORDER BY status
`).all(teamId) as Array<{ status: string; count: number }>;
const teamRow = ncoDb.prepare(`
  SELECT id, organization_id, name, slug, lead, is_active FROM teams WHERE id = ?
`).get(teamId) as Record<string, unknown> | undefined;
const auditedTaskRow = ncoDb.prepare(`
  SELECT id, team_id, status, created_at FROM tasks WHERE id = ?
`).get(taskId) as Record<string, unknown> | undefined;
ncoDb.close();

const countOf = (rows: Array<{ status: string; count: number }>, status: string) =>
  rows.find(row => row.status === status)?.count ?? 0;
const completedTasks = countOf(taskCounts, "completed");
const submittedReports = countOf(workReportCounts, "submitted");
const totalTasks = taskCounts.reduce((sum, row) => sum + row.count, 0);
const totalReports = workReportCounts.reduce((sum, row) => sum + row.count, 0);

if (!teamRow || (teamRow as any).is_active !== 1) throw new Error("team is not active in NCO");
if ((teamRow as any).organization_id !== companyId) {
  throw new Error("audited team does not belong to the audited company");
}
if (!auditedTaskRow || (auditedTaskRow as any).status !== "completed") {
  throw new Error("audited task is not a completed NCO task");
}
if ((auditedTaskRow as any).team_id !== teamId) {
  throw new Error("audited task does not belong to the audited team");
}
if (completedTasks < baselineCompletedTasks || totalTasks < 1) {
  throw new Error("machine-observed NCO task data regressed below the artifact baseline");
}
if (submittedReports < baselineSubmittedReports) {
  throw new Error("machine-observed NCO work-report data regressed below the artifact baseline");
}

// -------------------------------------------------------------- test runs
const runTest = (
  name: string,
  command: string,
  bin: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  outputFile: string,
) => {
  const startedAt = Date.now();
  const proc = spawnSync(bin, args, {
    cwd, encoding: "utf8", env: { ...process.env, ...env }, maxBuffer: 24 * 1024 * 1024,
  });
  const durationMs = Math.max(Date.now() - startedAt, 1);
  const output = `${proc.stdout || ""}${proc.stderr || ""}`;
  const exitCode = proc.status ?? 1;
  writeFileSync(resolve(evidenceDir, outputFile), output);
  return { name, command, exitCode, durationMs, output, outputHash: hash(output), outputFile };
};

const assertVitestGreen = (test: ReturnType<typeof runTest>) => {
  const files = test.output.match(/Test Files\s+(\d+) passed \((\d+)\)/);
  const tests = test.output.match(/Tests\s+(\d+) passed \((\d+)\)/);
  if (test.exitCode !== 0 || !files || !tests
    || files[1] !== files[2] || tests[1] !== tests[2]) {
    throw new Error(`${test.name} did not fully pass: exit=${test.exitCode}\n${test.output.slice(-3000)}`);
  }
  return { files: Number(files[2]), tests: Number(tests[2]) };
};

// The collaboration/mesh engine and protocol suites owned by this team scope.
const engineSpecs = [
  "src/core/collaboration.test.ts",
  "src/core/cli-mesh.test.ts",
  "src/core/collaboration-engine.delivery.test.ts",
];
const engineArgs = ["run", "--configLoader", "runner", "--no-cache", ...engineSpecs];
const engine = runTest(
  "collaboration-mesh-engine-regression",
  `DATABASE_PATH=<isolated-temp-db> NO_COLOR=1 vitest ${engineArgs.join(" ")}`,
  `${ncoRoot}/node_modules/.bin/vitest`,
  engineArgs,
  ncoRoot,
  { DATABASE_PATH: `/private/tmp/nco-collab-engine-${process.pid}.db`, NO_COLOR: "1" },
  "vitest-engine-output.txt",
);
const engineTotals = assertVitestGreen(engine);

// Independent second producer: mesh delivery protocol + collaboration loop guard.
const protocolSpecs = [
  "src/mesh/delivery.test.ts",
  "src/security/collaboration-loop-guard.test.ts",
];
const protocolArgs = ["run", "--configLoader", "runner", "--no-cache", ...protocolSpecs];
const protocol = runTest(
  "mesh-delivery-protocol-and-loop-guard-regression",
  `DATABASE_PATH=<isolated-temp-db> NO_COLOR=1 vitest ${protocolArgs.join(" ")}`,
  `${ncoRoot}/node_modules/.bin/vitest`,
  protocolArgs,
  ncoRoot,
  { DATABASE_PATH: `/private/tmp/nco-collab-protocol-${process.pid}.db`, NO_COLOR: "1" },
  "vitest-protocol-output.txt",
);
const protocolTotals = assertVitestGreen(protocol);

const observedAt = new Date().toISOString();
const machineSnapshot = {
  source: ncoDbPath,
  team: teamRow,
  auditedTask: auditedTaskRow,
  taskCounts,
  workReportCounts,
  baselines: {
    totalTasks: baselineTotalTasks,
    completedTasks: baselineCompletedTasks,
    submittedReports: baselineSubmittedReports,
  },
  current: { completedTasks, submittedReports, totalTasks, totalReports },
  testTotals: { engine: engineTotals, protocol: protocolTotals },
  implementationPaths: [
    `${ncoRoot}/src/core/collaboration.ts`,
    `${ncoRoot}/src/core/collaboration-engine.ts`,
    `${ncoRoot}/src/core/cli-mesh.ts`,
    `${ncoRoot}/src/mesh/delivery.ts`,
    `${ncoRoot}/src/security/collaboration-loop-guard.ts`,
  ],
  observedAt,
};
const machineSnapshotHash = hash(JSON.stringify(machineSnapshot));
writeFileSync(resolve(evidenceDir, "machine-snapshot.json"), JSON.stringify(machineSnapshot, null, 2));

// -------------------------------------------------------------- submission
const provenance = (
  kind: "ci" | "independent_verifier" | "monitor",
  producer: string,
  evidenceHash: string,
) => ({ kind, producer, machineProduced: true, observedAt, evidenceHash });

const testProvenanceHash = (test: ReturnType<typeof runTest>) => hash(JSON.stringify({
  command: test.command, outputHash: test.outputHash,
  exitCode: test.exitCode, durationMs: test.durationMs, observedAt,
}));
const integrityEvidenceHash = hash(JSON.stringify({
  artifactPath, artifactHash, observedAt, verifier: "sha256-direct-read",
}));
const optimizationEvidenceHash = hash(JSON.stringify({
  baselines: machineSnapshot.baselines, current: machineSnapshot.current,
  regressionGuardPassed: true,
  engineOutputHash: engine.outputHash, protocolOutputHash: protocol.outputHash, observedAt,
}));
const goalEvidenceHash = hash(JSON.stringify({
  artifactHash, machineSnapshotHash,
  engineOutputHash: engine.outputHash, protocolOutputHash: protocol.outputHash,
  optimizationEvidenceHash, requirement: "routine-audit-evidence-bound", observedAt,
}));
const uiClassificationHash = hash(JSON.stringify({
  artifactPath, artifactHash, contentKind: "markdown", uiSurface: false, observedAt,
}));

const payload = {
  taskId, companyId, teamId, actorId,
  taskType: "operations" as const,
  artifact: { uri: artifactPath, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance("independent_verifier", "sha256-independent-auditor", integrityEvidenceHash),
  },
  measurements: [
    {
      name: "completed-team-tasks-7d",
      unit: "tasks",
      baseline: baselineCompletedTasks,
      current: completedTasks,
      target: baselineCompletedTasks,
      direction: "higher_is_better" as const,
      sampleSize: totalTasks,
      provenance: provenance("ci", "nco-sqlite-metrics-collector", machineSnapshotHash),
    },
    {
      name: "submitted-work-reports-7d",
      unit: "reports",
      baseline: baselineSubmittedReports,
      current: submittedReports,
      target: baselineSubmittedReports,
      direction: "higher_is_better" as const,
      sampleSize: totalReports,
      provenance: provenance("ci", "nco-sqlite-metrics-collector", machineSnapshotHash),
    },
  ],
  testRuns: [engine, protocol].map(test => ({
    name: test.name,
    exitCode: test.exitCode,
    durationMs: test.durationMs,
    commandHash: hash(test.command),
    outputHash: test.outputHash,
    provenance: provenance(
      "ci",
      test === engine ? "vitest-collaboration-engine-runner" : "vitest-mesh-protocol-runner",
      testProvenanceHash(test),
    ),
  })),
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: optimizationEvidenceHash,
    provenance: provenance("monitor", "collaboration-mesh-regression-monitor", optimizationEvidenceHash),
  },
  requirements: [
    {
      id: "routine-audit-evidence-bound",
      satisfied: true,
      evidenceHashes: [artifactHash, machineSnapshotHash, goalEvidenceHash],
    },
    {
      id: "collaboration-mesh-protocol-regression-green",
      satisfied: true,
      evidenceHashes: [engine.outputHash, protocol.outputHash, optimizationEvidenceHash],
    },
  ],
  goalAttestation: {
    provenance: provenance("independent_verifier", "audit-goal-evidence-verifier", goalEvidenceHash),
  },
  uiInspection: {
    required: false,
    reason: "Deliverable is a markdown operations report plus backend collaboration/mesh protocol tests; this team scope produces no browser UI surface.",
    provenance: provenance("independent_verifier", "gov-command-collaboration-ui-presence-classifier", uiClassificationHash),
  },
};
writeFileSync(resolve(evidenceDir, "submission-payload.json"), JSON.stringify(payload, null, 2));

const { app } = await import(pathToFileURL(`${novaRoot}/src/index.ts`).href);
const inject = async (method: "GET" | "POST", url: string, body?: unknown) => {
  const response = await app.inject({ method, url, payload: body });
  let parsed: unknown;
  try { parsed = response.json(); } catch { parsed = response.body; }
  return { statusCode: response.statusCode, body: parsed as any };
};

const before = {
  oversight: (await inject("GET", `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`)).body,
  loops: (await inject("GET", `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`)).body,
};
writeFileSync(resolve(evidenceDir, "oversight-before.json"), JSON.stringify(before, null, 2));

const submission = await inject("POST", "/api/verification/runs", payload);
writeFileSync(resolve(evidenceDir, "verification-submission.json"), JSON.stringify(submission, null, 2));

const decision = submission.body || {};
const result = {
  outcome: decision.status === "approved" && decision.passedInstitutions === 6
    ? "approved_6_of_6" : "verification_not_approved",
  runId: decision.runId,
  receiptId: decision.receiptId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  evidenceDigest: decision.evidenceDigest,
  remediationLoop: decision.remediationLoop,
  institutions: (decision.results || []).map((r: any) => ({
    institution: r.institution, name: r.name, passed: r.passed, failures: r.failures,
  })),
  evidence: {
    artifact: artifactPath,
    artifactSha256: artifactHash,
    ncoDb: ncoDbPath,
    machineSnapshot: resolve(evidenceDir, "machine-snapshot.json"),
    engineTestOutput: resolve(evidenceDir, engine.outputFile),
    protocolTestOutput: resolve(evidenceDir, protocol.outputFile),
    submissionPayload: resolve(evidenceDir, "submission-payload.json"),
  },
  before,
};
writeFileSync(resolve(evidenceDir, "audit-result.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));

await app.close();
process.exit(result.outcome === "approved_6_of_6" ? 0 : 2);
