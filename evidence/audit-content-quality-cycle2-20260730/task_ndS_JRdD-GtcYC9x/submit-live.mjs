#!/usr/bin/env node
/**
 * Submits the dry-run-validated bundle to the LIVE Nova-AX authority.
 * Refuses to run unless dry-run-result.json shows an honest 6/6 AND the
 * counterfactual was rejected, and refuses to re-submit if a live run for this
 * bundle already exists.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX = process.env.AX_BASE_URL || "http://127.0.0.1:6300";

const dry = JSON.parse(readFileSync(resolve(HERE, "dry-run-result.json"), "utf8"));
if (dry.honest?.status !== "approved" || dry.honest?.passed !== 6) {
  console.error("refusing: dry-run honest replay is not 6/6");
  process.exit(1);
}
if (dry.counterfactualForcedSatisfied?.status !== "rejected") {
  console.error("refusing: counterfactual did not fail — the pass is not measurement-driven");
  process.exit(1);
}

const livePath = resolve(HERE, "live-run-result.json");
if (existsSync(livePath)) {
  const prior = JSON.parse(readFileSync(livePath, "utf8"));
  console.error(`refusing: live run already recorded (${prior.runId}, ${prior.status})`);
  process.exit(1);
}

const submission = JSON.parse(readFileSync(resolve(HERE, "submission.json"), "utf8"));

const response = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
});
const body = await response.json();

writeFileSync(
  livePath,
  JSON.stringify(
    { generatedAt: new Date().toISOString(), endpoint: `${AX}/api/verification/runs`, httpStatus: response.status, ...body },
    null, 2
  ) + "\n"
);

console.log(`HTTP ${response.status}`);
console.log(`runId=${body.runId} status=${body.status} passed=${body.passedInstitutions}/6`);
for (const r of body.results || []) {
  console.log(`  ${r.passed ? "PASS" : "FAIL"} ${r.institution}${r.failures?.length ? " :: " + r.failures.join("; ") : ""}`);
}
console.log(`receiptId=${body.receiptId || "(none)"}`);
if (body.remediationLoop) console.log(`remediationLoop=${JSON.stringify(body.remediationLoop)}`);

if (body.status !== "approved" || body.passedInstitutions !== 6) process.exit(1);
