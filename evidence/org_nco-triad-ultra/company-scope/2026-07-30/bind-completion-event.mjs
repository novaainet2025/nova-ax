#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const decision = JSON.parse(readFileSync(join(HERE, "verification-decision.json"), "utf8")).decision;
const submission = JSON.parse(readFileSync(join(HERE, "verification-submission.json"), "utf8"));

if (decision.status !== "approved" || decision.passedInstitutions !== 6 || !decision.receiptId) {
  console.log(JSON.stringify({
    skipped: true,
    reason: "decision not approved 6/6 with receiptId",
    status: decision.status,
    passedInstitutions: decision.passedInstitutions,
    receiptId: decision.receiptId || null,
  }, null, 2));
  process.exit(0);
}

const event = {
  agentId: submission.actorId,
  agentName: "Supreme Verification Commander (cursor-agent)",
  action: "task_complete",
  description: "org_nco-triad-ultra company-scope six-institution audit: 6/6 approved on machine evidence",
  taskId: submission.taskId,
  companyId: submission.companyId,
  teamId: submission.teamId,
  receiptId: decision.receiptId,
  result: "success",
  metadata: {
    verificationRunId: decision.runId,
    artifactSha256: submission.artifact.expectedSha256,
    evidenceDir: HERE,
  },
};

const response = await fetch("http://127.0.0.1:6300/api/activity", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(event),
});
const body = await response.json();
writeFileSync(join(HERE, "completion-event-response.json"), JSON.stringify({
  httpStatus: response.status, event, response: body, boundAt: new Date().toISOString(),
}, null, 2));
console.log(JSON.stringify({ httpStatus: response.status, response: body }, null, 2));
