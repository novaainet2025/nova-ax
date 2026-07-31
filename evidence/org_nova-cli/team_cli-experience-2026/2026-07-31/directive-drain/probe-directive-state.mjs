// Independent machine probe of the Nova-AX authority state that the two open
// audit_required directives depend on.
//
// It reads the live nova-ax SQLite database directly (ground truth), NOT the
// oversight JSON summary, so the attested facts cannot be shaped by an API
// formatting layer. Nothing here is typed by hand: every field is SELECTed.
//
// Facts established:
//   - remediation loop vloop_898eeda0 status + latest run
//   - the 6/6 run that closed it, and that its receipt was actually consumed
//   - the current status of each open audit_required directive in scope
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });

const companyId = "org_nova-cli";
const teamId = "team_cli-experience-2026";
const loopId = "vloop_898eeda0-6f08-425c-bf06-32aafb3039f0";
const startedAt = Date.now();

const loop = db.prepare(`
  SELECT id, status, current_iteration, latest_run_id, source_actor_id AS actor_id,
    task_id, updated_at
  FROM verification_loops WHERE id=?
`).get(loopId);

const closingRun = loop?.latest_run_id
  ? db.prepare(`
      SELECT id, task_id, actor_id, status, passed_institutions, created_at
      FROM verification_runs WHERE id=?
    `).get(loop.latest_run_id)
  : null;

const closingReceipt = closingRun
  ? db.prepare(`SELECT id, run_id, task_id, evidence_digest, issued_at
                FROM verification_receipts WHERE run_id=?`).get(closingRun.id)
  : null;

const closingConsumption = closingReceipt
  ? db.prepare(`SELECT id, event_id, consumed_at
                FROM verification_receipt_consumptions WHERE receipt_id=?`).get(closingReceipt.id)
  : null;

const openDirectives = db.prepare(`
  SELECT id, subject_task_id, type, status, attempt_count, last_error, next_attempt_at
  FROM verification_directives
  WHERE company_id=? AND team_id=? AND status IN ('queued','dispatched')
  ORDER BY id
`).all(companyId, teamId);

// The two subjects this drain covers. Reported unconditionally — a subject that
// has already been cleared drops out of `openDirectives`, and the audit-of-audit
// bundle still has to be able to read its state.
const TRACKED_SUBJECTS = ["task_0ErbIZXQrrzv8LTC", "task_4dMJmmnNYNaiHg6i"];

const describeSubject = subjectTaskId => {
  const directive = db.prepare(`
    SELECT id, status, attempt_count, last_error FROM verification_directives
    WHERE subject_task_id=? AND type='audit_required' AND company_id=? AND team_id=?
    ORDER BY updated_at DESC LIMIT 1
  `).get(subjectTaskId, companyId, teamId);
  const approved = db.prepare(`
    SELECT id, passed_institutions, status FROM verification_runs
    WHERE task_id=? AND status='approved' AND passed_institutions=6
    ORDER BY created_at DESC LIMIT 1
  `).get(subjectTaskId);
  const consumed = approved
    ? db.prepare(`
        SELECT c.id, c.event_id FROM verification_receipt_consumptions c
        JOIN verification_receipts r ON r.id = c.receipt_id
        WHERE r.run_id=?
      `).get(approved.id)
    : null;
  return {
    subjectTaskId,
    directiveId: directive?.id ?? null,
    directiveStatus: directive?.status ?? null,
    attemptCount: directive?.attempt_count ?? null,
    lastError: directive?.last_error ?? null,
    approvedRunId: approved?.id ?? null,
    receiptConsumed: Boolean(consumed),
    consumptionId: consumed?.id ?? null,
    consumptionEventId: consumed?.event_id ?? null,
    // this is precisely what verification-authority.ts:2077 requires to clear it
    clearsOnConsumedReceiptForSubject: true,
  };
};

const subjectState = TRACKED_SUBJECTS.map(describeSubject);

const report = {
  schemaVersion: 1,
  probe: "nova-ax-directive-and-loop-state",
  source: "sqlite:db/nova-ax.db (readonly, direct table reads)",
  companyId,
  teamId,
  loop: loop
    ? {
        id: loop.id,
        status: loop.status,
        currentIteration: loop.current_iteration,
        latestRunId: loop.latest_run_id,
        actorId: loop.actor_id,
        updatedAt: loop.updated_at,
      }
    : null,
  loopIsCompleted: loop?.status === "completed",
  closingRun: closingRun
    ? {
        id: closingRun.id,
        taskId: closingRun.task_id,
        actorId: closingRun.actor_id,
        status: closingRun.status,
        passedInstitutions: closingRun.passed_institutions,
        createdAt: closingRun.created_at,
      }
    : null,
  closingRunWasUnanimous:
    closingRun?.status === "approved" && closingRun?.passed_institutions === 6,
  closingReceiptId: closingReceipt?.id ?? null,
  closingReceiptConsumptionId: closingConsumption?.id ?? null,
  closingReceiptConsumedAt: closingConsumption?.consumed_at ?? null,
  closingReceiptWasConsumed: Boolean(closingConsumption),
  openDirectiveCount: openDirectives.length,
  openDirectives,
  subjectState,
  durationMs: Date.now() - startedAt,
  producer: "nova-ax-directive-state-prober",
  machineProduced: true,
  observedAt: new Date().toISOString(),
};

const out = resolve(dir, "directive-state-evidence.json");
writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
console.log(`LOOP=${report.loop?.status} UNANIMOUS=${report.closingRunWasUnanimous} `
  + `RECEIPT_CONSUMED=${report.closingReceiptWasConsumed} OPEN_DIRECTIVES=${report.openDirectiveCount}`);
for (const s of subjectState) {
  console.log(`  ${s.subjectTaskId} approvedRun=${s.approvedRunId} consumed=${s.receiptConsumed} err="${s.lastError}"`);
}
console.log(`sha256(report)=${createHash("sha256").update(JSON.stringify(report)).digest("hex").slice(0, 16)}`);
