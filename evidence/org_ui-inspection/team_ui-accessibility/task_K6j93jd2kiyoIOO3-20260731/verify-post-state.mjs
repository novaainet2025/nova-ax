#!/usr/bin/env node

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const DIR = path.dirname(new URL(import.meta.url).pathname);
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const RUN_ID = "vrun_bec6a121-ad9b-4ced-9cb9-cf188a660f13";
const LOOP_ID = "vloop_773bcbc8-7f7d-49ac-b78e-1121b1ef1ac6";
const TASK_ID = "task_K6j93jd2kiyoIOO3";
const REPORT_ID = "wr_2iYppPPAH5DnmN2W";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

async function query(database, sql) {
  const started = process.hrtime.bigint();
  const args = [database, "-json", sql];
  const result = await run("/usr/bin/sqlite3", args, {
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    rows: JSON.parse(result.stdout || "[]"),
    commandHash: sha256(["/usr/bin/sqlite3", ...args].join(" ")),
    outputHash: sha256(result.stdout),
    exitCode: 0,
    durationMs: Math.max(
      1,
      Math.round(Number(process.hrtime.bigint() - started) / 1e6),
    ),
  };
}

const runRow = await query(
  AX_DB,
  `SELECT id, task_id, actor_id, status, passed_institutions,
      evidence_digest, created_at
   FROM verification_runs WHERE id='${RUN_ID}'`,
);
const receiptCount = await query(
  AX_DB,
  `SELECT count(*) AS count
   FROM verification_receipts WHERE run_id='${RUN_ID}'`,
);
const loopRow = await query(
  AX_DB,
  `SELECT id, original_run_id, task_id, source_actor_id, status,
      current_iteration, max_iterations, latest_run_id, created_at, updated_at
   FROM verification_loops WHERE id='${LOOP_ID}'`,
);
const attemptCount = await query(
  AX_DB,
  `SELECT count(*) AS count
   FROM verification_loop_attempts WHERE loop_id='${LOOP_ID}'`,
);
const taskRow = await query(
  NCO_DB,
  `SELECT id, status, completed_at,
      json_extract(metadata_json,'$.verificationStatus') AS verification_status,
      json_extract(metadata_json,'$.verificationReceiptId') AS verification_receipt_id
   FROM tasks WHERE id='${TASK_ID}'`,
);
const reportRow = await query(
  NCO_DB,
  `SELECT id, status, submitted_at,
      length(coalesce(body_md,'')) AS body_bytes
   FROM work_reports WHERE id='${REPORT_ID}'`,
);

const postState = {
  observedAt: new Date().toISOString(),
  run: runRow.rows[0] || null,
  receiptCount: receiptCount.rows[0]?.count ?? null,
  loop: loopRow.rows[0] || null,
  loopAttemptCount: attemptCount.rows[0]?.count ?? null,
  ncoTask: taskRow.rows[0] || null,
  workReport: reportRow.rows[0] || null,
  checks: {
    runRejectedFourOfSix:
      runRow.rows[0]?.status === "rejected"
      && runRow.rows[0]?.passed_institutions === 4,
    noReceiptIssued: receiptCount.rows[0]?.count === 0,
    loopStillOpen: loopRow.rows[0]?.status === "action_required",
    noLoopAttemptCompleted: attemptCount.rows[0]?.count === 0,
    ncoTaskNotCompleted:
      taskRow.rows[0]?.status === "reviewing"
      && taskRow.rows[0]?.completed_at === null,
    workReportNotReceived:
      reportRow.rows[0]?.submitted_at === null
      && reportRow.rows[0]?.body_bytes === 0,
  },
  executions: {
    runRow,
    receiptCount,
    loopRow,
    attemptCount,
    taskRow,
    reportRow,
  },
};

await fs.writeFile(
  path.join(DIR, "post-state.json"),
  JSON.stringify(postState, null, 2),
  "utf8",
);
process.stdout.write(`${JSON.stringify(postState, null, 2)}\n`);
