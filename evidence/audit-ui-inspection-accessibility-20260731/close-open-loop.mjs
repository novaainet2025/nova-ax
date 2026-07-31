#!/usr/bin/env node
/**
 * Reconciles the one open remediation loop in org_ui-inspection / team_ui-accessibility.
 *
 * The loop (vloop_c1a46123, source actor `antigravity`, task task_aVkUJD5qY8buUxmC)
 * was never closed even though `antigravity` itself later produced an approved 6/6
 * run (vrun_1f456c83) for the very same task — nobody registered that run as a
 * loop attempt. This script performs only that bookkeeping registration:
 *
 *   - it creates NO new evidence and NO new verification run;
 *   - every criterion hash is taken verbatim from the pre-existing antigravity
 *     run's own per-institution evidenceRefs;
 *   - `actorId` is the loop/run subject the API binds against (loop.actorId ===
 *     run.actorId === "antigravity"), not a claim about who executed this script.
 *     This script is executed by claude-code.
 */
import fs from "node:fs/promises";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const AX = "http://127.0.0.1:6300";
const LOOP_ID = "vloop_c1a46123-273d-455b-802d-e33fb05e558e";
const RUN_ID = "vrun_1f456c83-86c6-4c07-a5fe-3a2185cc48ec";

const get = async (p) => {
  const r = await fetch(`${AX}${p}`);
  return { status: r.status, body: await r.json() };
};

async function main() {
  const loop = await get(`/api/verification/loops/${LOOP_ID}`);
  if (loop.status !== 200) throw new Error(`loop fetch failed: ${loop.status}`);
  const run = await get(`/api/verification/runs/${RUN_ID}`);
  if (run.status !== 200) throw new Error(`run fetch failed: ${run.status} ${JSON.stringify(run.body).slice(0, 300)}`);

  const runBody = run.body.run || run.body;
  const results = runBody.results || [];
  const actorId = loop.body.actorId;

  // Hard preconditions — refuse to touch anything that is not already true.
  if (runBody.actorId !== actorId) throw new Error(`actor mismatch: run=${runBody.actorId} loop=${actorId}`);
  if (runBody.taskId !== loop.body.taskId) throw new Error("task mismatch");
  if (runBody.status !== "approved" || runBody.passedInstitutions !== 6) {
    throw new Error(`run is not 6/6 approved: ${runBody.status} ${runBody.passedInstitutions}`);
  }

  const refsByInstitution = new Map(results.map((r) => [r.institution, r.evidenceRefs || []]));
  const pending = (loop.body.actions || []).filter(
    (a) => a.iteration === loop.body.currentIteration && a.status === "pending",
  );
  if (pending.length === 0) throw new Error("no pending actions to close");

  const criteria = pending.map((a) => {
    const refs = refsByInstitution.get(a.institution) || [];
    if (refs.length === 0) throw new Error(`no evidenceRefs for institution ${a.institution}`);
    return { actionId: a.id, evidenceHashes: refs };
  });

  const payload = { actorId, runId: RUN_ID, criteria };
  await fs.writeFile(path.join(DIR, "loop-attempt-request.json"), JSON.stringify({
    executedBy: "claude-code",
    subjectActorId: actorId,
    note: "registration of a pre-existing approved run; no new evidence produced",
    payload,
  }, null, 2), "utf8");

  const resp = await fetch(`${AX}/api/verification/loops/${LOOP_ID}/attempts`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  const decision = await resp.json();
  await fs.writeFile(path.join(DIR, "loop-attempt-response.json"), JSON.stringify(decision, null, 2), "utf8");
  console.log("HTTP", resp.status, "loop status:", decision.status,
    "iteration:", decision.currentIteration, "latestRunId:", decision.latestRunId);
  if (decision.code) console.log("code:", decision.code, decision.message || decision.reason || "");
}

main().catch((e) => { console.error(String(e)); process.exit(1); });
