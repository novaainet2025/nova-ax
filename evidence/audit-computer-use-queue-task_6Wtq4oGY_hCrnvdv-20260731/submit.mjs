/**
 * Live submission — runs exactly once with a complete bundle, never as a probe.
 * An empty or partial POST to /api/verification/runs leaves a rejected run in the
 * ledger and opens a remediation loop, so this file is only executed after
 * dry-run.mjs reports honest 6/6 and counterfactual rejected.
 *
 * Binding: the NCO gateway (POST :6200/api/tasks/:id/verification) issues the AX
 * `task_complete` activity on our behalf. This harness therefore does NOT POST
 * :6300/api/activity itself — self-consuming first makes the NCO binding fail with
 * 409 already-consumed. Only if NCO returns a terminal 409 (task not in `reviewing`,
 * or task not subject to organization audit) do we fall back to direct consumption,
 * otherwise the receipt would be orphaned.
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

// keep the scope registry fresh so requireActiveScope passes on the live authority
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

  const terminal409 = bind.status === 409
    && ["task_not_waiting_for_verification", "task_does_not_require_organization_audit"].includes(bindBody.error);
  if (terminal409) {
    // NCO path is permanently closed for this task; consume directly or the
    // receipt stays orphaned with no alert of its own.
    const act = await fetch(`${AX}/api/activity`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "task_complete",
        agentId: ACTOR_ID,
        taskId: TASK_ID,
        companyId: COMPANY_ID,
        teamId: TEAM_ID,
        receiptId,
        eventId: `ax-audit-computer-use-queue:${TASK_ID}:${Date.now()}`,
      }),
    });
    log.directConsumption = { httpStatus: act.status, body: await act.json().catch(() => ({})) };
  }
} else {
  log.ncoBinding = { skipped: "run not approved — nothing to bind" };
}

log.scope = { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID };
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
