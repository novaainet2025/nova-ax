#!/usr/bin/env node
/**
 * Independent attestation pass — org_nco-triad-ultra / company-scope.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const sha256 = value => createHash("sha256").update(value).digest("hex");
const load = name => JSON.parse(readFileSync(join(HERE, name), "utf8"));
const observedAt = new Date().toISOString();

const artifactPath = join(HERE, "company-scope-audit-report.json");
const artifactBytes = readFileSync(artifactPath);
const artifactSha256 = sha256(artifactBytes);
const artifactText = artifactBytes.toString("utf8");
const manifest = load("collector-manifest.json");
const digestMatchesCollector = artifactSha256 === manifest.artifact.sha256;

let jsonParseSucceeded = false;
try {
  JSON.parse(artifactText);
  jsonParseSucceeded = true;
} catch {
  jsonParseSucceeded = false;
}
const uiDocumentSignals = [
  { name: "html-doctype", pattern: /<!doctype\s+html/i },
  { name: "html-root", pattern: /<html(?:\s|>)/i },
  { name: "html-body", pattern: /<body(?:\s|>)/i },
  { name: "interactive-form", pattern: /<(?:form|button|input|select|textarea)(?:\s|>)/i },
].filter(signal => signal.pattern.test(artifactText)).map(signal => signal.name);
if (!jsonParseSucceeded || uiDocumentSignals.length > 0) {
  throw new Error(
    `cannot classify audit artifact as non-UI: jsonParseSucceeded=${jsonParseSucceeded}, `
    + `uiDocumentSignals=${JSON.stringify(uiDocumentSignals)}`,
  );
}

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

const reverifiedWorkProducts = surface.observations.map(o => {
  try {
    const recomputed = sha256(readFileSync(o.path));
    return { path: o.path, teamId: o.teamId, matches: recomputed === o.sha256, recomputed };
  } catch (error) {
    return { path: o.path, teamId: o.teamId, matches: false, recomputed: null, error: String(error) };
  }
});
const workProductHashMismatches = reverifiedWorkProducts.filter(r => !r.matches);

const approvedTeamRunCount = (kpi.context?.approvedTeamRuns || []).filter(
  r => r.status === "approved" && Number(r.passed_institutions) === 6,
).length;

const derived = {
  "triad-company-scope-work-products-observed":
    surface.observations.length === surface.declaredCount
    && surface.observations.every(o => o.present && o.nonEmpty && o.draftMarkers.length === 0)
    && workProductHashMismatches.length === 0,
  "triad-company-scope-kpi-targets-met":
    kpi.metrics.length > 0 && kpi.metrics.every(m => m.targetMet === true && m.delta >= 0),
  "triad-company-scope-executed-test-evidence":
    tests.testRuns.length > 0 && tests.testRuns.every(t => t.exitCode === 0 && t.durationMs > 0),
  "triad-company-scope-regression-free":
    guard.regressionGuardPassed === true && guard.regressedTasks.length === 0 && guard.negativeDeltas.length === 0,
  "triad-company-scope-team-audits-present":
    approvedTeamRunCount >= 2,
};
if (manifest.requirements?.some(r => r.id === "triad-company-scope-no-open-remediation-loop")) {
  derived["triad-company-scope-no-open-remediation-loop"] =
    kpi.context.openRemediationLoopCount === 0;
}

const disagreements = manifest.requirements
  .filter(r => derived[r.id] !== r.satisfied)
  .map(r => ({ id: r.id, collector: r.satisfied, independent: derived[r.id] ?? null }));

const integrity = {
  schemaVersion: 1,
  producer: "triad-company-scope-integrity-attester",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  companyId: "org_nco-triad-ultra",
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

const uiInspection = {
  schemaVersion: 1,
  producer: "triad-company-scope-ui-classifier",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  companyId: "org_nco-triad-ultra",
  teamId: "company-scope",
  artifactPath,
  observedSha256: artifactSha256,
  required: false,
  reason: "The submitted artifact is a parsed JSON audit report with no HTML document or interactive-form markers.",
  checks: {
    jsonParseSucceeded,
    uiDocumentSignals,
    artifactExtension: ".json",
  },
  observedAt,
};
const uiInspectionBody = JSON.stringify(uiInspection, null, 2);
writeFileSync(join(HERE, "ui-inspection-classification.json"), uiInspectionBody);

const goal = {
  schemaVersion: 1,
  producer: "triad-company-scope-goal-verifier",
  evidenceKind: "independent_verifier",
  machineProduced: true,
  companyId: "org_nco-triad-ultra",
  teamId: "company-scope",
  method: "each requirement re-derived from raw evidence bodies, independent of the audit report's own verdict",
  derived,
  approvedTeamRunCount,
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
  approvedTeamRunCount,
  derived,
  disagreements,
  integrityEvidenceHash: sha256(integrityBody),
  uiInspectionEvidenceHash: sha256(uiInspectionBody),
  goalEvidenceHash: sha256(goalBody),
}, null, 2));
