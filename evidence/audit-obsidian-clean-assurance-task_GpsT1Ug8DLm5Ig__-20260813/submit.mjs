#!/usr/bin/env node
/**
 * Live submission for org_obsidian-data-quality / team_obsidian-clean-assurance
 * (self-referential audit; subjectTaskId is null on the directive, so the audit worker's own
 * live task id is used as the subject: task_GpsT1Ug8DLm5Ig__).
 *
 * Binding order (per directive instructions):
 *   1. POST :6300/api/verification/runs -> expect 6/6 approved + receiptId
 *   2. POST :6300/api/activity with action=task_complete to consume the receipt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const DIR = dirname(fileURLToPath(import.meta.url));
const AX = "http://127.0.0.1:6300";
const TASK_ID = "task_GpsT1Ug8DLm5Ig__";
const COMPANY_ID = "org_obsidian-data-quality";
const TEAM_ID = "team_obsidian-clean-assurance";
const ACTOR_ID = "claude-code-audit";
const log = {};

const dryRun = JSON.parse(readFileSync(join(DIR, "dry-run-result.json"), "utf8"));
if (!dryRun.safeToSubmit) {
  log.aborted = { reason: "dry-run guard: safeToSubmit is false", dryRun };
  writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2) + "\n");
  console.log(JSON.stringify(log, null, 2));
  process.exit(2);
}

const submission = JSON.parse(readFileSync(join(DIR, "submission-payload.json"), "utf8"));

const res = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
  signal: AbortSignal.timeout(120000),
});
const decision = await res.json();
writeFileSync(join(DIR, "verification-response.json"), JSON.stringify(decision, null, 2) + "\n");
log.run = {
  httpStatus: res.status,
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId: decision.receiptId || null,
  results: (decision.results || []).map((r) => ({
    institution: r.institution,
    passed: r.passed,
    failures: r.failures,
  })),
};

if (decision.status === "approved" && decision.receiptId && decision.passedInstitutions === 6) {
  const activityPayload = {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    agentId: ACTOR_ID,
    agentName: "Claude Code Audit",
    action: "task_complete",
    description: `org_obsidian-data-quality/team_obsidian-clean-assurance routine audit — 6/6 approved, receipt ${decision.receiptId} consumed for task ${TASK_ID}`,
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    receiptId: decision.receiptId,
  };
  try {
    const bind = await fetch(`${AX}/api/activity`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(activityPayload),
      signal: AbortSignal.timeout(60000),
    });
    const bindBody = await bind.json().catch(() => ({}));
    log.activityBinding = { httpStatus: bind.status, request: activityPayload, response: bindBody };
  } catch (e) {
    log.activityBinding = { error: String(e) };
  }
} else {
  log.activityBinding = { skipped: "run not approved" };
}

log.scope = { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID };
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2) + "\n");
console.log(JSON.stringify(log, null, 2));
