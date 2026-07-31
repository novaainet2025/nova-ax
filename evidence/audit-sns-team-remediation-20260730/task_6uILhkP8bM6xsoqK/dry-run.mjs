#!/usr/bin/env node
/**
 * MANDATORY pre-flight. Replays submission.json against a throwaway in-memory
 * authority that runs the identical institution logic.
 *
 * A rejected run on the LIVE ledger opens a fresh remediation loop and locks
 * receipt consumption for the whole task, so nothing is sent live until this
 * returns 6/6. autoStartRemediation:false keeps this instance side-effect free.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { SupremeVerificationAuthority } from "../../../dist/core/verification-authority.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");

const submission = JSON.parse(readFileSync(resolve(HERE, "submission.json"), "utf8"));

const authority = new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "dry-run-only-secret",
  allowedRoots: [REPO],
  autoStartRemediation: false,
  requireActiveScope: false,
});

const decision = await authority.submit(submission);

const result = {
  generatedAt: new Date().toISOString(),
  producer: "nova-ax-dry-run-harness",
  mode: "in-memory (no live ledger write)",
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  requiredInstitutions: decision.requiredInstitutions,
  evidenceDigest: decision.evidenceDigest,
  results: decision.results,
};

writeFileSync(resolve(HERE, "dry-run-result.json"), JSON.stringify(result, null, 2) + "\n");

console.log(`dry-run ${decision.status} ${decision.passedInstitutions}/6`);
for (const r of decision.results) {
  console.log(`  ${r.passed ? "PASS" : "FAIL"} ${r.institution}${r.failures.length ? " :: " + r.failures.join("; ") : ""}`);
}

if (decision.passedInstitutions !== 6 || decision.status !== "approved") {
  console.error("DRY-RUN NOT 6/6 — do NOT submit live");
  process.exit(1);
}
console.log("DRY-RUN 6/6 — safe to submit live");
