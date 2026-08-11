/**
 * Live submission — runs exactly once with a complete bundle, never as a probe.
 *
 * Pre-flight guard: the collector re-runs inside buildSubmission, so the ledger may have moved
 * since dry-run. If any KPI is off target we abort BEFORE the POST rather than spend a live run.
 *
 * This audit's directive (vdir_cdbe44d8-7114-445f-95a9-f3666f7bccdd) has no loop_id — it is a
 * fresh regular audit, not a remediation cycle — so there is no loop-attempts step to close.
 *
 * Binding order:
 *   1. POST :6300/api/verification/runs — get an approved (6/6) run + receiptId.
 *   2. NCO gateway POST :6200/api/tasks/:id/verification — the gateway would issue the AX
 *      task_complete activity on our behalf. Self-consuming first makes this fail 409.
 *   3. ONLY if NCO answers with a terminal status do we fall back to direct consumption via
 *      POST :6300/api/activity.
 *
 * After binding, work_reports is re-queried (NOT assumed to flip — see
 * project_ax_nco_binding_also_submits_work_report / project_ax_verification_bind_never_touches_work_reports)
 * and the audit does NOT call POST /api/work-reports/:id/submit on the team's behalf regardless
 * of the outcome (project_ax_auditor_must_not_fabricate_subject_work_report).
 *
 * Must run from the main session shell: a delegated sandbox cannot open a loopback connection
 * to 127.0.0.1:6200/6300 and the receipt would be left unconsumed.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSubmission, DIR, TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } from "./build-submission.mjs";

const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";
const NCO_LIVE_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const WORK_REPORT_ID = "wr_vG1JfSZHaxBzjTV7";
const log = {};

function wrRow() {
  const out = execFileSync("sqlite3", ["-json", NCO_LIVE_DB,
    `SELECT id, status, due_at, submitted_at, source_task_id, LENGTH(COALESCE(body_md,'')) AS body_len FROM work_reports WHERE id='${WORK_REPORT_ID}'`],
    { encoding: "utf8" });
  return out.trim() ? JSON.parse(out)[0] : null;
}
log.preBindWorkReport = wrRow();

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
  // ---- step 2: NCO gateway binding (no loop-attempts step — this directive has no loop_id)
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

  // ---- step 3: direct consumption, only when NCO can never bind this task
  if (log.ncoBinding?.httpStatus === 200 && log.ncoBinding?.body?.ok !== false) {
    log.directConsumption = { skipped: "NCO gateway bound the receipt; direct consumption would 409" };
  } else if (ncoTerminal || ncoUnreachable) {
    const eventId = `ax-audit-gov-engineering-build:${TASK_ID}:${Date.now()}`;
    const activity = {
      id: eventId,
      timestamp: new Date().toISOString(),
      agentId: ACTOR_ID,
      agentName: "Nova-AX Gov Engineering Build Auditor",
      action: "task_complete",
      description: `Nova-AX 감사 완료 결박 — ${TASK_ID} (org=${COMPANY_ID}, team=${TEAM_ID})`,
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
  log.ncoBinding = { skipped: "run not approved — nothing to bind" };
  log.directConsumption = { skipped: "run not approved — nothing to bind" };
}

log.postBindWorkReport = wrRow();
writeFileSync(join(DIR, "post-bind-work-report-requery.json"), JSON.stringify({
  pre: log.preBindWorkReport, post: log.postBindWorkReport,
  changed: JSON.stringify(log.preBindWorkReport) !== JSON.stringify(log.postBindWorkReport),
}, null, 2));

log.scope = { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID };
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(log, null, 2));
console.log(JSON.stringify(log, null, 2));
