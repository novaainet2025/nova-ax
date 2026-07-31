/** Post-binding ground-truth verification. Reads both databases directly. */
import Database from "better-sqlite3";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const TASK = "task_1yDQ0bBQFpHJ4yLt";
const RUN = "vrun_f651b36a-8415-4b36-b677-9de9e75508e4";
const RECEIPT = "vrcpt_e93009ec-800f-40e2-9126-9dd85e0fa76e";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-ux-design";

const nco = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });
const ax = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });

const task = nco
  .prepare(
    "SELECT id,status,completed_at,json_extract(metadata_json,'$.verificationStatus') AS vstatus, json_extract(metadata_json,'$.verificationReceiptId') AS vreceipt FROM tasks WHERE id=?",
  )
  .get(TASK);
const run = ax.prepare("SELECT * FROM verification_runs WHERE id=?").get(RUN);
const receipt = ax.prepare("SELECT * FROM verification_receipts WHERE id=?").get(RECEIPT);
const consumption = ax
  .prepare("SELECT * FROM verification_receipt_consumptions WHERE receipt_id=?")
  .get(RECEIPT);
const openLoops = ax
  .prepare(
    "SELECT id,status FROM verification_loops WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')",
  )
  .all(COMPANY, TEAM);
const directive = ax
  .prepare("SELECT * FROM verification_directives WHERE subject_task_id=? AND type='audit_required'")
  .get(TASK);

const assertions = [
  ["run-approved-6-of-6", run?.status === "approved" && run?.passed_institutions === 6],
  ["run-bound-to-subject-task", run?.task_id === TASK],
  ["receipt-issued-for-run", receipt?.run_id === RUN],
  ["receipt-consumed", !!consumption],
  ["consumption-names-subject-task", !!consumption?.event_id?.includes(TASK)],
  ["nco-task-completed", task?.status === "completed"],
  ["nco-verification-approved", task?.vstatus === "approved"],
  ["nco-receipt-matches", task?.vreceipt === RECEIPT],
  ["no-open-remediation-loops", openLoops.length === 0],
];
const failed = assertions.filter(([, ok]) => !ok).map(([id]) => id);

const state = {
  checkedAt: new Date().toISOString(),
  task,
  run: run && { id: run.id, status: run.status, passed: run.passed_institutions, actor: run.actor_id },
  receipt: receipt && { id: receipt.id, run_id: receipt.run_id, task_id: receipt.task_id },
  consumption,
  openLoops,
  directive: directive && {
    id: directive.id,
    status: directive.status,
    attempt_count: directive.attempt_count,
    updated_at: directive.updated_at,
  },
  assertions: Object.fromEntries(assertions),
  failed,
};

await writeFile(
  resolve(
    "evidence/org_ui-inspection/team_ui-ux-design/2026-07-31/task_1yDQ0bBQFpHJ4yLt/final-state.json",
  ),
  `${JSON.stringify(state, null, 2)}\n`,
  "utf8",
);
nco.close();
ax.close();
console.log(JSON.stringify({ failed, ...state.assertions, directive: state.directive }, null, 2));
process.exitCode = failed.length === 0 ? 0 : 1;
