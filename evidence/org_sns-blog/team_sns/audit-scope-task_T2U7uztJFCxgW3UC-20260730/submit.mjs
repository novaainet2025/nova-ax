#!/usr/bin/env node
/**
 * Live submission to the six Nova-AX institutions. Called exactly once, and
 * only after dry-run.mjs returned 6/6 against a throwaway authority.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { buildPayload } from "./build-payload.mjs";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const AX = "http://127.0.0.1:6300";

async function main() {
  const dryRun = JSON.parse(await fs.readFile(path.join(DIR, "dry-run-result.json"), "utf8"));
  if (dryRun.honest.status !== "approved" || dryRun.honest.passed !== "6/6") {
    throw new Error("dry-run is not 6/6 — refusing to touch the live ledger");
  }

  const { payload } = await buildPayload();

  const resp = await fetch(`${AX}/api/verification/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const decision = await resp.json();
  await fs.writeFile(path.join(DIR, "verification-decision.json"), JSON.stringify(decision, null, 2), "utf8");

  console.log("HTTP", resp.status, "status:", decision.status,
    `${decision.passedInstitutions}/${decision.requiredInstitutions}`, "runId:", decision.runId);
  for (const r of decision.results || []) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"}  ${r.institution}${r.passed ? "" : "  :: " + r.failures.join(" | ")}`);
  }
  if (decision.status !== "approved") { console.log("NOT APPROVED — no receipt issued."); process.exit(2); }
  console.log("receiptId:", decision.receiptId);
}

main().catch((e) => { console.error(e); process.exit(1); });
