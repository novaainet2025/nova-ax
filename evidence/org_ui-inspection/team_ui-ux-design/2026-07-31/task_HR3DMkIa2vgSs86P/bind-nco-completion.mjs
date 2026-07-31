import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const taskId = "task_HR3DMkIa2vgSs86P";
const actorId = "codex";
const evidenceDir = resolve(
  "evidence/org_ui-inspection/team_ui-ux-design/2026-07-31/task_HR3DMkIa2vgSs86P",
);
const decision = JSON.parse(
  await (await import("node:fs/promises")).readFile(
    resolve(evidenceDir, "verification-decision.json"),
    "utf8",
  ),
);
const receiptId = decision.run?.body?.receiptId;
if (typeof receiptId !== "string" || receiptId.length === 0) {
  throw new Error("approved receipt is unavailable");
}

const requestBody = { receiptId, actorId };
let record;
try {
  const response = await fetch(
    `http://127.0.0.1:6200/api/tasks/${taskId}/verification`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(requestBody),
    },
  );
  const responseText = await response.text();
  let responseBody;
  try {
    responseBody = JSON.parse(responseText);
  } catch {
    responseBody = responseText;
  }
  record = {
    attemptedAt: new Date().toISOString(),
    url: `/api/tasks/${taskId}/verification`,
    requestBody,
    httpStatus: response.status,
    responseBody,
  };
} catch (error) {
  record = {
    attemptedAt: new Date().toISOString(),
    url: `/api/tasks/${taskId}/verification`,
    requestBody,
    transportError: error instanceof Error
      ? { name: error.name, message: error.message, cause: String(error.cause || "") }
      : String(error),
  };
}

await writeFile(
  resolve(evidenceDir, "nco-binding-response.json"),
  `${JSON.stringify(record, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify(record));

if (
  record.httpStatus !== 200
  || record.responseBody?.status !== "completed"
  || record.responseBody?.receiptId !== receiptId
) {
  process.exitCode = 1;
}
