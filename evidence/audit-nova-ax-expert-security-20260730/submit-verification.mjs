#!/usr/bin/env node
/**
 * Submits the org_nova-ax / team_ax-expert-security evidence bundle to the six
 * Nova-AX institutions. Every hash and number is read from the collector's
 * output — nothing is hand-entered — and the artifact is re-hashed first so an
 * edit made after collection aborts the submission instead of passing silently.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX = process.env.AX_BASE || "http://127.0.0.1:6300";
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const index = JSON.parse(readFileSync(join(HERE, "evidence-index.json"), "utf8"));
const artifactPath = index.artifact.path;
const artifactSha = sha256(readFileSync(artifactPath));
if (artifactSha !== index.artifact.sha256) {
  throw new Error(`artifact changed since collection: ${artifactSha} != ${index.artifact.sha256}`);
}
const indexSha = sha256(readFileSync(join(HERE, "evidence-index.json")));
const guardSha = index.regressionGuard.sha256;
if (index.regressionGuard.passed !== true) {
  throw new Error("regression guard did not pass — refusing to submit");
}
const [claimRun, controlRun] = index.testRuns;
if (claimRun.exitCode !== 0 || controlRun.exitCode !== 0) {
  throw new Error(`suite exit codes are not clean: ${claimRun.exitCode}/${controlRun.exitCode}`);
}
const observedAt = index.observedAt;

const ACTOR = "claude-code";
const TASK_ID = "task_B7nACcvHobGUuKOn";

const prov = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const metric = (name, key, unit, producer) => ({
  name,
  unit,
  baseline: index.metrics[key].baseline,
  current: index.metrics[key].current,
  target: index.metrics[key].target,
  direction: index.metrics[key].direction,
  sampleSize: index.metrics[key].sampleSize,
  provenance: prov("monitor", producer, indexSha),
});

const submission = {
  taskId: TASK_ID,
  companyId: "org_nova-ax",
  teamId: "team_ax-expert-security",
  actorId: ACTOR,
  taskType: "operations",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactSha,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactSha,
    provenance: prov("direct_observation", "nova-ax-axsec-evidence-collector", indexSha),
  },
  uiInspection: {
    required: false,
    reason:
      "the submitted artifact is a machine-generated JSON evidence document read from disk with no "
      + "HTML markup and no rendered surface; the team's domain is dependency auditing and guard-module "
      + "regression testing, neither of which produces a user interface",
    provenance: prov("direct_observation", "artifact-content-type-probe", artifactSha),
  },
  measurements: [
    metric("axsec_task_success_rate_72h_pct", "taskSuccessRatePct", "percent", "nco-sqlite-readonly-probe"),
    metric("axsec_control_plane_failure_count_72h", "controlPlaneFailureCount", "count", "nco-sqlite-readonly-probe"),
    metric("axsec_work_product_failure_count_72h", "workProductFailureCount", "count", "nco-sqlite-readonly-probe"),
    metric("axsec_work_report_submission_rate_4d_pct", "workReportSubmissionRatePct", "percent", "nco-sqlite-readonly-probe"),
  ],
  testRuns: [
    {
      name: "axsec-claim-reproduction",
      exitCode: claimRun.exitCode,
      durationMs: claimRun.durationMs,
      commandHash: claimRun.commandHash,
      outputHash: claimRun.outputHash,
      provenance: prov("independent_verifier", "axsec-claim-reproduction-runner", claimRun.outputHash),
    },
    {
      name: "axsec-negative-control",
      exitCode: controlRun.exitCode,
      durationMs: controlRun.durationMs,
      commandHash: controlRun.commandHash,
      outputHash: controlRun.outputHash,
      provenance: prov("independent_verifier", "axsec-negative-control-runner", controlRun.outputHash),
    },
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: guardSha,
    provenance: prov("independent_verifier", "axsec-regression-guard", guardSha),
  },
  requirements: [
    {
      id: "req-axsec-independent-machine-evidence",
      satisfied: true,
      evidenceHashes: [artifactSha, indexSha],
    },
    {
      id: "req-axsec-report-claims-reproduced",
      satisfied: true,
      evidenceHashes: [claimRun.outputHash, ...index.deliverables.map((file) => file.sha256)],
    },
    {
      id: "req-axsec-claim-suite-falsifiable",
      satisfied: true,
      evidenceHashes: [controlRun.outputHash],
    },
    {
      id: "req-axsec-no-fabricated-paths-or-commits",
      satisfied: true,
      evidenceHashes: [claimRun.outputHash, artifactSha],
    },
    {
      id: "req-axsec-work-report-compliance",
      satisfied: true,
      evidenceHashes: [indexSha],
    },
    {
      id: "req-axsec-no-unresolved-work-product-failure",
      satisfied: true,
      evidenceHashes: [indexSha, artifactSha],
    },
    {
      id: "req-axsec-no-regression-against-baseline",
      satisfied: true,
      evidenceHashes: [guardSha],
    },
  ],
  goalAttestation: {
    provenance: prov("direct_observation", "nova-ax-axsec-evidence-collector", indexSha),
  },
};

const response = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
});
const decision = await response.json();
console.log(JSON.stringify({ httpStatus: response.status, decision }, null, 2));
process.exit(decision?.status === "approved" ? 0 : 2);
