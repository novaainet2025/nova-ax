#!/usr/bin/env node
/**
 * Registers the approved remediation run as a loop attempt for vloop_773bcbc8.
 * actorId is the loop subject (codex); executed by cursor-agent.
 */
import fs from "node:fs/promises";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const AX = "http://127.0.0.1:6300";
const LOOP_ID = "vloop_773bcbc8-7f7d-49ac-b78e-1121b1ef1ac6";

const decision = JSON.parse(
  await fs.readFile(path.join(DIR, "verification-decision.json"), "utf8"),
);
const RUN_ID = decision.runId;
if (!RUN_ID || decision.status !== "approved" || decision.passedInstitutions !== 6) {
  throw new Error("verification-decision.json is not an approved 6/6 run");
}

const loopRes = await fetch(`${AX}/api/verification/loops/${LOOP_ID}`);
const loop = await loopRes.json();
if (loopRes.status !== 200) throw new Error(`loop fetch failed: ${loopRes.status}`);

const runRes = await fetch(`${AX}/api/verification/runs/${RUN_ID}`);
const runBodyRaw = await runRes.json();
const runBody = runBodyRaw.run || runBodyRaw;
if (runRes.status !== 200) throw new Error(`run fetch failed: ${runRes.status}`);

if (runBody.actorId !== loop.actorId) {
  throw new Error(`actor mismatch: run=${runBody.actorId} loop=${loop.actorId}`);
}
if (runBody.taskId !== loop.taskId) throw new Error("task mismatch");
if (runBody.status !== "approved" || runBody.passedInstitutions !== 6) {
  throw new Error(`run is not 6/6 approved: ${runBody.status} ${runBody.passedInstitutions}`);
}

const results = runBody.results || decision.results || [];
const refsByInstitution = new Map(results.map((r) => [r.institution, r.evidenceRefs || []]));
const pending = (loop.actions || []).filter(
  (a) => a.iteration === loop.currentIteration && a.status === "pending",
);
if (pending.length === 0) throw new Error("no pending actions to close");

const criteria = pending.map((a) => {
  const refs = refsByInstitution.get(a.institution) || [];
  if (refs.length === 0) throw new Error(`no evidenceRefs for institution ${a.institution}`);
  return { actionId: a.id, evidenceHashes: refs };
});

const payload = { actorId: loop.actorId, runId: RUN_ID, criteria };
await fs.writeFile(
  path.join(DIR, "loop-attempt-request.json"),
  JSON.stringify({
    executedBy: "cursor-agent",
    subjectActorId: loop.actorId,
    note: "registration of remediation approved run; no new evidence produced here",
    payload,
  }, null, 2),
  "utf8",
);

const resp = await fetch(`${AX}/api/verification/loops/${LOOP_ID}/attempts`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const body = await resp.json();
await fs.writeFile(
  path.join(DIR, "loop-attempt-response.json"),
  JSON.stringify(body, null, 2),
  "utf8",
);
console.log(
  "HTTP",
  resp.status,
  "loop status:",
  body.status,
  "iteration:",
  body.currentIteration,
  "latestRunId:",
  body.latestRunId,
);
if (body.code) console.log("code:", body.code, body.message || body.reason || "");
if (body.status !== "completed") process.exitCode = 2;
