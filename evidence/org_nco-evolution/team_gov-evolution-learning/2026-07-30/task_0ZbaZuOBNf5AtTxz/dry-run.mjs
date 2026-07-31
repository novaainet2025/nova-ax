// Replays the exact bundle through a throwaway in-memory authority before any live
// submit. A rejected live run would open a remediation loop and gate receipt
// consumption for the whole scope, so nothing reaches the live ledger until this
// returns 6/6.
//
// Two counterfactuals also run. Both must FAIL, which is what proves the honest pass
// is driven by the measurements rather than by a flipped requirement flag.
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";

const HERE = new URL(".", import.meta.url).pathname;
const submission = JSON.parse(readFileSync(resolve(HERE, "submission.json"), "utf8"));

function authority() {
  return new SupremeVerificationAuthority(new Database(":memory:"), {
    secret: "dry-run-only-secret",
    allowedRoots: ["/Users/nova-ai/project/nova-ax"],
    autoStartRemediation: false,
    requireActiveScope: false,
  });
}

function summarize(decision) {
  return {
    status: decision.status,
    passed: decision.passedInstitutions,
    failures: decision.results.filter(r => !r.passed).map(r => ({ institution: r.institution, failures: r.failures })),
  };
}

const honest = summarize(await authority().submit(submission));

// Counterfactual A — every measurement pushed back to its baseline while every
// requirement flag is forced true. The measurement institution must still refuse.
const forcedSatisfied = JSON.parse(JSON.stringify(submission));
for (const metric of forcedSatisfied.measurements) metric.current = metric.baseline;
for (const requirement of forcedSatisfied.requirements) requirement.satisfied = true;
const counterfactualForcedSatisfied = summarize(await authority().submit(forcedSatisfied));

// Counterfactual B — the artifact hash corrupted by one nibble. The inspection
// institution must refuse, proving the artifact is really re-read and re-hashed.
const corruptedArtifact = JSON.parse(JSON.stringify(submission));
const flip = (h) => (h[0] === "0" ? "1" : "0") + h.slice(1);
corruptedArtifact.artifact.expectedSha256 = flip(corruptedArtifact.artifact.expectedSha256);
const counterfactualCorruptedArtifact = summarize(await authority().submit(corruptedArtifact));

const result = {
  checkedAt: new Date().toISOString(),
  honest,
  counterfactualForcedSatisfied,
  counterfactualCorruptedArtifact,
  safeToSubmit:
    honest.status === "approved" &&
    honest.passed === 6 &&
    counterfactualForcedSatisfied.status !== "approved" &&
    counterfactualCorruptedArtifact.status !== "approved",
};
writeFileSync(resolve(HERE, "dry-run-result.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
if (!result.safeToSubmit) process.exit(1);
