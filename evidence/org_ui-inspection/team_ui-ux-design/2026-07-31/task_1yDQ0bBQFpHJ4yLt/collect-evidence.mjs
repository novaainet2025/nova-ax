/**
 * Independent machine evidence collector for the Nova-AX audit of
 * task_1yDQ0bBQFpHJ4yLt (org_ui-inspection / team_ui-ux-design).
 *
 * Every check below is re-derived from ground truth (NCO SQLite + Nova-AX
 * SQLite). Nothing here reads the agent's own score, work log, or narrative
 * conclusion: the subject task's report text is used ONLY as a set of claimed
 * identifiers that are then looked up in the databases and compared.
 */
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const startedAt = Date.now();
const SUBJECT_TASK = "task_1yDQ0bBQFpHJ4yLt";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-ux-design";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const evidenceDir = resolve(
  "evidence/org_ui-inspection/team_ui-ux-design/2026-07-31/task_1yDQ0bBQFpHJ4yLt",
);

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

const nco = new Database(NCO_DB, { readonly: true, fileMustExist: true });
const ax = new Database(AX_DB, { readonly: true, fileMustExist: true });

const checks = [];
const check = (id, satisfied, detail) => {
  checks.push({ id, satisfied: Boolean(satisfied), detail: String(detail) });
  return Boolean(satisfied);
};

// ---------------------------------------------------------------- subject task
const subject = nco
  .prepare(
    "SELECT id, assigned_to, status, team_id, response, metadata_json, created_at, updated_at FROM tasks WHERE id = ?",
  )
  .get(SUBJECT_TASK);

check("subject-task-exists-in-nco", !!subject, subject ? `found, status=${subject.status}` : "missing");
const meta = subject?.metadata_json ? JSON.parse(subject.metadata_json) : {};
check(
  "subject-task-scope-matches-audit-order",
  subject?.team_id === TEAM && meta.organizationId === COMPANY,
  `team_id=${subject?.team_id} organizationId=${meta.organizationId}`,
);
const report = subject?.response || "";
check(
  "subject-task-produced-a-report",
  report.length > 500,
  `response length=${report.length} chars`,
);

// -------------------------------------------------- identifiers claimed by the report
// Extract ids mechanically from the report; do not trust their surrounding prose.
const claimedRunIds = [...new Set(report.match(/vrun_[0-9a-f-]{8,}/g) || [])];
const claimedReceiptIds = [...new Set(report.match(/vrcpt_[0-9a-f-]{8,}/g) || [])];
const claimedUseIds = [...new Set(report.match(/vuse_[0-9a-f-]{8,}/g) || [])];
const claimedTaskIds = [...new Set(report.match(/task_[A-Za-z0-9]{16}/g) || [])];

check(
  "report-declares-verifiable-identifiers",
  claimedRunIds.length > 0 && claimedReceiptIds.length > 0,
  `runs=${claimedRunIds.length} receipts=${claimedReceiptIds.length} consumptions=${claimedUseIds.length} tasks=${claimedTaskIds.length}`,
);

// -------------------------------------------- every claimed id must exist in the ledger
// The report abbreviates UUIDs in prose (e.g. "vrun_bed29207"), so ids are
// resolved by unique prefix. A prefix that matches zero or multiple ledger rows
// is treated as unverifiable and fails the check.
const resolveUnique = (table, prefix) => {
  const rows = ax.prepare(`SELECT * FROM ${table} WHERE id LIKE ?`).all(`${prefix}%`);
  return rows.length === 1 ? rows[0] : null;
};
const runRow = (id) => resolveUnique("verification_runs", id);
const missingRuns = claimedRunIds.filter((id) => !runRow(id));
check(
  "report-claimed-runs-exist-in-ledger",
  missingRuns.length === 0,
  missingRuns.length ? `unresolvable: ${missingRuns.join(",")}` : `all ${claimedRunIds.length} resolved`,
);

const missingReceipts = claimedReceiptIds.filter(
  (id) => !resolveUnique("verification_receipts", id),
);
check(
  "report-claimed-receipts-exist-in-ledger",
  missingReceipts.length === 0,
  missingReceipts.length ? `unresolvable: ${missingReceipts.join(",")}` : `all ${claimedReceiptIds.length} resolved`,
);

const missingUses = claimedUseIds.filter(
  (id) => !resolveUnique("verification_receipt_consumptions", id),
);
check(
  "report-claimed-consumptions-exist-in-ledger",
  missingUses.length === 0,
  missingUses.length ? `unresolvable: ${missingUses.join(",")}` : `all ${claimedUseIds.length} resolved`,
);

// ------------------------------------------ the delivered audit must actually be 6/6
const deliveredRuns = claimedRunIds.map(runRow).filter(Boolean);
const primaryRun =
  deliveredRuns.find(
    (r) => r.status === "approved" && r.passed_institutions === 6 && r.company_id === COMPANY && r.team_id === TEAM,
  ) || null;
check(
  "delivered-audit-run-is-approved-6-of-6",
  !!primaryRun,
  primaryRun
    ? `${primaryRun.id} approved ${primaryRun.passed_institutions}/6`
    : "no approved 6/6 run among claimed ids",
);

const primaryReceipt = primaryRun
  ? ax.prepare("SELECT * FROM verification_receipts WHERE run_id = ?").get(primaryRun.id)
  : null;
