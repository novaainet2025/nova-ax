// T3 — asserts the time-stable Nova-AX ledger invariants this audit relies on.
// These stay true after the audit's own run is recorded, so the probe remains
// reproducible when replayed later.
import Database from "better-sqlite3";
import { AX_DB, COMPANY_ID, TEAM_ID, PRIOR_TARGET, CITED_LOOP } from "./adjudicate.mjs";

const db = new Database(AX_DB, { readonly: true });
const failures = [];
const checks = [];

function check(name, actual, expected) {
  const ok = String(actual) === String(expected);
  checks.push({ name, actual, expected, ok });
  if (!ok) failures.push(`${name}: expected ${expected}, got ${actual}`);
}

const scope = db.prepare(
  "SELECT active FROM verification_scopes WHERE company_id=? AND team_id=?"
).get(COMPANY_ID, TEAM_ID);
check("audited scope is registered and active", scope ? scope.active : "absent", 1);

check(
  "prior audit target still has no issued receipt",
  db.prepare("SELECT COUNT(*) c FROM verification_receipts WHERE task_id=?").get(PRIOR_TARGET).c,
  0
);

const loop = db.prepare("SELECT status, task_id FROM verification_loops WHERE id=?").get(CITED_LOOP);
check("cited loop is closed", loop ? loop.status : "absent", "completed");
check("cited loop belongs to the publish task", loop ? loop.task_id : "absent", "pub_358633405030996903");

const attempt = db.prepare(
  "SELECT run_id FROM verification_loop_attempts WHERE loop_id=? ORDER BY iteration DESC LIMIT 1"
).get(CITED_LOOP);
const run = attempt
  ? db.prepare("SELECT status, passed_institutions FROM verification_runs WHERE id=?").get(attempt.run_id)
  : null;
check("cited loop closed on a 6/6 approved run", run ? `${run.status}/${run.passed_institutions}` : "absent", "approved/6");

// No open remediation loop may exist for the scope+actor this audit will bind to,
// or receipt consumption would be gated.
const openLoops = db.prepare(`
  SELECT COUNT(*) c FROM verification_loops
  WHERE company_id=? AND team_id=? AND status!='completed'
`).get(COMPANY_ID, TEAM_ID).c;
check("no open remediation loop in the audited scope", openLoops, 0);

db.close();
for (const item of checks) {
  console.log(`${item.ok ? "OK  " : "FAIL"} ${item.name} => ${item.actual} (expected ${item.expected})`);
}
if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log(`PASS ${checks.length} ledger invariants hold`);
