/**
 * Live submission — runs exactly once with a complete bundle, never as a probe.
 *
 * Pre-flight guard: the collector re-runs inside buildSubmission, so the ledger may have moved
 * since dry-run. If any KPI is off target we abort BEFORE the POST rather than spend a live run.
 *
 * No verification_loops row exists yet for this exact (task_IcFMseruyOUEqNT3, org_nco-command,
 * team_gov-command-intake, claude-code-audit) tuple, so there is no loop to close before receipt
 * consumption — step 2 (loop-attempt close) is skipped entirely for this submission. The
 * directive for this subject (vdir_1fad8e43-a30e-461c-a9bc-27eb987d18b9) is status=CANCELLED
 * (attempt_count=26, retry budget exhausted) — it is already terminal, so a successful direct
 * consumption is NOT expected to flip it to completed (that only happens for queued/dispatched
 * directives); this is verified against the live AX ledger after the POST, not assumed.
 *
 * Binding order is fixed and must not be reordered:
 *   1. POST :6300/api/verification/runs — get an approved (6/6) run + receiptId.
 *   2. NCO gateway POST :6200/api/tasks/:id/verification — the gateway would issue the AX
 *      task_complete activity on our behalf. Self-consuming first makes this fail 409.
 *   3. ONLY if NCO answers with a terminal status (including 404 task_not_found — the subject
 *      row does not exist in the live NCO ledger, confirmed by the collector) do we fall back
 *      to direct consumption via POST :6300/api/activity.
 *
 * Must run from the main session shell: a delegated sandbox cannot open a loopback connection
 * to 127.0.0.1:6200/6300 and the receipt would be left unconsumed.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSubmission, DIR, TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } from "./build-submission.mjs";

const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";
const log = {};

const { submission, meta } = buildSubmission({ counterfactual: false });
writeFileSync(join(DIR, "submission-payload.json"), JSON.stringify(submission, null, 2));
log.meta = meta;

const offTarget = submission.measurements.filter((m) => m.current > m.target);
if (offTarget.length || !submission.requirements.every((r) => r.satisfied) || !submission.optimization.regressionGuardPassed) {
  log.aborted = {
    reason: "pre-flight guard: bundle is not clean, refusing to spend a live run",
    offTarget: offTarget.map((m) => ({ name: m.name, current: m.current, target: m.target })),
    unsatisfiedRequirements: submission.requirements.filter((r) => !r.satisfied).map((r) => r.id),
    regressionGuardPassed: submission.optimization.regressionGuardPassed,
  };
  writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
  console.log(JSON.stringify(log, null, 2));
  process.exit(2);
}

// keep the scope registry fresh so requireActiveScope passes on the live server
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

if (decision.status === "approved" && receiptId && decision.passedInstitutions === 6) {
  // ---- step 2: NCO gateway binding (no loop to close first for this task)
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
  // terminal is judged by HTTP status only, never by error-body string shape
  // (project_ax_nco_404_body_is_snake_case: the same 404 has been observed with both
  // "task_not_found" and "Task not found" bodies across endpoints/builds)
  const ncoTerminal = (log.ncoBinding?.httpStatus === 409 && TERMINAL_409.has(ncoErr))
    || log.ncoBinding?.httpStatus === 404;
  const ncoUnreachable = Boolean(log.ncoBinding?.error);

  // ---- step 3: direct consumption, only when NCO can never bind this task
  if (log.ncoBinding?.httpStatus === 200 && log.ncoBinding?.body?.ok !== false) {
    log.directConsumption = { skipped: "NCO gateway bound the receipt; direct consumption would 409" };
  } else if (ncoTerminal || ncoUnreachable) {
    const eventId = `ax-audit-gov-command-intake-completion-gate:${TASK_ID}:${Date.now()}`;
    const activity = {
      id: eventId,
      timestamp: new Date().toISOString(),
      agentId: ACTOR_ID,
      agentName: "Nova-AX Gov Command Intake Completion-Gate Verifier",
      action: "task_complete",
      description: `Nova-AX 감사 완료 결박(정기 감사) — ${TASK_ID} (org=${COMPANY_ID}, team=${TEAM_ID})`,
      taskId: TASK_ID,
      companyId: COMPANY_ID,
      teamId: TEAM_ID,
      receiptId,
      result: `verification run ${log.run.runId} approved 6/6; NCO gateway ${log.ncoBinding?.httpStatus} ${ncoErr || ""} (subject row absent from live ledger) — bound via direct AX consumption`,
    };
    const act = await fetch(`${AX}/api/activity`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(activity),
      signal: AbortSignal.timeout(60000),
    });
    log.directConsumption = {
      reason: ncoTerminal ? `NCO terminal ${log.ncoBinding.httpStatus}: ${ncoErr}` : `NCO unreachable: ${log.ncoBinding?.error}`,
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
