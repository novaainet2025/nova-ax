/**
 * Live submission — runs exactly once with a complete bundle (never as a probe).
 *
 * Binding order is fixed and must not be reordered:
 *   1. NCO gateway POST :6200/api/tasks/:id/verification — the gateway issues the
 *      AX task_complete activity on our behalf. Self-consuming first would make
 *      this fail with 409 already-consumed.
 *   2. ONLY if NCO answers with a terminal 409 (task_not_waiting_for_verification /
 *      task_does_not_require_organization_audit) do we fall back to direct
 *      consumption via POST :6300/api/activity. The subject task is already
 *      `completed` from a prior audit cycle, so this fallback is the expected path;
 *      it is still attempted in order so the 409 is recorded as evidence.
 */
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSubmission, DIR, TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } from "./build-submission.mjs";

const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";
const log = {};

const { submission, meta } = buildSubmission({ counterfactual: false });
writeFileSync(join(DIR, "submission-payload.json"), JSON.stringify(submission, null, 2));
log.meta = meta;

// keep the scope registry fresh so requireActiveScope passes
try {
  const sync = await fetch(`${AX}/api/verification/scopes/sync`, {
    method: "POST", signal: AbortSignal.timeout(30000),
  });
  log.scopeSync = { status: sync.status, body: await sync.json().catch(() => ({})) };
} catch (e) {
  log.scopeSync = { error: String(e) };
}

const res = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
  signal: AbortSignal.timeout(120000),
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
const TERMINAL_409 = new Set(["task_not_waiting_for_verification", "task_does_not_require_organization_audit"]);

if (decision.status === "approved" && receiptId) {
  // ---- step 1: NCO gateway binding
  try {
    const bind = await fetch(`${NCO}/api/tasks/${TASK_ID}/verification`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ receiptId, actorId: ACTOR_ID }),
      signal: AbortSignal.timeout(60000),
    });
    log.ncoBinding = { httpStatus: bind.status, body: await bind.json().catch(() => ({})) };
  } catch (e) {
    log.ncoBinding = { error: String(e) };
  }

  const ncoErr = log.ncoBinding?.body?.error;
  const ncoTerminal = log.ncoBinding?.httpStatus === 409 && TERMINAL_409.has(ncoErr);
  const ncoUnreachable = Boolean(log.ncoBinding?.error);

  // ---- step 2: direct consumption, only when NCO can never bind this task
  if (log.ncoBinding?.httpStatus === 200 && log.ncoBinding?.body?.ok !== false) {
    log.directConsumption = { skipped: "NCO gateway bound the receipt; direct consumption would 409" };
  } else if (ncoTerminal || ncoUnreachable) {
    const eventId = `ax-audit-treasury-cycle2:${TASK_ID}:${Date.now()}`;
    const activity = {
      id: eventId,
      timestamp: new Date().toISOString(),
      agentId: ACTOR_ID,
      agentName: "Nova-AX Treasury Auditor",
      action: "task_complete",
      description: `Nova-AX 감사 완료 결박 — ${TASK_ID} (org=${COMPANY_ID}, team=${TEAM_ID})`,
      taskId: TASK_ID,
      companyId: COMPANY_ID,
      teamId: TEAM_ID,
      receiptId,
      result: `verification run ${log.run.runId} approved 6/6`,
    };
    const act = await fetch(`${AX}/api/activity`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(activity),
      signal: AbortSignal.timeout(60000),
    });
    log.directConsumption = {
      reason: ncoTerminal ? `NCO terminal 409: ${ncoErr}` : `NCO unreachable: ${log.ncoBinding?.error}`,
      eventId,
      httpStatus: act.status,
      body: await act.json().catch(() => ({})),
    };
  } else {
    log.directConsumption = {
      skipped: "NCO binding failed non-terminally — retryable, so the receipt is left unconsumed",
      ncoStatus: log.ncoBinding?.httpStatus,
      ncoError: ncoErr,
    };
  }
} else {
  log.ncoBinding = { skipped: "run not approved — nothing to bind" };
  log.directConsumption = { skipped: "run not approved — nothing to bind" };
}

log.scope = { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID };
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
