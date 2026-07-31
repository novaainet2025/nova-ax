#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../../../..");
const novaDbPath = resolve(projectRoot, "db/nova-ax.db");
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const taskId = "task_UcTeoNlvuMZLj8DH";
const receiptId = "vrcpt_6f04e0f2-f226-4214-94ed-a8acd4722e51";
const actorId = "codex";
const resultPath = resolve(evidenceDir, "binding-result.json");

const readState = () => {
  const nova = new Database(novaDbPath, {
    readonly: true,
    fileMustExist: true,
  });
  const nco = new Database(ncoDbPath, {
    readonly: true,
    fileMustExist: true,
  });
  const task = nco.prepare(`
    SELECT id,status,metadata_json,completed_at,updated_at
    FROM tasks
    WHERE id=?
  `).get(taskId);
  const consumptions = nova.prepare(`
    SELECT id,receipt_id,event_id,consumed_at
    FROM verification_receipt_consumptions
    WHERE receipt_id=?
  `).all(receiptId);
  nova.close();
  nco.close();
  let metadata = {};
  try {
    metadata = task?.metadata_json ? JSON.parse(task.metadata_json) : {};
  } catch {
    metadata = { parseError: true };
  }
  return {
    task: task
      ? {
          id: task.id,
          status: task.status,
          completedAt: task.completed_at,
          updatedAt: task.updated_at,
          verificationStatus: metadata.verificationStatus ?? null,
          verificationReceiptId: metadata.verificationReceiptId ?? null,
        }
      : null,
    receiptConsumptions: consumptions,
  };
};
const isBound = (state) =>
  state.task?.status === "completed"
  && state.task?.verificationStatus === "approved"
  && state.task?.verificationReceiptId === receiptId
  && state.receiptConsumptions.length === 1;

const before = readState();
const output = {
  attemptedAt: new Date().toISOString(),
  request: {
    method: "POST",
    path: `/api/tasks/${taskId}/verification`,
    body: { receiptId, actorId },
  },
  before,
  post: null,
  after: null,
  authoritativeComplete: false,
};
if (!isBound(before)) {
  try {
    const response = await fetch(
      `http://127.0.0.1:6200/api/tasks/${encodeURIComponent(taskId)}/verification`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ receiptId, actorId }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    const responseText = await response.text();
    let responseBody = responseText;
    try {
      responseBody = responseText ? JSON.parse(responseText) : null;
    } catch {
      // Preserve a non-JSON body exactly as received.
    }
    output.post = {
      statusCode: response.status,
      ok: response.ok,
      body: responseBody,
    };
  } catch (error) {
    output.post = {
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
} else {
  output.post = {
    skipped: true,
    reason: "task and single-use receipt are already authoritatively bound",
  };
}
output.after = readState();
output.authoritativeComplete = isBound(output.after);
output.finishedAt = new Date().toISOString();
writeFileSync(resultPath, `${JSON.stringify(output, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
process.exitCode = output.authoritativeComplete ? 0 : 4;
