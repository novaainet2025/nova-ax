// T3 — asserts the time-stable Nova-AX ledger invariants this audit relies on.
// These remain true after this audit's own run is recorded, so the probe stays
// reproducible when replayed later.
import Database from "better-sqlite3";
import { AX_DB, COMPANY_ID, TEAM_ID, SUBJECT_TASK, CITED_RECEIPT_TASK } from "./adjudicate.mjs";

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

// Cycle 1 of this same subject task: an approved 6/6 run whose receipt was
// consumed by the NCO gateway. Both facts are terminal and cannot regress.
const cycleOne = db.prepare(
  "SELECT id, status, passed_institutions, actor_id FROM verification_runs WHERE id=?"
).get("vrun_93e0552c-0a82-44fb-8ae3-8ae226bdd2c3");
check(
  "cycle-1 run of the subject task is approved 6/6",
  cycleOne ? `${cycleOne.status}/${cycleOne.passed_institutions}` : "absent",
  "approved/6"
);
check("cycle-1 run was produced by actor agy", cycleOne ? cycleOne.actor_id : "absent", "agy");

const cycleOneUse = db.prepare(
  "SELECT event_id FROM verification_receipt_consumptions WHERE receipt_id=?"
).all("vrcpt_173337c8-8c2e-4bfc-97ce-31c821fd2bb9");
check("cycle-1 receipt was consumed exactly once", cycleOneUse.length, 1);
check(
  "cycle-1 consumption came through the NCO gateway",
  cycleOneUse[0] ? cycleOneUse[0].event_id.startsWith(`nco-audit-approved:${SUBJECT_TASK}:`) : "absent",
  true
);

// The two receipts the subject declined to reuse belong to a different task and
// were already spent.
const cited = db.prepare(`
  SELECT r.id, (SELECT COUNT(*) FROM verification_receipt_consumptions c WHERE c.receipt_id=r.id) consumed
  FROM verification_receipts r WHERE r.task_id=?
`).all(CITED_RECEIPT_TASK);
check("cited prior receipts belong to the other task", cited.length, 2);
check("cited prior receipts are all spent", cited.filter(r => r.consumed > 0).length, 2);

// No open remediation loop may exist in the audited scope, or receipt
// consumption for this bundle would be gated.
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
