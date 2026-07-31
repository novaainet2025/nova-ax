import Database from "better-sqlite3";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const taskId = "task_HR3DMkIa2vgSs86P";
const runId = "vrun_bed29207-afc9-4e6c-8dae-558b4e113e38";
const evidenceDir = resolve(
  "evidence/org_ui-inspection/team_ui-ux-design/2026-07-31/task_HR3DMkIa2vgSs86P",
);
const novaDb = new Database(resolve("db/nova-ax.db"), {
  readonly: true,
  fileMustExist: true,
});
const ncoDb = new Database("/Users/nova-ai/project/nco/db/nco.db", {
  readonly: true,
  fileMustExist: true,
});

const run = novaDb.prepare(`
  SELECT id, task_id, company_id, team_id, actor_id, status,
         passed_institutions, evidence_digest, results_json, created_at
  FROM verification_runs
  WHERE id=?
`).get(runId);
const receipt = novaDb.prepare(`
  SELECT r.id, r.run_id, r.task_id, r.company_id, r.team_id, r.actor_id,
         r.evidence_digest, r.issued_at, c.event_id, c.consumed_at
  FROM verification_receipts r
  LEFT JOIN verification_receipt_consumptions c ON c.receipt_id=r.id
  WHERE r.run_id=?
`).get(runId);
const loops = novaDb.prepare(`
  SELECT id, original_run_id, task_id, company_id, team_id, source_actor_id,
         status, current_iteration, max_iterations, latest_run_id,
         created_at, updated_at
  FROM verification_loops
  WHERE task_id=?
  ORDER BY created_at
`).all(taskId);
const ncoTask = ncoDb.prepare(`
  SELECT id, status, completed_at, updated_at,
         json_extract(metadata_json, '$.verificationStatus') verification_status,
         json_extract(metadata_json, '$.verificationReceiptId') verification_receipt_id
  FROM tasks
  WHERE id=?
`).get(taskId);
novaDb.close();
ncoDb.close();

const bindingAttempt = JSON.parse(
  await readFile(resolve(evidenceDir, "nco-binding-response.json"), "utf8"),
);
const result = {
  observedAt: new Date().toISOString(),
  evidenceTier: 1,
  novaAx: {
    run: run
      ? { ...run, results: JSON.parse(run.results_json), results_json: undefined }
      : null,
    receipt,
    loops,
    openLoops: loops.filter((loop) =>
      ["action_required", "resubmitted"].includes(loop.status)
    ),
  },
  nco: {
    task: ncoTask,
    bindingAttempt,
    connectorAttempt: {
      status: "cancelled",
      exactOutput: "user cancelled MCP tool call",
    },
  },
  completion: {
    sixOfSixApproved:
      run?.status === "approved" && run?.passed_institutions === 6,
    noOpenRemediationLoops:
      loops.every((loop) =>
        !["action_required", "resubmitted"].includes(loop.status)
      ),
    receiptConsumed: typeof receipt?.event_id === "string",
    ncoTaskCompleted:
      ncoTask?.status === "completed" && ncoTask?.completed_at != null,
  },
};
await writeFile(
  resolve(evidenceDir, "final-state.json"),
  `${JSON.stringify(result, null, 2)}\n`,
  "utf8",
);
console.log(JSON.stringify(result));

if (
  !result.completion.sixOfSixApproved
  || !result.completion.noOpenRemediationLoops
  || !result.completion.receiptConsumed
  || !result.completion.ncoTaskCompleted
) {
  process.exitCode = 1;
}
