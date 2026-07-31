// T3 — asserts the time-stable Nova-AX ledger invariants this audit relies on.
// Every invariant here stays true after this audit's own run is recorded, so the
// probe remains reproducible when replayed later. In particular the audit binds
// under its own actor id, so the assignee's run count in the team stays at zero.
import Database from "better-sqlite3";
import {
  AX_DB, COMPANY_ID, TEAM_ID, CITED_RUN, CITED_RECEIPT, CITED_LOOP,
  CITED_ATTEMPT, PUBLISH_TARGET,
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

const run = db.prepare(
  "SELECT actor_id, status, passed_institutions, task_id FROM verification_runs WHERE id=?"
).get(CITED_RUN);
check("cited run is attributed to the auto verifier", run ? run.actor_id : "absent", "sys_auto");
check("cited run is approved 6/6", run ? `${run.status}/${run.passed_institutions}` : "absent", "approved/6");
check("cited run belongs to the publish task", run ? run.task_id : "absent", PUBLISH_TARGET);

const attempt = db.prepare(
  "SELECT actor_id, decision FROM verification_loop_attempts WHERE id=?"
).get(CITED_ATTEMPT);
check("cited loop attempt is attributed to the auto verifier", attempt ? attempt.actor_id : "absent", "sys_auto");
check("cited loop attempt is approved", attempt ? attempt.decision : "absent", "approved");

const loop = db.prepare("SELECT status, task_id FROM verification_loops WHERE id=?").get(CITED_LOOP);
check("cited loop is closed", loop ? loop.status : "absent", "completed");
check("cited loop belongs to the publish task", loop ? loop.task_id : "absent", PUBLISH_TARGET);

const consumption = db.prepare(
  "SELECT COUNT(*) c FROM verification_receipt_consumptions WHERE receipt_id=?"
).get(CITED_RECEIPT).c;
check("cited receipt was consumed exactly once", consumption, 1);

// The subject's assignee never authored a verification run in the audited team.
// This audit binds under nova-ax-content-quality-auditor, so the count stays 0.
check(
  "subject assignee authored no verification run in the audited team",
  db.prepare("SELECT COUNT(*) c FROM verification_runs WHERE team_id=? AND actor_id='agy'").get(TEAM_ID).c,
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
