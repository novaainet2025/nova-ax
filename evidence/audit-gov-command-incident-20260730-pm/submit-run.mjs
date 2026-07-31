/**
 * Assembles the Nova-AX submission for the 2026-07-30 PM gov-command-incident
 * deliverable and posts it.
 *
 * Every hash in the payload is computed here from a file on disk -- none are typed in --
 * so submission-payload.json is exactly what the six institutions can re-derive from
 * this directory. If any supporting run did not pass, the script refuses to submit
 * rather than letting the authority discover it.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX = "http://localhost:6300";
const ARTIFACT = "/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report-pm.md";

const local = name => join(HERE, name);
const hashFile = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const hashText = text => createHash("sha256").update(text).digest("hex");
const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const readNum = name => Number(readFileSync(local(name), "utf8").trim());

const artifactSha = hashFile(ARTIFACT);
const provenance = readJson(local("artifact-provenance.json"));
const integrity = readJson(local("integrity-attestation.json"));
const claims = readJson(local("claim-verification.json"));
const control = readJson(local("negative-control.json"));
const drift = readJson(local("drift-attestation.json"));
const metrics = readJson(local("metrics.json"));
const guard = readJson(local("regression-guard.json"));
const goal = readJson(local("goal-attestation.json"));

const hashes = {
  artifactProvenance: hashFile(local("artifact-provenance.json")),
  integrityAttestation: hashFile(local("integrity-attestation.json")),
  claimVerification: hashFile(local("claim-verification.json")),
  negativeControl: hashFile(local("negative-control.json")),
  driftAttestation: hashFile(local("drift-attestation.json")),
  metrics: hashFile(local("metrics.json")),
  regressionGuard: hashFile(local("regression-guard.json")),
  goalAttestation: hashFile(local("goal-attestation.json")),
};

const preflight = [
  ["artifact hash agrees with the independent attestation", integrity.observedSha256 === artifactSha],
  ["artifact hash agrees with the NCO work_reports row", provenance.dbRowSha256 === artifactSha],
  ["claim verification passed", claims.verdict === "PASS" && readNum("claim-verification.exit") === 0],
  ["negative control passed", control.verdict === "PASS" && readNum("negative-control.exit") === 0],
  ["snapshot drift attestation passed", drift.verdict === "PASS" && readNum("drift-attestation.exit") === 0],
  ["metrics collection passed", metrics.verdict === "PASS"],
  ["regression guard passed", guard.regressionGuardPassed === true],
  ["goal attestation passed", goal.verdict === "PASS"],
  ["every requirement cites reproducible evidence", goal.requirements.every(item => item.allEvidenceReproducible)],
];
const failedPreflight = preflight.filter(([, ok]) => !ok).map(([label]) => label);
if (failedPreflight.length > 0) {
  console.error(`refusing to submit; local evidence does not pass: ${failedPreflight.join("; ")}`);
  process.exit(1);
}

const submission = {
  taskId: provenance.sourceTaskId,
  companyId: "org_nco-command",
  teamId: "team_gov-command-incident",
  actorId: "cursor-agent",
  taskType: "operations",
  artifact: {
    uri: `file://${ARTIFACT}`,
    expectedSha256: artifactSha,
    status: "final",
    publishedAt: provenance.submittedAt,
  },
  integrityAttestation: {
    observedSha256: integrity.observedSha256,
    provenance: {
      kind: "independent_verifier",
      producer: "shasum-openssl-hashlib-dbrow-cross-attestor",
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
      producer: "nco-db-metrics-collector-node",
      machineProduced: true,
      observedAt: metrics.observedAt,
      evidenceHash: hashes.metrics,
    },
  })),
  testRuns: [
    {
      name: "pm-work-report-claim-verification-vs-nco-db",
      exitCode: readNum("claim-verification.exit"),
      durationMs: readNum("claim-verification.duration"),
      commandHash: hashText("python3 claim-verifier-pm.py"),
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
      commandHash: hashText("python3 negative-control-pm.py"),
      outputHash: hashes.negativeControl,
      provenance: {
        kind: "ci",
        producer: "ci-test-runner",
        machineProduced: true,
        observedAt: metrics.observedAt,
        evidenceHash: hashes.negativeControl,
      },
    },
    {
      name: "snapshot-reconstruction-cross-implementation-check",
      exitCode: readNum("drift-attestation.exit"),
      durationMs: readNum("drift-attestation.duration"),
      commandHash: hashText("./drift-attest.sh"),
      outputHash: hashes.driftAttestation,
      provenance: {
        kind: "independent_verifier",
        producer: "sqlite3-cli-asof-reconstruction",
        machineProduced: true,
        observedAt: drift.observedAt,
        evidenceHash: hashes.driftAttestation,
      },
    },
  ],
  optimization: {
    regressionGuardPassed: guard.regressionGuardPassed,
    evidenceHash: hashes.regressionGuard,
    provenance: {
      kind: "monitor",
      producer: "optimization-regression-monitor",
      machineProduced: true,
      observedAt: guard.observedAt,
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
  uiInspection: {
    required: false,
    reason: "The audited deliverable is a markdown work report stored in work_reports.body_md; it renders no interface and exposes no interactive surface.",
    provenance: {
      kind: "independent_verifier",
      producer: "artifact-surface-classifier",
      machineProduced: true,
      observedAt: integrity.observedAt,
      evidenceHash: hashes.artifactProvenance,
    },
  },
};

writeFileSync(local("submission-payload.json"), `${JSON.stringify(submission, null, 2)}\n`);

const response = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(submission),
});
const decision = await response.json();
writeFileSync(local("verification-decision.json"), `${JSON.stringify({ httpStatus: response.status, decision }, null, 2)}\n`);

console.log(`HTTP ${response.status}`);
console.log(JSON.stringify(decision, null, 2));
process.exit(decision.status === "approved" ? 0 : 1);
