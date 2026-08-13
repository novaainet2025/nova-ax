#!/usr/bin/env node
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";

const DIR = dirname(fileURLToPath(import.meta.url));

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
    failures: decision.results
      .filter((r) => !r.passed)
      .map((r) => ({ institution: r.institution, failures: r.failures })),
  };
}

const submission = JSON.parse(readFileSync(join(DIR, "submission-payload.json"), "utf8"));
const honest = summarize(await authority().submit(submission));

const forcedSatisfied = JSON.parse(JSON.stringify(submission));
for (const metric of forcedSatisfied.measurements) metric.current = metric.baseline;
for (const requirement of forcedSatisfied.requirements) requirement.satisfied = true;
const counterfactualForcedSatisfied = summarize(await authority().submit(forcedSatisfied));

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
writeFileSync(join(DIR, "dry-run-result.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
if (honest.status !== "approved" || honest.passed !== 6) process.exit(1);
