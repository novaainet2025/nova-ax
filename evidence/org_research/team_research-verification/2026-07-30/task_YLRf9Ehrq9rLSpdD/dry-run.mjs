#!/usr/bin/env node
/**
 * Throwaway in-memory dry-run of the exact bundle before it touches the live
 * authority. A rejected live run would open a remediation loop and lock the
 * receipt-consumption path, so nothing is submitted until this prints 6/6.
 *
 * Also runs the counterfactual branch (every requirement forced to satisfied)
 * to prove the KPIs — not the self-reported booleans — are what carry the
 * decision.
 */
import Database from "better-sqlite3";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SupremeVerificationAuthority } from "../../../../../dist/core/verification-authority.js";
import { buildSubmission } from "./build-submission.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

const run = async submission => {
  const authority = new SupremeVerificationAuthority(new Database(":memory:"), {
    secret: "dry-run-only-secret",
    allowedRoots: ["/Users/nova-ai/project/nova-ax"],
    autoStartRemediation: false,
    requireActiveScope: false,
  });
  const decision = await authority.submit(submission);
  return {
    status: decision.status,
    passedInstitutions: decision.passedInstitutions,
    results: decision.results.map(r => ({
      institution: r.institution,
      passed: r.passed,
      failures: r.failures,
    })),
  };
};

const honest = buildSubmission();
const honestDecision = await run(honest.submission);
const counterfactual = await run(buildSubmission({ satisfiedOverride: true }).submission);

// Negative control: a single binding defect in the audited task, with every
// requirement boolean still forced to satisfied. If the decision stays 6/6 the
// KPIs are decorative; it must drop, proving the arithmetic — not the
// self-reported booleans — carries the verdict.
const negative = buildSubmission({ satisfiedOverride: true });
const defective = negative.submission.measurements.find(
  m => m.name === "evidence_bundle_binding_defect_classes"
);
defective.current = 1;
const negativeControl = await run(negative.submission);

const report = {
  generatedAt: new Date().toISOString(),
  honest: honestDecision,
  counterfactualAllRequirementsForcedTrue: counterfactual,
  negativeControlOneBindingDefectWithBooleansForcedTrue: negativeControl,
  measurements: honest.measurement.measurements,
  collectorGates: honest.manifest.gates,
};
writeFileSync(join(HERE, "dry-run-result.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));

if (honestDecision.status !== "approved" || honestDecision.passedInstitutions !== 6) {
  console.error("dry-run did not reach 6/6 — refusing to submit live");
  process.exit(1);
}
