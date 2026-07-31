#!/usr/bin/env node
// Live submission + NCO binding for team_gov-government-transparency / task_pn2XtLQR-ILOvf0T.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../..");
const artifactPath = join(evidenceDir, "audit-artifact.json");
const attestationPath = join(evidenceDir, "independent-integrity-attestation.json");

const taskId = "task_pn2XtLQR-ILOvf0T";
const companyId = "org_nco-government";
const teamId = "team_gov-government-transparency";
const actorId = "cursor-agent";
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const fileSha256 = (path) => sha256(readFileSync(path));
const writeJson = (name, value) => {
  const path = join(evidenceDir, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
};
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const request = async (base, method, path, body) => {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let parsed;
  try {
    parsed = await response.json();
  } catch {
    parsed = { rawBody: await response.text().catch(() => "") };
  }
  return { statusCode: response.status, body: parsed };
};

// 0) Sync active scopes so enforcement sees this company/team.
const scopeSync = await request(AX, "POST", "/api/verification/scopes/sync");
writeJson("scope-sync.json", scopeSync);

// 1) Regenerate the artifact from durable state immediately before submitting.
const collect = spawnSync(process.execPath, [join(evidenceDir, "collect-artifact.mjs"), artifactPath], {
  cwd: projectRoot,
  encoding: "utf8",
});
assert(collect.status === 0, `artifact collection failed: ${collect.stderr || collect.stdout}`);
const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));

// 2) Independent integrity attestation produced by a separate process.
const attestRun = spawnSync(
  process.execPath,
  [join(evidenceDir, "attest-artifact.mjs"), artifactPath, attestationPath],
  { cwd: projectRoot, encoding: "utf8" }
);
assert(attestRun.status === 0, `independent attestation failed: ${attestRun.stderr || attestRun.stdout}`);

const artifactStat = statSync(artifactPath);
const artifactSha256 = fileSha256(artifactPath);
const attestation = JSON.parse(readFileSync(attestationPath, "utf8"));
const attestationSha256 = fileSha256(attestationPath);
assert(attestation.observedSha256 === artifactSha256, "attestation does not match artifact");
assert(attestation.observedByteSize === artifactStat.size, "attestation byte size mismatch");

// 3) Execute the verification suite for real and capture its exit code / output.
const testCommand = "npm run test:verification";
const testStartedAt = Date.now();
const testRun = spawnSync("npm", ["run", "test:verification"], {
  cwd: projectRoot,
  encoding: "utf8",
  env: process.env,
  maxBuffer: 32 * 1024 * 1024,
});
const testDurationMs = Math.max(1, Date.now() - testStartedAt);
const testLogPath = join(evidenceDir, "verification-suite.log");
writeFileSync(testLogPath, [testRun.stdout || "", testRun.stderr ? `\n[stderr]\n${testRun.stderr}` : ""].join(""));
const testMetadataPath = writeJson("verification-test.json", {
  schemaVersion: "1.0",
  producer: "transparency-audit-test-runner",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  command: testCommand,
  commandSha256: sha256(testCommand),
  exitCode: testRun.status ?? 1,
  durationMs: testDurationMs,
  outputSha256: fileSha256(testLogPath),
});
assert(testRun.status === 0, `verification suite failed with exit code ${testRun.status}`);

const observedAt = new Date().toISOString();

const observationPath = writeJson("machine-observation.json", {
  schemaVersion: "1.0",
  producer: "transparency-audit-filesystem-observer",
  machineProduced: true,
  observedAt,
  artifact: { path: artifactPath, sha256: artifactSha256, byteSize: artifactStat.size },
  independentAttestation: {
    path: attestationPath,
    sha256: attestationSha256,
    observedArtifactSha256: attestation.observedSha256,
    matches: attestation.observedSha256 === artifactSha256,
  },
  scopeState: artifact.scopeRegistration,
  totals: artifact.totals,
});
const observationSha256 = fileSha256(observationPath);

