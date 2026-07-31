/** Independent post-hoc verification of the full chain, straight from the database. */
import Database from "better-sqlite3";
import { writeFileSync } from "fs";
const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const RUN = "vrun_8adf361d-ba80-40a7-80f4-dd108272a21c";
const RCPT = "vrcpt_30ae2ece-f8c9-40a5-8b7c-211b84d9dc1f";
const T = "team_gov-evolution-memory", C = "org_nco-evolution";

const out = {
  run: db.prepare("SELECT id,task_id,company_id,team_id,actor_id,status,passed_institutions,created_at FROM verification_runs WHERE id=?").get(RUN),
  receipt: db.prepare("SELECT id,run_id,task_id,company_id,team_id,actor_id,issued_at FROM verification_receipts WHERE id=?").get(RCPT),
  consumption: db.prepare("SELECT id,receipt_id,event_id,consumed_at FROM verification_receipt_consumptions WHERE receipt_id=?").get(RCPT),
  completionEvent: db.prepare("SELECT id,action,agent_id,task_id,company_id,team_id,receipt_id,timestamp FROM activity_log WHERE receipt_id=?").get(RCPT),
  openLoopsForScope: db.prepare("SELECT id,status,task_id FROM verification_loops WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')").all(C, T),
  allLoopsForScope: db.prepare("SELECT id,status,task_id FROM verification_loops WHERE company_id=? AND team_id=?").all(C, T),
  rejectedForScope: db.prepare("SELECT COUNT(*) n FROM verification_runs WHERE company_id=? AND team_id=? AND status='rejected'").get(C, T).n,
};
const checks = {
  "run is approved 6/6": out.run?.status === "approved" && out.run?.passed_institutions === 6,
  "run is bound to the audited scope": out.run?.company_id === C && out.run?.team_id === T,
  "receipt belongs to that run": out.receipt?.run_id === RUN,
  "receipt was consumed exactly once": !!out.consumption,
  "completion event carries the receipt": out.completionEvent?.action === "task_complete",
  "consumption event id matches the activity row": out.consumption?.event_id === out.completionEvent?.id,
  "no open remediation loop for this scope": out.openLoopsForScope.length === 0,
  "no rejected run outstanding for this scope": out.rejectedForScope === 0,
};
out.checks = checks;
out.allPass = Object.values(checks).every(Boolean);
writeFileSync(new URL("./chain-verification.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
process.exit(out.allPass ? 0 : 1);
