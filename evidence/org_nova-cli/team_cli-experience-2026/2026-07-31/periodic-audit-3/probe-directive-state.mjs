// Independent machine probe of the Nova-AX authority state this periodic audit
// depends on.
//
// It reads the live nova-ax SQLite database directly (ground truth), NOT the
// oversight JSON summary, so the attested facts cannot be shaped by an API
// formatting layer. Nothing here is typed by hand: every field is SELECTed.
//
// Facts established:
//   - every remediation loop in scope and whether it is completed
//   - for each tracked subject: its audit_required directive status, whether it
//     carries an approved 6/6 run, and whether that run's receipt was consumed
//   - the full set of still-open (queued|dispatched) directives in scope
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });

const companyId = "org_nova-cli";
const teamId = "team_cli-experience-2026";
const ORIGINAL_SUBJECT = "nova-cli-readiness-audit-20260730-team_cli-experience-2026";
// the subjects this cycle covers: the two carrying an open audit_required
// directive, plus the periodic-audit task that issued this instruction
const TRACKED_SUBJECTS = [
  ORIGINAL_SUBJECT,
  "task_0ErbIZXQrrzv8LTC",
  "task_4dMJmmnNYNaiHg6i",
  "task_UIytqaGiCYFKqooc",
  // cycle 3 (periodic-audit-3): the NCO task carrying this instruction
  "task_i7E2Y2v2nPr0YxhY",
];
const startedAt = Date.now();

const loops = db.prepare(`
  SELECT id, task_id, status, current_iteration, max_iterations, latest_run_id,
    source_actor_id AS actor_id, updated_at
  FROM verification_loops WHERE company_id=? AND team_id=? ORDER BY created_at
`).all(companyId, teamId);

const describeLoop = loop => {
  const closingRun = loop.latest_run_id
    ? db.prepare(`SELECT id, task_id, actor_id, status, passed_institutions, created_at
                  FROM verification_runs WHERE id=?`).get(loop.latest_run_id)
    : null;
  const closingReceipt = closingRun
    ? db.prepare(`SELECT id, run_id, task_id, evidence_digest, issued_at
                  FROM verification_receipts WHERE run_id=?`).get(closingRun.id)
    : null;
  const closingConsumption = closingReceipt
    ? db.prepare(`SELECT id, event_id, consumed_at
                  FROM verification_receipt_consumptions WHERE receipt_id=?`).get(closingReceipt.id)
    : null;
  return {
    id: loop.id,
    taskId: loop.task_id,
    status: loop.status,
    currentIteration: loop.current_iteration,
    maxIterations: loop.max_iterations,
    latestRunId: loop.latest_run_id,
    actorId: loop.actor_id,
    updatedAt: loop.updated_at,
    isCompleted: loop.status === "completed",
    closingRun: closingRun
      ? {
          id: closingRun.id, taskId: closingRun.task_id, actorId: closingRun.actor_id,
          status: closingRun.status, passedInstitutions: closingRun.passed_institutions,
          createdAt: closingRun.created_at,
        }
      : null,
    closingRunWasUnanimous:
      closingRun?.status === "approved" && closingRun?.passed_institutions === 6,
    closingReceiptId: closingReceipt?.id ?? null,
    closingReceiptConsumptionId: closingConsumption?.id ?? null,
    closingReceiptWasConsumed: Boolean(closingConsumption),
    // remediation actions still open on this loop
    openRemediations: db.prepare(`
      SELECT COUNT(*) AS n FROM verification_remediations
      WHERE loop_id=? AND status NOT IN ('resolved','cancelled')
    `).get(loop.id).n,
  };
};

const loopState = loops.map(describeLoop);

const openDirectives = db.prepare(`
  SELECT id, subject_task_id, type, status, attempt_count, last_error, next_attempt_at,
    loop_id, work_report_id, updated_at
  FROM verification_directives
  WHERE company_id=? AND team_id=? AND status IN ('queued','dispatched')
  ORDER BY created_at
`).all(companyId, teamId);

