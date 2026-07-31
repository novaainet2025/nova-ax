#!/usr/bin/env node
// Ground-truth probe B: NCO REST ledger (T1 = HTTP response body) + pm2 supervisor (T1).
// Retries transient connection resets: nco-backend restarts under pm2 during the audit window.
import { execFileSync } from "node:child_process";

const BASE = "http://127.0.0.1:6200";

async function getTask(id) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(`${BASE}/api/tasks/${id}`);
      const text = await res.text();
      if (res.status !== 200) return { http: res.status, found: false };
      const task = JSON.parse(text).task;
      return { http: 200, found: !!task, task };
    } catch {
      await new Promise(r => setTimeout(r, 800));
    }
  }
  return { http: 0, found: null };
}

const SUBJECT = "task_t8BnF0kFKYO6O07v";
const AUDIT = "task_WrFbtRRACN6ZX9jZ";
// Two task IDs the subject's response asserted were "not found in any directory".
const CITED_MISSING = "task_w2PcbJd836780k06";
const CITED_EXAMPLE = "task_-lgBATBqmxY6a_8w";

const subject = await getTask(SUBJECT);
const audit = await getTask(AUDIT);
const cited = await getTask(CITED_MISSING);
const example = await getTask(CITED_EXAMPLE);

const out = [];
const push = (k, v) => out.push(`${k}=${v}`);

push("subject_http", subject.http);
push("subject_status", subject.task?.status ?? "");
push("subject_assigned_to", subject.task?.assigned_to ?? "");
push("subject_team_id", subject.task?.team_id ?? "");
push("subject_updated_at", subject.task?.updated_at ?? "");
push("subject_response_len", (subject.task?.response ?? "").length);
push("subject_response_is_blocked_status", /^status:/.test(subject.task?.response ?? "") ? "yes" : "no");
push("audit_http", audit.http);
push("audit_status", audit.task?.status ?? "");
push("audit_assigned_to", audit.task?.assigned_to ?? "");
push("audit_response_len", (audit.task?.response ?? "").length);

// The subject asserted these IDs do not exist. The NCO ledger is the authority.
push("cited_missing_id_found_in_ledger", cited.found ? "yes" : "no");
push("cited_missing_id_team", cited.task?.team_id ?? "");
push("cited_example_id_found_in_ledger", example.found ? "yes" : "no");
push("cited_example_id_team", example.task?.team_id ?? "");

// Supervisor uptime: refutes / upholds any "service was offline" attribution.
try {
  const list = JSON.parse(execFileSync("pm2", ["jlist"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }));
  for (const name of ["nova-ax", "nco-backend"]) {
    const proc = list.find(p => p.name === name);
    push(`pm2_${name.replace(/-/g, "_")}_status`, proc?.pm2_env?.status ?? "absent");
    push(`pm2_${name.replace(/-/g, "_")}_uptime_start_utc`, proc ? new Date(proc.pm2_env.pm_uptime).toISOString() : "");
    push(`pm2_${name.replace(/-/g, "_")}_restarts`, proc?.pm2_env?.restart_time ?? "");
  }
} catch (error) {
  push("pm2_error", String(error.message).slice(0, 120));
}

console.log(out.join("\n"));