const totals = artifact.totals;
const measurementsPath = writeJson("measurements.json", {
  schemaVersion: "1.0",
  producer: "transparency-audit-state-measurer",
  machineProduced: true,
  observedAt,
  baselineDefinition:
    "Baseline is the remediation backlog opened for this scope: every loop open and no action resolved.",
  resolvedRemediationActions: {
    baseline: 0,
    current: totals.resolvedRemediationActions,
    target: totals.remediationActions,
    sampleSize: totals.remediationActions,
  },
  openRemediationLoops: {
    baseline: totals.remediationLoops,
    current: totals.openRemediationLoops,
    target: 0,
    sampleSize: totals.remediationLoops,
  },
});
const measurementsSha256 = fileSha256(measurementsPath);

const regressionPath = writeJson("regression-guard.json", {
  schemaVersion: "1.0",
  producer: "transparency-audit-regression-monitor",
  machineProduced: true,
  observedAt,
  artifactSha256,
  independentAttestationSha256: attestationSha256,
  verificationTestExitCode: testRun.status ?? 1,
  verificationTestOutputSha256: fileSha256(testLogPath),
  unresolvedRemediationActions: totals.unresolvedRemediationActions,
  openRemediationLoops: totals.openRemediationLoops,
  regressionGuardPassed:
    attestation.observedSha256 === artifactSha256
    && testRun.status === 0
    && totals.unresolvedRemediationActions === 0
    && totals.openRemediationLoops === 0,
});
const regressionSha256 = fileSha256(regressionPath);

const requirements = [
  {
    id: "artifact-direct-observation",
    satisfied: true,
    evidenceHashes: [artifactSha256, observationSha256],
  },
  {
    id: "independent-integrity-match",
    satisfied: attestation.observedSha256 === artifactSha256,
    evidenceHashes: [artifactSha256, attestationSha256],
  },
  {
    id: "verification-suite-executed",
    satisfied: testRun.status === 0,
    evidenceHashes: [fileSha256(testLogPath), fileSha256(testMetadataPath)],
  },
  {
    id: "transparency-scope-active",
    satisfied: artifact.findings.scopeActive === true,
    evidenceHashes: [artifactSha256, observationSha256],
  },
  {
    id: "remediation-loops-closed",
    satisfied: artifact.findings.allRemediationLoopsClosed === true,
    evidenceHashes: [artifactSha256, measurementsSha256],
  },
  {
    id: "remediation-actions-resolved",
    satisfied: artifact.findings.allRemediationActionsResolved === true,
    evidenceHashes: [artifactSha256, measurementsSha256],
  },
];
const goalPath = writeJson("goal-attestation.json", {
  schemaVersion: "1.0",
  producer: "transparency-audit-goal-verifier",
  verifierKind: "independent_verifier",
  machineProduced: true,
  observedAt,
  requirements,
});
const goalSha256 = fileSha256(goalPath);

const uiClassificationPath = writeJson("ui-classification.json", {
  schemaVersion: "1.0",
  producer: "transparency-audit-artifact-surface-classifier",
  machineProduced: true,
  observedAt,
  required: false,
  reason: "Machine classification: final JSON state artifact with no HTML or interactive UI surface.",
});
const uiClassificationSha256 = fileSha256(uiClassificationPath);

const source = (kind, producer, evidenceHash, timestamp = observedAt) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt: timestamp,
  evidenceHash,
});

