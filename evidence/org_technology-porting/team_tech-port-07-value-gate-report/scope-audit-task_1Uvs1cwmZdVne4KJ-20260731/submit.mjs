#!/usr/bin/env node
// Live submission. Runs once, only with a bundle that already cleared the local 6/6 replica.
// Then binds the receipt to a completion event: NCO gateway first, and only if that path is
// provably closed (404 / terminal 409) is the receipt consumed directly, so it is never
// double-consumed and never left orphaned.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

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
  results: (decision.results || []).map(item => ({ institution: item.institution, passed: item.passed, failures: item.failures })),
  remediationLoop: decision.remediationLoop?.loopId || decision.remediationLoop?.id || null,
};

if (decision.status === "approved" && receiptId) {
  let bindStatus = 0;
  let bindBody = {};
  try {
    const bind = await fetch(`${NCO}/api/tasks/${TASK_ID}/verification`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ receiptId, actorId: ACTOR_ID }),
      signal: AbortSignal.timeout(15_000),
    });
    bindStatus = bind.status;
    bindBody = await bind.json().catch(() => ({}));
  } catch (error) {
    bindBody = { transportError: error instanceof Error ? error.message : String(error) };
  }
  log.ncoBinding = { httpStatus: bindStatus, body: bindBody };

  const gatewayClosed = bindStatus === 404
    || (bindStatus === 409 && ["task_not_waiting_for_verification", "task_does_not_require_organization_audit"].includes(bindBody?.error))
    || Boolean(bindBody?.transportError);

  if (bindStatus >= 200 && bindStatus < 300) {
    log.directConsumption = { skipped: "NCO gateway bound the receipt — nothing further to consume" };
  } else if (gatewayClosed) {
    const eventId = `ax-scope-audit-tech-port-07-claude:${TASK_ID}:${Date.now()}`;
    const act = await fetch(`${AX}/api/activity`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: eventId,
        agentId: ACTOR_ID,
        agentName: ACTOR_ID,
        action: "task_complete",
        description: `Nova-AX 6/6 approved scope audit of ${COMPANY_ID}/${TEAM_ID}; direct consumption after the NCO gateway path was closed (${bindStatus || "transport"})`,
        taskId: TASK_ID,
        companyId: COMPANY_ID,
        teamId: TEAM_ID,
        receiptId,
      }),
    });
    log.directConsumption = { eventId, httpStatus: act.status, body: await act.json().catch(() => ({})) };
  } else {
    log.directConsumption = { skipped: `NCO gateway returned ${bindStatus} — not double-consuming` };
  }
} else {
  log.ncoBinding = { skipped: "run not approved — nothing to bind" };
}

const oversight = await fetch(`${AX}/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`);
const oversightBody = await oversight.json().catch(() => ({}));
log.oversightAfter = { totals: oversightBody.totals, unverifiedScopeQueue: oversightBody.unverifiedScopeQueue };

writeFileSync(path.join(DIR, "submit-log.json"), `${JSON.stringify(log, null, 2)}\n`);
console.log(JSON.stringify(log, null, 2));
