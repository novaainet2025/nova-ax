#!/usr/bin/env node
// Live submission: 6-institution run on AX (:6300), close any open remediation loop,
// then bind the receipt to the original NCO task (:6200).
// The NCO gateway is what posts the AX completion activity (action task_complete),
// so this script must NOT consume the receipt itself — doing so would 409 the bind.
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPayload, TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } from "./build-payload.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const AX = "http://localhost:6300";
const NCO = "http://localhost:6200";

const { payload, artifactPath, artifactSha256 } = buildPayload();
writeFileSync(resolve(__dirname, "submission-final.json"), JSON.stringify(payload, null, 2));

const out = { submittedAt: new Date().toISOString(), scope: { COMPANY_ID, TEAM_ID, TASK_ID, ACTOR_ID }, artifactPath, artifactSha256 };
const save = () => writeFileSync(resolve(__dirname, "audit-result.json"), JSON.stringify(out, null, 2));

// ---- 1. Verification run ----------------------------------------------------
const runRes = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const runBody = await runRes.json();
out.run = {
  httpStatus: runRes.status,
  runId: runBody.runId,
  decision: runBody.status,
  passedInstitutions: runBody.passedInstitutions,
  receiptId: runBody.receiptId,
  issuedAt: runBody.issuedAt,
  institutions: (runBody.results || []).map((r) => ({
    institution: r.institution, name: r.name, passed: r.passed, failures: r.failures,
  })),
  failures: (runBody.results || []).filter((r) => !r.passed).map((r) => ({ institution: r.institution, failures: r.failures })),
  remediationLoop: runBody.remediationLoop ?? null,
};
save();
console.log("RUN", JSON.stringify(out.run, null, 2));

if (runBody.status !== "approved" || runBody.passedInstitutions !== 6) {
  console.error("NOT 6/6 — stopping before bind.");
  process.exit(1);
}

// ---- 2. Close an open remediation loop for this task+actor, if any ----------
const loopsRes = await fetch(`${AX}/api/verification/loops?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`);
const loops = await loopsRes.json();
const openLoop = (Array.isArray(loops) ? loops : []).find(
  (l) => (l.status === "action_required" || l.status === "resubmitted") && l.taskId === TASK_ID && l.actorId === ACTOR_ID
);
out.openLoopFound = openLoop ? openLoop.loopId : null;
out.siblingLoops = (Array.isArray(loops) ? loops : [])
  .filter((l) => l.taskId === TASK_ID && l.actorId !== ACTOR_ID)
  .map((l) => ({ loopId: l.loopId, actorId: l.actorId, status: l.status }));

if (openLoop) {
  const pending = (openLoop.actions || []).filter(
    (a) => a.iteration === openLoop.currentIteration && a.status === "pending"
  );
  const criteria = pending.map((a) => {
    const result = (runBody.results || []).find((r) => r.institution === a.institution);
    const hash = result?.evidenceRefs?.[0];
    if (!hash) throw new Error(`no evidence reference for ${a.institution}`);
    return { actionId: a.id, evidenceHashes: [hash] };
  });
  const attemptRes = await fetch(`${AX}/api/verification/loops/${openLoop.loopId}/attempts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actorId: ACTOR_ID, runId: runBody.runId, criteria }),
  });
  const attemptBody = await attemptRes.json();
  out.loopAttempt = { loopId: openLoop.loopId, httpStatus: attemptRes.status, status: attemptBody.status, currentIteration: attemptBody.currentIteration };
  save();
  console.log("LOOP_ATTEMPT", JSON.stringify(out.loopAttempt, null, 2));
  if (attemptBody.status !== "completed") {
    console.error("loop attempt not completed — stopping before bind.");
    process.exit(2);
  }
}

// ---- 3. Bind receipt to the original NCO task ------------------------------
const bindRes = await fetch(`${NCO}/api/tasks/${TASK_ID}/verification`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ receiptId: runBody.receiptId, actorId: ACTOR_ID }),
});
const bindText = await bindRes.text();
let bindBody;
try { bindBody = JSON.parse(bindText); } catch { bindBody = bindText; }
out.binding = { httpStatus: bindRes.status, body: bindBody };
save();
console.log("BIND", JSON.stringify(out.binding, null, 2));

// ---- 4. Post-state ---------------------------------------------------------
out.oversightAfter = await (await fetch(`${AX}/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`)).json();
save();
console.log("RECEIPT", runBody.receiptId);
console.log("RUN_ID", runBody.runId);
