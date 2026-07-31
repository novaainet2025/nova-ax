#!/usr/bin/env node
/**
 * Closes the open remediation loop by registering the new 6/6 approved run as
 * the loop attempt. Each criterion binds one pending action to SHA-256 evidence
 * that Nova-AX itself recorded in the new run's same-institution evidenceRefs —
 * no hash is invented here.
 *
 * env: LOOP_ID, RUN_ID, ACTOR, OUT_DIR
 */
import fs from "node:fs/promises";
import path from "node:path";

const AX = "http://127.0.0.1:6300";
const LOOP_ID = process.env.LOOP_ID;
const RUN_ID = process.env.RUN_ID;
const ACTOR = process.env.ACTOR;
const DIR = path.resolve(process.env.OUT_DIR || ".");
if (!LOOP_ID || !RUN_ID || !ACTOR) throw new Error("LOOP_ID, RUN_ID and ACTOR are required");

const getJson = async (url) => {
  const r = await fetch(url);
  const body = await r.json();
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status} ${JSON.stringify(body)}`);
  return body;
};

const loop = await getJson(`${AX}/api/verification/loops/${LOOP_ID}`);
const run = await getJson(`${AX}/api/verification/runs/${RUN_ID}`);

if (run.status !== "approved" || run.passedInstitutions !== 6) {
  throw new Error(`run ${RUN_ID} is ${run.status} ${run.passedInstitutions}/6 — refusing to register`);
}
if (run.taskId !== loop.taskId) throw new Error("run task does not match the loop task");

const refsByInstitution = new Map(
  (run.results || []).map((r) => [r.institution, (r.evidenceRefs || []).filter((h) => /^[a-f0-9]{64}$/i.test(h))])
);

const pending = (loop.actions || []).filter(
  (a) => a.iteration === loop.currentIteration && a.status === "pending"
);
if (pending.length === 0) throw new Error("no pending actions in the current iteration");

const criteria = pending.map((action) => {
  const refs = refsByInstitution.get(action.institution) || [];
  if (refs.length === 0) {
    throw new Error(`new run has no evidenceRefs for institution ${action.institution}`);
  }
  return { actionId: action.id, evidenceHashes: refs };
});

const request = { actorId: ACTOR, runId: RUN_ID, criteria };
await fs.writeFile(path.join(DIR, "loop-attempt-request.json"), JSON.stringify(request, null, 2), "utf8");

const resp = await fetch(`${AX}/api/verification/loops/${LOOP_ID}/attempts`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
});
const result = await resp.json();
await fs.writeFile(path.join(DIR, "loop-attempt-response.json"), JSON.stringify(result, null, 2), "utf8");
console.log("HTTP", resp.status);
console.log("loop status:", result.status, "| iteration:", result.currentIteration,
  "| attempts:", (result.attempts || []).length, "| latestRunId:", result.latestRunId);
if (resp.status !== 200) process.exit(2);
