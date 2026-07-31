#!/usr/bin/env node

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const taskId = "task_5l5MQ3MW2SL9tvk4";
const actorId = "codex";
const decision = JSON.parse(
  readFileSync(resolve(here, "verification-decision.json"), "utf8")
);
if (
  decision.httpStatus !== 200
  || decision.status !== "approved"
  || decision.passedInstitutions !== 6
  || !decision.receiptId
) {
  throw new Error("new 6/6 verification decision is not available");
}

const url = `http://127.0.0.1:6200/api/tasks/${taskId}/verification`;
const requestBody = {
  receiptId: decision.receiptId,
  actorId,
};
let record;
let exitCode = 0;
try {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  let body = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Preserve a non-JSON HTTP body verbatim.
  }
  record = {
    attemptedAt: new Date().toISOString(),
    method: "POST",
    url,
    requestBody,
    httpStatus: response.status,
    body,
  };
  if (!response.ok) exitCode = 2;
} catch (error) {
  record = {
    attemptedAt: new Date().toISOString(),
    method: "POST",
    url,
    requestBody,
    httpStatus: null,
    error: error instanceof Error
      ? {
          name: error.name,
          message: error.message,
          cause: error.cause instanceof Error
            ? {
                name: error.cause.name,
                message: error.cause.message,
                code: error.cause.code || null,
              }
            : null,
        }
      : String(error),
  };
  exitCode = 2;
}
writeFileSync(
  resolve(here, "nco-verification-response.json"),
  `${JSON.stringify(record, null, 2)}\n`
);
console.log(JSON.stringify(record, null, 2));
process.exit(exitCode);