check(
  "delivered-receipt-is-bound-to-that-run",
  !!primaryReceipt && primaryReceipt.task_id === primaryRun?.task_id,
  primaryReceipt ? `${primaryReceipt.id} -> run ${primaryReceipt.run_id}` : "no receipt",
);
check(
  "receipt-digest-matches-run-digest",
  !!primaryReceipt && primaryReceipt.evidence_digest === primaryRun?.evidence_digest,
  primaryReceipt ? `digest=${primaryReceipt.evidence_digest.slice(0, 16)}...` : "n/a",
);

const consumption = primaryReceipt
  ? ax
      .prepare("SELECT * FROM verification_receipt_consumptions WHERE receipt_id = ?")
      .get(primaryReceipt.id)
  : null;
check(
  "delivered-receipt-was-consumed",
  !!consumption,
  consumption ? `${consumption.id} event=${consumption.event_id}` : "not consumed",
);

// --------------------------------- the audited original task must really be completed
const auditedTaskId = primaryRun?.task_id || null;
const auditedTask = auditedTaskId
  ? nco.prepare("SELECT id, status, completed_at FROM tasks WHERE id = ?").get(auditedTaskId)
  : null;
check(
  "audited-original-task-is-completed-in-nco",
  auditedTask?.status === "completed",
  auditedTask ? `${auditedTask.id} status=${auditedTask.status} at=${auditedTask.completed_at}` : "not found",
);

// The completion must be caused by the receipt, not coincidental: NCO's
// completed_at must not precede the receipt consumption, and the consumption
// event id must name the audited task.
const consumedAtMs = consumption ? Date.parse(consumption.consumed_at) : NaN;
const completedAtMs = auditedTask?.completed_at
  ? Date.parse(`${auditedTask.completed_at.replace(" ", "T")}Z`)
  : NaN;
check(
  "completion-event-is-bound-to-the-receipt",
  !!consumption && consumption.event_id.includes(auditedTaskId) && Math.abs(completedAtMs - consumedAtMs) <= 120000,
  `event=${consumption?.event_id} completedAt=${auditedTask?.completed_at} consumedAt=${consumption?.consumed_at}`,
);

// ------------------------------------------------------- scope / loop hygiene checks
const scope = ax
  .prepare("SELECT * FROM verification_scopes WHERE company_id = ? AND team_id = ?")
  .get(COMPANY, TEAM);
check("scope-is-active-in-registry", scope?.active === 1, `active=${scope?.active} source=${scope?.source}`);

const openLoops = ax
  .prepare(
    "SELECT id, task_id, status FROM verification_loops WHERE company_id = ? AND team_id = ? AND status IN ('action_required','resubmitted')",
  )
  .all(COMPANY, TEAM);
check(
  "no-open-remediation-loop-left-behind",
  openLoops.length === 0,
  openLoops.length ? openLoops.map((l) => `${l.id}:${l.status}`).join(",") : "0 open loops",
);

const directive = ax
  .prepare(
    "SELECT id, status, work_report_id, attempt_count FROM verification_directives WHERE subject_task_id = ? AND type = 'audit_required' ORDER BY created_at DESC LIMIT 1",
  )
  .get(SUBJECT_TASK);
check(
  "audit-directive-for-this-subject-exists",
  !!directive,
  directive ? `${directive.id} status=${directive.status} attempts=${directive.attempt_count}` : "none",
);

// --------------------------------------------------------- no self-scoring shortcuts
check(
  "no-prior-run-already-covers-this-subject",
  !ax.prepare("SELECT id FROM verification_runs WHERE task_id = ?").get(SUBJECT_TASK),
  "subject task has no pre-existing verification run (new audit is genuinely required)",
);

const passedChecks = checks.filter((c) => c.satisfied).length;
const totalChecks = checks.length;
const passed = passedChecks === totalChecks;
const durationMs = Date.now() - startedAt;

const output = {
  subjectTaskId: SUBJECT_TASK,
  companyId: COMPANY,
  teamId: TEAM,
  collectedAt: new Date().toISOString(),
  sources: { ncoDb: NCO_DB, axDb: AX_DB },
  subject: {
    status: subject?.status,
    assignedTo: subject?.assigned_to,
    reportChars: report.length,
    workReportId: meta.workReportId,
  },
  claimed: {
    runIds: claimedRunIds,
    receiptIds: claimedReceiptIds,
    consumptionIds: claimedUseIds,
    taskIds: claimedTaskIds,
  },
  delivered: {
    runId: primaryRun?.id,
    receiptId: primaryReceipt?.id,
    consumptionId: consumption?.id,
    auditedTaskId,
    auditedTaskStatus: auditedTask?.status,
  },
  directive: directive || null,
  contract: { passed, passedChecks, totalChecks, checks },
};

const serialized = `${JSON.stringify(output, null, 2)}\n`;
const outputHash = sha256(serialized);
const commandHash = sha256("node collect-evidence.mjs");

const evidence = {
  ...output,
  execution: {
    exitCode: passed ? 0 : 1,
    durationMs,
    commandHash,
    outputHash,
  },
};

await writeFile(
  resolve(evidenceDir, "verification-evidence.json"),
  `${JSON.stringify(evidence, null, 2)}\n`,
  "utf8",
);

nco.close();
ax.close();

console.log(
  JSON.stringify(
    { passed, passedChecks, totalChecks, outputHash, durationMs, failing: checks.filter((c) => !c.satisfied) },
    null,
    2,
  ),
);
process.exitCode = passed ? 0 : 1;
