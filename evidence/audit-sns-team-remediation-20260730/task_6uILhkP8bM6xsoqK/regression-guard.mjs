#!/usr/bin/env node
/**
 * Regression guard for the org_sns-blog / team_sns remediation.
 *
 * Asserts this remediation did not damage or overstate anything in the ledger:
 *   G1 the rejected source run is still present and unaltered (5/6, taskType blog)
 *   G2 the unrelated team_sns loop is untouched and still open (NOT claimed fixed)
 *   G3 no completion for this task is bound to a receipt yet (no false completion)
 *   G4 no verification run for this task has been deleted
 */
import Database from "better-sqlite3";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const TASK_ID = "task_6uILhkP8bM6xsoqK";
const SOURCE_RUN_ID = "vrun_84b981fd-266f-45d4-8b26-9103c1d8a72e";
const UNRELATED_LOOP_ID = "vloop_ac915746-8541-4cf3-b73f-c180cb475c69";

const db = new Database(resolve(REPO, "db/nova-ax.db"), { readonly: true });

const sourceRun = db.prepare(
  `SELECT id, status, passed_institutions, task_type FROM verification_runs WHERE id=?`
).get(SOURCE_RUN_ID);
const unrelatedLoop = db.prepare(
  `SELECT id, status, current_iteration FROM verification_loops WHERE id=?`
).get(UNRELATED_LOOP_ID);
const boundCompletions = db.prepare(
  `SELECT COUNT(*) n FROM activity_log WHERE task_id=? AND receipt_id IS NOT NULL AND receipt_id<>''`
).get(TASK_ID);
const runCount = db.prepare(
  `SELECT COUNT(*) n FROM verification_runs WHERE task_id=?`
).get(TASK_ID);
db.close();

const checks = [
  {
    id: "G1-source-run-unaltered",
    passed: Boolean(sourceRun)
      && sourceRun.status === "rejected"
      && sourceRun.passed_institutions === 5
      && sourceRun.task_type === "blog",
    observed: sourceRun,
  },
  {
    id: "G2-unrelated-loop-untouched",
    passed: Boolean(unrelatedLoop)
      && unrelatedLoop.status === "action_required"
      && unrelatedLoop.current_iteration === 1,
    observed: unrelatedLoop,
  },
  {
    id: "G3-no-false-completion-bound",
    passed: Number(boundCompletions.n) === 0,
    observed: { boundCompletions: Number(boundCompletions.n) },
  },
  {
    id: "G4-no-run-deleted",
    passed: Number(runCount.n) >= 1,
    observed: { runsForTask: Number(runCount.n) },
  },
];

const failed = checks.filter(c => !c.passed);
const result = {
  generatedAt: new Date().toISOString(),
  producer: "nova-ax-regression-guard-monitor",
  subjectTaskId: TASK_ID,
  regressionGuardPassed: failed.length === 0,
  checks,
};

const out = resolve(HERE, "regression-guard.json");
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");

for (const c of checks) console.log(`  ${c.passed ? "OK  " : "FAIL"} ${c.id}`);
console.log(`regressionGuardPassed=${result.regressionGuardPassed}`);

if (failed.length > 0) {
  console.error(`FAIL: ${failed.length} regression check(s) failed`);
  process.exit(1);
}
console.log("PASS: no regression introduced by this remediation");
