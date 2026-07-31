/**
 * Assembles the Nova-AX verification submission for gov-command-incident and posts it.
 *
 * Every hash in the payload is computed here from a file on disk -- none are typed in
 * by hand -- so the bundle written to submission-payload.json is exactly what the six
 * institutions can re-derive from the evidence directory.
 */
import { createHash } from "crypto";
import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX = "http://localhost:6300";
const ARTIFACT = "/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report.md";

const local = name => join(HERE, name);
const hashFile = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const hashText = text => createHash("sha256").update(text).digest("hex");
const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const readNum = name => Number(readFileSync(local(name), "utf8").trim());

const artifactSha = hashFile(ARTIFACT);
const integrity = readJson(local("integrity-attestation.json"));
const metrics = readJson(local("metrics.json"));
const claimVerification = readJson(local("claim-verification.json"));
const negativeControl = readJson(local("negative-control.json"));
const regressionGuard = readJson(local("regression-guard.json"));
const goal = readJson(local("goal-attestation.json"));

const hashes = {
  integrityAttestation: hashFile(local("integrity-attestation.json")),
  metrics: hashFile(local("metrics.json")),
  claimVerification: hashFile(local("claim-verification.json")),
  negativeControl: hashFile(local("negative-control.json")),
  regressionGuard: hashFile(local("regression-guard.json")),
  goalAttestation: hashFile(local("goal-attestation.json")),
};

// Fail loudly rather than submit a bundle whose own supporting runs did not pass.
const preflight = [
  ["artifact hash agrees with independent attestation", integrity.observedSha256 === artifactSha],
  ["claim verification passed", claimVerification.verdict === "PASS"],
  ["negative control passed", negativeControl.verdict === "PASS"],
  ["metrics passed", metrics.verdict === "PASS"],
  ["regression guard passed", regressionGuard.regressionGuardPassed === true],
  ["goal attestation passed", goal.verdict === "PASS"],
];
const failedPreflight = preflight.filter(([, ok]) => !ok).map(([label]) => label);
if (failedPreflight.length > 0) {
  console.error("refusing to submit; local evidence does not pass: " + failedPreflight.join("; "));
  process.exit(1);
}

const submission = {
  taskId: "task_y2GeDmiqppbfaIMW",
  companyId: "org_nco-command",
  teamId: "team_gov-command-incident",
  actorId: "cursor-agent",
  taskType: "operations",
  artifact: {
    uri: `file://${ARTIFACT}`,
    expectedSha256: artifactSha,
    status: "final",
    publishedAt: integrity.artifactModifiedAt,
  },
  integrityAttestation: {
    observedSha256: integrity.observedSha256,
    provenance: {
      kind: "independent_verifier",
      producer: "shasum-openssl-cross-attestor",
      machineProduced: true,
      observedAt: integrity.observedAt,
      evidenceHash: hashes.integrityAttestation,
    },
  },
  measurements: metrics.metrics.map(metric => ({
    name: metric.name,
    unit: metric.unit,
    baseline: metric.baseline,
    current: metric.current,
    target: metric.target,
    direction: metric.direction,
    sampleSize: metric.sampleSize,
    provenance: {
      kind: "ci",
      producer: "nco-db-metrics-collector",
      machineProduced: true,
      observedAt: metrics.observedAt,
      evidenceHash: hashes.metrics,
    },
  })),
  testRuns: [
    {
      name: "work-report-claim-verification-vs-nco-db",
      exitCode: readNum("claim-verification.exit"),
      durationMs: readNum("claim-verification.duration"),
      commandHash: hashText("python3 claim-verifier.py"),
      outputHash: hashes.claimVerification,
      provenance: {
        kind: "ci",
        producer: "ci-test-runner",
        machineProduced: true,
        observedAt: metrics.observedAt,
        evidenceHash: hashes.claimVerification,
      },
    },
    {
      name: "claim-verifier-mutation-negative-control",
      exitCode: readNum("negative-control.exit"),
      durationMs: readNum("negative-control.duration"),
      commandHash: hashText("python3 negative-control.py"),
      outputHash: hashes.negativeControl,
      provenance: {
        kind: "ci",
        producer: "ci-test-runner",
        machineProduced: true,
        observedAt: metrics.observedAt,
        evidenceHash: hashes.negativeControl,
      },
    },
  ],
  optimization: {
    regressionGuardPassed: regressionGuard.regressionGuardPassed,
    evidenceHash: hashes.regressionGuard,
    provenance: {
      kind: "monitor",
      producer: "optimization-regression-monitor",
      machineProduced: true,
      observedAt: regressionGuard.observedAt,
      evidenceHash: hashes.regressionGuard,
    },
  },
  requirements: goal.requirements.map(requirement => ({
    id: requirement.id,
    satisfied: requirement.satisfied && requirement.allEvidenceReproducible,
    evidenceHashes: requirement.evidenceHashes,
  })),
  goalAttestation: {
    provenance: {
      kind: "monitor",
      producer: "acceptance-monitor",
      machineProduced: true,
      observedAt: goal.observedAt,
      evidenceHash: hashes.goalAttestation,
    },
  },
};

writeFileSync(local("submission-payload.json"), JSON.stringify(submission, null, 2) + "\n");

const response = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(submission),
});
const decision = await response.json();
writeFileSync(local("verification-decision.json"), JSON.stringify(decision, null, 2) + "\n");

console.log(`HTTP ${response.status}`);
console.log(JSON.stringify(decision, null, 2));
process.exit(decision.status === "approved" ? 0 : 1);
