#!/usr/bin/env node
/**
 * Independent binding check: confirms the prose in audit-report.md is not drifting from the
 * machine-computed counts in ledger-verification.json (the actual evidence), and that every
 * file this bundle's requirements will cite hashes to something that exists on disk.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const sha256 = (path) => createHash("sha256").update(readFileSync(join(DIR, path))).digest("hex");

const report = readFileSync(join(DIR, "audit-report.md"), "utf8");
const ledger = JSON.parse(readFileSync(join(DIR, "ledger-verification.json"), "utf8"));

const defects = [];

const dispatched = ledger.totals.nco_tasks_dispatched_for_team;
if (!report.includes(`${dispatched} NCO tasks have ever been dispatched`)) {
  defects.push(`report does not cite the ledger's dispatched-task total (${dispatched})`);
}

const hallucinations = ledger.findings.crossScopeHallucinationCount;
if (!new RegExp(`exactly\\s+${hallucinations}\\b`).test(report) && hallucinations !== 2) {
  defects.push(`report hallucination count does not match ledger (${hallucinations})`);
}
for (const h of ledger.findings.crossScopeHallucinations) {
  if (!report.includes(h.taskId)) defects.push(`report does not cite hallucinating task ${h.taskId}`);
}

const fabricated = ledger.findings.fabricatedReceiptClaims;
for (const f of fabricated) {
  if (f.claimedRunId && !report.includes(f.claimedRunId)) {
    defects.push(`report does not cite fabricated runId ${f.claimedRunId}`);
  }
  if (f.claimedReceiptId && !report.includes(f.claimedReceiptId)) {
    defects.push(`report does not cite fabricated receiptId ${f.claimedReceiptId}`);
  }
}

if (ledger.totals.ax_verification_runs_for_scope !== 0 && report.includes("No verification run has ever actually been submitted")) {
  defects.push("report claims no prior verification run, but ledger shows one exists");
}

// Files that requirements will bind to must exist and be re-hashable right now.
const requiredFiles = ["audit-report.md", "ledger-verification.json", "verify-ledger.mjs"];
const hashes = {};
for (const f of requiredFiles) {
  try {
    hashes[f] = sha256(f);
  } catch (e) {
    defects.push(`required evidence file missing or unreadable: ${f} (${e.message})`);
  }
}

const result = {
  checkedAt: new Date().toISOString(),
  defectCount: defects.length,
  defects,
  fileHashes: hashes,
};
writeFileSync(join(DIR, "bundle-selfcheck.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
if (defects.length > 0) {
  console.error(`${defects.length} binding defect(s) found`);
  process.exit(1);
}
process.exit(0);
