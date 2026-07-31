#!/usr/bin/env node
/**
 * Live submission to the six institutions.
 *
 * Deliberately does NOT consume the receipt. The NCO gateway issues the
 * task_complete activity itself when POST /api/tasks/:id/verification succeeds;
 * consuming here first would make that binding fail with 409 already-consumed
 * and leave the task stuck in `reviewing`.
 */
import fs from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const AX = "http://127.0.0.1:6300";
const payload = JSON.parse(fs.readFileSync(path.join(DIR, "submission-payload.json"), "utf8"));
const bundle = JSON.parse(fs.readFileSync(path.join(DIR, "evidence-bundle.json"), "utf8"));

// guards — refuse to duplicate or to submit while an own loop is open
if (bundle.ledger.subjectRuns.length !== 0) {
  throw new Error(`subject task already has ${bundle.ledger.subjectRuns.length} verification run(s) — refusing to duplicate`);
}
const ownOpenLoops = bundle.ledger.scopeLoops.filter(
  (l) => l.source_actor_id === payload.actorId && l.status !== "completed");
if (ownOpenLoops.length !== 0) {
  throw new Error(`submitting actor has ${ownOpenLoops.length} open remediation loop(s) — refusing to submit`);
}
const dry = JSON.parse(fs.readFileSync(path.join(DIR, "dry-run-decision.json"), "utf8"));
if (dry.asSubmitted.status !== "approved" || dry.counterfactual.status === "approved") {
  throw new Error("dry-run preconditions not met — refusing to submit");
}

const resp = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const decision = await resp.json();
fs.writeFileSync(path.join(DIR, "verification-decision.json"), JSON.stringify(decision, null, 2), "utf8");

console.log(`HTTP ${resp.status}  ${decision.status} ${decision.passedInstitutions}/${decision.requiredInstitutions}  runId=${decision.runId}`);
for (const r of decision.results || []) {
  console.log(`  ${r.passed ? "PASS" : "FAIL"}  ${r.institution}${r.passed ? "" : "  :: " + r.failures.join(" | ")}`);
}
if (decision.status !== "approved") {
  console.error("NOT APPROVED — no receipt issued.");
  process.exit(2);
}
console.log(`receiptId=${decision.receiptId}`);
console.log(`evidenceDigest=${decision.evidenceDigest}`);
