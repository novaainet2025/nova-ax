#!/usr/bin/env node
// Dry-run the exact submission against a throwaway in-memory authority.
// A rejected LIVE run would open a remediation loop and lock receipt
// consumption for the whole scope, so nothing goes live until this is 6/6.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../../../..");
const submission = JSON.parse(readFileSync(resolve(evidenceDir, "submission.json"), "utf8"));

const { SupremeVerificationAuthority } = await import(
  pathToFileURL(resolve(projectRoot, "src/core/verification-authority.ts")).href
);
const authority = new SupremeVerificationAuthority(new Database(":memory:"), {
  secret: "dry-run-only-secret",
  allowedRoots: [projectRoot],
  autoStartRemediation: false,
  requireActiveScope: false,
});

const decision = await authority.submit(submission);
const results = (decision.results ?? []).map((result) => ({
  institution: result.institution,
  passed: result.passed,
  failures: result.failures ?? [],
}));
const output = {
  dryRunAt: new Date().toISOString(),
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  requiredInstitutions: decision.requiredInstitutions,
  results,
  sixOfSix:
    decision.status === "approved"
    && decision.passedInstitutions === 6
    && decision.requiredInstitutions === 6
    && results.length === 6
    && results.every((result) => result.passed === true),
};
writeFileSync(resolve(evidenceDir, "dry-run-result.json"), `${JSON.stringify(output, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
process.exitCode = output.sixOfSix ? 0 : 3;
