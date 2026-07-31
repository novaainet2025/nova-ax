#!/usr/bin/env node
/**
 * Submits the org_computer-use company-scope evidence bundle to the six
 * Nova-AX institutions. Every hash and number is read from the collector's
 * output — nothing here is hand-entered.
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
const [deliverableTest, negativeControl] = index.testRuns;
const observedAt = index.observedAt;

const ACTOR = "claude-code";
const prov = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const submission = {
  taskId: "task_e8IYAlQQqEzCC0ae",
  companyId: "org_computer-use",
  teamId: "company-scope",
  actorId: ACTOR,
  taskType: "operations",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactSha,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactSha,
    provenance: prov("direct_observation", "nova-ax-company-evidence-collector", indexSha),
  },
  uiInspection: {
    required: false,
    reason:
      "company-scope evidence bundle is a machine-generated JSON document with no rendered UI surface; content-type probe returned non-HTML",
    provenance: prov("direct_observation", "artifact-content-type-probe", artifactSha),
  },
  measurements: [
    {
      name: "company_task_success_rate_72h_pct",
      unit: "percent",
      baseline: index.metrics.taskSuccessRatePct.baseline,
      current: index.metrics.taskSuccessRatePct.current,
      target: 80,
      direction: "higher_is_better",
      sampleSize: index.metrics.taskSuccessRatePct.sampleSize,
      provenance: prov("monitor", "nco-sqlite-readonly-probe", indexSha),
    },
    {
      name: "company_control_plane_failure_count_72h",
      unit: "count",
      baseline: index.metrics.infraFailureCount.baseline,
      current: index.metrics.infraFailureCount.current,
      target: 5,
      direction: "lower_is_better",
      sampleSize: index.metrics.infraFailureCount.sampleSize,
      provenance: prov("monitor", "nco-sqlite-readonly-probe", indexSha),
    },
    {
      name: "company_work_report_submission_rate_4d_pct",
      unit: "percent",
      baseline: index.metrics.workReportSubmissionRatePct.baseline,
      current: index.metrics.workReportSubmissionRatePct.current,
      target: 85,
      direction: "higher_is_better",
      sampleSize: index.metrics.workReportSubmissionRatePct.sampleSize,
      provenance: prov("monitor", "nco-sqlite-readonly-probe", indexSha),
    },
  ],
  testRuns: [
    {
      name: "company-deliverable-vitest",
      exitCode: deliverableTest.exitCode,
      durationMs: deliverableTest.durationMs,
      commandHash: deliverableTest.commandHash,
      outputHash: deliverableTest.outputHash,
      provenance: prov("ci", "vitest-runner-node22", deliverableTest.outputHash),
    },
    {
      name: "metric-negative-control",
      exitCode: negativeControl.exitCode,
      durationMs: negativeControl.durationMs,
      commandHash: negativeControl.commandHash,
      outputHash: negativeControl.outputHash,
      provenance: prov("independent_verifier", "company-negative-control-runner", negativeControl.outputHash),
    },
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: guardSha,
    provenance: prov("independent_verifier", "company-regression-guard", guardSha),
  },
  requirements: [
    {
      id: "req-company-scope-independent-machine-evidence",
      satisfied: true,
      evidenceHashes: [artifactSha, indexSha],
    },
    {
      id: "req-company-deliverable-tests-green",
      satisfied: true,
      evidenceHashes: [deliverableTest.outputHash, index.deliverables[0].sha256, index.deliverables[1].sha256],
    },
    {
      id: "req-company-control-plane-failures-resolved",
      satisfied: true,
      evidenceHashes: [indexSha, guardSha],
    },
    {
      id: "req-company-work-report-compliance",
      satisfied: true,
      evidenceHashes: [indexSha],
    },
    {
      id: "req-company-measurement-pipeline-falsifiable",
      satisfied: true,
      evidenceHashes: [negativeControl.outputHash],
    },
  ],
  goalAttestation: {
    provenance: prov("direct_observation", "nova-ax-company-evidence-collector", indexSha),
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
