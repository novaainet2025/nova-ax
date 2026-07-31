#!/usr/bin/env node
/**
 * Adjudicates the payload on a throwaway in-memory authority before any live
 * submission. A rejected run on the live ledger opens a remediation loop that
 * blocks every receipt consumption in the scope, so the live POST must only ever
 * happen after this prints 6/6.
 *
 * Also runs a counterfactual: force the measurement KPIs back to their baselines
 * and assert the same authority rejects it. If the counterfactual still passes,
 * the KPIs are not actually load-bearing and the 6/6 means nothing.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const payload = JSON.parse(fs.readFileSync(path.join(DIR, "submission-payload.json"), "utf8"));

const makeAuthority = () => new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "dry-run-only-secret-not-the-live-one",
  allowedRoots: ["/Users/nova-ai/project/nova-ax"],
  autoStartRemediation: false,
  requireActiveScope: false,
});

const show = (label, decision) => {
  console.log(`\n${label}: ${decision.status} ${decision.passedInstitutions}/${decision.requiredInstitutions}`);
  for (const r of decision.results || []) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"}  ${r.institution}${r.passed ? "" : "  :: " + r.failures.join(" | ")}`);
  }
};

const real = await makeAuthority().submit(payload);
show("dry-run (as submitted)", real);

// counterfactual: KPIs reverted to baseline, goal booleans forced true
const cf = JSON.parse(JSON.stringify(payload));
cf.measurements = cf.measurements.map((m) => ({ ...m, current: m.baseline }));
cf.requirements = cf.requirements.map((r) => ({ ...r, satisfied: true }));
const counterfactual = await makeAuthority().submit(cf);
show("counterfactual (KPIs reverted to baseline)", counterfactual);

fs.writeFileSync(path.join(DIR, "dry-run-decision.json"), JSON.stringify({
  asSubmitted: { status: real.status, passed: real.passedInstitutions, required: real.requiredInstitutions, results: real.results },
  counterfactual: { status: counterfactual.status, passed: counterfactual.passedInstitutions, results: counterfactual.results },
  observedAt: new Date().toISOString(),
}, null, 2), "utf8");

if (real.status !== "approved" || real.passedInstitutions !== real.requiredInstitutions) {
  console.error("\nDRY RUN NOT 6/6 — do not submit live.");
  process.exit(2);
}
if (counterfactual.status === "approved") {
  console.error("\nCOUNTERFACTUAL ALSO PASSED — the KPIs are not load-bearing. Do not submit live.");
  process.exit(3);
}
console.log("\nOK to submit live.");
