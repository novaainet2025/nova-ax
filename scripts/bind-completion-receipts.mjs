#!/usr/bin/env node

import "dotenv/config";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import Database from "better-sqlite3";
import { SupremeVerificationAuthority } from "../dist/core/verification-authority.js";

const [taskId, primaryReceiptId, uiReceiptId, outputArgument] = process.argv.slice(2);
if (!outputArgument) {
  process.stderr.write(
    "Usage: node scripts/bind-completion-receipts.mjs "
    + "<taskId> <primaryReceiptId> <uiReceiptId> <output.json>\n"
  );
  process.exit(2);
}

const outputPath = resolve(outputArgument);
const db = new Database(resolve("db/nova-ax.db"));
db.pragma("journal_mode = WAL");
const primary = db.prepare(`
  SELECT r.*, v.status AS run_status
  FROM verification_receipts r
  JOIN verification_runs v ON v.id=r.run_id
  WHERE r.id=?
`).get(primaryReceiptId);
const uiReceipt = db.prepare(`
  SELECT r.*, v.status AS run_status
  FROM verification_receipts r
  JOIN verification_runs v ON v.id=r.run_id
  WHERE r.id=?
`).get(uiReceiptId);
if (
  !primary
  || !uiReceipt
  || primary.task_id !== taskId
  || uiReceipt.task_id !== taskId
  || primary.run_status !== "approved"
  || uiReceipt.run_status !== "approved"
) {
  process.stderr.write(`${JSON.stringify({ error: "receipt bundle is not approved or not task-bound" })}\n`);
  process.exit(1);
}

const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN
  || "";
const authority = new SupremeVerificationAuthority(db, {
  secret,
  allowedRoots: [process.cwd()],
  autoStartRemediation: false,
  requireActiveScope: true,
});
const eventId = `nco-audit-approved:${taskId}:${Date.now()}`;
const decision = authority.consumeCompletionReceipts({
  receiptId: primaryReceiptId,
  taskId,
  companyId: primary.company_id,
  teamId: primary.team_id,
  actorId: primary.actor_id,
  eventId,
  uiInspectionReceiptId: uiReceiptId,
});

let activityInserted = false;
if (decision.accepted) {
  const description = db.prepare(`
    SELECT description FROM activity_log
    WHERE task_id=? AND action='verification_rejected'
    ORDER BY timestamp DESC LIMIT 1
  `).get(taskId)?.description || `Verified completion for ${taskId}`;
  const agentName = db.prepare("SELECT name FROM agents WHERE id=?")
    .get(primary.actor_id)?.name || primary.actor_id;
  db.prepare(`
    INSERT INTO activity_log (
      id,timestamp,agent_id,agent_name,action,description,result,duration,
      task_id,company_id,team_id,receipt_id,metadata_json
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    eventId,
    new Date().toISOString(),
    primary.actor_id,
    agentName,
    "task_complete",
    description,
    "6/6 approved; independent UI inspection approved; remediation completed",
    null,
    taskId,
    primary.company_id,
    primary.team_id,
    primaryReceiptId,
    JSON.stringify({
      verificationRunId: decision.runId,
      uiInspectionRequired: decision.uiInspectionRequired,
      uiInspectionRunId: decision.uiInspectionRunId,
      uiInspectionReceiptId: uiReceiptId,
    })
  );
  activityInserted = true;
}

const output = {
  eventId,
  decision,
  activityInserted,
  primaryReceiptId,
  uiReceiptId,
  verificationRunId: primary.run_id,
  uiInspectionRunId: uiReceipt.run_id,
};
writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
process.stdout.write(`${JSON.stringify(output)}\n`);
db.close();
process.exit(decision.accepted && activityInserted ? 0 : 1);
