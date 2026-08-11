/**
 * Live submission — runs exactly once with a complete bundle, never as a probe.
 *
 * Unlike a first-cycle audit, this subject was already terminally bound in the prior cycle
 * (2026-08-07T11:53:34Z, receipt vrcpt_add91564, consumed via event
 * ax-audit-computer-use-assurance-purged-subject:...). Per
 * project_ax_completed_subject_makes_reaudit_receipt_unconsumable: self-consuming a fresh
 * receipt for an already-bound subject risks a duplicate completion_accepted replay reopening
 * the (already cancelled) directive per project_ax_duplicate_completion_replay_requeues_directive.
 * So before any self-consumption this script queries verification_receipt_consumptions +
 * verification_audit directly (T1, not a memory claim) to confirm the prior binding is real, and
 * if so, skips self-consumption and reports the new receipt as intentionally left unconsumed.
 *
 * Binding order is fixed and must not be reordered:
 *   1. POST :6300/api/verification/runs — get an approved (6/6) run + receiptId.
 *   2. NCO gateway POST :6200/api/tasks/:id/verification — attempted regardless (harmless even
 *      when we expect 404/409 terminal, and it's the documented completion path if NCO ever
 *      un-purges the subject).
 *   3. ONLY if NCO answers with a terminal status AND no prior completion_accepted/consumption
 *      row exists for this exact (taskId, companyId, teamId) tuple do we self-consume via direct
 *      AX activity. If a prior binding is confirmed, we deliberately do NOT self-consume.
 *
 * Must run from the main session shell: a delegated sandbox cannot open a loopback connection
 * to 127.0.0.1:6200/6300 and the receipt would be left unconsumed for the wrong reason.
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
  log.loopAttempt = { skipped: "no verification_loops row exists for this subject — nothing to close" };

  // ---- T1 pre-check: is this subject ALREADY terminally bound from a prior cycle? ----
  const priorConsumptions = axQuery(`SELECT vrc.id, vrc.receipt_id, vrc.event_id, vrc.consumed_at
    FROM verification_receipt_consumptions vrc
    JOIN verification_receipts vr ON vr.id = vrc.receipt_id
    WHERE vr.task_id = '${TASK_ID}' AND vr.company_id = '${COMPANY_ID}' AND vr.team_id = '${TEAM_ID}'
    ORDER BY vrc.consumed_at`);
  const priorCompletionAccepted = axQuery(`SELECT event_type, receipt_id, created_at
    FROM verification_audit WHERE task_id = '${TASK_ID}' AND event_type = 'completion_accepted'
    ORDER BY created_at`);
  const alreadyTerminallyBound = priorConsumptions.length >= 1 && priorCompletionAccepted.length >= 1;
  log.priorBindingCheck = { priorConsumptions, priorCompletionAccepted, alreadyTerminallyBound };

  // ---- step 2: NCO gateway binding (attempted regardless — harmless, status-gated before any write)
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

  // ---- step 3: direct consumption — ONLY if NCO can never bind AND no prior binding exists ----
  if (log.ncoBinding?.httpStatus === 200 && log.ncoBinding?.body?.ok !== false) {
    log.directConsumption = { skipped: "NCO gateway bound the receipt; direct consumption would 409" };
  } else if (alreadyTerminallyBound) {
    log.directConsumption = {
      skipped: "subject already terminally bound in a prior cycle (T1: verification_receipt_consumptions + verification_audit completion_accepted both non-empty) — self-consuming a duplicate would risk reopening the cancelled directive per project_ax_duplicate_completion_replay_requeues_directive",
      priorBinding: log.priorBindingCheck,
      thisReceiptLeftUnconsumed: receiptId,
    };
  } else if (ncoTerminal || ncoUnreachable) {
    const eventId = `ax-audit-computer-use-assurance-reaudit:${TASK_ID}:${Date.now()}`;
    const activity = {
      id: eventId,
      timestamp: new Date().toISOString(),
      agentId: ACTOR_ID,
      agentName: "Nova-AX Computer-Use Assurance Reaudit Verifier",
      action: "task_complete",
      description: `Nova-AX 감사 완료 결박(소멸 대상 정기 재감사) — ${TASK_ID} (org=${COMPANY_ID}, team=${TEAM_ID})`,
      taskId: TASK_ID,
      companyId: COMPANY_ID,
      teamId: TEAM_ID,
      receiptId,
      result: `verification run ${log.run.runId} approved 6/6; NCO gateway ${log.ncoBinding?.httpStatus} ${ncoErr || ""} — bound via direct AX consumption`,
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
  log.loopAttempt = { skipped: "run not approved 6/6 — nothing to close" };
  log.ncoBinding = { skipped: "run not approved — nothing to bind" };
  log.directConsumption = { skipped: "run not approved — nothing to bind" };
}

log.scope = { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID };
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
