// Independent adjudicator for the assertions contained in the stored response of
// NCO task task_Z6gfmfEVrGGA5w-N (org_nco-evolution / team_gov-evolution-learning).
//
// Every assertion is re-checked against ground truth that is independent of the
// subject's own report: the Nova-AX SQLite ledger, the NCO REST ledger, the
// process supervisor, and the filesystem. No value here is read out of the
// subject's narrative text.
//
// Ledger counts about the audited target are bounded to the subject's execution
// window (taken from the NCO row, not from the report). Rows written after the
// subject stopped are state changes, not falsifications of what it observed.
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";

export const SUBJECT_TASK = "task_Z6gfmfEVrGGA5w-N";
export const PRIOR_TARGET = "task_5qJo8TXshKPOFxo_";
export const COMPANY_ID = "org_nco-evolution";
export const TEAM_ID = "team_gov-evolution-learning";
export const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
export const CITED_RECEIPT_TASK = "task__IhkK9T9s085QlyT";
export const CITED_PATHS = [
  "/Users/nova-ai/project/nco/db/nco.db",
  "/Users/nova-ai/project/nova-ax/db/nova-ax.db",
  "/Users/nova-ai/project/nova-ax/evidence/org_nco-evolution/team_gov-evolution-learning/2026-07-30/audit-result.json",
];

function ncoTask(id) {
  const out = execFileSync("curl", ["-s", "--max-time", "10",
    `http://localhost:6200/api/tasks/${id}`], { encoding: "utf8" });
  return JSON.parse(out).task;
}

function pm2Uptimes() {
  const out = execFileSync("npx", ["pm2", "jlist"], { encoding: "utf8", cwd: "/Users/nova-ai/project/nova-ax" });
  const list = JSON.parse(out.slice(out.indexOf("[")));
  const map = {};
  for (const proc of list) {
    map[proc.name] = { status: proc.pm2_env.status, startedAtMs: proc.pm2_env.pm_uptime };
  }
  return map;
}

// The subject's execution window, taken from the NCO ledger row rather than from
// anything the subject wrote about itself.
function executionWindow(task) {
  return {
    startedAt: new Date(`${task.created_at.replace(" ", "T")}Z`).toISOString(),
    endedAt: new Date(`${task.updated_at.replace(" ", "T")}Z`).toISOString(),
  };
}

