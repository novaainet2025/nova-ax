#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../../../..");
const novaDbPath = resolve(projectRoot, "db/nova-ax.db");
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const taskId = "task_UcTeoNlvuMZLj8DH";
const actorId = "codex";
const novaResult = JSON.parse(
  readFileSync(resolve(evidenceDir, "nova-submit-result.json"), "utf8"),
);
const receiptId = novaResult.database?.receipt?.id;
if (novaResult.novaSubmissionComplete !== true || !receiptId) {
  throw new Error("approved fresh Nova-AX receipt is required");
}

const request = {
  method: "POST",
  url: `http://127.0.0.1:6200/api/tasks/${encodeURIComponent(taskId)}/verification`,
  body: {
    receiptId,
    actorId,
  },
};
let http;
try {
  const response = await fetch(request.url, {
    method: request.method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request.body),
    signal: AbortSignal.timeout(15_000),
  });
  const rawBody = await response.text();
  let body = rawBody;
  try {
    body = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    // Preserve the exact non-JSON body.
  }
  http = {
    statusCode: response.status,
    ok: response.ok,
    rawBody,
    body,
  };
} catch (error) {
  http = {
    statusCode: null,
    ok: false,
    error: {
      name: error instanceof Error ? error.name : "Error",
      message: error instanceof Error ? error.message : String(error),
      cause: error instanceof Error && error.cause
        ? {
            code: error.cause.code ?? null,
            message: error.cause.message ?? String(error.cause),
          }
        : null,
    },
  };
}

const nova = new Database(novaDbPath, {
  readonly: true,
  fileMustExist: true,
});
const consumptions = nova.prepare(`
  SELECT id,receipt_id,event_id,consumed_at
  FROM verification_receipt_consumptions
  WHERE receipt_id=?
`).all(receiptId);
const run = nova.prepare(`
  SELECT id,task_id,company_id,team_id,actor_id,status,passed_institutions,
    evidence_digest,created_at
  FROM verification_runs
  WHERE id=?
`).get(novaResult.database.run.id);
const openLoops = nova.prepare(`
  SELECT id,task_id,status,current_iteration,max_iterations,latest_run_id
  FROM verification_loops
  WHERE company_id='org_nco-command'
    AND team_id='team_gov-command-routing'
    AND status IN ('action_required','resubmitted')
  ORDER BY created_at,id
`).all();
const novaQuickCheck = nova.pragma("quick_check", { simple: true });
nova.close();

const nco = new Database(ncoDbPath, {
  readonly: true,
  fileMustExist: true,
});
const task = nco.prepare(`
  SELECT id,status,metadata_json,completed_at,updated_at
  FROM tasks
  WHERE id=?
`).get(taskId);
const ncoQuickCheck = nco.pragma("quick_check", { simple: true });
nco.close();
let metadata = {};
try {
  metadata = task?.metadata_json ? JSON.parse(task.metadata_json) : {};
} catch {
  metadata = { parseError: true };
}
const checks = {
  ncoHttpAccepted: http.ok === true,
  receiptConsumedExactlyOnce: consumptions.length === 1,
  ncoTaskCompleted:
    task?.status === "completed"
    && task?.completed_at != null,
  ncoMetadataBound:
    metadata.verificationStatus === "approved"
    && metadata.verificationReceiptId === receiptId,
  freshRunStillApproved:
    run?.status === "approved"
    && run?.passed_institutions === 6,
  noOpenScopeLoops: openLoops.length === 0,
  databaseQuickChecksOk:
    novaQuickCheck === "ok" && ncoQuickCheck === "ok",
};
const output = {
  attemptedAt: new Date().toISOString(),
  evidenceTier: 1,
  request,
  http,
  database: {
    novaQuickCheck,
    ncoQuickCheck,
    run,
    receiptConsumptions: consumptions,
    openLoops,
    ncoTask: task
      ? {
          id: task.id,
          status: task.status,
          completedAt: task.completed_at,
          updatedAt: task.updated_at,
          verificationStatus: metadata.verificationStatus ?? null,
          verificationReceiptId: metadata.verificationReceiptId ?? null,
        }
      : null,
  },
  checks,
  authoritativeComplete: Object.values(checks).every(Boolean),
  unverifiedRemaining: [
    ...(!checks.ncoHttpAccepted
      ? ["NCO verification POST acceptance"]
      : []),
    ...(!checks.receiptConsumedExactlyOnce
      ? ["single-use receipt consumption"]
      : []),
    ...(!checks.ncoTaskCompleted || !checks.ncoMetadataBound
      ? ["NCO completed task binding"]
      : []),
  ],
};
writeFileSync(
  resolve(evidenceDir, "nco-bind-result.json"),
  `${JSON.stringify(output, null, 2)}\n`,
);
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
process.exitCode = output.authoritativeComplete ? 0 : 4;
