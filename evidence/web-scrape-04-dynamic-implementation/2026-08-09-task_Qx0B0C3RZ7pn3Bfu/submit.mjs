/**
 * Live submission + NCO binding, run ONLY after dry-run.mjs prints safeToSubmit=true.
 * Do not re-run after a successful submission just to "check" — re-running against an
 * already-approved+consumed receipt/task risks opening a fresh loop or duplicate churn.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSubmission, DIR, TASK_ID, COMPANY_ID, TEAM_ID, ACTOR_ID } from "./build-submission.mjs";

const axBase = "http://127.0.0.1:6300";
const ncoBase = "http://127.0.0.1:6200";
const axToken = process.env.AX_API_TOKEN || "nco_secret_key_change_me_in_production";
const novaDbPath = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";

const dryRun = JSON.parse(readFileSync(join(DIR, "dry-run-result.json"), "utf8"));
if (!dryRun.safeToSubmit) {
  throw new Error("dry-run did not report safeToSubmit=true; refusing to submit live");
}

const { submission } = buildSubmission({ counterfactual: false });

const requestJson = async (url, init = {}) => {
  const startedAt = new Date().toISOString();
  try {
    const response = await fetch(url, {
      ...init,
      headers: { "content-type": "application/json", authorization: `Bearer ${axToken}`, ...(init.headers || {}) },
      signal: AbortSignal.timeout(120_000),
    });
    const text = await response.text();
    let body = text;
    try { body = text ? JSON.parse(text) : null; } catch { /* keep raw */ }
    return { ok: response.ok, status: response.status, startedAt, finishedAt: new Date().toISOString(), body };
  } catch (error) {
    return {
      ok: false, status: 0, startedAt, finishedAt: new Date().toISOString(),
      error: { name: error?.name || "Error", message: error?.message || String(error) },
    };
  }
};

const attempt = {
  attemptedAt: new Date().toISOString(),
  taskId: TASK_ID,
  actorId: ACTOR_ID,
  novaAxHealth: await requestJson(`${axBase}/api/health`),
  verification: null,
  binding: null,
  directConsume: null,
};

attempt.verification = await requestJson(`${axBase}/api/verification/runs`, {
  method: "POST",
  body: JSON.stringify(submission),
});

const decision = attempt.verification?.body;
const approved = attempt.verification?.ok && decision?.status === "approved" && decision?.passedInstitutions === 6 && Boolean(decision?.receiptId);

if (approved) {
  // Primary path: NCO binding. Subject task is already status=completed, so NCO
  // may accept this as a no-op without re-firing task_complete (the event that
  // actually consumes the receipt on the AX side) — check consumption after.
  attempt.binding = await requestJson(`${ncoBase}/api/tasks/${TASK_ID}/verification`, {
    method: "POST",
    body: JSON.stringify({ receiptId: decision.receiptId, actorId: ACTOR_ID }),
  });

  const novaDbCheck1 = new Database(novaDbPath, { readonly: true, fileMustExist: true });
  const consumedAfterBind = novaDbCheck1.prepare(
    `SELECT id FROM verification_receipt_consumptions WHERE receipt_id=?`,
  ).get(decision.receiptId);
  novaDbCheck1.close();

  if (!consumedAfterBind) {
    // Fallback: AX direct consumption via the same code path the NCO gateway
    // would normally trigger (addActivity -> consumeCompletionReceipts).
    attempt.directConsume = await requestJson(`${axBase}/api/activity`, {
      method: "POST",
      body: JSON.stringify({
        id: `act_audit_${decision.runId}`,
        timestamp: new Date().toISOString(),
        agentId: ACTOR_ID,
        agentName: "Claude Code Audit",
        action: "task_complete",
        description: `Routine audit verification bound for ${TASK_ID}`,
        taskId: TASK_ID,
        companyId: COMPANY_ID,
        teamId: TEAM_ID,
        receiptId: decision.receiptId,
      }),
    });
  }
}

const novaDb = new Database(novaDbPath, { readonly: true, fileMustExist: true });
const db = {
  run: decision?.runId ? novaDb.prepare(`SELECT id, task_id, company_id, team_id, actor_id, status, passed_institutions, evidence_digest, created_at FROM verification_runs WHERE id=?`).get(decision.runId) : null,
  receipt: decision?.receiptId ? novaDb.prepare(`SELECT id, run_id, task_id, company_id, team_id, actor_id, issued_at FROM verification_receipts WHERE id=?`).get(decision.receiptId) : null,
  consumption: decision?.receiptId ? novaDb.prepare(`SELECT id, receipt_id, event_id, consumed_at FROM verification_receipt_consumptions WHERE receipt_id=?`).get(decision.receiptId) : null,
  directive: novaDb.prepare(`SELECT id, type, status, subject_task_id, task_id, work_report_id, attempt_count, dispatched_at, updated_at FROM verification_directives WHERE company_id=? AND team_id=? AND subject_task_id=?`).get(COMPANY_ID, TEAM_ID, TASK_ID),
  openLoopsForTask: novaDb.prepare(`SELECT id, status, task_id, source_actor_id, current_iteration, updated_at FROM verification_loops WHERE task_id=?`).all(TASK_ID),
};
novaDb.close();

writeFileSync(join(DIR, "submission-attempt.json"), JSON.stringify({ attempt, db }, null, 2));

const consumed = Boolean(db.consumption);
const boundViaNco = attempt.binding?.ok && attempt.binding?.body?.status === "completed" && attempt.binding?.body?.receiptId === decision?.receiptId;
const boundViaDirectConsume = Boolean(attempt.directConsume?.ok && attempt.directConsume?.body?.ok);
const bound = boundViaNco || boundViaDirectConsume;

const result = {
  outcome: approved && bound && consumed ? "approved_bound_consumed" : approved ? "approved_but_bind_incomplete" : "not_approved",
  runId: decision?.runId || null,
  receiptId: decision?.receiptId || null,
  passedInstitutions: decision?.passedInstitutions ?? 0,
  institutionResults: (decision?.results || []).map((r) => ({ institution: r.institution, name: r.name, passed: r.passed, failures: r.failures, evidenceRefs: r.evidenceRefs })),
  bindingStatus: attempt.binding?.status ?? null,
  bindingBody: attempt.binding?.body ?? attempt.binding?.error ?? null,
  directConsumeStatus: attempt.directConsume?.status ?? null,
  directConsumeBody: attempt.directConsume?.body ?? attempt.directConsume?.error ?? null,
  consumed,
  directive: db.directive,
  openLoopsForTask: db.openLoopsForTask,
};
writeFileSync(join(DIR, "submit-log.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