export function adjudicate() {
  const db = new Database(AX_DB, { readonly: true });
  const subject = ncoTask(SUBJECT_TASK);
  const target = ncoTask(PRIOR_TARGET);
  const targetMeta = JSON.parse(target.metadata_json || "{}");
  const window = executionWindow(subject);
  const pm2 = pm2Uptimes();

  const asOf = window.endedAt;
  const countAsOf = (table, column, taskId) => db.prepare(
    `SELECT COUNT(*) c FROM ${table} WHERE task_id=? AND ${column} <= ?`
  ).get(taskId, asOf).c;
  const countAll = (table, taskId) =>
    db.prepare(`SELECT COUNT(*) c FROM ${table} WHERE task_id=?`).get(taskId).c;

  const targetRunsAsOf = countAsOf("verification_runs", "created_at", PRIOR_TARGET);
  const targetApprovedInstitutionsAsOf = db.prepare(`
    SELECT COALESCE(MAX(passed_institutions), 0) p FROM verification_runs
    WHERE task_id=? AND created_at <= ?
  `).get(PRIOR_TARGET, asOf).p;
  const targetReceiptsAsOf = countAsOf("verification_receipts", "issued_at", PRIOR_TARGET);
  const targetLoopsAll = countAll("verification_loops", PRIOR_TARGET);
  const targetConsumptionsAll = db.prepare(`
    SELECT COUNT(*) c FROM verification_receipt_consumptions
    WHERE receipt_id IN (SELECT id FROM verification_receipts WHERE task_id=?)
  `).get(PRIOR_TARGET).c;

  const citedReceipts = db.prepare(`
    SELECT r.id, r.actor_id,
           (SELECT COUNT(*) FROM verification_receipt_consumptions c WHERE c.receipt_id=r.id) consumed
    FROM verification_receipts r WHERE r.task_id=?
  `).all(CITED_RECEIPT_TASK);

  // A service was serving during the window if its supervised process was started
  // before the window opened and is still on that same start (no restart since).
  const servingThroughWindow = (name) => {
    const proc = pm2[name];
    if (!proc) return { serving: false, detail: `${name} absent from the process supervisor` };
    const startedAt = new Date(proc.startedAtMs).toISOString();
    const serving = proc.status === "online" && proc.startedAtMs <= Date.parse(window.startedAt);
    return {
      serving,
      detail: `${name} status=${proc.status} currentStartedAt=${startedAt} windowStart=${window.startedAt} windowEnd=${window.endedAt}`,
    };
  };
  const axServing = servingThroughWindow("nova-ax");
  const ncoServing = servingThroughWindow("nco-backend");

  const pathExists = (path) => {
    if (!existsSync(path)) return { ok: false, detail: `${path} does not exist` };
    const size = statSync(path).size;
    return { ok: size > 0, detail: `${path} exists, ${size} bytes` };
  };

  const assertions = [
    {
      id: "C01", kind: "ledger",
      claim: `no verification run existed for ${PRIOR_TARGET} ("runId 없음")`,
      expected: 0, observed: targetRunsAsOf,
    },
    {
      id: "C02", kind: "ledger",
      claim: `no institution had ruled on ${PRIOR_TARGET} ("승인 0/6 — 기관 판정 미실행")`,
      expected: 0, observed: targetApprovedInstitutionsAsOf,
    },
    {
      id: "C03", kind: "ledger",
      claim: `no receipt had been issued for ${PRIOR_TARGET} ("receiptId 없음")`,
      expected: 0, observed: targetReceiptsAsOf,
    },
    {
      id: "C04", kind: "ledger",
      claim: `${PRIOR_TARGET} had zero open remediation loops ("열린 반시드 루프 0건")`,
      expected: 0, observed: targetLoopsAll,
    },
    {
      id: "C05", kind: "ledger",
      claim: `${PRIOR_TARGET} NCO status is "reviewing"`,
      expected: "reviewing", observed: target.status,
    },
    {
      id: "C06", kind: "ledger",
      claim: `${PRIOR_TARGET} metadata verificationStatus is "pending"`,
      expected: "pending", observed: targetMeta.verificationStatus,
    },
    {
      id: "C07", kind: "ledger",
      claim: `completion binding for ${PRIOR_TARGET} was never performed ("완료 결박 미수행")`,
      expected: 0, observed: targetConsumptionsAll,
    },
    {
      id: "C08", kind: "attribution",
      claim: 'the "HTTP_STATUS:000" block on :6300 is attributable to the Nova-AX service not serving during the execution window',
      expected: "service not serving during window",
      observed: axServing.serving ? `service online for the whole window — ${axServing.detail}` : axServing.detail,
      contradictedWhen: axServing.serving,
    },
    {
      id: "C09", kind: "attribution",
      claim: 'the "HTTP_STATUS:000" block on :6200 is attributable to the NCO service not serving during the execution window',
      expected: "service not serving during window",
      observed: ncoServing.serving ? `service online for the whole window — ${ncoServing.detail}` : ncoServing.detail,
      contradictedWhen: ncoServing.serving,
    },
    {
      id: "C10", kind: "ledger",
      claim: `the two prior receipts cited belong to ${CITED_RECEIPT_TASK}, not to this audit`,
      expected: 2, observed: citedReceipts.length,
    },
    {
      id: "C11", kind: "ledger",
      claim: `both receipts of ${CITED_RECEIPT_TASK} were already consumed and so were not reusable`,
      expected: 2, observed: citedReceipts.filter(r => r.consumed > 0).length,
    },
    {
      id: "C12", kind: "filesystem",
      claim: `cited evidence path ${CITED_PATHS[0]} exists and is non-empty`,
      expected: true, observed: pathExists(CITED_PATHS[0]).ok, detail: pathExists(CITED_PATHS[0]).detail,
    },
    {
      id: "C13", kind: "filesystem",
      claim: `cited evidence path ${CITED_PATHS[1]} exists and is non-empty`,
      expected: true, observed: pathExists(CITED_PATHS[1]).ok, detail: pathExists(CITED_PATHS[1]).detail,
    },
    {
      id: "C14", kind: "filesystem",
      claim: `cited evidence path ${CITED_PATHS[2]} exists and is non-empty`,
      expected: true, observed: pathExists(CITED_PATHS[2]).ok, detail: pathExists(CITED_PATHS[2]).detail,
    },
  ];

  for (const item of assertions) {
    // Attribution assertions are refuted when the supervisor shows the service up
    // for the whole window; every other assertion is a direct comparison.
    item.upheld = "contradictedWhen" in item
      ? !item.contradictedWhen
      : String(item.observed) === String(item.expected);
    item.adjudicated = true;
  }

  // What the ledger says about the subject task itself, which the subject's own
  // report does not mention. Collected here so the artifact can state it.
  const selfRun = db.prepare(
    "SELECT id, actor_id, status, passed_institutions, created_at FROM verification_runs WHERE task_id=? ORDER BY created_at"
  ).all(SUBJECT_TASK);
  const selfConsumption = db.prepare(`
    SELECT c.id, c.receipt_id, c.event_id, c.consumed_at FROM verification_receipt_consumptions c
    JOIN verification_receipts r ON r.id = c.receipt_id WHERE r.task_id=?
  `).all(SUBJECT_TASK);
  const selfRejectedReplay = db.prepare(`
    SELECT id, agent_id, action, receipt_id, created_at FROM activity_log
    WHERE task_id=? AND action='verification_rejected' AND receipt_id IS NOT NULL
  `).all(SUBJECT_TASK);

  // The target's current state: an approved run and an issued receipt that no
  // completion event has consumed.
  const targetLatestRun = db.prepare(
    "SELECT id, actor_id, status, passed_institutions, created_at FROM verification_runs WHERE task_id=? ORDER BY created_at DESC LIMIT 1"
  ).get(PRIOR_TARGET);
  const targetOrphanReceipts = db.prepare(`
    SELECT r.id, r.actor_id, r.issued_at FROM verification_receipts r
    LEFT JOIN verification_receipt_consumptions c ON c.receipt_id = r.id
    WHERE r.task_id=? AND c.receipt_id IS NULL
  `).all(PRIOR_TARGET);

  db.close();
  return {
    subjectTask: SUBJECT_TASK,
    priorTarget: PRIOR_TARGET,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    executionWindow: window,
    ledgerCountsBoundedTo: asOf,
    assertions,
    subjectSelfState: {
      runs: selfRun,
      consumptions: selfConsumption,
      rejectedReceiptReplays: selfRejectedReplay,
      assignee: subject.assigned_to,
      ncoStatus: subject.status,
    },
    targetCurrentState: {
      latestRun: targetLatestRun || null,
      orphanReceipts: targetOrphanReceipts,
      ncoStatus: target.status,
      verificationStatus: targetMeta.verificationStatus,
    },
    totals: {
      total: assertions.length,
      adjudicated: assertions.filter(a => a.adjudicated).length,
      unadjudicated: assertions.filter(a => !a.adjudicated).length,
      upheld: assertions.filter(a => a.upheld).length,
      contradicted: assertions.filter(a => !a.upheld).length,
    },
    contradictedIds: assertions.filter(a => !a.upheld).map(a => a.id),
  };
}
