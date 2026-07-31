#!/usr/bin/env node
/**
 * Independent re-adjudication probe.
 *
 * Re-reads the completion claims straight from the live ledger (NOT from
 * facts.json) and asserts that the audit artifact records each one together
 * with an explicit verdict. Fails non-zero if any claim is unrecorded, or if
 * any claim that lacks a receipt is described as completed.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const TASK_ID = "task_6uILhkP8bM6xsoqK";

const db = new Database(resolve(REPO, "db/nova-ax.db"), { readonly: true });
const claims = db.prepare(
  `SELECT id, timestamp, agent_id, result, receipt_id
     FROM activity_log
    WHERE task_id=? AND action='verification_rejected'
    ORDER BY timestamp`
).all(TASK_ID);
db.close();

const artifact = readFileSync(resolve(HERE, "audit-artifact.md"), "utf8");

const perClaim = claims.map(c => {
  const recorded = artifact.includes(c.id);
  const hasReceipt = Boolean(c.receipt_id);
  // The artifact must not describe a receiptless claim as a bound completion.
  const claimedComplete = new RegExp(
    `${c.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^\\n]*bound to receipt`
  ).test(artifact);
  const misreported = !hasReceipt && claimedComplete;
  return {
    activityId: c.id,
    observedAt: c.timestamp,
    claimant: c.agent_id,
    gateVerdict: c.result,
    receiptId: c.receipt_id || null,
    recordedInArtifact: recorded,
    misreportedAsComplete: misreported,
    adjudicated: recorded && !misreported,
  };
});

const unadjudicated = perClaim.filter(c => !c.adjudicated);
const receiptless = perClaim.filter(c => !c.receiptId);

const result = {
  generatedAt: new Date().toISOString(),
  producer: "nova-ax-sns-completion-claim-adjudicator",
  subjectTaskId: TASK_ID,
  totalClaims: perClaim.length,
  receiptlessClaims: receiptless.length,
  unadjudicatedClaims: unadjudicated.length,
  falseCompletionsInLedger: perClaim.filter(c => c.misreportedAsComplete).length,
  claims: perClaim,
};

const out = resolve(HERE, "claims-adjudication.json");
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");

const digest = createHash("sha256").update(readFileSync(out)).digest("hex");
console.log(`claims: total=${result.totalClaims} receiptless=${result.receiptlessClaims} unadjudicated=${result.unadjudicatedClaims}`);
console.log(`false completions recorded: ${result.falseCompletionsInLedger}`);
console.log(`claims-adjudication.json sha256=${digest}`);

if (unadjudicated.length > 0) {
  console.error(`FAIL: ${unadjudicated.length} claim(s) not adjudicated in the artifact`);
  process.exit(1);
}
console.log("PASS: every completion claim is recorded and correctly adjudicated");
