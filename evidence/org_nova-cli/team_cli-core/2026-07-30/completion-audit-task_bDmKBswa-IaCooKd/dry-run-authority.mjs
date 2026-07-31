#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(evidenceDir, "../../../../..");
const authorityModuleUrl = pathToFileURL(
  resolve(repoRoot, "dist/core/verification-authority.js")
).href;
const { SupremeVerificationAuthority } = await import(authorityModuleUrl);
const payload = JSON.parse(
  readFileSync(resolve(evidenceDir, "submission-final.json"), "utf8")
);
const db = new Database(":memory:");
const authority = new SupremeVerificationAuthority(db, {
  secret: "local-dry-run-secret-20260730",
  allowedRoots: [repoRoot],
  autoStartRemediation: true,
  requireActiveScope: false,
});

const decision = await authority.submit(payload);
const result = {
  mode: "ephemeral-local-dry-run",
  authoritativeLiveRun: false,
  evaluatedAt: new Date().toISOString(),
  sourceModule: resolve(repoRoot, "dist/core/verification-authority.js"),
  decision,
};
writeFileSync(
  resolve(evidenceDir, "authority-dry-run.json"),
  `${JSON.stringify(result, null, 2)}\n`
);
console.log(JSON.stringify(result, null, 2));
db.close();

if (
  decision.status !== "approved"
  || decision.passedInstitutions !== 6
  || decision.results.length !== 6
  || decision.results.some((institution) => !institution.passed)
) {
  process.exitCode = 1;
}
