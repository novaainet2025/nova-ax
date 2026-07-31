#!/usr/bin/env node
// Pre-submission gate. A rejected live run appends to the ledger under audit and can open a
// remediation loop that blocks receipt consumption scope-wide, so the verdict is reproduced
// first against a throwaway in-memory authority with the same adjudication code.
//
// Arm A: the bundle as built. Must be 6/6 or nothing is sent live.
// Arm B: counterfactual — measurement `current` reverted to `baseline` and every
//        requirement forced to satisfied:true. If Arm B still fails, the pass in Arm A is
//        carried by the measured KPIs, not by a self-declared boolean.
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const submission = JSON.parse(readFileSync(path.join(DIR, "submission.json"), "utf8"));

function authority() {
  return new SupremeVerificationAuthority(new Database(":memory:"), {
    secret: "dry-run-only-secret-not-live",
    allowedRoots: ["/Users/nova-ai/project/nova-ax"],
    autoStartRemediation: false,
    requireActiveScope: false,
  });
}

const summarize = decision => ({
  status: decision.status,
  passed: decision.results.filter(r => r.passed).length,
  institutions: Object.fromEntries(decision.results.map(r => [r.institution, r.passed ? "passed" : r.failures])),
});

const armA = summarize(await authority().submit(submission));

const counterfactual = structuredClone(submission);
for (const metric of counterfactual.measurements) metric.current = metric.baseline;
for (const requirement of counterfactual.requirements) requirement.satisfied = true;
const armB = summarize(await authority().submit(counterfactual));

const result = {
  generatedAt: new Date().toISOString(),
  armA_asBuilt: armA,
  armB_counterfactual_currentRevertedToBaseline_allRequirementsForcedTrue: armB,
  interpretation: armB.passed < 6
    ? "requirement boolean 조작만으로는 통과 불가 — Arm A의 통과는 측정 KPI가 지탱한다"
    : "경고: KPI가 결과를 지탱하지 못한다. 번들을 재설계할 것",
  safeToSubmitLive: armA.passed === 6 && armA.status === "approved",
};

writeFileSync(path.join(DIR, "dry-run-result.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
if (!result.safeToSubmitLive) process.exit(1);
