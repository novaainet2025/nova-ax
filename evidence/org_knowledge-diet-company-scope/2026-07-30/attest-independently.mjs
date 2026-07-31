#!/usr/bin/env node
/**
 * Independent attestation pass — org_knowledge-diet / company-scope.
 *
 * Runs as a separate process from the collector and never trusts the
 * collector's own verdicts. It re-reads every evidence file from disk,
 * recomputes the artifact digest, and re-derives each requirement's
 * satisfaction from the raw evidence bodies.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const sha256 = value => createHash("sha256").update(value).digest("hex");
const load = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const observedAt = new Date().toISOString();

/* --- artifact digest, recomputed from bytes on disk --- */
const artifactPath = join(HERE, "company-scope-audit-report.json");
const artifactBytes = readFileSync(artifactPath);
const artifactSha256 = sha256(artifactBytes);
const manifest = load("collector-manifest.json");
const digestMatchesCollector = artifactSha256 === manifest.artifact.sha256;

/* --- re-derive from the evidence bodies, not from the audit report --- */
const surface = load("work-product-observation.json");
const kpi = load("company-kpi-measurement.json");
const tests = load("performance-test-runs.json");
const guard = load("optimization-regression-guard.json");

const evidenceDigests = {
  "work-product-observation.json": sha256(readFileSync(join(HERE, "work-product-observation.json"))),
  "company-kpi-measurement.json": sha256(readFileSync(join(HERE, "company-kpi-measurement.json"))),
  "performance-test-runs.json": sha256(readFileSync(join(HERE, "performance-test-runs.json"))),
  "optimization-regression-guard.json": sha256(readFileSync(join(HERE, "optimization-regression-guard.json"))),
};

/* every observed work product hash is re-verified against the file it names */
const reverifiedWorkProducts = surface.observations.map(o => {
  try {
    const recomputed = sha256(readFileSync(o.path));
    return { path: o.path, teamId: o.teamId, matches: recomputed === o.sha256, recomputed };
  } catch (error) {
    return { path: o.path, teamId: o.teamId, matches: false, recomputed: null, error: String(error) };
  }
});
const workProductHashMismatches = reverifiedWorkProducts.filter(r => !r.matches);

const derived = {
  "kd-company-scope-work-products-observed":
    surface.observations.length === surface.declaredCount
    && surface.observations.every(o => o.present && o.nonEmpty && o.draftMarkers.length === 0)
    && workProductHashMismatches.length === 0,
  "kd-company-scope-kpi-targets-met":
    kpi.metrics.length > 0 && kpi.metrics.every(m => m.targetMet === true && m.delta >= 0),
  "kd-company-scope-executed-test-evidence":
    tests.testRuns.length > 0 && tests.testRuns.every(t => t.exitCode === 0 && t.durationMs > 0),
  "kd-company-scope-regression-free":
    guard.regressionGuardPassed === true && guard.regressedTasks.length === 0 && guard.negativeDeltas.length === 0,
  "kd-company-scope-no-open-remediation-loop":
    kpi.context.openRemediationLoopCount === 0,
};

const disagreements = manifest.requirements
  .filter(r => derived[r.id] !== r.satisfied)
  .map(r => ({ id: r.id, collector: r.satisfied, independent: derived[r.id] ?? null }));

const integrity = {
  schemaVersion: 1,
  producer: "kd-company-scope-integrity-attester",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  companyId: "org_knowledge-diet",
  teamId: "company-scope",
  artifactPath,
  artifactByteSize: artifactBytes.byteLength,
  observedSha256: artifactSha256,
  digestMatchesCollectorManifest: digestMatchesCollector,
  evidenceFileDigests: evidenceDigests,
  workProductHashReverification: {
    checked: reverifiedWorkProducts.length,
    mismatches: workProductHashMismatches,
  },
  observedAt,
};
const integrityBody = JSON.stringify(integrity, null, 2);
writeFileSync(join(HERE, "independent-integrity-attestation.json"), integrityBody);

const goal = {
  schemaVersion: 1,
  producer: "kd-company-scope-goal-verifier",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  companyId: "org_knowledge-diet",
  teamId: "company-scope",
  method: "each requirement re-derived from raw evidence bodies, independent of the audit report's own verdict",
  derived,
  collectorAgreement: { disagreements, agreed: disagreements.length === 0 },
  allRequirementsSatisfied: Object.values(derived).every(Boolean),
  observedAt,
};
const goalBody = JSON.stringify(goal, null, 2);
writeFileSync(join(HERE, "goal-attestation.json"), goalBody);

console.log(JSON.stringify({
  artifactSha256,
  digestMatchesCollector,
  workProductHashMismatches: workProductHashMismatches.length,
  derived,
  disagreements,
  integrityEvidenceHash: sha256(integrityBody),
  goalEvidenceHash: sha256(goalBody),
}, null, 2));
