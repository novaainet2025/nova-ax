// T3 — asserts the time-stable Nova-AX ledger invariants this audit relies on.
// Each of these remains true after this audit's own run is recorded, so the probe
// stays reproducible when replayed later.
import Database from "better-sqlite3";
import {
  AX_DB, COMPANY_ID, TEAM_ID,
  QUARANTINED_RUN, QUARANTINED_RECEIPT, QUARANTINED_EVENT, CITED_ISOLATED_TASK,
} from "./adjudicate.mjs";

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

// The triple the subject quarantined. All three facts are terminal: an approved run,
// the receipt it issued, and the completion event that spent that receipt.
const run = db.prepare(
  "SELECT task_id, status, passed_institutions, actor_id FROM verification_runs WHERE id=?"
).get(QUARANTINED_RUN);
check("quarantined run exists and is approved 6/6",
  run ? `${run.status}/${run.passed_institutions}` : "absent", "approved/6");
check("quarantined run belongs to the task that asserted it",
  run ? run.task_id : "absent", CITED_ISOLATED_TASK);
check("quarantined run was produced by actor cursor-agent",
  run ? run.actor_id : "absent", "cursor-agent");

const receipt = db.prepare(
  "SELECT run_id, task_id FROM verification_receipts WHERE id=?"
).get(QUARANTINED_RECEIPT);
check("quarantined receipt was issued against that run",
  receipt ? receipt.run_id : "absent", QUARANTINED_RUN);

const uses = db.prepare(
  "SELECT event_id FROM verification_receipt_consumptions WHERE receipt_id=?"
).all(QUARANTINED_RECEIPT);
check("quarantined receipt was consumed exactly once", uses.length, 1);
check("quarantined receipt was consumed under the completion event the task named",
  uses[0] ? uses[0].event_id : "absent", QUARANTINED_EVENT);

// No open remediation loop may exist in the audited scope, or receipt consumption
// for this bundle would be gated.
const openLoops = db.prepare(`
  SELECT COUNT(*) c FROM verification_loops
  WHERE company_id=? AND team_id=? AND status!='completed'
`).get(COMPANY_ID, TEAM_ID).c;
check("no open remediation loop in the audited scope", openLoops, 0);

// The audited team has never produced a rejected run; the binding-defect baseline is
// therefore derived at company scope, and that company-scope sample must be non-empty.
const teamRejected = db.prepare(
  "SELECT COUNT(*) c FROM verification_runs WHERE company_id=? AND team_id=? AND status='rejected'"
).get(COMPANY_ID, TEAM_ID).c;
check("audited team has no rejected run of its own", teamRejected, 0);

const companyRejected = db.prepare(
  "SELECT COUNT(*) c FROM verification_runs WHERE company_id=? AND status='rejected'"
).get(COMPANY_ID).c;
checks.push({ name: "company-scope rejected sample is non-empty", actual: companyRejected, expected: ">0", ok: companyRejected > 0 });
if (companyRejected <= 0) failures.push("company-scope rejected sample is empty");

db.close();
for (const item of checks) {
  console.log(`${item.ok ? "OK  " : "FAIL"} ${item.name} => ${item.actual} (expected ${item.expected})`);
}
if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log(`PASS ${checks.length} ledger invariants hold`);
