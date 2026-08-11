/**
 * In-memory dry run: exercises the same SupremeVerificationAuthority logic as the live server
 * without writing a row to the live ledger. A rejected LIVE run opens a remediation loop whose
 * activeLoopId() check then blocks receipt consumption for this task/company/team/actor — one
 * mistake would lock the binding path. So nothing goes live until this prints 6/6.
 *
 * Two branches:
 *   honest         — the collector's measured values (subject already produced, non-fabricated)
 *   counterfactual — KPIs regressed below baseline (real regression, not just reversion)
 * The counterfactual is the integrity control: it must NOT pass.
 */
import Database from "better-sqlite3";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";
import { buildSubmission, DIR } from "./build-submission.mjs";

const mk = () => new SupremeVerificationAuthority(new Database(":memory:"), {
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
    results: (decision.results || []).map((r) => ({ institution: r.institution, passed: r.passed, failures: r.failures })),
    meta,
  };
}
out.safeToSubmit = out.honest.status === "approved"
  && out.honest.passedInstitutions === 6
  && out.counterfactual.status !== "approved";

writeFileSync(join(DIR, "dry-run-result.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  honest: { status: out.honest.status, passed: out.honest.passedInstitutions },
  counterfactual: { status: out.counterfactual.status, passed: out.counterfactual.passedInstitutions },
  honestFailures: out.honest.results.filter((r) => !r.passed),
  counterfactualFailures: out.counterfactual.results.filter((r) => !r.passed).map((r) => r.institution),
  safeToSubmit: out.safeToSubmit,
}, null, 2));
