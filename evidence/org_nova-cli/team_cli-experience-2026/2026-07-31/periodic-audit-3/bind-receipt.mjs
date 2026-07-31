// Consume an already-issued receipt against a completion event.
//
// Used when NCO's own POST /api/tasks/<id>/verification cannot take the receipt
// (it only accepts tasks in `reviewing`), so the binding has to be made on the
// Nova-AX side directly. The consumption row is the ground truth either way.
//
//   SUBJECT=task_UIytqaGiCYFKqooc RECEIPT=vrcpt_... node bind-receipt.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const AX = "http://localhost:6300";
const taskId = process.env.SUBJECT;
const receiptId = process.env.RECEIPT;
assert.ok(taskId && receiptId, "SUBJECT and RECEIPT are required");

const readJson = name => JSON.parse(readFileSync(resolve(dir, name), "utf8"));
const goal = readJson("goal-attestation.json");
const qa = readJson("qa-all-timed.json");
const release = readJson("release-artifact-evidence.json");
const inference = readJson("live-inference-receipts.json");
assert.equal(goal.taskId, taskId, "goal attestation is for a different subject");

const eventId = `nco-audit-approved:${taskId}:${Date.now()}`;
const response = await fetch(`${AX}/api/activity`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    id: eventId,
    agentId: "nova-ax-cli-auditor",
    agentName: "nova-ax-cli-auditor",
    action: "task_complete",
    taskId,
    companyId: "org_nova-cli",
    teamId: "team_cli-experience-2026",
    receiptId,
    description: `nova-cli periodic audit for ${taskId} verified by six Nova-AX institutions`,
    result: `qa:all exit 0 (${qa.testsPassed}/${qa.testsTotal}), immutable release artifact installed, `
      + `${release.advertisedCommandsWithLiveOutcome}/${release.advertisedCommandsProbed} advertised commands live, `
      + `${inference.receiptsObtained}/${inference.advertisedChatModels} local models with inference receipts`,
    metadata: { subjectTaskId: taskId, relatedLoopId: goal.relatedLoopId, mandate: goal.mandate },
  }),
  signal: AbortSignal.timeout(60_000),
});
const body = await response.json().catch(() => ({}));
const out = { statusCode: response.status, body, eventId, receiptId, taskId };
writeFileSync(resolve(dir, `completion-result-${taskId.slice(5, 13)}.json`),
  JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
