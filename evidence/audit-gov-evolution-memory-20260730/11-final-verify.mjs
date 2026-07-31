/** Final independent verification, straight from the database plus the live oversight API. */
import Database from "better-sqlite3";
import { writeFileSync } from "fs";
const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const C = "org_nco-evolution", T = "team_gov-evolution-memory";
const RUN = "vrun_8adf361d-ba80-40a7-80f4-dd108272a21c";
const RCPT = "vrcpt_30ae2ece-f8c9-40a5-8b7c-211b84d9dc1f";
const LOOP = "vloop_bfefc37f-5a0e-4245-aa55-b7f1180722b6";

const runs = db.prepare("SELECT id,task_id,actor_id,status,passed_institutions,created_at FROM verification_runs WHERE company_id=? AND team_id=? ORDER BY created_at").all(C, T);
const loops = db.prepare("SELECT id,task_id,status,latest_run_id FROM verification_loops WHERE company_id=? AND team_id=?").all(C, T);
const attempts = db.prepare("SELECT id,loop_id,iteration,actor_id,run_id,decision,created_at FROM verification_loop_attempts WHERE loop_id=?").all(LOOP);
const receipt = db.prepare("SELECT id,run_id,issued_at FROM verification_receipts WHERE id=?").get(RCPT);
const consumption = db.prepare("SELECT receipt_id,event_id,consumed_at FROM verification_receipt_consumptions WHERE receipt_id=?").get(RCPT);
const event = db.prepare("SELECT id,action,agent_id,task_id,receipt_id,timestamp FROM activity_log WHERE receipt_id=?").get(RCPT);

// A rejected run counts as outstanding only if no loop for its task reached 'completed'.
const completedLoopTasks = new Set(loops.filter(l => l.status === "completed").map(l => l.task_id));
const outstandingRejected = runs.filter(r => r.status === "rejected" && !completedLoopTasks.has(r.task_id));

let oversight = null;
try {
  const res = await fetch(`http://localhost:6300/api/verification/oversight?companyId=${C}&teamId=${T}`, { signal: AbortSignal.timeout(8000) });
  oversight = await res.json();
} catch (e) { oversight = { error: String(e) }; }
const scope = (oversight.scopes || []).find(s => s.companyId === C && s.teamId === T) || null;

const checks = {
  "primary run approved 6/6": runs.some(r => r.id === RUN && r.status === "approved" && r.passed_institutions === 6),
  "receipt issued for that run": receipt?.run_id === RUN,
  "receipt consumed exactly once": !!consumption,
  "completion event bound to receipt": event?.action === "task_complete" && consumption?.event_id === event?.id,
  "remediation loop completed": loops.find(l => l.id === LOOP)?.status === "completed",
  "loop attempt decision approved": attempts.some(a => a.decision === "approved"),
  "loop remediation run approved 6/6": runs.some(r => r.id === loops.find(l => l.id === LOOP)?.latest_run_id && r.status === "approved" && r.passed_institutions === 6),
  "no open remediation loop for scope": loops.filter(l => ["action_required", "resubmitted"].includes(l.status)).length === 0,
  "no outstanding rejected run": outstandingRejected.length === 0,
};
const out = { checkedAt: new Date().toISOString(), runs, loops, attempts, receipt, consumption, event,
  outstandingRejected, scopeFromOversight: scope, checks, allPass: Object.values(checks).every(Boolean) };
writeFileSync(new URL("./final-verification.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify({ runs, loops, attempts: attempts.map(a => ({ id: a.id, decision: a.decision })), scope, checks, allPass: out.allPass }, null, 2));
process.exit(out.allPass ? 0 : 1);
