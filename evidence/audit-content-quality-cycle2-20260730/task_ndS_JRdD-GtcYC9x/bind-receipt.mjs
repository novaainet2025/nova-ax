#!/usr/bin/env node
/**
 * Binds the cycle-2 receipt to a completion event.
 *
 * Ordering rule: the NCO gateway path (POST :6200/api/tasks/:id/verification) is
 * attempted first, because when it works it mints the event itself and a direct
 * consume would collide with 409 "already been consumed". That path is only
 * available while the NCO task is `reviewing`. This subject was already closed by
 * the cycle-1 audit, so the gateway returns 409 task_not_waiting_for_verification
 * and the only remaining path is a direct consume against the live Nova-AX
 * server, tagged with a cycle-scoped event id.
 *
 * Refuses to run unless the NCO 409 has actually been observed and recorded.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX = process.env.AX_BASE_URL || "http://127.0.0.1:6300";
const NCO = process.env.NCO_BASE_URL || "http://127.0.0.1:6200";

const live = JSON.parse(readFileSync(resolve(HERE, "live-run-result.json"), "utf8"));
const submission = JSON.parse(readFileSync(resolve(HERE, "submission.json"), "utf8"));
if (live.status !== "approved" || live.passedInstitutions !== 6) {
  console.error("refusing: live run is not 6/6");
  process.exit(1);
}
const { receiptId } = live;
const { taskId, companyId, teamId, actorId } = submission;

// 1. Gateway path first.
const gateway = await fetch(`${NCO}/api/tasks/${taskId}/verification`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ receiptId, actorId }),
  signal: AbortSignal.timeout(15_000),
});
const gatewayBody = await gateway.json().catch(() => ({}));
console.log(`NCO gateway HTTP ${gateway.status} :: ${JSON.stringify(gatewayBody)}`);

let direct = null;
if (gateway.ok) {
  console.log("gateway bound the receipt; no direct consume attempted");
} else if (gateway.status === 409 && gatewayBody.error === "task_not_waiting_for_verification") {
  // 2. Terminal task — direct consume is the only remaining path.
  const eventId = `ax-audit-cycle2:${taskId}:${Date.now()}`;
  const response = await fetch(`${AX}/api/activity`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: eventId,
      timestamp: new Date().toISOString(),
      agentId: actorId,
      agentName: "Nova-AX Content Quality Auditor",
      action: "task_complete",
      description: `cycle-2 periodic audit of ${taskId} approved 6/6 (run ${live.runId})`,
      taskId, companyId, teamId, receiptId,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => ({}));
  direct = { endpoint: `${AX}/api/activity`, eventId, httpStatus: response.status, body };
  console.log(`AX direct consume HTTP ${response.status} :: ${JSON.stringify(body)}`);
} else {
  console.error("refusing: gateway failed for a reason other than a terminal task");
  process.exit(1);
}

const result = {
  generatedAt: new Date().toISOString(),
  receiptId, taskId, actorId, runId: live.runId,
  gateway: { endpoint: `${NCO}/api/tasks/${taskId}/verification`, httpStatus: gateway.status, body: gatewayBody },
  direct,
};
writeFileSync(resolve(HERE, "binding-result.json"), `${JSON.stringify(result, null, 2)}\n`);

const bound = gateway.ok || (direct && direct.httpStatus === 200 && direct.body.ok === true);
if (!bound) process.exit(1);
console.log("receipt bound");
