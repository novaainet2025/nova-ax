// Test run 2 — asserts the Nova-AX ledger invariants this audit depends on, so a
// later reader can tell whether the bundle was built against a ledger state that
// still holds. Deterministic output.
import Database from "better-sqlite3";
import { COMPANY_ID, SUBJECT_TASK, TEAM_ID } from "./adjudicate.mjs";

const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", {
  readonly: true,
  fileMustExist: true,
});

const checks = [];
const check = (name, actual, expected) => {
  checks.push({ name, actual, expected, ok: String(actual) === String(expected) });
};

// The scope this audit submits under must be registered and active, otherwise the
// live authority rejects on scope compliance.
const scope = db
  .prepare("select active from verification_scopes where company_id = ? and team_id = ?")
  .get(COMPANY_ID, TEAM_ID);
check("audited_scope_active", scope?.active ?? "absent", 1);

// No loop may be open for (subject task, company, team) or receipt consumption is
// gated for this actor.
const openForSubject = db
  .prepare(
    `select count(*) as n from verification_loops
       where task_id = ? and company_id = ? and team_id = ?
         and status in ('action_required','resubmitted')`
  )
  .get(SUBJECT_TASK, COMPANY_ID, TEAM_ID).n;
check("open_loops_blocking_subject_task", openForSubject, 0);

// The subject task must carry no prior run/receipt, so the run this bundle creates
// is unambiguously the one under audit.
check(
  "subject_task_prior_runs",
  db.prepare("select count(*) as n from verification_runs where task_id = ?").get(SUBJECT_TASK).n,
  0
);
check(
  "subject_task_prior_receipts",
  db.prepare("select count(*) as n from verification_receipts where task_id = ?").get(SUBJECT_TASK).n,
  0
);

// The rejected-run sample that the binding-defect baseline is derived from must be
// non-empty, or the measurement institution fails on sampleSize.
check(
  "team_rejected_runs_sample_nonzero",
  db
    .prepare("select count(*) as n from verification_runs where team_id = ? and status = 'rejected'")
    .get(TEAM_ID).n > 0,
  true
);

db.close();

for (const c of checks) console.log(`${c.ok ? "PASS" : "FAIL"} ${c.name} actual=${c.actual} expected=${c.expected}`);
const failed = checks.filter(c => !c.ok);
console.log(`ledger_invariants=${checks.length - failed.length}/${checks.length}`);

if (failed.length > 0) process.exit(1);
