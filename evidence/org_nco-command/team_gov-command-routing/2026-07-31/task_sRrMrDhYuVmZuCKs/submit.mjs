#!/usr/bin/env node
/**
 * Live submission + NCO binding for task_sRrMrDhYuVmZuCKs.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSubmission, DIR, TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } from "./build-submission.mjs";

const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";
const log = {};

const dryPath = join(DIR, "dry-run-result.json");
if (!existsSync(dryPath)) {
  console.error("missing dry-run-result.json — run dry-run.mjs first");
  process.exit(1);
}
const dryResult = JSON.parse(readFileSync(dryPath, "utf8"));
if (!dryResult.safeToSubmit) {
  console.error("dry-run not safe — aborting live submit");
  process.exit(1);
}
log.dryRun = dryResult;

const { submission, meta } = buildSubmission({ counterfactual: false });
writeFileSync(join(DIR, "submission-payload.json"), `${JSON.stringify(submission, null, 2)}\n`);
log.meta = meta;

const sync = await fetch(`${AX}/api/verification/scopes/sync`, { method: "POST" });
log.scopeSync = { status: sync.status, body: await sync.json().catch(() => ({})) };

const loopsBefore = await fetch(
  `${AX}/api/verification/loops?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
);
log.loopsBefore = { status: loopsBefore.status, body: await loopsBefore.json().catch(() => []) };

const res = await fetch(`${AX}/api/verification/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(submission),
});
const decision = await res.json();
writeFileSync(join(DIR, "verification-response.json"), `${JSON.stringify(decision, null, 2)}\n`);
log.run = {
  httpStatus: res.status,
  runId: decision.runId,
  status: decision.status,
  passedInstitutions: decision.passedInstitutions,
  requiredInstitutions: decision.requiredInstitutions,
  receiptId: decision.receipt?.id || decision.receiptId || null,
  evidenceDigest: decision.evidenceDigest || null,
  results: (decision.results || []).map((r) => ({
    institution: r.institution,
    name: r.name,
    passed: r.passed,
    failures: r.failures,
  })),
  remediationLoop: decision.remediationLoop || null,
};

const receiptId = log.run.receiptId;
if (decision.status === "approved" && receiptId) {
  const bind = await fetch(`${NCO}/api/tasks/${TASK_ID}/verification`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ receiptId, actorId: ACTOR_ID }),
  });
  log.ncoBinding = { httpStatus: bind.status, body: await bind.json().catch(() => ({})) };
} else {
  log.ncoBinding = { skipped: "run not approved — nothing to bind" };
}

const loopsAfter = await fetch(
  `${AX}/api/verification/loops?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
);
log.loopsAfter = { status: loopsAfter.status, body: await loopsAfter.json().catch(() => []) };

const oversight = await fetch(
  `${AX}/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
);
const oversightBody = await oversight.json().catch(() => ({}));
log.oversightAfter = {
  status: oversight.status,
  totals: oversightBody.totals,
  activeRemediationLoops: oversightBody.totals?.activeRemediationLoops,
  scope: oversightBody.scopes,
};

const ncoTask = await fetch(`${NCO}/api/tasks/${TASK_ID}`);
const ncoTaskBody = await ncoTask.json().catch(() => ({}));
const t = ncoTaskBody.task || ncoTaskBody;
log.ncoTaskAfter = {
  httpStatus: ncoTask.status,
  id: t.id,
  status: t.status,
  completed_at: t.completed_at,
  metadata:
    typeof t.metadata_json === "string" ? JSON.parse(t.metadata_json || "{}") : t.metadata_json,
};

log.scope = { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID };
log.evidenceDir = DIR;
writeFileSync(join(DIR, "submit-log.json"), `${JSON.stringify(log, null, 2)}\n`);
console.log(JSON.stringify(log, null, 2));

const openAfter = Array.isArray(log.loopsAfter?.body)
  ? log.loopsAfter.body.filter((l) =>
      ["action_required", "resubmitted"].includes(l.status || l.loopStatus),
    ).length
  : log.oversightAfter?.activeRemediationLoops ?? -1;

// Re-audit: subject may already be NCO-completed (HTTP 409 task_not_waiting_for_verification).
const bindOk =
  log.ncoBinding?.httpStatus === 200 ||
  (log.ncoBinding?.httpStatus === 409 &&
    log.ncoBinding?.body?.error === "task_not_waiting_for_verification" &&
    log.ncoTaskAfter?.status === "completed");

const ok =
  log.run.status === "approved" &&
  log.run.passedInstitutions === 6 &&
  log.run.receiptId &&
  bindOk &&
  log.ncoTaskAfter?.status === "completed" &&
  openAfter === 0;
if (!ok) process.exit(1);
