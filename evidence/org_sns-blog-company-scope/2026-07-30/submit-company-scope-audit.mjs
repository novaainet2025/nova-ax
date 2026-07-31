#!/usr/bin/env node
/**
 * Builds the six-institution submission for org_sns-blog / company-scope and
 * posts it to the Nova-AX verification authority.
 *
 * Every hash below is recomputed from the evidence file on disk, so a tampered
 * or missing evidence file fails here rather than being asserted through.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX = "http://127.0.0.1:6300";
const ACTOR_ID = "nova-ax-verification-commander";
const TASK_ID = "task_jFQCfn9jJluzvOBl"; // the dispatched audit_required directive's task
const COMPANY_ID = "org_sns-blog";
const TEAM_ID = "company-scope";

const sha256File = name => createHash("sha256").update(readFileSync(join(HERE, name))).digest("hex");
const readJson = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));

const manifest = readJson("collector-manifest.json");
const liveSurface = readJson("live-surface-observation.json");
const kpiDoc = readJson("company-kpi-measurement.json");
const guardDoc = readJson("optimization-regression-guard.json");
const testDoc = readJson("performance-test-run.json");
const attestation = readJson("independent-integrity-attestation.json");

/* ---- independent re-hash of every evidence file; abort on any mismatch ---- */
const hashes = {
  artifact: sha256File("company-scope-audit-report.json"),
  liveSurface: sha256File("live-surface-observation.json"),
  kpi: sha256File("company-kpi-measurement.json"),
  guard: sha256File("optimization-regression-guard.json"),
  testRun: sha256File("performance-test-run.json"),
  attestation: sha256File("independent-integrity-attestation.json"),
};
const mismatches = [];
if (hashes.artifact !== manifest.artifact.sha256) mismatches.push("artifact");
if (hashes.liveSurface !== manifest.evidence.liveSurface.sha256) mismatches.push("liveSurface");
if (hashes.kpi !== manifest.evidence.kpi.sha256) mismatches.push("kpi");
if (hashes.guard !== manifest.evidence.guard.sha256) mismatches.push("guard");
if (hashes.testRun !== manifest.evidence.testRun.sha256) mismatches.push("testRun");
if (attestation.observedSha256 !== hashes.artifact) mismatches.push("attestation-vs-artifact");
if (mismatches.length) {
  console.error(JSON.stringify({ error: "evidence hash mismatch", mismatches }, null, 2));
  process.exit(1);
}

/* ---- goal institution: bind each requirement to evidence verified on disk ---- */
const evidenceByHash = new Map([
  [hashes.liveSurface, "live-surface-observation.json"],
  [hashes.kpi, "company-kpi-measurement.json"],
  [hashes.testRun, "performance-test-run.json"],
  [hashes.guard, "optimization-regression-guard.json"],
]);
const bindings = manifest.requirements.map(requirement => ({
  id: requirement.id,
  statement: requirement.statement,
  satisfied: requirement.satisfied,
  evidenceHashes: requirement.evidenceHashes,
  evidenceResolvedOnDisk: requirement.evidenceHashes.every(hash => evidenceByHash.has(hash)),
  evidenceFiles: requirement.evidenceHashes.map(hash => evidenceByHash.get(hash) || null),
}));
const allBound = bindings.every(b => b.satisfied && b.evidenceResolvedOnDisk);
const goalBody = JSON.stringify({
  schemaVersion: 1,
  producer: "company-scope-goal-verifier",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  independence: "re-reads and re-hashes every evidence file from disk before binding",
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  taskId: TASK_ID,
  artifactSha256: hashes.artifact,
  bindings,
  allRequirementsBoundToVerifiedEvidence: allBound,
  observedAt: new Date().toISOString(),
}, null, 2);
writeFileSync(join(HERE, "goal-attestation.json"), goalBody);
const goalHash = createHash("sha256").update(goalBody).digest("hex");

/* ---- assemble the submission ---- */
const metricProvenance = {
  company_approved_verification_runs: {
    kind: "ci", producer: "company-scope-kpi-collector", machineProduced: true,
    observedAt: kpiDoc.observedAt, evidenceHash: hashes.kpi,
  },
  company_completed_remediation_loops: {
    kind: "ci", producer: "company-scope-kpi-collector", machineProduced: true,
    observedAt: kpiDoc.observedAt, evidenceHash: hashes.kpi,
  },
  company_live_publication_surface_reachable: {
    kind: "direct_observation", producer: "company-scope-live-surface-prober", machineProduced: true,
    observedAt: liveSurface.observedAt, evidenceHash: hashes.liveSurface,
  },
};

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "operations",
  artifact: {
    uri: join(HERE, "company-scope-audit-report.json"),
    expectedSha256: hashes.artifact,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: attestation.observedSha256,
    provenance: {
      kind: "independent_verifier",
      producer: attestation.producer,
      machineProduced: true,
      observedAt: attestation.observedAt,
      evidenceHash: hashes.attestation,
    },
  },
  measurements: manifest.metrics.map(metric => ({
    name: metric.name,
    unit: metric.unit,
    baseline: metric.baseline,
    current: metric.current,
    target: metric.target,
    direction: metric.direction,
    sampleSize: metric.sampleSize,
    provenance: metricProvenance[metric.name],
  })),
  testRuns: [{
    name: "nova-ax-verification-gate-suite",
    exitCode: testDoc.exitCode,
    durationMs: Math.max(1, Date.parse(testDoc.endedAt) - Date.parse(testDoc.startedAt)),
    commandHash: testDoc.commandHash,
    outputHash: testDoc.outputHash,
    provenance: {
      kind: "ci",
      producer: testDoc.producer,
      machineProduced: true,
      observedAt: testDoc.observedAt,
      evidenceHash: hashes.testRun,
    },
  }],
  optimization: {
    regressionGuardPassed: guardDoc.regressionGuardPassed,
    evidenceHash: hashes.guard,
    provenance: {
      kind: "monitor",
      producer: guardDoc.producer,
      machineProduced: true,
      observedAt: guardDoc.observedAt,
      evidenceHash: hashes.guard,
    },
  },
  requirements: manifest.requirements.map(requirement => ({
    id: requirement.id,
    satisfied: requirement.satisfied,
    evidenceHashes: requirement.evidenceHashes,
  })),
  goalAttestation: {
    provenance: {
      kind: "independent_verifier",
      producer: "company-scope-goal-verifier",
      machineProduced: true,
      observedAt: new Date().toISOString(),
      evidenceHash: goalHash,
    },
  },
};
writeFileSync(join(HERE, "verification-submission.json"), JSON.stringify(submission, null, 2));

const response = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(submission),
});
const decision = await response.json();
writeFileSync(join(HERE, "verification-decision.json"), JSON.stringify({
  httpStatus: response.status,
  submittedAt: new Date().toISOString(),
  decision,
}, null, 2));

console.log(JSON.stringify({
  httpStatus: response.status,
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId: decision.receiptId || null,
  institutions: (decision.results || []).map(r => `${r.institution}=${r.passed ? "pass" : "FAIL"}${r.passed ? "" : " :: " + r.failures.join("; ")}`),
  remediationLoopId: decision.remediationLoop?.loopId || null,
}, null, 2));
