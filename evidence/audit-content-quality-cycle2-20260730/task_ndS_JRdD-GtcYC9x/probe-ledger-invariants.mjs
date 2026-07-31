// T3 — asserts the time-stable Nova-AX ledger invariants this audit relies on.
// Every invariant here stays true after this audit's own run is recorded, so the
// probe remains reproducible when replayed later.
import Database from "better-sqlite3";
import {
  AX_DB, COMPANY_ID, TEAM_ID, SUBJECT_TASK, REFERENCED_TASK, CITED_LOOP,
  PUBLISH_TARGET, CYCLE1_RUN, CYCLE1_RECEIPT, CYCLE1_CONSUMPTION, WINDOW_END,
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

// Cycle-1 artifacts for the subject are genuine and closed out. This audit does
// not reuse them; it only relies on their existence as ground truth about the
// state the subject's report described.
const cycle1 = db.prepare(
  "SELECT actor_id, status, passed_institutions, task_id FROM verification_runs WHERE id=?"
).get(CYCLE1_RUN);
check("cycle-1 run belongs to the subject task", cycle1 ? cycle1.task_id : "absent", SUBJECT_TASK);
check("cycle-1 run is approved 6/6", cycle1 ? `${cycle1.status}/${cycle1.passed_institutions}` : "absent", "approved/6");
check(
  "cycle-1 receipt was consumed exactly once",
  db.prepare("SELECT COUNT(*) c FROM verification_receipt_consumptions WHERE receipt_id=?").get(CYCLE1_RECEIPT).c,
  1
);
check(
  "cycle-1 consumption was minted by the NCO gateway",
  db.prepare("SELECT event_id FROM verification_receipt_consumptions WHERE id=?").get(CYCLE1_CONSUMPTION)
    ?.event_id.startsWith(`nco-audit-approved:${SUBJECT_TASK}:`) ? "yes" : "no",
  "yes"
);

// The loop the subject cites is real, closed, and owned by the publication —
// exactly as the subject said. Recorded so the upheld verdicts are reproducible.
const loop = db.prepare("SELECT status, task_id FROM verification_loops WHERE id=?").get(CITED_LOOP);
check("cited loop is closed", loop ? loop.status : "absent", "completed");
check("cited loop belongs to the publish task", loop ? loop.task_id : "absent", PUBLISH_TARGET);

// The subject task itself never opened a remediation loop.
check(
  "subject task has no remediation loop",
  db.prepare("SELECT COUNT(*) c FROM verification_loops WHERE task_id=?").get(SUBJECT_TASK).c,
  0
);

// Ledger state at the window's close, the instant every assertion is judged against.
check(
  "referenced task held no run at the window close",
  db.prepare("SELECT COUNT(*) c FROM verification_runs WHERE task_id=? AND created_at<=?").get(REFERENCED_TASK, WINDOW_END).c,
  0
);

// No open remediation loop may exist for the scope this audit binds to, or
// receipt consumption would be gated.
check(
  "no open remediation loop in the audited team scope",
  db.prepare(`
    SELECT COUNT(*) c FROM verification_loops
    WHERE company_id=? AND team_id=? AND status!='completed'
  `).get(COMPANY_ID, TEAM_ID).c,
  0
);

db.close();
for (const item of checks) {
  console.log(`${item.ok ? "OK  " : "FAIL"} ${item.name} => ${item.actual} (expected ${item.expected})`);
}
if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log(`PASS ${checks.length} ledger invariants hold`);
