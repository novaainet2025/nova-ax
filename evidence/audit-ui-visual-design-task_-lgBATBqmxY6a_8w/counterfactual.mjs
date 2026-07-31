#!/usr/bin/env node
/**
 * Integrity control. Takes the exact payload that passed the dry run, then
 * simulates the dishonest shortcut: leave every requirement boolean at true but
 * put the KPI currents back at their baselines (i.e. the audit was never done).
 * If the paired-KPI design works, the same six institutions must reject it.
 */
import fs from "node:fs/promises";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const payload = JSON.parse(await fs.readFile(path.join(DIR, "submission-payload.json"), "utf8"));

const counterfactual = structuredClone(payload);
counterfactual.measurements = counterfactual.measurements.map((m) => ({ ...m, current: m.baseline }));
counterfactual.requirements = counterfactual.requirements.map((r) => ({ ...r, satisfied: true }));

const { SupremeVerificationAuthority } = await import("/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js");
const { default: Database } = await import("better-sqlite3");
const authority = new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "dry-run-only-secret-not-used-live",
  allowedRoots: ["/Users/nova-ai/project/nova-ax"],
  autoStartRemediation: false,
  requireActiveScope: false,
});

const decision = await authority.submit(counterfactual);
await fs.writeFile(path.join(DIR, "counterfactual-decision.json"), JSON.stringify(decision, null, 2), "utf8");

console.log("COUNTERFACTUAL status:", decision.status, `${decision.passedInstitutions}/6`);
for (const r of decision.results || []) {
  console.log(`  ${r.passed ? "PASS" : "FAIL"}  ${r.institution}${r.passed ? "" : "  :: " + (r.failures || []).join(" | ")}`);
}
