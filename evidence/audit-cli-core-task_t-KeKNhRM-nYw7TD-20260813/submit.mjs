#!/usr/bin/env node
/**
 * Live submission for task_t-KeKNhRM-nYw7TD (2026-08-13 team routine audit).
 *
 * Binding order:
 *   1. POST :6300/api/verification/runs → expect 6/6 approved + receiptId
 *   2. NCO POST :6200/api/tasks/:id/verification → completion bind (task is live, status=reviewing)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";
const TASK_ID = "task_t-KeKNhRM-nYw7TD";
const ACTOR_ID = "claude-code-audit";
const log = {};

const submission = JSON.parse(readFileSync(join(DIR, "submission-payload.json"), "utf8"));

const offTarget = submission.measurements.filter((m) =>
  m.direction === "higher_is_better" ? m.current < m.target : m.current > m.target,
);
if (offTarget.length || !submission.requirements.every((r) => r.satisfied) || !submission.optimization.regressionGuardPassed) {
  log.aborted = {
    reason: "pre-flight guard: bundle not clean",
    offTarget: offTarget.map((m) => ({ name: m.name, current: m.current, target: m.target })),
  };
  writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
  console.log(JSON.stringify(log, null, 2));
  process.exit(2);
}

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
    institution: r.institution, passed: r.passed, failures: r.failures,
  })),
};

if (decision.status === "approved" && decision.receiptId && decision.passedInstitutions === 6) {
  try {
    const bind = await fetch(`${NCO}/api/tasks/${TASK_ID}/verification`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ receiptId: decision.receiptId, actorId: ACTOR_ID }),
      signal: AbortSignal.timeout(60000),
    });
    log.ncoBinding = { httpStatus: bind.status, body: await bind.json().catch(() => ({})) };
  } catch (e) {
    log.ncoBinding = { error: String(e) };
  }
} else {
  log.ncoBinding = { skipped: "run not approved" };
}

log.scope = { taskId: TASK_ID, companyId: submission.companyId, teamId: submission.teamId, actorId: ACTOR_ID };
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2) + "\n");
console.log(JSON.stringify(log, null, 2));
