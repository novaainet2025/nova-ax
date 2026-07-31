#!/usr/bin/env node
// Non-vacuity control for kd-hygiene-scan.mjs.
// Builds two synthetic corpora — one clean, one with exactly four known
// defects — and asserts the scanner reports 0 and 4 respectively. Exit 0 only
// when both assertions hold, so a scanner that always reports "clean" (or
// always reports defects) fails this gate.
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const scanner = new URL("./kd-hygiene-scan.mjs", import.meta.url).pathname;
const good = `---\nname: clean-note\ndescription: a well formed memory\n---\n\nbody\n`;

function build(withDefects) {
  const root = mkdtempSync(join(tmpdir(), "kd-control-"));
  const store = join(root, "proj", "memory");
  mkdirSync(store, { recursive: true });
  writeFileSync(join(store, "clean-note.md"), good);
  let index = "- [Clean](clean-note.md) — ok\n";
  if (withDefects) {
    writeFileSync(join(store, "orphan-note.md"), good.replace("clean-note", "orphan-note"));
    writeFileSync(join(store, "no-frontmatter.md"), "just text with no frontmatter\n");
    writeFileSync(join(store, "copy-a.md"), good.replace("clean-note", "twin"));
    writeFileSync(join(store, "copy-b.md"), good.replace("clean-note", "twin"));
    index +=
      "- [NoFm](no-frontmatter.md) — x\n- [A](copy-a.md) — x\n- [B](copy-b.md) — x\n- [Gone](missing-file.md) — x\n";
  }
  writeFileSync(join(store, "MEMORY.md"), index);
  return root;
}

function scan(root) {
  return JSON.parse(execFileSync("node", [scanner, root], { encoding: "utf8" })).totals;
}

const clean = scan(build(false));
const dirty = scan(build(true));

const checks = [
  ["clean corpus reports no defects", clean.hygieneDefectsDetected === 0],
  ["clean corpus scans one file", clean.memoryFilesScanned === 1],
  ["defective corpus detects the unindexed orphan", dirty.unindexedOrphans === 1],
  ["defective corpus detects the broken frontmatter", dirty.invalidFrontmatter === 1],
  ["defective corpus detects the byte duplicate", dirty.redundantDuplicateFiles === 1],
  ["defective corpus detects the dangling index link", dirty.danglingIndexLinks === 1],
  ["defective corpus totals four defects", dirty.hygieneDefectsDetected === 4],
];

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed++;
}
console.log(`clean=${JSON.stringify(clean)}`);
console.log(`dirty=${JSON.stringify(dirty)}`);
process.exit(failed === 0 ? 0 : 1);
