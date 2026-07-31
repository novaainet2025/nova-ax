#!/usr/bin/env node
/**
 * Bind the 6/6 receipt to a verified completion event. The Nova-AX activity
 * endpoint consumes the receipt itself — an invalid, already-spent, or
 * scope-mismatched receipt gets the event quarantined instead of recorded, so
 * acceptance here is the server's decision, not a claim made in this file.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const decision = JSON.parse(readFileSync(join(HERE, "closeout-decision.json"), "utf8")).decision;
const submission = JSON.parse(readFileSync(join(HERE, "closeout-submission.json"), "utf8"));

const event = {
  agentId: submission.actorId,
  agentName: "Supreme Verification Commander (claude-code)",
  action: "task_complete",
  description:
    "org_knowledge-diet / team_kd-quality-hygiene periodic scope audit round 3 closeout: enforcement controls verified, 6/6 approved on machine evidence",
  taskId: submission.taskId,
  companyId: submission.companyId,
  teamId: submission.teamId,
  receiptId: decision.receiptId,
  result: "success",
  metadata: {
    verificationRunId: decision.runId,
    artifactSha256: submission.artifact.expectedSha256,
    evidenceDir: HERE,
    carriedForwardFindings: ["kd-corpus-open-hygiene-defects","audit3-replay-probe-directive-discharged"],
  },
};

const response = await fetch("http://127.0.0.1:6300/api/activity", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(event),
});
const body = await response.json();
writeFileSync(join(HERE, "closeout-completion-event-response.json"), JSON.stringify({
  httpStatus: response.status, event, response: body, boundAt: new Date().toISOString(),
}, null, 2) + "\n");
console.log(JSON.stringify({ httpStatus: response.status, response: body }, null, 2));
