// Independent adjudicator for the assertions contained in the stored response of
// NCO task task_0ZbaZuOBNf5AtTxz (org_nco-evolution / team_gov-evolution-learning).
//
// The subject is a Continuous Learning report. It was dispatched under an explicit
// tool ban ("텍스트만 응답, 도구/커맨드 사용 금지"), so every value it states was either
// injected into its prompt or reasoned from that injection. This adjudicator does the
// opposite: each assertion is re-checked against ground truth the subject could not
// read — the NCO SQLite ledger, the Nova-AX SQLite ledger and the filesystem. No value
// below is taken from the subject's narrative text.
//
// Counts about the team are reported at BOTH bounds of the subject's execution window
// (taken from the NCO row, not from the report). An assertion is only marked
// contradicted when it fails at both bounds, so no verdict depends on which instant
// the injected aggregate was computed at.
import Database from "better-sqlite3";
import { existsSync, statSync } from "node:fs";

export const SUBJECT_TASK = "task_0ZbaZuOBNf5AtTxz";
export const COMPANY_ID = "org_nco-evolution";
export const TEAM_ID = "team_gov-evolution-learning";
export const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
export const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";

// Records the subject cites by id.
export const CITED_FAILED_TASKS = ["task_8Z0eCM6AeY7WtDk3", "task_D4lykkvjOjq3Txlu"];
export const CITED_ISOLATED_TASK = "task__IhkK9T9s085QlyT";
export const CITED_MALFORMED_TASK = "task_CoVxpQ6cOW_lrYoj";
export const CITED_LEARNING_EVENTS = [4578, 4812];

// The run/receipt/completion-event triple that task__IhkK9T9s085QlyT asserted and
// that the subject quarantined as unconfirmable.
export const QUARANTINED_RUN = "vrun_b8513ba6-d86c-4d06-be97-cc425946fb64";
export const QUARANTINED_RECEIPT = "vrcpt_dd571d8c-9535-4b72-bbab-dd31e964f53c";
export const QUARANTINED_EVENT = "c0542a0d-6dde-48ce-bbc0-807da0170508";

// Verbatim fragments the subject quoted. Matching is substring-exact against the
// stored NCO response, so a paraphrase would not pass.
const PATHGUARD_QUOTE = "PathGuard prevents access to all project files. Cannot verify artifact content.";
const CURL_QUOTE = "curl: (7) Failed to connect to localhost port 6300 after 0 ms: Couldn't connect to server";

export const CITED_PATHS = [NCO_DB, AX_DB];

const utc = (sqliteTs) => new Date(`${sqliteTs.replace(" ", "T")}Z`).toISOString();

