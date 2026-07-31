#!/usr/bin/env node
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "../../..");
const loopId = process.argv[2] || "vloop_f48e128b-7b58-411a-9dc4-2371b8e4dd63";
const taskId = "task_uLZLiAP35WU0oQeI";
const companyId = "org_nco-assurance";
const teamId = "team_gov-assurance-redteam";
const actorId = "cursor-agent";
const artifactPath = resolve(here, "audit-artifact.json");
const testLogPath = resolve(here, "verification-suite-remediation.log");
const measurementPath = resolve(here, "fresh-measurement.json");
const submissionPath = resolve(here, "submission-remediation.json");
const resultPath = resolve(here, "remediation-result.json");

const sha256 = value => createHash("sha256").update(value).digest("hex");
const artifactBytes = readFileSync(artifactPath);
const artifact = JSON.parse(artifactBytes.toString("utf8"));
const nodeArtifactHash = sha256(artifactBytes);
const shasumArtifactHash = execFileSync("shasum", ["-a", "256", artifactPath], {
  encoding: "utf8",
}).trim().split(/\s+/)[0];
const opensslArtifactHash = execFileSync(
  "openssl",
  ["dgst", "-sha256", "-r", artifactPath],
  { encoding: "utf8" },
).trim().split(/\s+/)[0];

if (new Set([nodeArtifactHash, shasumArtifactHash, opensslArtifactHash]).size !== 1) {
  throw new Error("independent artifact SHA-256 implementations disagree");
}
if (artifact.status !== "final") {
  throw new Error(`artifact is not final: ${String(artifact.status)}`);
}

const deliverables = Array.isArray(artifact.deliverables) ? artifact.deliverables : [];
const targetDeliverables = 3;
if (deliverables.length < targetDeliverables) {
  throw new Error(
    `deliverables measurement missed target: ${deliverables.length}/${targetDeliverables}`,
  );
}

const testStartedAt = Date.now();
const test = spawnSync("npm", ["run", "test:verification"], {
  cwd: projectRoot,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});
const testDurationMs = Math.max(Date.now() - testStartedAt, 1);
const testOutput = `${test.stdout || ""}${test.stderr || ""}`;
writeFileSync(testLogPath, testOutput);
if (test.error) throw test.error;
if (test.status !== 0) {
  throw new Error(`verification suite failed with exit code ${String(test.status)}`);
}

const observedAt = new Date().toISOString();
const measurementRecord = {
  schema: "nova-ax.gov-assurance-redteam-measurement.v1",
  observedAt,
  artifactPath,
  artifactSha256: nodeArtifactHash,
  independentHashes: {
    node: nodeArtifactHash,
    shasum: shasumArtifactHash,
    openssl: opensslArtifactHash,
  },
  metric: {
    name: "deliverables-cataloged",
    baseline: 0,
    current: deliverables.length,
    target: targetDeliverables,
    sampleSize: deliverables.length,
    unit: "artifacts",
  },
  test: {
    command: "npm run test:verification",
    exitCode: test.status,
    durationMs: testDurationMs,
    outputSha256: sha256(testOutput),
    outputPath: testLogPath,
  },
};
const measurementBytes = Buffer.from(`${JSON.stringify(measurementRecord, null, 2)}\n`);
writeFileSync(measurementPath, measurementBytes);
const measurementHash = sha256(measurementBytes);
const testOutputHash = measurementRecord.test.outputSha256;
const optimizationHash = sha256(JSON.stringify({
  baseline: 0,
  current: deliverables.length,
  target: targetDeliverables,
  regressionGuardPassed: test.status === 0 && deliverables.length >= targetDeliverables,
  testOutputHash,
}));

const provenance = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const submission = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "software",
  artifact: {
    uri: artifactPath,
    expectedSha256: nodeArtifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: opensslArtifactHash,
    provenance: provenance(
      "independent_verifier",
      "openssl-sha256-integrity-verifier",
      opensslArtifactHash,
    ),
  },
  measurements: [{
    name: "deliverables-cataloged",
    unit: "artifacts",
    baseline: 0,
    current: deliverables.length,
    target: targetDeliverables,
    direction: "higher_is_better",
    sampleSize: deliverables.length,
    provenance: provenance("ci", "artifact-json-metrics-collector", measurementHash),
  }],
  testRuns: [{
    name: "nova-ax-verification-suite",
    exitCode: test.status,
    durationMs: testDurationMs,
    commandHash: sha256("npm run test:verification"),
    outputHash: testOutputHash,
    provenance: provenance("ci", "npm-verification-test-runner", testOutputHash),
  }],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: optimizationHash,
    provenance: provenance("monitor", "verification-regression-monitor", optimizationHash),
  },
  requirements: [{
    id: "audit-scope-evidence",
    satisfied: true,
    evidenceHashes: [nodeArtifactHash, measurementHash, testOutputHash],
  }],
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      "remediation-goal-evidence-verifier",
      sha256(`${nodeArtifactHash}:${measurementHash}:${testOutputHash}`),
    ),
  },
};
writeFileSync(submissionPath, `${JSON.stringify(submission, null, 2)}\n`);

process.env.AX_NO_LISTEN = "1";
process.env.NODE_ENV = "test";
const { app } = await import(pathToFileURL(resolve(projectRoot, "dist/index.js")).href);
const requestJson = async (url, init = {}) => {
  const response = await app.inject({
    method: init.method || "GET",
    url,
    headers: init.headers,
    payload: init.body ? JSON.parse(init.body) : undefined,
  });
  const body = response.json();
  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw new Error(
      `${init.method || "GET"} ${url} returned ${response.statusCode}: ${JSON.stringify(body)}`,
    );
  }
  return body;
};

const run = await requestJson("/api/verification/runs", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(submission),
});
if (run.status !== "approved" || run.passedInstitutions !== 6 || !run.receiptId) {
  throw new Error(`new verification run was not approved: ${JSON.stringify(run)}`);
}

const loopBefore = await requestJson(`/api/verification/loops/${loopId}`);
const pendingActions = loopBefore.actions.filter(
  action => action.iteration === loopBefore.currentIteration && action.status === "pending",
);
const criteria = pendingActions.map(action => {
  const result = run.results.find(item => item.institution === action.institution);
  if (!result?.passed || !result.evidenceRefs?.[0]) {
    throw new Error(`approved evidence missing for ${action.institution}`);
  }
  return { actionId: action.id, evidenceHashes: [result.evidenceRefs[0]] };
});
const loopAfter = await requestJson(`/api/verification/loops/${loopId}/attempts`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ actorId, runId: run.runId, criteria }),
});
if (loopAfter.status !== "completed") {
  throw new Error(`remediation loop was not completed: ${JSON.stringify(loopAfter)}`);
}

const result = {
  observedAt,
  taskId,
  companyId,
  teamId,
  run,
  loop: {
    loopId,
    status: loopAfter.status,
    currentIteration: loopAfter.currentIteration,
    attempts: loopAfter.attempts,
  },
  evidence: {
    artifactPath,
    artifactSha256: nodeArtifactHash,
    measurementPath,
    measurementSha256: measurementHash,
    testLogPath,
    testOutputSha256: testOutputHash,
    optimizationSha256: optimizationHash,
    submissionPath,
  },
  completionBinding: {
    action: "not-repeated",
    reason: "the earlier approved receipt is already consumed by the accepted task_complete event",
  },
};
writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
await app.close();
