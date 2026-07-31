#!/usr/bin/env node
// Gate: replay the exact 6-institution decision on a throwaway in-memory authority.
// A rejected LIVE run would open a remediation loop and lock receipt consumption for
// the whole scope, so nothing is sent to :6300 until this prints 6/6.
import Database from "better-sqlite3";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { SupremeVerificationAuthority } from "../../../../../dist/core/verification-authority.js";
import { buildPayload } from "./build-payload.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const { payload } = buildPayload();

const authority = new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "dry-run-only-secret",
  allowedRoots: ["/Users/nova-ai/project/nova-ax"],
  autoStartRemediation: false,
  requireActiveScope: false,
});

const decision = await authority.submit(payload);

const summary = {
  dryRunAt: new Date().toISOString(),
  decision: decision.status,
  passedInstitutions: decision.passedInstitutions,
  institutions: (decision.results || []).map((r) => ({
    institution: r.institution,
    name: r.name,
    passed: r.passed,
    failures: r.failures,
  })),
  failures: (decision.results || [])
    .filter((r) => !r.passed)
    .map((r) => ({ institution: r.institution, failures: r.failures })),
};

writeFileSync(resolve(__dirname, "dry-run-result.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));

if (decision.status !== "approved" || decision.passedInstitutions !== 6) {
  console.error("DRY RUN NOT 6/6 — refusing to submit live.");
  process.exit(1);
}
console.log("DRY RUN 6/6 — safe to submit live.");
