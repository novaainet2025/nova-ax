#!/usr/bin/env node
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
if (negativeControl.status !== "rejected") {
  console.error("negative control did not reject — KPIs are not load-bearing");
  process.exit(1);
}
