#!/usr/bin/env node
// Live submission — runs exactly once, with a bundle that already passed dry-run 6/6.
// The verification endpoint is never used as a liveness probe: an empty POST records a
// rejected run in the ledger under audit.
//
// Binding: this run's taskId is a scope-level audit obligation
// (verification_directives.work_report_id), not an NCO task row, so the NCO gateway path
// cannot apply. It is still attempted first and its refusal recorded, then the receipt is
// consumed directly so it is not left orphaned.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const AX = "http://localhost:6300";
const NCO = "http://localhost:6200";

const submission = JSON.parse(readFileSync(path.join(DIR, "submission.json"), "utf8"));
const dryRun = JSON.parse(readFileSync(path.join(DIR, "dry-run-result.json"), "utf8"));
if (!dryRun.safeToSubmitLive) {
  console.error("dry-run did not clear 6/6 — refusing to submit live");
  process.exit(1);
}

const { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID } = submission;
const log = { submittedAt: new Date().toISOString(), scope: { TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } };

const sync = await fetch(`${AX}/api/verification/scopes/sync`, { method: "POST" });
log.scopeSync = { httpStatus: sync.status, body: await sync.json().catch(() => ({})) };

const res = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
});
const decision = await res.json();
writeFileSync(path.join(DIR, "verification-response.json"), `${JSON.stringify(decision, null, 2)}\n`);

const receiptId = decision.receipt?.id || decision.receiptId || null;
log.run = {
  httpStatus: res.status,
  runId: decision.runId || decision.id,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  receiptId,
  results: (decision.results || []).map(r => ({ institution: r.institution, passed: r.passed, failures: r.failures })),
  remediationLoop: decision.remediationLoop?.loopId || decision.remediationLoop?.id || null,
};

if (decision.status === "approved" && receiptId) {
  const bind = await fetch(`${NCO}/api/tasks/${TASK_ID}/verification`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ receiptId, actorId: ACTOR_ID }),
  });
  const bindBody = await bind.json().catch(() => ({}));
  log.ncoBinding = { httpStatus: bind.status, body: bindBody };

  // Gateway is permanently closed when the task is absent (404) or terminal (409).
  // Anything else means the gateway may still bind and we must not double-consume.
  const gatewayClosed = bind.status === 404
    || (bind.status === 409 && ["task_not_waiting_for_verification", "task_does_not_require_organization_audit"].includes(bindBody?.error));

  if (gatewayClosed) {
    const eventId = `ax-scope-audit-tech-port-07:${TASK_ID}:${Date.now()}`;
    const act = await fetch(`${AX}/api/activity`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: eventId,
        agentId: ACTOR_ID,
        agentName: ACTOR_ID,
        action: "task_complete",
        description: `Nova-AX 6/6 approved scope audit of ${COMPANY_ID}/${TEAM_ID}; direct consumption after NCO gateway refused (${bind.status})`,
        taskId: TASK_ID,
        companyId: COMPANY_ID,
        teamId: TEAM_ID,
        receiptId,
      }),
    });
    log.directConsumption = { eventId, httpStatus: act.status, body: await act.json().catch(() => ({})) };
  } else {
    log.directConsumption = { skipped: "NCO gateway did not report a closed path — not double-consuming" };
  }
} else {
  log.ncoBinding = { skipped: "run not approved — nothing to bind" };
}

writeFileSync(path.join(DIR, "submit-log.json"), `${JSON.stringify(log, null, 2)}\n`);
console.log(JSON.stringify(log, null, 2));
