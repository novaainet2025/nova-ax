#!/usr/bin/env node
/**
 * Close the open company-scope remediation loop with a fresh 6/6 run.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = "http://127.0.0.1:6300";
const LOOP_ID = "vloop_71312c12-ed2b-4406-acec-d4e5fde0f2f3";
const ACTOR_ID = "cursor-agent";

execFileSync(process.execPath, [join(HERE, "collect-company-scope-audit.mjs")], {
  env: { ...process.env, AX_AUDIT_INCLUDE_OPEN_LOOP_REQ: "0" },
  stdio: "inherit",
});
execFileSync(process.execPath, [join(HERE, "attest-independently.mjs")], { stdio: "inherit" });
execFileSync(process.execPath, [join(HERE, "submit-company-scope-audit.mjs")], { stdio: "inherit" });

const decision = JSON.parse(readFileSync(join(HERE, "verification-decision.json"), "utf8")).decision;
if (decision.status !== "approved" || decision.passedInstitutions !== 6) {
  console.error(JSON.stringify({ error: "remediation run not 6/6", decision }, null, 2));
  process.exit(1);
}

const loopRes = await fetch(`${BASE}/api/verification/loops/${LOOP_ID}`);
const loop = await loopRes.json();
const pending = (loop.actions || []).filter(a => a.status === "pending" && a.iteration === loop.currentIteration);
const resultByInstitution = new Map((decision.results || []).map(r => [r.institution, r]));
const criteria = pending.map(action => {
  const evidenceHash = resultByInstitution.get(action.institution)?.evidenceRefs?.[0];
  if (!evidenceHash) throw new Error(`missing evidence ref for ${action.institution}`);
  return { actionId: action.id, evidenceHashes: [evidenceHash] };
});

const attemptRes = await fetch(`${BASE}/api/verification/loops/${LOOP_ID}/attempts`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ actorId: ACTOR_ID, runId: decision.runId, criteria }),
});
const attemptBody = await attemptRes.json();
writeFileSync(join(HERE, "loop-attempt.json"), JSON.stringify({
  httpStatus: attemptRes.status,
  loopId: LOOP_ID,
  runId: decision.runId,
  criteria,
  response: attemptBody,
  submittedAt: new Date().toISOString(),
}, null, 2));

if (attemptRes.status >= 400) {
  console.error(JSON.stringify(attemptBody, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({
  loopId: LOOP_ID,
  loopStatus: attemptBody.status,
  runId: decision.runId,
  attemptDecision: attemptBody.decision,
}, null, 2));
