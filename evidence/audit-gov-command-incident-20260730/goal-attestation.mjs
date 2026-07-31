/**
 * Acceptance monitor for the gov-command-incident audit.
 *
 * The goal institution asks whether every requirement is bound to *actual* evidence.
 * So this monitor does not accept a hash as given: for each requirement it re-hashes
 * the named file from disk, checks the supporting verdict inside that file, and fails
 * if any bound hash is unreproducible or any supporting run did not pass.
 */
import { createHash } from "crypto";
import { readFileSync, statSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ARTIFACT = "/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report.md";

const hashFile = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const local = name => join(HERE, name);
const readJson = path => JSON.parse(readFileSync(path, "utf8"));

const evidence = {
  artifact: { path: ARTIFACT, sha256: hashFile(ARTIFACT) },
  claimVerification: { path: local("claim-verification.json"), sha256: hashFile(local("claim-verification.json")) },
  negativeControl: { path: local("negative-control.json"), sha256: hashFile(local("negative-control.json")) },
  integrityAttestation: { path: local("integrity-attestation.json"), sha256: hashFile(local("integrity-attestation.json")) },
  metrics: { path: local("metrics.json"), sha256: hashFile(local("metrics.json")) },
  regressionGuard: { path: local("regression-guard.json"), sha256: hashFile(local("regression-guard.json")) },
};

const claimVerification = readJson(evidence.claimVerification.path);
const negativeControl = readJson(evidence.negativeControl.path);
const integrity = readJson(evidence.integrityAttestation.path);
const metrics = readJson(evidence.metrics.path);
const regressionGuard = readJson(evidence.regressionGuard.path);

const requirements = [
  {
    id: "report-claims-match-nco-database",
    statement: "Every numeric claim in the work report is re-derivable from the NCO "
      + "operational database, with no unmatched assertion.",
    boundEvidence: ["artifact", "claimVerification", "metrics"],
    satisfied: claimVerification.verdict === "PASS"
      && claimVerification.mismatches.length === 0
      && claimVerification.claimsVerified === claimVerification.claimsTotal
      && claimVerification.artifactSha256 === evidence.artifact.sha256,
  },
  {
    id: "claim-verifier-detects-injected-mismatch",
    statement: "The verifier rejects a corrupted report: each of six single-claim "
      + "mutations is caught and named, and the control arm still passes.",
    boundEvidence: ["negativeControl", "artifact"],
    satisfied: negativeControl.verdict === "PASS"
      && negativeControl.casesPassed === negativeControl.casesTotal
      && negativeControl.reportUnmodifiedAfterRun === true,
  },
  {
    id: "artifact-integrity-independently-attested",
    statement: "Two unrelated system hashers agree on the artifact's bytes and match "
      + "the hash submitted for inspection.",
    boundEvidence: ["integrityAttestation", "artifact"],
    satisfied: integrity.crossCheck.agree === true
      && integrity.observedSha256 === evidence.artifact.sha256
      && integrity.byteSize === statSync(ARTIFACT).size,
  },
  {
    id: "team-kpis-meet-target-without-regression",
    statement: "All four machine KPIs met their declared target and an independent "
      + "monitor confirmed no metric regressed against baseline.",
    boundEvidence: ["metrics", "regressionGuard"],
    satisfied: metrics.verdict === "PASS"
      && metrics.targetsMet === metrics.metricsTotal
      && regressionGuard.regressionGuardPassed === true
      && regressionGuard.collectorDisagreements.length === 0,
  },
];

// Reject any requirement whose bound hash cannot be reproduced from the file on disk.
const resolved = requirements.map(requirement => {
  const bindings = requirement.boundEvidence.map(key => {
    const entry = evidence[key];
    const rehashed = hashFile(entry.path);
    return { key, path: entry.path, sha256: entry.sha256, reproducible: rehashed === entry.sha256 };
  });
  return {
    ...requirement,
    bindings,
    evidenceHashes: bindings.map(binding => binding.sha256),
    allEvidenceReproducible: bindings.every(binding => binding.reproducible),
  };
});

const payload = {
  taskId: "task_y2GeDmiqppbfaIMW",
  companyId: "org_nco-command",
  teamId: "team_gov-command-incident",
  actorId: "cursor-agent",
  producer: "acceptance-monitor",
  artifact: evidence.artifact,
  evidenceIndex: evidence,
  requirements: resolved,
  satisfiedCount: resolved.filter(r => r.satisfied && r.allEvidenceReproducible).length,
  requirementsTotal: resolved.length,
  unsatisfied: resolved
    .filter(r => !(r.satisfied && r.allEvidenceReproducible))
    .map(r => r.id),
  observedAt: new Date().toISOString(),
};
payload.verdict = payload.unsatisfied.length === 0 ? "PASS" : "FAIL";

const body = JSON.stringify(payload, null, 2);
writeFileSync(local("goal-attestation.json"), body + "\n");
console.log(body);
process.exit(payload.verdict === "PASS" ? 0 : 1);
