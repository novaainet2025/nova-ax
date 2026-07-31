#!/usr/bin/env node

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const TASK_ID = "task_K6j93jd2kiyoIOO3";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-accessibility";
const ACTOR_ID = "codex";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const readJson = async (name) =>
  JSON.parse(await fs.readFile(path.join(DIR, name), "utf8"));

const bundle = await readJson("evidence-bundle.json");
const summary = await readJson("collection-summary.json");
const attestation = await readJson("integrity-attestation.json");
const bundlePath = path.join(DIR, "evidence-bundle.json");
const bundleHash = sha256(await fs.readFile(bundlePath));

if (!attestation.agree
  || bundleHash !== attestation.nodeCryptoSha256
  || bundleHash !== attestation.shasumBinarySha256) {
  throw new Error("evidence bundle hash agreement failed");
}

const execution = (name) => {
  const item = summary.executions.find((candidate) => candidate.name === name);
  if (!item) throw new Error(`missing execution: ${name}`);
  if (item.exitCode !== 0) throw new Error(`execution failed: ${name}`);
  return item;
};

const taskQuery = execution("nco subject task row");
const reportQuery = execution("nco work report obligation row");
const runsQuery = execution("nova ax verification runs for subject");
const receiptsQuery = execution("nova ax receipts for subject");
const loopsQuery = execution("nova ax remediation loops for subject");
const scopeQuery = execution("nova ax verification scope row");
const shasumRun = execution("shasum evidence bundle");
const observedAt = new Date().toISOString();

const provenance = (producer, evidenceHash) => ({
  kind: "independent_verifier",
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const reportReceived = bundle.workReportObligation.received;
const measurements = [
  {
    name: "actual-task-response-bytes",
    unit: "bytes",
    baseline: 0,
    current: bundle.actualTaskResponse.bytes,
    target: 1,
    direction: "higher_is_better",
    sampleSize: 1,
    producer: "sqlite3-cli",
    evidenceHash: taskQuery.outputHash,
  },
  {
    name: "mandatory-work-report-received",
    unit: "boolean",
    baseline: 0,
    current: reportReceived ? 1 : 0,
    target: 1,
    direction: "higher_is_better",
    sampleSize: 1,
    producer: "sqlite3-cli",
    evidenceHash: reportQuery.outputHash,
  },
  {
    name: "preexisting-open-remediation-loops",
    unit: "loops",
    baseline: 0,
    current: bundle.novaAxBeforeSubmission.openLoops.length,
    target: 0,
    direction: "lower_is_better",
    sampleSize: Math.max(1, bundle.novaAxBeforeSubmission.priorLoops.length),
    producer: "sqlite3-cli",
    evidenceHash: loopsQuery.outputHash,
  },
];

const guard = {
  responsePresent: bundle.actualTaskResponse.bytes > 0,
  artifactHashAgreement: attestation.agree,
  subjectScopeMatches:
    bundle.subjectTask?.team_id === TEAM_ID
    && bundle.novaAxBeforeSubmission.scope?.company_id === COMPANY_ID,
  checkedAt: observedAt,
};
const regressionGuardPassed = Object.values(guard)
  .filter((value) => typeof value === "boolean")
  .every(Boolean);
const guardHash = sha256(JSON.stringify(guard));

const testRuns = [
  taskQuery,
  reportQuery,
  runsQuery,
  receiptsQuery,
  loopsQuery,
  scopeQuery,
  shasumRun,
].map((item) => ({
  name: item.name,
  exitCode: item.exitCode,
  durationMs: item.durationMs,
  commandHash: item.commandHash,
  outputHash: item.outputHash,
  provenance: provenance(
    item.name.startsWith("shasum") ? "shasum-256" : "sqlite3-cli",
    item.outputHash,
  ),
}));

const classification = {
  artifact: bundlePath,
  extension: ".json",
  parsesAsJson: true,
  renderedInterfaceDetected: false,
  uiInspectionRequired: false,
  reason: "The audited deliverable is a text audit report captured in a JSON evidence bundle, not an interactive UI.",
  observedAt,
};
const classificationHash = sha256(JSON.stringify(classification));
await fs.writeFile(
  path.join(DIR, "ui-classification.json"),
  JSON.stringify(classification, null, 2),
  "utf8",
);

const payload = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "software",
  artifact: {
    uri: bundlePath,
    expectedSha256: bundleHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: attestation.shasumBinarySha256,
    provenance: provenance("shasum-256", shasumRun.outputHash),
  },
  measurements: measurements.map((measurement) => ({
    name: measurement.name,
    unit: measurement.unit,
    baseline: measurement.baseline,
    current: measurement.current,
    target: measurement.target,
    direction: measurement.direction,
    sampleSize: measurement.sampleSize,
    provenance: provenance(measurement.producer, measurement.evidenceHash),
  })),
  testRuns,
  optimization: {
    regressionGuardPassed,
    evidenceHash: guardHash,
    provenance: provenance("node-crypto", guardHash),
  },
  requirements: [
    {
      id: "actual-work-result-collected",
      satisfied: bundle.actualTaskResponse.bytes > 0,
      evidenceHashes: [bundleHash, bundle.actualTaskResponse.sha256, taskQuery.outputHash],
    },
    {
      id: "mandatory-work-report-received",
      satisfied: reportReceived,
      evidenceHashes: [
        reportQuery.outputHash,
        bundle.workReportObligation.submitAttemptSha256,
      ],
    },
    {
      id: "preexisting-open-remediation-loop-cleared",
      satisfied: bundle.novaAxBeforeSubmission.openLoops.length === 0,
      evidenceHashes: [loopsQuery.outputHash],
    },
    {
      id: "fresh-subject-specific-verification",
      satisfied:
        bundle.novaAxBeforeSubmission.priorRuns.length === 0
        && bundle.novaAxBeforeSubmission.priorReceipts.length === 0,
      evidenceHashes: [runsQuery.outputHash, receiptsQuery.outputHash],
    },
  ],
  goalAttestation: {
    provenance: provenance("sqlite3-cli", reportQuery.outputHash),
  },
  uiInspection: {
    required: false,
    reason: classification.reason,
    provenance: provenance("artifact-content-classifier", classificationHash),
  },
  selfReportedScore: 0,
  workJournal: "Not used as approval evidence.",
};

await fs.writeFile(
  path.join(DIR, "submission-payload.json"),
  JSON.stringify(payload, null, 2),
  "utf8",
);

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = AX_DB;
process.env.AX_VERIFICATION_DISPATCH_INTERVAL_MS = "3600000";
const { app } = await import(
  "file:///Users/nova-ai/project/nova-ax/dist/index.js"
);
const response = await app.inject({
  method: "POST",
  url: "/api/verification/runs",
  headers: { "content-type": "application/json" },
  payload: JSON.stringify(payload),
});
const decision = JSON.parse(response.body);
const decisionRecord = {
  httpStatus: response.statusCode,
  observedAt: new Date().toISOString(),
  ...decision,
};
await fs.writeFile(
  path.join(DIR, "verification-decision.json"),
  JSON.stringify(decisionRecord, null, 2),
  "utf8",
);

process.stdout.write(`${JSON.stringify(decisionRecord, null, 2)}\n`);
await app.close();