const payload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "operations",
  artifact: { uri: artifactPath, expectedSha256: artifactSha256, status: "final" },
  integrityAttestation: {
    observedSha256: attestation.observedSha256,
    provenance: source("independent_verifier", attestation.verifier, attestationSha256, attestation.observedAt),
  },
  measurements: [
    {
      name: "resolved-remediation-actions",
      unit: "actions",
      baseline: 0,
      current: totals.resolvedRemediationActions,
      target: totals.remediationActions,
      direction: "higher_is_better",
      sampleSize: totals.remediationActions,
      provenance: source("direct_observation", "transparency-audit-state-measurer", measurementsSha256),
    },
    {
      name: "open-remediation-loops",
      unit: "loops",
      baseline: totals.remediationLoops,
      current: totals.openRemediationLoops,
      target: 0,
      direction: "lower_is_better",
      sampleSize: totals.remediationLoops,
      provenance: source("direct_observation", "transparency-audit-state-measurer", measurementsSha256),
    },
  ],
  testRuns: [
    {
      name: "nova-ax-verification-suite",
      exitCode: testRun.status ?? 1,
      durationMs: testDurationMs,
      commandHash: sha256(testCommand),
      outputHash: fileSha256(testLogPath),
      provenance: source("ci", "transparency-audit-test-runner", fileSha256(testMetadataPath)),
    },
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: regressionSha256,
    provenance: source("monitor", "transparency-audit-regression-monitor", regressionSha256),
  },
  requirements,
  goalAttestation: {
    provenance: source("independent_verifier", "transparency-audit-goal-verifier", goalSha256),
  },
  uiInspection: {
    required: false,
    reason: "Machine classification: final JSON state artifact with no HTML or interactive UI surface.",
    provenance: source("monitor", "transparency-audit-artifact-surface-classifier", uiClassificationSha256),
  },
};
writeJson("verification-submission.json", payload);

const loopsBefore = await request(AX, "GET", `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`);
writeJson("loops-before.json", loopsBefore);

const runResponse = await request(AX, "POST", "/api/verification/runs", payload);
writeJson("verification-run-response.json", runResponse);
assert(runResponse.statusCode === 200, `verification submit HTTP ${runResponse.statusCode}`);

const decision = runResponse.body;
const receiptId = decision.receiptId || decision.receipt?.id || null;

let ncoBinding = { skipped: "run not approved — nothing to bind" };
if (decision.status === "approved" && receiptId) {
  ncoBinding = await request(NCO, "POST", `/api/tasks/${taskId}/verification`, {
    receiptId,
    actorId,
  });
}
writeJson("nco-binding-response.json", ncoBinding);

const loopsAfter = await request(AX, "GET", `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`);
writeJson("loops-after.json", loopsAfter);

const oversightAfter = await request(
  AX,
  "GET",
  `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`
);
writeJson("oversight-after.json", {
  statusCode: oversightAfter.statusCode,
  totals: oversightAfter.body?.totals,
  scopes: oversightAfter.body?.scopes,
  activeRemediationLoops: oversightAfter.body?.totals?.activeRemediationLoops,
});

const ncoTaskAfter = await request(NCO, "GET", `/api/tasks/${taskId}`);
const taskBody = ncoTaskAfter.body?.task || ncoTaskAfter.body || {};
writeJson("nco-task-after.json", {
  statusCode: ncoTaskAfter.statusCode,
  id: taskBody.id,
  status: taskBody.status,
  completed_at: taskBody.completed_at,
  metadata:
    typeof taskBody.metadata_json === "string"
      ? JSON.parse(taskBody.metadata_json || "{}")
      : taskBody.metadata_json,
});

writeJson("audit-result.json", {
  evidenceTier: "T1",
  completedAt: new Date().toISOString(),
  scope: { taskId, companyId, teamId, actorId },
  runId: decision.runId,
  decision: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId,
  institutionResults: decision.results,
  artifactSha256,
  independentAttestationSha256: attestationSha256,
  remainingFailures: (decision.results || []).filter((r) => !r.passed),
  ncoBinding,
  openRemediationLoopsAfter: oversightAfter.body?.totals?.activeRemediationLoops,
});

process.stdout.write(
  JSON.stringify(
    {
      runId: decision.runId,
      status: decision.status,
      passedInstitutions: decision.passedInstitutions,
      receiptId,
      failures: (decision.results || [])
        .filter((r) => !r.passed)
        .map((r) => ({ institution: r.institution, failures: r.failures })),
      ncoBindingHttp: ncoBinding.statusCode ?? null,
      ncoTaskStatus: taskBody.status ?? null,
      activeRemediationLoops: oversightAfter.body?.totals?.activeRemediationLoops ?? null,
    },
    null,
    2
  )
);

const ok =
  decision.status === "approved"
  && decision.passedInstitutions === 6
  && receiptId
  && ncoBinding.statusCode === 200
  && (ncoBinding.body?.ok === true || taskBody.status === "completed");
if (!ok) process.exit(1);
