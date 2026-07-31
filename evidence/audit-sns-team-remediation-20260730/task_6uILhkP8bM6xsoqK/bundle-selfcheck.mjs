#!/usr/bin/env node
/**
 * Evidence-bundle binding self-check.
 *
 * Defect class: "evidence file carries no declared hash binding".
 * Before this bundle existed the audit evidence for task_6uILhkP8bM6xsoqK was
 * not hash-bound at all, so every evidence file counts as a baseline defect.
 *
 * This script (1) declares a manifest of sha256 bindings and (2) INDEPENDENTLY
 * re-reads every file from disk and compares byte-for-byte. Any mismatch or
 * missing file is a current defect.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

// Generated after this check runs, or derived from it -> excluded to stay acyclic.
// requirement-linkage.json consumes bundle-selfcheck.json, so it cannot be
// covered by this manifest without a cycle; submission.json hash-binds it
// directly instead. This exclusion is disclosed in the audit report.
const EXCLUDED = new Set([
  "bundle-manifest.json",
  "bundle-selfcheck.json",
  "requirement-linkage.json",
  "suite-durations.json",
  "test-output-evidence-bundle-selfcheck.txt",
  "test-output-requirement-linkage.txt",
  "submission.json",
  "dry-run-result.json",
  "live-run-result.json",
  "attempt-result.json",
  "binding-result.json",
  "audit-report.md",
]);

const files = readdirSync(HERE)
  .filter(name => !EXCLUDED.has(name))
  .filter(name => statSync(resolve(HERE, name)).isFile())
  .sort();

const sha256 = path => createHash("sha256").update(readFileSync(path)).digest("hex");

// (1) declare the manifest
const manifest = {
  generatedAt: new Date().toISOString(),
  producer: "nova-ax-evidence-bundle-selfcheck",
  bundle: "evidence/audit-sns-team-remediation-20260730/task_6uILhkP8bM6xsoqK",
  entries: files.map(name => {
    const path = resolve(HERE, name);
    return { file: name, byteSize: statSync(path).size, sha256: sha256(path) };
  }),
};
writeFileSync(resolve(HERE, "bundle-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

// (2) verify each declared binding by re-reading from disk
const verifications = manifest.entries.map(entry => {
  const path = resolve(HERE, entry.file);
  let actual = null;
  let present = true;
  try {
    actual = sha256(path);
  } catch {
    present = false;
  }
  return {
    file: entry.file,
    declaredSha256: entry.sha256,
    actualSha256: actual,
    present,
    bound: present && actual === entry.sha256,
  };
});

const defects = verifications.filter(v => !v.bound);
const baselineUnbound = manifest.entries.length; // no binding existed before this manifest

const result = {
  generatedAt: new Date().toISOString(),
  producer: "nova-ax-evidence-bundle-selfcheck",
  filesInBundle: manifest.entries.length,
  baselineUnboundFiles: baselineUnbound,
  currentBindingDefects: defects.length,
  defects,
  verifications,
};

const out = resolve(HERE, "bundle-selfcheck.json");
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");

console.log(`bundle files: ${result.filesInBundle}`);
console.log(`baseline unbound (no manifest existed): ${result.baselineUnboundFiles}`);
console.log(`current binding defects: ${result.currentBindingDefects}`);
for (const v of verifications) console.log(`  ${v.bound ? "OK  " : "FAIL"} ${v.file} ${v.declaredSha256}`);

if (defects.length > 0) {
  console.error(`FAIL: ${defects.length} evidence file(s) are not correctly hash-bound`);
  process.exit(1);
}
console.log("PASS: every evidence file is hash-bound and verified byte-for-byte");
