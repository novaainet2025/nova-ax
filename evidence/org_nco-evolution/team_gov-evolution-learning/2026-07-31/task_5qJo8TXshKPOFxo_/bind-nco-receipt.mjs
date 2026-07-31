#!/usr/bin/env node

import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TASK_ID = "task_5qJo8TXshKPOFxo_";
const RECEIPT_ID = "vrcpt_30158391-b973-4cb6-993d-5ade7a6f8336";
const ACTOR_ID = "ollama";
const BASE_URL = "http://localhost:6200";
const outputPath = resolve(dirname(fileURLToPath(import.meta.url)), "completion-binding-attempt.json");
const attemptedAt = new Date().toISOString();

const result = {
  attemptedAt,
  request: {
    method: "POST",
    url: `${BASE_URL}/api/tasks/${TASK_ID}/verification`,
    body: { receiptId: RECEIPT_ID, actorId: ACTOR_ID },
  },
  response: null,
  followupTask: null,
  error: null,
};

try {
  const response = await fetch(result.request.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(result.request.body),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.text();
  result.response = { status: response.status, ok: response.ok, body };

  const followup = await fetch(`${BASE_URL}/api/tasks/${TASK_ID}`, {
    signal: AbortSignal.timeout(10_000),
  });
  result.followupTask = {
    status: followup.status,
    ok: followup.ok,
    body: await followup.text(),
  };
} catch (error) {
  result.error = {
    name: error instanceof Error ? error.name : "Error",
    message: error instanceof Error ? error.message : String(error),
    cause: error instanceof Error && error.cause
      ? {
          name: error.cause.name || null,
          code: error.cause.code || null,
          message: error.cause.message || String(error.cause),
        }
      : null,
  };
}

writeFileSync(outputPath, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify({ outputPath, ...result }, null, 2));

if (!result.response?.ok || !result.followupTask?.ok) process.exitCode = 1;
