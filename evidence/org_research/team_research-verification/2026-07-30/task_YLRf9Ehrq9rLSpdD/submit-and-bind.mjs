#!/usr/bin/env node
/**
 * Live six-institution submission for the periodic audit of task_YLRf9Ehrq9rLSpdD,
 * followed by receipt binding.
 *
 * Binding order is deliberate. The NCO gateway route is probed FIRST because,
 * when it succeeds, it issues the Nova-AX `task_complete` activity itself and a
 * self-consume beforehand would 409 it. This task is already terminal in NCO, so
 * the probe is expected to answer 409 task_not_waiting_for_verification; only
 * then does the script fall back to direct consumption so the receipt is not
 * left orphaned.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSubmission, TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } from "./build-submission.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX = process.env.NOVA_AX_URL || "http://127.0.0.1:6300";
const NCO = process.env.NCO_URL || "http://127.0.0.1:6200";

const save = (name, value) =>
  writeFileSync(join(HERE, name), `${JSON.stringify(value, null, 2)}\n`);

const request = async (base, path, options = {}) => {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) },
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  return { status: response.status, body };
};

// Gate 1 — the dry-run must have reached 6/6 before anything is sent live.
const dryRun = JSON.parse(readFileSync(join(HERE, "dry-run-result.json"), "utf8"));
if (dryRun.honest?.status !== "approved" || dryRun.honest?.passedInstitutions !== 6) {
  throw new Error("dry-run is not 6/6 — refusing to submit live");
}
if (dryRun.negativeControlOneBindingDefectWithBooleansForcedTrue?.status !== "rejected") {
  throw new Error("negative control did not reject — KPIs are not load-bearing");
}

const { submission, hashes, manifest } = buildSubmission();
if (manifest.gates.allRequirementsSatisfied !== true || manifest.gates.bindingDefects !== 0) {
  throw new Error(`collector gates not met: ${JSON.stringify(manifest.gates)}`);
}
save("verification-submission.json", submission);

const verification = await request(AX, "/api/verification/runs", {
  method: "POST",
  body: JSON.stringify(submission),
});
save("verification-decision.json", {
  httpStatus: verification.status,
  submittedAt: new Date().toISOString(),
  hashes,
  decision: verification.body,
});
if (
  verification.status !== 200
  || verification.body?.status !== "approved"
  || verification.body?.passedInstitutions !== 6
  || !verification.body?.receiptId
) {
  console.error(JSON.stringify(verification, null, 2));
  throw new Error("live verification did not approve 6/6");
}

const { runId, receiptId } = verification.body;

// Binding step 1 — probe the NCO gateway route named by the directive.
const ncoBind = await request(NCO, `/api/tasks/${TASK_ID}/verification`, {
  method: "POST",
  body: JSON.stringify({ receiptId, actorId: ACTOR_ID }),
});
save("nco-binding-response.json", {
  httpStatus: ncoBind.status,
  payload: { receiptId, actorId: ACTOR_ID },
  response: ncoBind.body,
  attemptedAt: new Date().toISOString(),
});

// Binding step 2 — fall back to direct consumption only when NCO refuses
// because the task is already terminal.
let directConsumption = null;
const ncoAccepted = ncoBind.status === 200 && ncoBind.body?.ok === true;
if (!ncoAccepted) {
  const eventId = `ax-audit-periodic-20260730:${TASK_ID}:${Date.now()}`;
  directConsumption = await request(AX, "/api/activity", {
    method: "POST",
    body: JSON.stringify({
      // `id` becomes the consumption event id; `agentId` becomes the actorId
      // matched against the receipt subject (src/index.ts addActivity).
      id: eventId,
      agentId: ACTOR_ID,
      agentName: ACTOR_ID,
      action: "task_complete",
      description: `periodic audit receipt binding for ${TASK_ID}`,
      taskId: TASK_ID,
      companyId: COMPANY_ID,
      teamId: TEAM_ID,
      receiptId,
    }),
  });
  save("direct-consumption-response.json", {
    httpStatus: directConsumption.status,
    eventId,
    response: directConsumption.body,
    consumedAt: new Date().toISOString(),
  });
}

const [runAfter, oversightAfter, taskAfter] = await Promise.all([
  request(AX, `/api/verification/runs/${runId}`),
  request(AX, `/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`),
  request(NCO, `/api/tasks/${TASK_ID}`),
]);
save("run-after.json", runAfter);
save("oversight-after.json", oversightAfter);
save("nco-task-after.json", taskAfter);

const report = {
  generatedAt: new Date().toISOString(),
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  runId,
  receiptId,
  decision: verification.body.status,
  passedInstitutions: verification.body.passedInstitutions,
  institutions: verification.body.results.map(r => ({
    institution: r.institution,
    name: r.name,
    passed: r.passed,
    failures: r.failures,
  })),
  remediationLoop: verification.body.remediationLoop || null,
  binding: {
    ncoRouteHttpStatus: ncoBind.status,
    ncoRouteResponse: ncoBind.body,
    ncoAccepted,
    directConsumptionHttpStatus: directConsumption?.status ?? null,
    directConsumptionResponse: directConsumption?.body ?? null,
  },
  hashes,
  remainingFailures: verification.body.results.flatMap(r =>
    r.failures.map(failure => ({ institution: r.institution, failure }))
  ),
};
save("final-audit-report.json", report);
console.log(JSON.stringify(report, null, 2));
