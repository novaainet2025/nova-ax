#!/usr/bin/env node
/**
 * Dry run: evaluate submission.json against a throwaway in-memory authority so
 * a malformed bundle can never create a rejected run or a new remediation loop
 * in the live Nova-AX database.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import { SupremeVerificationAuthority } from "/Users/nova-ai/project/nova-ax/dist/core/verification-authority.js";

const dir = new URL("./", import.meta.url).pathname;
const submission = JSON.parse(readFileSync(`${dir}submission.json`, "utf8"));

const db = new Database(":memory:");
const authority = new SupremeVerificationAuthority(db, {
  secret: "dry-run-only-secret",
  allowedRoots: ["/Users/nova-ai/project/nova-ax"],
  autoStartRemediation: false,
  requireActiveScope: false,
});

const decision = await authority.submit(submission);
const summary = {
  dryRun: true,
  observedAt: new Date().toISOString(),
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  results: decision.results.map(r => ({ institution: r.institution, passed: r.passed, failures: r.failures })),
};
writeFileSync(`${dir}dry-run-result.json`, `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
process.exit(decision.status === "approved" ? 0 : 1);
