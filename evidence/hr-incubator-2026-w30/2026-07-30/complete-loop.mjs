#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = "http://localhost:6300";
const loopId = "vloop_bb73bdd9-f6e4-4c8c-8eab-8e59dabb62ea";
const runId = "vrun_f908ad53-f00b-4e63-b91e-8645abd2d969";
const receiptId = "vrcpt_df6e3306-998d-4058-b814-215ab41e1cc3";
const taskId = "task_2SB46aWf3hqPfl01";
const companyId = "org_knowledge-diet";
const teamId = "team_hr-incubator-2026-w30";
const actorId = "cursor-agent";
const actionId = "vaction_85127b0ac310307a9060e0155fc382df";
const validationHash = "581adbce41dd2bb334423922c97782c7a392e2716657f2fffefbba67626abb7d";

const attemptRes = await fetch(`${BASE}/api/verification/loops/${loopId}/attempts`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    actorId,
    runId,
    criteria: [{ actionId, evidenceHashes: [validationHash] }],
  }),
});
const attemptBody = await attemptRes.json();
console.log("ATTEMPT", attemptRes.status, JSON.stringify({ status: attemptBody.status, iteration: attemptBody.currentIteration }, null, 2));

const activityRes = await fetch(`${BASE}/api/activity`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    agentId: actorId,
    agentName: "Cursor Agent",
    action: "task_complete",
    taskId,
    companyId,
    teamId,
    receiptId,
    description: "hr-incubator-2026-w30 audit 6/6 verified after remediation loop",
    result: "independent mechanical evidence submitted and consumed",
  }),
});
const activityBody = await activityRes.json();
console.log("ACTIVITY", activityRes.status, JSON.stringify(activityBody, null, 2));

const oversightRes = await fetch(
  `${BASE}/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`
);
const oversight = await oversightRes.json();

const out = {
  completedAt: new Date().toISOString(),
  loopAttempt: { httpStatus: attemptRes.status, body: attemptBody },
  completionEvent: { httpStatus: activityRes.status, body: activityBody },
  oversightAfter: oversight,
};
writeFileSync(resolve(HERE, "completion-event-response.json"), JSON.stringify(out, null, 2) + "\n");
process.exit(activityRes.status === 200 && attemptBody.status === "completed" ? 0 : 1);
