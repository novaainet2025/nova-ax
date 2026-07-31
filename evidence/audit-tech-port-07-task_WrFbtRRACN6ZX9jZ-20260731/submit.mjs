/**
 * Live submission — runs exactly once with a complete bundle (never as a probe).
 * Binding path: NCO gateway (POST :6200/api/tasks/:id/verification), which issues
 * the AX task_complete activity on our behalf. The harness deliberately does NOT
 * POST :6300/api/activity itself; self-consuming first would make the NCO binding
 * fail with 409 already-consumed. Only if NCO returns a terminal 409 do we fall
 * back to direct consumption.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSubmission, DIR, TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } from "./build-submission.mjs";

const AX = "http://localhost:6300";
const NCO = "http://localhost:6200";
const log = {};

const { submission, meta } = buildSubmission({ counterfactual: false });
writeFileSync(join(DIR, "submission-payload.json"), JSON.stringify(submission, null, 2));
log.meta = meta;

// keep the scope registry fresh so requireActiveScope passes
const sync = await fetch(`${AX}/api/verification/scopes/sync`, { method: "POST" });
log.scopeSync = { status: sync.status, body: await sync.json().catch(() => ({})) };

const res = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
});
const decision = await res.json();
writeFileSync(join(DIR, "verification-response.json"), JSON.stringify(decision, null, 2));
log.run = {
  httpStatus: res.status,
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId: decision.receipt?.id || decision.receiptId || null,
  results: (decision.results || []).map((r) => ({ institution: r.institution, passed: r.passed, failures: r.failures })),
  remediationLoop: decision.remediationLoop?.loopId || decision.remediationLoop?.id || null,
};

const receiptId = log.run.receiptId;
if (decision.status === "approved" && receiptId) {
  const bind = await fetch(`${NCO}/api/tasks/${TASK_ID}/verification`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ receiptId, actorId: ACTOR_ID }),
  });
  const bindBody = await bind.json().catch(() => ({}));
  log.ncoBinding = { httpStatus: bind.status, body: bindBody };

  // terminal 409 from NCO means the gateway path is permanently closed for this
  // task; direct consumption is then the ONLY way to keep the receipt from
  // being orphaned. Any other outcome must not fall through.
  const terminal = bind.status === 409
    && ["task_not_waiting_for_verification", "task_does_not_require_organization_audit"]
      .includes(bindBody?.error);
  if (terminal) {
    const eventId = `ax-audit-tech-port-07-value-gate:${TASK_ID}:${Date.now()}`;
    const act = await fetch(`${AX}/api/activity`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: eventId,
        agentId: ACTOR_ID,
        agentName: ACTOR_ID,
        action: "task_complete",
        description: `Nova-AX 6/6 approved audit of ${TASK_ID}; binding via direct consumption after NCO terminal 409`,
        taskId: TASK_ID,
        companyId: COMPANY_ID,
        teamId: TEAM_ID,
        receiptId,
      }),
    });
    log.directConsumption = { eventId, httpStatus: act.status, body: await act.json().catch(() => ({})) };
  }
} else {
  log.ncoBinding = { skipped: "run not approved — nothing to bind" };
}

log.scope = { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID };
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
