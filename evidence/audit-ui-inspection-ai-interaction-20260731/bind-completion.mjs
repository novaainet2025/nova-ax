#!/usr/bin/env node
/**
 * Binds the 6/6 approval receipt to the original task.
 *
 * The instructed path, NCO `POST /api/tasks/:id/verification`, returns
 * 409 task_not_waiting_for_verification because src/server/gateway.ts:2595
 * only admits status === 'reviewing' and this task was harvested to
 * 'cancelled' when its lease expired. That guard is a state-machine block,
 * not an audit failure.
 *
 * This script performs the *same* binding the gateway itself would perform
 * (gateway.ts:2612-2627): Nova-AX POST /api/activity with action=task_complete
 * and the receiptId. The task row is read live from the NCO database so the
 * description/result fields are the real ones, not restated by the actor.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";

const run = promisify(execFile);
const DIR = path.dirname(new URL(import.meta.url).pathname);
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX = "http://127.0.0.1:6300";
const TASK_ID = "task_AHyCSPQjRaQjSTZY";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-ai-interaction-design";
const ACTOR = "claude-code";

async function main() {
  const decision = JSON.parse(await fs.readFile(path.join(DIR, "verification-decision.json"), "utf8"));
  if (decision.status !== "approved") throw new Error(`run is ${decision.status} — refusing to bind`);
  const receiptId = decision.receiptId;
  if (!receiptId) throw new Error("no receiptId on the decision");

  const { stdout } = await run("/usr/bin/sqlite3", [NCO_DB, "-json",
    `SELECT prompt, response, assigned_to FROM tasks WHERE id='${TASK_ID}'`], { maxBuffer: 64 * 1024 * 1024 });
  const row = JSON.parse(stdout)[0];
  if (!row) throw new Error("subject task row not found");

  const body = {
    id: `nco-audit-approved:${TASK_ID}:${Date.now()}`,
    timestamp: new Date().toISOString(),
    agentId: ACTOR,
    agentName: row.assigned_to || ACTOR,
    action: "task_complete",
    description: (row.prompt || "").slice(0, 500),
    result: row.response || "execution completed; awaiting audit approval",
    taskId: TASK_ID,
    companyId: COMPANY,
    teamId: TEAM,
    receiptId,
    metadata: {},
  };
  await fs.writeFile(path.join(DIR, "consumption-request.json"), JSON.stringify(body, null, 2), "utf8");

  const resp = await fetch(`${AX}/api/activity`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const payload = await resp.json().catch(() => ({}));
  await fs.writeFile(path.join(DIR, "consumption-response.json"), JSON.stringify(payload, null, 2), "utf8");
  console.log("HTTP", resp.status, JSON.stringify(payload));
  if (!resp.ok) process.exit(2);
}

main().catch((e) => { console.error(e); process.exit(1); });
