/**
 * Acceptance attestation: turns this cycle's evidence into pass/fail requirements.
 *
 * Each requirement is satisfied only when the machine evidence behind it says so, and
 * every evidence hash it cites is re-read from disk and re-hashed here, twice, so a
 * requirement cannot cite a hash that no file on disk actually produces.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ARTIFACT = "/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report-pm.md";

const local = name => join(HERE, name);
const readJson = path => JSON.parse(readFileSync(path, "utf8"));
const hashFile = path => createHash("sha256").update(readFileSync(path)).digest("hex");

const files = {
  artifact: ARTIFACT,
  artifactProvenance: local("artifact-provenance.json"),
  claimVerification: local("claim-verification.json"),
  negativeControl: local("negative-control.json"),
  driftAttestation: local("drift-attestation.json"),
  integrityAttestation: local("integrity-attestation.json"),
  metrics: local("metrics.json"),
  regressionGuard: local("regression-guard.json"),
};
const hashes = Object.fromEntries(Object.entries(files).map(([key, path]) => [key, hashFile(path)]));

const claims = readJson(files.claimVerification);
const control = readJson(files.negativeControl);
const drift = readJson(files.driftAttestation);
const integrity = readJson(files.integrityAttestation);
const provenance = readJson(files.artifactProvenance);
const metrics = readJson(files.metrics);
const guard = readJson(files.regressionGuard);

const requirements = [
  {
    id: "pm-report-numeric-claims-match-nco-db",
    satisfied: claims.verdict === "PASS"
      && claims.mismatches.length === 0
      && claims.claimsVerified === claims.claimsTotal
      && claims.claimsTotal >= 40,
    detail: `${claims.claimsVerified}/${claims.claimsTotal} assertions re-derived from the NCO database and the previous cycle's report file`,
    evidenceHashes: [hashes.claimVerification, hashes.artifact],
  },
  {
    id: "verifier-rejects-corrupted-claims",
    satisfied: control.verdict === "PASS"
      && control.casesBehavingCorrectly === control.totalCases
      && control.mutationCases >= 10,
    detail: `${control.casesBehavingCorrectly}/${control.totalCases} control cases behaved correctly (${control.mutationCases} mutations plus an unmutated control)`,
    evidenceHashes: [hashes.negativeControl, hashes.claimVerification],
  },
  {
    id: "artifact-bytes-attested-independently",
    satisfied: integrity.verdict === "PASS"
      && integrity.allAgree === true
      && integrity.observedSha256 === claims.artifactSha256
      && integrity.observedSha256 === provenance.dbRowSha256
      && provenance.byteIdentical === true,
    detail: "shasum, openssl, python-hashlib and the NCO work_reports row all produce the same digest for the audited bytes",
    evidenceHashes: [hashes.integrityAttestation, hashes.artifactProvenance, hashes.artifact],
  },
  {
    id: "snapshot-drift-explained-by-db-timestamps",
    satisfied: drift.verdict === "PASS"
      && drift.disagreements.length === 0
      && drift.driftRows.current.every(row => row.settled_at > drift.anchors.current)
      && drift.driftRows.baseline.every(row => row.settled_at > drift.anchors.baseline)
      && claims.snapshotDriftCases.length === drift.driftRowCount,
    detail: `${drift.driftRowCount} row(s) reached a terminal state after the snapshot; three implementations agree on all ${drift.crossImplementationChecks} rollup fields`,
    evidenceHashes: [hashes.driftAttestation, hashes.claimVerification],
  },
  {
    id: "audit-kpis-met-without-regression",
    satisfied: metrics.verdict === "PASS"
      && metrics.metrics.every(metric => metric.targetMet && !metric.regression)
      && guard.regressionGuardPassed === true
      && guard.collectorDisagreements.length === 0,
    detail: `${metrics.metrics.length} KPIs met their targets; an independent guard reproduced every baseline, current value and delta`,
    evidenceHashes: [hashes.metrics, hashes.regressionGuard],
  },
  {
    id: "carried-forward-risks-disclosed",
    satisfied: Array.isArray(guard.carriedForwardRisks)
      && guard.carriedForwardRisks.length >= 4
      && guard.carriedForwardRisks.every(risk => risk.claimedResolved === false && risk.measured),
    detail: `${(guard.carriedForwardRisks || []).length} unresolved risks measured and recorded as unresolved`,
    evidenceHashes: [hashes.regressionGuard],
  },
];

// Every cited hash must be reproducible from a file on disk, right now.
const knownHashes = new Map(Object.entries(files).map(([key, path]) => [hashes[key], path]));
const unreproducible = [];
for (const requirement of requirements) {
  for (const hash of requirement.evidenceHashes) {
    const path = knownHashes.get(hash);
    if (!path) {
      unreproducible.push(`${requirement.id}: ${hash} matches no evidence file`);
      continue;
    }
    if (hashFile(path) !== hash) unreproducible.push(`${requirement.id}: ${path} no longer hashes to ${hash}`);
  }
  requirement.allEvidenceReproducible = requirement.evidenceHashes.every(hash => {
    const path = knownHashes.get(hash);
    return Boolean(path) && hashFile(path) === hash;
  });
}

const unsatisfied = requirements.filter(requirement => !requirement.satisfied).map(requirement => requirement.id);
const passed = unsatisfied.length === 0 && unreproducible.length === 0;

const payload = {
  producer: "acceptance-monitor",
  observedAt: new Date().toISOString(),
  team: "team_gov-command-incident",
  companyId: "org_nco-command",
  artifactPath: ARTIFACT,
  evidenceFiles: files,
  evidenceHashes: hashes,
  requirements,
  unsatisfied,
  unreproducibleEvidence: unreproducible,
  verdict: passed ? "PASS" : "FAIL",
};

const serialised = JSON.stringify(payload, null, 2) + "\n";
writeFileSync(local("goal-attestation.json"), serialised);
console.log(serialised);
process.exit(passed ? 0 : 1);
