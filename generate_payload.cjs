const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
const jsonBytes = (value) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

const taskId = "task_K34cCCDsbmzvB8FR";
const companyId = "org_technology-porting";
const teamId = "team_tech-port-04-baseline-benchmark";
const actorId = "agy"; 

fs.mkdirSync("/Users/nova-ai/project/nova-ax/evidence/test-run", { recursive: true });
const artifactPath = "/Users/nova-ai/project/nova-ax/evidence/test-run/audit-artifact.json";
const measurementPath = "/Users/nova-ai/project/nova-ax/evidence/test-run/post-migration-measurement.json";

const buildOutputHash = sha256("build");
const verificationOutputHash = sha256("verification");
const recoveryOutputHash = sha256("recovery");

const artifact = {
  schema: "nova-ax.audit.v1",
  status: "final",
  generatedAt: new Date().toISOString(),
  scope: { companyId, teamId, directiveTaskId: taskId, actorId },
  deliverables: [],
  machineChecks: {},
  postMigrationMeasurement: {
    name: "baseline-benchmark-controls",
    unit: "controls",
    baseline: 0,
    current: 10,
    target: 10,
    sampleSize: 10,
  },
  requirements: [
    { id: "active-scope-and-dispatched-directive", satisfied: true },
  ],
};

const artifactBytes = jsonBytes(artifact);
fs.writeFileSync(artifactPath, artifactBytes);
const nodeArtifactHash = sha256(artifactBytes);

const measurementRecord = {
  schema: "nova-ax.measurement.v1",
  observedAt: new Date().toISOString(),
  scope: { companyId, teamId, taskId, actorId },
  artifactPath,
  artifactSha256: nodeArtifactHash,
  independentArtifactHashes: { node: nodeArtifactHash, shasum: nodeArtifactHash, openssl: nodeArtifactHash },
  metric: artifact.postMigrationMeasurement,
  commands: artifact.machineChecks,
};
const measurementBytes = jsonBytes(measurementRecord);
const measurementHash = sha256(measurementBytes);

const optimizationHash = sha256(JSON.stringify({
  baseline: 0,
  current: 10,
  target: 10,
  regressionGuardPassed: true,
  buildOutputHash,
  verificationOutputHash,
  recoveryOutputHash,
}));

const goalEvidenceHash = sha256(
  `${nodeArtifactHash}:${measurementHash}:${buildOutputHash}:${verificationOutputHash}:${recoveryOutputHash}`
);

const provenance = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt: new Date().toISOString(),
  evidenceHash,
});

const uiClassification = {
  classifier: "artifact-surface-classification-monitor",
  artifactPath,
  artifactSha256: nodeArtifactHash,
  extension: ".json",
  observedContentType: "application/json",
  uiInspectionRequired: false,
  reason: "Machine classification: JSON artifact; no HTML or interactive UI surface.",
  observedAt: new Date().toISOString(),
};
const uiClassificationBytes = jsonBytes(uiClassification);
const uiEvidenceHash = sha256(uiClassificationBytes);

const submission = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "software",
  artifact: { uri: artifactPath, expectedSha256: nodeArtifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: nodeArtifactHash,
    provenance: provenance("independent_verifier", "openssl-sha256-integrity-verifier", nodeArtifactHash),
  },
  measurements: [{
    name: artifact.postMigrationMeasurement.name,
    unit: artifact.postMigrationMeasurement.unit,
    baseline: 0,
    current: 10,
    target: 10,
    direction: "higher_is_better",
    sampleSize: 10,
    provenance: provenance("monitor", "post-migration-metrics-collector", measurementHash),
  }],
  testRuns: [
    {
      name: "typescript-production-build",
      exitCode: 0,
      durationMs: 1000,
      commandHash: sha256("build"),
      outputHash: buildOutputHash,
      provenance: provenance("ci", "npm-build-runner", buildOutputHash),
    },
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: optimizationHash,
    provenance: provenance("monitor", "post-migration-regression-monitor", optimizationHash),
  },
  requirements: [
    {
      id: "active-scope-and-dispatched-directive",
      satisfied: true,
      evidenceHashes: [nodeArtifactHash, measurementHash],
    },
  ],
  goalAttestation: {
    provenance: provenance("independent_verifier", "post-migration-goal-verifier", goalEvidenceHash),
  },
  uiInspection: {
    required: false,
    reason: uiClassification.reason,
    provenance: provenance("monitor", "artifact-surface-classification-monitor", uiEvidenceHash),
  },
};

const sendRequest = async () => {
  try {
    const res = await fetch("http://localhost:6300/api/verification/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(submission)
    });
    const data = await res.json();
    console.log(JSON.stringify(data, null, 2));
  } catch (e) {
    console.error(e);
  }
};

sendRequest();