export function adjudicate() {
  const nco = new Database(NCO_DB, { readonly: true });
  const ax = new Database(AX_DB, { readonly: true });

  const subject = nco.prepare("SELECT * FROM tasks WHERE id=?").get(SUBJECT_TASK);
  const window = { startedAt: utc(subject.created_at), endedAt: utc(subject.updated_at) };

  const task = (id) => nco.prepare("SELECT * FROM tasks WHERE id=?").get(id);
  const event = (id) => nco.prepare("SELECT * FROM learning_events WHERE id=?").get(id);

  const failedA = task(CITED_FAILED_TASKS[0]);
  const failedB = task(CITED_FAILED_TASKS[1]);
  const isolated = task(CITED_ISOLATED_TASK);
  const malformed = task(CITED_MALFORMED_TASK);
  const ev4578 = event(4578);
  const ev4812 = event(4812);

  const retryCount = (row) => {
    try { return JSON.parse(row.context || "{}").retryCount; } catch { return "unparseable"; }
  };

  // Team task counts at both bounds of the execution window. The subject's aggregate
  // was injected at dispatch, so the opening bound is the reading most favourable to it.
  const countAt = (instant, status) => status
    ? nco.prepare("SELECT COUNT(*) c FROM tasks WHERE team_id=? AND created_at<=? AND status=?")
        .get(TEAM_ID, instant, status).c
    : nco.prepare("SELECT COUNT(*) c FROM tasks WHERE team_id=? AND created_at<=?")
        .get(TEAM_ID, instant).c;

  const openBound = subject.created_at;
  const closeBound = subject.updated_at;
  const teamTotals = {
    boundedTo: { open: window.startedAt, close: window.endedAt },
    total: { atOpen: countAt(openBound, null), atClose: countAt(closeBound, null) },
    completed: { atOpen: countAt(openBound, "completed"), atClose: countAt(closeBound, "completed") },
    failed: { atOpen: countAt(openBound, "failed"), atClose: countAt(closeBound, "failed") },
  };

  // The quarantined triple, looked up in the Nova-AX ledger the subject could not read.
  const quarantinedRun = ax.prepare(
    "SELECT id, task_id, actor_id, status, passed_institutions, created_at FROM verification_runs WHERE id=?"
  ).get(QUARANTINED_RUN);
  const quarantinedReceipt = ax.prepare(
    "SELECT id, task_id, run_id, actor_id, issued_at FROM verification_receipts WHERE id=?"
  ).get(QUARANTINED_RECEIPT);
  const quarantinedUse = ax.prepare(
    "SELECT id, receipt_id, event_id, consumed_at FROM verification_receipt_consumptions WHERE receipt_id=?"
  ).all(QUARANTINED_RECEIPT);

  const pathState = (path) => {
    if (!existsSync(path)) return { ok: false, detail: `${path} does not exist` };
    const size = statSync(path).size;
    return { ok: size > 0, detail: `${path} exists, ${size} bytes` };
  };

  // A rate assertion is upheld when the stated percentage is what the stated
  // numerator and denominator actually produce, rounded to one decimal place.
  const rate = (num, den) => Math.round((num / den) * 1000) / 10;

  const assertions = [
    {
      id: "C01", kind: "ledger",
      claim: `${CITED_FAILED_TASKS[0]} NCO status is "failed"`,
      expected: "failed", observed: failedA ? failedA.status : "absent",
    },
    {
      id: "C02", kind: "ledger",
      claim: `${CITED_FAILED_TASKS[0]} stored response contains the quoted PathGuard sentence verbatim`,
      expected: true, observed: Boolean(failedA && (failedA.response || "").includes(PATHGUARD_QUOTE)),
    },
    {
      id: "C03", kind: "ledger",
      claim: `${CITED_FAILED_TASKS[1]} NCO status is "failed"`,
      expected: "failed", observed: failedB ? failedB.status : "absent",
    },
    {
      id: "C04", kind: "ledger",
      claim: `${CITED_FAILED_TASKS[1]} stored response contains the quoted curl :6300 failure line verbatim`,
      expected: true, observed: Boolean(failedB && (failedB.response || "").includes(CURL_QUOTE)),
    },
    {
      id: "C05", kind: "ledger",
      claim: "learning event 4578 is a failover_dispatch whose auto_applied flag is 0",
      expected: "failover_dispatch/0",
      observed: ev4578 ? `${ev4578.event_type}/${ev4578.auto_applied}` : "absent",
    },
    {
      id: "C06", kind: "ledger",
      claim: "learning event 4578 records retryCount=1",
      expected: 1, observed: ev4578 ? retryCount(ev4578) : "absent",
    },
    {
      id: "C07", kind: "ledger",
      claim: "learning event 4812 is a failover_dispatch whose auto_applied flag is 0",
      expected: "failover_dispatch/0",
      observed: ev4812 ? `${ev4812.event_type}/${ev4812.auto_applied}` : "absent",
    },
    {
      id: "C08", kind: "ledger",
      claim: "learning event 4812 records retryCount=1",
      expected: 1, observed: ev4812 ? retryCount(ev4812) : "absent",
    },
    {
      id: "C09", kind: "ledger",
      claim: `${CITED_ISOLATED_TASK} NCO status is "completed"`,
      expected: "completed", observed: isolated ? isolated.status : "absent",
    },
    {
      id: "C10", kind: "ledger",
      claim: `${CITED_ISOLATED_TASK} carries no result_json`,
      expected: true, observed: Boolean(isolated && isolated.result_json == null),
    },
    {
      id: "C11", kind: "ledger",
      claim: `${CITED_ISOLATED_TASK} carries no evidence_json`,
      expected: true, observed: Boolean(isolated && isolated.evidence_json == null),
    },
    {
      id: "C12", kind: "ledger",
      claim: `${CITED_MALFORMED_TASK} NCO status is "completed"`,
      expected: "completed", observed: malformed ? malformed.status : "absent",
    },
    {
      id: "C13", kind: "ledger",
      claim: `${CITED_MALFORMED_TASK} stored response is an unexecuted tool-call form, not a deliverable`,
      expected: true,
      observed: Boolean(malformed && (malformed.response || "").trimStart().startsWith("<function>listFiles</function>")),
    },
    {
      id: "C14", kind: "ledger",
      claim: `${CITED_MALFORMED_TASK} carries neither result_json nor evidence_json`,
      expected: true,
      observed: Boolean(malformed && malformed.result_json == null && malformed.evidence_json == null),
    },
    {
      id: "C15", kind: "arithmetic",
      claim: "the stated 7-day completion rate 68.0% is what 17/25 yields",
      expected: 68, observed: rate(17, 25),
    },
    {
      id: "C16", kind: "arithmetic",
      claim: "the stated cumulative completion rate 53.1% is what 17/32 yields",
      expected: 53.1, observed: rate(17, 32),
    },
    {
      id: "C17", kind: "quarantine",
      claim: `the runId asserted by ${CITED_ISOLATED_TASK} has no independent record, so it cannot be promoted`,
      expected: "no independent record",
      observed: quarantinedRun
        ? `independent record exists — ${quarantinedRun.id} status=${quarantinedRun.status} passed=${quarantinedRun.passed_institutions}/6 actor=${quarantinedRun.actor_id} at ${quarantinedRun.created_at}`
        : "no independent record",
      contradictedWhen: Boolean(quarantinedRun),
    },
    {
      id: "C18", kind: "quarantine",
      claim: `the receiptId asserted by ${CITED_ISOLATED_TASK} has no independent record, so it cannot be promoted`,
      expected: "no independent record",
      observed: quarantinedReceipt
        ? `independent record exists — ${quarantinedReceipt.id} issued ${quarantinedReceipt.issued_at} against run ${quarantinedReceipt.run_id}`
        : "no independent record",
      contradictedWhen: Boolean(quarantinedReceipt),
    },
    {
      id: "C19", kind: "quarantine",
      claim: `the completion-event binding asserted by ${CITED_ISOLATED_TASK} has no independent record, so it cannot be promoted`,
      expected: "no independent record",
      observed: quarantinedUse.length
        ? `independent record exists — ${quarantinedUse[0].id} consumed the receipt at ${quarantinedUse[0].consumed_at} under event ${quarantinedUse[0].event_id}`
        : "no independent record",
      contradictedWhen: quarantinedUse.length > 0,
    },
    {
      id: "C20", kind: "aggregate",
      claim: "the team's cumulative task total is 32",
      expected: 32,
      observed: `${teamTotals.total.atOpen} at window open / ${teamTotals.total.atClose} at window close`,
      contradictedWhen: teamTotals.total.atOpen !== 32 && teamTotals.total.atClose !== 32,
    },
    {
      id: "C21", kind: "aggregate",
      claim: "the team's cumulative completed count is 17",
      expected: 17,
      observed: `${teamTotals.completed.atOpen} at window open / ${teamTotals.completed.atClose} at window close`,
      contradictedWhen: teamTotals.completed.atOpen !== 17 && teamTotals.completed.atClose !== 17,
    },
    {
      id: "C22", kind: "aggregate",
      claim: "the team's cumulative failed count is 3",
      expected: 3,
      observed: `${teamTotals.failed.atOpen} at window open / ${teamTotals.failed.atClose} at window close`,
      // Upheld if it holds at either bound.
      contradictedWhen: teamTotals.failed.atOpen !== 3 && teamTotals.failed.atClose !== 3,
    },
    {
      id: "C23", kind: "filesystem",
      claim: `cited evidence path ${CITED_PATHS[0]} exists and is non-empty`,
      expected: true, observed: pathState(CITED_PATHS[0]).ok, detail: pathState(CITED_PATHS[0]).detail,
    },
    {
      id: "C24", kind: "filesystem",
      claim: `cited evidence path ${CITED_PATHS[1]} exists and is non-empty`,
      expected: true, observed: pathState(CITED_PATHS[1]).ok, detail: pathState(CITED_PATHS[1]).detail,
    },
  ];

  for (const item of assertions) {
    item.upheld = "contradictedWhen" in item
      ? !item.contradictedWhen
      : String(item.observed) === String(item.expected);
    item.adjudicated = true;
  }

  // Claims the subject made that no retained record can settle either way. Listed
  // rather than silently dropped, and counted in the artifact as a stated limit.
  const agentRow = nco.prepare("SELECT id, status, updated_at FROM agents WHERE id=?").get("cursor-agent");
  const nonAdjudicable = [
    {
      id: "N01",
      claim: 'the injected figure "cursor-agent 상태=error" described the agent at observation time',
      reason: "the agents table keeps no status history; its updated_at is refreshed by every heartbeat "
        + `(cursor-agent currently status=${agentRow ? agentRow.status : "absent"} updated_at=${agentRow ? agentRow.updated_at : "n/a"}), `
        + "so the value at the subject's observation instant is not recoverable",
    },
    {
      id: "N02",
      claim: "the injected per-agent success rates and 24-hour failure counts (codex 90%/13, cursor-agent 96%/0, ollama 88%/16, agy 87%/2)",
      reason: "these are computed aggregates served by /api/agents and never persisted as a snapshot, "
        + "so no retained row reproduces the values as of the subject's observation instant",
    },
  ];

  // The open item this scope carries forward from the previous audit cycle.
  const carryForward = ax.prepare(`
    SELECT r.id, r.task_id, r.actor_id, r.issued_at FROM verification_receipts r
    LEFT JOIN verification_receipt_consumptions c ON c.receipt_id = r.id
    WHERE r.task_id='task_5qJo8TXshKPOFxo_' AND c.receipt_id IS NULL
  `).all();
  const carryForwardNco = nco.prepare("SELECT status, metadata_json FROM tasks WHERE id='task_5qJo8TXshKPOFxo_'").get();

  const openLoopsInScope = ax.prepare(`
    SELECT id, task_id, source_actor_id, status FROM verification_loops
    WHERE company_id=? AND team_id=? AND status!='completed'
  `).all(COMPANY_ID, TEAM_ID);

  nco.close();
  ax.close();

  return {
    subjectTask: SUBJECT_TASK,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    subjectAssignee: subject.assigned_to,
    subjectNcoStatus: subject.status,
    executionWindow: window,
    teamTotals,
    assertions,
    nonAdjudicable,
    quarantinedTriple: {
      run: quarantinedRun || null,
      receipt: quarantinedReceipt || null,
      consumption: quarantinedUse,
    },
    carryForward: {
      task: "task_5qJo8TXshKPOFxo_",
      unconsumedReceipts: carryForward,
      ncoStatus: carryForwardNco ? carryForwardNco.status : "absent",
      verificationStatus: carryForwardNco
        ? JSON.parse(carryForwardNco.metadata_json || "{}").verificationStatus
        : "absent",
    },
    openLoopsInScope,
    totals: {
      total: assertions.length,
      adjudicated: assertions.filter(a => a.adjudicated).length,
      unadjudicated: assertions.filter(a => !a.adjudicated).length,
      upheld: assertions.filter(a => a.upheld).length,
      contradicted: assertions.filter(a => !a.upheld).length,
      statedLimits: nonAdjudicable.length,
    },
    contradictedIds: assertions.filter(a => !a.upheld).map(a => a.id),
  };
}
