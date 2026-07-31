// Replays the exact bundle through a throwaway in-memory authority before any
// live submit. A rejected live run would open a remediation loop and gate receipt
// consumption, so nothing reaches the live ledger until this returns 6/6.
//
// Also runs a counterfactual: with the measured currents pushed back to their
// baselines, the bundle must fail — proving the pass is driven by measurement,
// not by a flipped requirement flag.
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

// Counterfactual A — requirement flags forced true while measurements stay at
// their baselines. Measurement must still fail.
const counterfactual = JSON.parse(JSON.stringify(submission));
for (const metric of counterfactual.measurements) metric.current = metric.baseline;
for (const requirement of counterfactual.requirements) requirement.satisfied = true;
const forced = summarize(await authority().submit(counterfactual));

const result = { checkedAt: new Date().toISOString(), honest, counterfactualForcedSatisfied: forced };
writeFileSync(resolve(HERE, "dry-run-result.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
