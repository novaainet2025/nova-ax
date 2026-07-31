#!/usr/bin/env node
/**
 * Closes remediation loop vloop_99e5adb6 with the new 6/6 run.
 *
 * Each pending action needs a criterion whose evidenceHashes are drawn from
 * the NEW run's same-institution evidenceRefs, otherwise the authority answers
 * EVIDENCE_NOT_LINKED. actorId must equal the loop's source actor.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX = process.env.AX_BASE_URL || "http://127.0.0.1:6300";
const LOOP_ID = "vloop_99e5adb6-5d6f-42d6-b4ee-1f8ee4a3a7fb";
const ACTOR_ID = "antigravity";

const live = JSON.parse(readFileSync(resolve(HERE, "live-run-result.json"), "utf8"));
if (live.status !== "approved") {
  console.error("refusing: live run is not approved");
  process.exit(1);
}

// Pending actions for the loop's current iteration.
const loop = await (await fetch(`${AX}/api/verification/loops/${LOOP_ID}`)).json();
const pending = (loop.actions || []).filter(
  a => a.iteration === loop.currentIteration && a.status === "pending"
);
console.log(`loop status=${loop.status} iteration=${loop.currentIteration} pendingActions=${pending.length}`);

// Bind each pending action to its own institution's evidence in the new run.
const refsByInstitution = new Map(
  (live.results || []).map(r => [r.institution, r.evidenceRefs || []])
);
const criteria = pending.map(action => {
  const refs = refsByInstitution.get(action.institution) || [];
  if (refs.length === 0) {
    console.error(`no evidenceRefs for institution ${action.institution}`);
    process.exit(1);
  }
  console.log(`  ${action.id} [${action.institution}] <- ${refs.join(", ")}`);
  return { actionId: action.id, evidenceHashes: refs };
});

const response = await fetch(`${AX}/api/verification/loops/${LOOP_ID}/attempts`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ actorId: ACTOR_ID, runId: live.runId, criteria }),
});
const body = await response.json();

writeFileSync(
  resolve(HERE, "attempt-result.json"),
  JSON.stringify({ generatedAt: new Date().toISOString(), httpStatus: response.status, request: { actorId: ACTOR_ID, runId: live.runId, criteria }, response: body }, null, 2) + "\n"
);

console.log(`HTTP ${response.status}`);
console.log(`loop status=${body.status} latestRunId=${body.latestRunId}`);
if (body.code) console.log(`code=${body.code} message=${body.message}`);

if (response.status !== 200 || body.status !== "completed") process.exit(1);
console.log("loop completed");
