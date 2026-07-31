/**
 * In-memory dry run: exercises the exact same SupremeVerificationAuthority logic
 * as the live server without writing a single row to the live ledger.
 * A rejected live run would open a remediation loop and lock the binding path,
 * so nothing is submitted live until this prints 6/6.
 *
 * Two branches are run:
 *   honest         — the collector's measured values
 *   counterfactual — KPIs rolled back to baseline, requirement booleans forced true
 * The counterfactual is the integrity control: if it also passed, the bundle
 * would prove nothing about the honesty of the honest branch.
 */
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";
import { buildSubmission, DIR } from "./build-submission.mjs";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const mk = () =>
  new SupremeVerificationAuthority(new Database(":memory:"), {
    secret: "dry-run-only-secret",
    allowedRoots: ["/Users/nova-ai/project/nova-ax"],
    autoStartRemediation: false,
    requireActiveScope: false,
  });

const out = {};
for (const branch of ["honest", "counterfactual"]) {
  const { submission, meta } = buildSubmission({ counterfactual: branch === "counterfactual" });
  if (branch === "honest") {
    writeFileSync(join(DIR, "submission-payload.json"), JSON.stringify(submission, null, 2));
  }
  const decision = await mk().submit(submission);
  out[branch] = {
    status: decision.status,
    passedInstitutions: decision.passedInstitutions,
    results: (decision.results || []).map((r) => ({
      institution: r.institution,
      passed: r.passed,
      failures: r.failures,
    })),
    meta,
  };
}

writeFileSync(join(DIR, "dry-run-result.json"), JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      honest: { status: out.honest.status, passed: out.honest.passedInstitutions },
      counterfactual: { status: out.counterfactual.status, passed: out.counterfactual.passedInstitutions },
      honestFailures: out.honest.results.filter((r) => !r.passed),
      counterfactualFailures: out.counterfactual.results.filter((r) => !r.passed).map((r) => r.institution),
    },
    null,
    2,
  ),
);
