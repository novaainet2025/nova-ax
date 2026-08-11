/**
 * Live submission — runs exactly once with a complete bundle, never as a probe.
 *
 * Pre-flight guard: the collector re-runs inside buildSubmission, so the ledger may have moved
 * since dry-run. If any KPI is off target we abort BEFORE the POST rather than spend a live run.
 *
 * Binding order is fixed and must not be reordered:
 *   1. NCO gateway POST :6200/api/tasks/:id/verification — the gateway would issue the AX
 *      task_complete activity on our behalf. Self-consuming first makes this fail 409.
 *   2. Before falling back to direct consumption, re-query verification_receipt_consumptions +
 *      verification_audit completion_accepted directly (T1, not a memory claim) — if some other
 *      process bound this subject between collector run and now, do NOT self-consume a duplicate
 *      per [[project_ax_duplicate_completion_replay_requeues_directive]].
 *   3. ONLY if NCO answers with a terminal status AND no prior binding is confirmed do we fall
 *      back to direct consumption via POST :6300/api/activity.
 *
 * F1/F6 established the subject row does NOT exist live (0 rows, 404 "Task not found") and no
 * prior verification_runs/receipts exist for it. Its verification_directive (vdir_7362ae32) is
 * status=dispatched, attempt_count=20 — alive (not cancelled), so self-consumption is the correct
 * action per [[project_ax_self_consume_criterion_is_directive_liveness]] once NCO binding is
 * confirmed terminal, per [[project_ax_bind_via_nco_not_self_consume]] and
 * [[project_ax_dispatched_directive_worker_task_can_be_this_audit_session]]. Must run from the
 * main session shell: a delegated sandbox cannot open a loopback connection to
 * 127.0.0.1:6200/6300 and the receipt would be left unconsumed.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSubmission, DIR, TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } from "./build-submission.mjs";

const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const log = {};

function axQuery(sql) {
  const out = execFileSync("sqlite3", ["-json", AX_DB, sql], { encoding: "utf8" });
  return out.trim() ? JSON.parse(out) : [];
}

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
  const ncoTerminal = (log.ncoBinding?.httpStatus === 409 && TERMINAL_409.has(ncoErr))
    || (log.ncoBinding?.httpStatus === 404 && ncoErr === "task_not_found");
  const ncoUnreachable = Boolean(log.ncoBinding?.error);

  // ---- step 2: T1 pre-check — has some other process bound this subject since collector ran?
  const priorConsumptions = axQuery(`SELECT vrc.id, vrc.receipt_id, vrc.event_id, vrc.consumed_at
    FROM verification_receipt_consumptions vrc
    JOIN verification_receipts vr ON vr.id = vrc.receipt_id
    WHERE vr.task_id = '${TASK_ID}' AND vr.company_id = '${COMPANY_ID}' AND vr.team_id = '${TEAM_ID}'
      AND vr.id != '${receiptId}'
    ORDER BY vrc.consumed_at`);
  const priorCompletionAccepted = axQuery(`SELECT event_type, receipt_id, created_at
    FROM verification_audit WHERE task_id = '${TASK_ID}' AND event_type = 'completion_accepted'
    ORDER BY created_at`);
  const alreadyTerminallyBound = priorConsumptions.length >= 1 && priorCompletionAccepted.length >= 1;
  log.priorBindingCheck = { priorConsumptions, priorCompletionAccepted, alreadyTerminallyBound };

  // ---- step 3: direct consumption, only when NCO can never bind this task AND no prior binding exists
  if (log.ncoBinding?.httpStatus === 200 && log.ncoBinding?.body?.ok !== false) {
    log.directConsumption = { skipped: "NCO gateway bound the receipt; direct consumption would 409" };
  } else if (alreadyTerminallyBound) {
    log.directConsumption = {
      skipped: "subject was terminally bound by another process between collector run and this submit (T1 recheck) — self-consuming a duplicate would risk reopening the directive per project_ax_duplicate_completion_replay_requeues_directive",
      priorBinding: log.priorBindingCheck,
      thisReceiptLeftUnconsumed: receiptId,
    };
  } else if (ncoTerminal || ncoUnreachable) {
    const eventId = `ax-audit-computer-use-assurance:${TASK_ID}:${Date.now()}`;
    const activity = {
      id: eventId,
      timestamp: new Date().toISOString(),
      agentId: ACTOR_ID,
      agentName: "Nova-AX Computer-Use Assurance Directive Audit Verifier",
      action: "task_complete",
      description: `Nova-AX 감사 완료 결박 — ${TASK_ID} (org=${COMPANY_ID}, team=${TEAM_ID})`,
      taskId: TASK_ID,
      companyId: COMPANY_ID,
      teamId: TEAM_ID,
      receiptId,
      result: `verification run ${log.run.runId} approved 6/6; NCO gateway binding terminal (${log.ncoBinding?.httpStatus} ${ncoErr}) — bound via direct AX consumption`,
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
  log.ncoBinding = { skipped: "run not approved 6/6 — nothing to bind" };
  log.directConsumption = { skipped: "run not approved 6/6 — nothing to bind" };
}

log.scope = { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID };
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