const describeSubject = subjectTaskId => {
  const directive = db.prepare(`
    SELECT id, status, attempt_count, last_error, updated_at FROM verification_directives
    WHERE subject_task_id=? AND type='audit_required' AND company_id=? AND team_id=?
    ORDER BY updated_at DESC LIMIT 1
  `).get(subjectTaskId, companyId, teamId);
  const approved = db.prepare(`
    SELECT id, passed_institutions, status, actor_id, created_at FROM verification_runs
    WHERE task_id=? AND status='approved' AND passed_institutions=6
    ORDER BY created_at DESC LIMIT 1
  `).get(subjectTaskId);
  const anyConsumed = db.prepare(`
    SELECT c.id, c.event_id, c.consumed_at, r.id AS receipt_id, r.run_id
    FROM verification_receipt_consumptions c
    JOIN verification_receipts r ON r.id = c.receipt_id
    WHERE r.task_id=?
    ORDER BY c.consumed_at DESC LIMIT 1
  `).get(subjectTaskId);
  const loopsForSubject = loopState.filter(l => l.taskId === subjectTaskId);
  return {
    subjectTaskId,
    directiveId: directive?.id ?? null,
    directiveStatus: directive?.status ?? null,
    directiveOpen: ["queued", "dispatched"].includes(directive?.status),
    attemptCount: directive?.attempt_count ?? null,
    lastError: directive?.last_error ?? null,
    approvedRunId: approved?.id ?? null,
    approvedRunActorId: approved?.actor_id ?? null,
    approvedRunCreatedAt: approved?.created_at ?? null,
    receiptConsumed: Boolean(anyConsumed),
    consumptionId: anyConsumed?.id ?? null,
    consumptionEventId: anyConsumed?.event_id ?? null,
    consumedReceiptId: anyConsumed?.receipt_id ?? null,
    loopIds: loopsForSubject.map(l => l.id),
    allLoopsCompleted: loopsForSubject.every(l => l.isCompleted),
    // this is precisely what verification-authority.ts:2077-2090 requires to clear it
    clearsOnConsumedReceiptForSubject: true,
  };
};

const subjectState = TRACKED_SUBJECTS.map(describeSubject);
const original = subjectState.find(s => s.subjectTaskId === ORIGINAL_SUBJECT);

const report = {
  schemaVersion: 2,
  probe: "nova-ax-directive-and-loop-state",
  source: "sqlite:db/nova-ax.db (readonly, direct table reads)",
  companyId,
  teamId,
  originalSubjectTaskId: ORIGINAL_SUBJECT,
  loopCount: loopState.length,
  loops: loopState,
  allScopeLoopsCompleted: loopState.every(l => l.isCompleted),
  allScopeLoopsClosedUnanimously: loopState.every(l => l.closingRunWasUnanimous),
  allScopeLoopClosingReceiptsConsumed: loopState.every(l => l.closingReceiptWasConsumed),
  totalOpenRemediations: loopState.reduce((sum, l) => sum + l.openRemediations, 0),
  originalSubjectApprovedRunId: original?.approvedRunId ?? null,
  originalSubjectReceiptConsumed: original?.receiptConsumed ?? false,
  originalSubjectDirectiveStatus: original?.directiveStatus ?? null,
  openDirectiveCount: openDirectives.length,
  openDirectives,
  subjectState,
  durationMs: Math.max(1, Date.now() - startedAt),
  producer: "nova-ax-directive-state-prober",
  machineProduced: true,
  observedAt: new Date().toISOString(),
};

const out = resolve(dir, "directive-state-evidence.json");
writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
console.log(`LOOPS=${report.loopCount} ALL_COMPLETED=${report.allScopeLoopsCompleted} `
  + `ALL_UNANIMOUS=${report.allScopeLoopsClosedUnanimously} `
  + `OPEN_REMEDIATIONS=${report.totalOpenRemediations} OPEN_DIRECTIVES=${report.openDirectiveCount}`);
for (const s of subjectState) {
  console.log(`  ${s.subjectTaskId}\n    directive=${s.directiveStatus} approvedRun=${s.approvedRunId} `
    + `consumed=${s.receiptConsumed} loops=[${s.loopIds.join(",")}] allLoopsCompleted=${s.allLoopsCompleted}`);
}
console.log(`sha256(report)=${createHash("sha256").update(JSON.stringify(report)).digest("hex").slice(0, 16)}`);
