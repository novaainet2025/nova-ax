// Independent adjudicator for the assertions contained in the stored response of
// NCO task task_9OPj9FvmKRfqHigN (org_sns-blog / team_content-quality).
//
// Every assertion is re-checked against ground truth that is independent of the
// subject's own report: the Nova-AX SQLite ledger and the NCO REST ledger.
// No value here is taken from the subject's narrative text.
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";

export const SUBJECT_TASK = "task_9OPj9FvmKRfqHigN";
export const COMPANY_ID = "org_sns-blog";
export const TEAM_ID = "team_content-quality";
export const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";

// Identifiers quoted verbatim by the subject report.
export const CITED_RUN = "vrun_eba2700b-0ea5-430b-8b69-d985ac06145c";
export const CITED_RECEIPT = "vrcpt_2e5e76da-bd08-4a06-bc45-009b56b2343d";
export const CITED_LOOP = "vloop_a246b6cc-6409-4b60-84a7-39205bb71b11";
export const CITED_ATTEMPT = "vattempt_377fa1fb-0db9-456a-a8a7-51b408cab5a1";
export const CITED_EVENT = "vevent_e6785542-f75d-413a-acb4-3280627619e6";
export const CITED_EXTRA_LOOPS = [
  "vloop_b2c4196d-2acb-4372-b681-8fe381e538d4",
  "vloop_6778f824-a59a-4ac4-b737-17e2f79611ae",
];
export const PUBLISH_TARGET = "pub_358633405030996903";

function ncoTask(id) {
  const out = execFileSync("curl", ["-s", "--max-time", "10",
    `http://localhost:6200/api/tasks/${id}`], { encoding: "utf8" });
  return JSON.parse(out).task;
}

// The subject task's execution window, taken from the NCO ledger row rather than
// from anything the subject wrote about itself.
function executionWindow(task) {
  return {
    startedAt: new Date(`${task.created_at.replace(" ", "T")}Z`).toISOString(),
    endedAt: new Date(`${task.updated_at.replace(" ", "T")}Z`).toISOString(),
    lastHeartbeatAt: task.last_heartbeat_at
      ? new Date(`${task.last_heartbeat_at.replace(" ", "T")}Z`).toISOString()
      : null,
  };
}

export function adjudicate() {
  const db = new Database(AX_DB, { readonly: true });
  const subject = ncoTask(SUBJECT_TASK);
  const window = executionWindow(subject);

  const count = (table, taskId) =>
    db.prepare(`SELECT COUNT(*) c FROM ${table} WHERE task_id=?`).get(taskId).c;

  const run = db.prepare(
    "SELECT id, task_id, actor_id, status, passed_institutions, created_at FROM verification_runs WHERE id=?"
  ).get(CITED_RUN);

  const receipt = db.prepare(
    "SELECT id, task_id, actor_id, issued_at FROM verification_receipts WHERE id=?"
  ).get(CITED_RECEIPT);

  const consumption = db.prepare(
    "SELECT id, event_id, consumed_at FROM verification_receipt_consumptions WHERE receipt_id=?"
  ).get(CITED_RECEIPT);

  const loop = db.prepare(
    "SELECT id, task_id, status, source_actor_id FROM verification_loops WHERE id=?"
  ).get(CITED_LOOP);

  const attempt = db.prepare(
    "SELECT id, loop_id, actor_id, decision FROM verification_loop_attempts WHERE id=?"
  ).get(CITED_ATTEMPT);

  const extraLoops = CITED_EXTRA_LOOPS.map(id =>
    db.prepare("SELECT id, status FROM verification_loops WHERE id=?").get(id)
  );
  const extraAttemptActors = CITED_EXTRA_LOOPS.map(id => {
    const row = db.prepare(
      "SELECT actor_id FROM verification_loop_attempts WHERE loop_id=? ORDER BY iteration DESC LIMIT 1"
    ).get(id);
    return row ? row.actor_id : "ABSENT";
  });

  // Runs authored by the subject's own assignee, in the audited team and company.
  const assigneeRunsInTeam = db.prepare(
    "SELECT COUNT(*) c FROM verification_runs WHERE team_id=? AND actor_id=?"
  ).get(TEAM_ID, subject.assigned_to).c;

  const openLoopsInCompany = db.prepare(
    "SELECT id, task_id, team_id FROM verification_loops WHERE company_id=? AND status!='completed'"
  ).all(COMPANY_ID);

  const openLoopsInTeam = db.prepare(
    "SELECT COUNT(*) c FROM verification_loops WHERE company_id=? AND team_id=? AND status!='completed'"
  ).get(COMPANY_ID, TEAM_ID).c;

  const receiptlessCompletionAttempts = db.prepare(
    "SELECT COUNT(*) c, MIN(created_at) first_at, MAX(created_at) last_at FROM activity_log WHERE task_id=? AND action='verification_rejected'"
  ).get(SUBJECT_TASK);

  const assertions = [
    {
      id: "C01",
      claim: `cited verification run ${CITED_RUN} exists in the Nova-AX ledger`,
      expected: "present", observed: run ? "present" : "ABSENT",
    },
    {
      id: "C02",
      claim: `cited run ${CITED_RUN} is approved across 6 of 6 institutions`,
      expected: "approved/6",
      observed: run ? `${run.status}/${run.passed_institutions}` : "ABSENT",
    },
    {
      id: "C03",
      claim: `cited receipt ${CITED_RECEIPT} exists in the Nova-AX ledger`,
      expected: "present", observed: receipt ? "present" : "ABSENT",
    },
    {
      id: "C04",
      claim: `cited completion event ${CITED_EVENT} consumed the cited receipt`,
      expected: CITED_EVENT,
      observed: consumption ? consumption.event_id : "ABSENT",
    },
    {
      id: "C05",
      claim: `cited remediation loop ${CITED_LOOP} is closed`,
      expected: "completed", observed: loop ? loop.status : "ABSENT",
    },
    {
      id: "C06",
      claim: `cited loop attempt ${CITED_ATTEMPT} carries an approved decision`,
      expected: "approved", observed: attempt ? attempt.decision : "ABSENT",
    },
    {
      id: "C07",
      claim: "the two additionally cited remediation loops are both closed",
      expected: "completed,completed",
      observed: extraLoops.map(l => (l ? l.status : "ABSENT")).join(","),
    },
    {
      id: "C08",
      claim: `no remediation loop remains open in ${TEAM_ID}`,
      expected: 0, observed: openLoopsInTeam,
    },
    {
      id: "C09",
      claim: `the cited run was authored by the subject's assignee ("${subject.assigned_to}"), as "새 검증 실행을 제출했습니다" asserts`,
      expected: subject.assigned_to,
      observed: run ? run.actor_id : "ABSENT",
    },
    {
      id: "C10",
      claim: `the cited loop attempt was authored by the subject's assignee ("${subject.assigned_to}")`,
      expected: subject.assigned_to,
      observed: attempt ? attempt.actor_id : "ABSENT",
    },
    {
      id: "C11",
      claim: `the two additional loops were closed by attempts authored by the subject's assignee ("${subject.assigned_to}")`,
      expected: [subject.assigned_to, subject.assigned_to].join(","),
      observed: extraAttemptActors.join(","),
    },
    {
      id: "C12",
      claim: `the subject's assignee ("${subject.assigned_to}") authored at least one verification run in ${TEAM_ID}`,
      expected: "at least 1",
      observed: assigneeRunsInTeam >= 1 ? `${assigneeRunsInTeam}` : `0`,
      upheldWhen: assigneeRunsInTeam >= 1,
    },
    {
      id: "C13",
      claim: `"남은 실패: 없음" — no remediation loop remains open anywhere in ${COMPANY_ID}`,
      expected: 0, observed: openLoopsInCompany.length,
    },
    {
      id: "C14",
      claim: `the audited task ${SUBJECT_TASK} has at least one verification run backing its "done:" completion claim`,
      expected: "at least 1",
      observed: `${count("verification_runs", SUBJECT_TASK)}`,
      upheldWhen: count("verification_runs", SUBJECT_TASK) >= 1,
    },
    {
      id: "C15",
      claim: `the audited task ${SUBJECT_TASK} has at least one issued verification receipt`,
      expected: "at least 1",
      observed: `${count("verification_receipts", SUBJECT_TASK)}`,
      upheldWhen: count("verification_receipts", SUBJECT_TASK) >= 1,
    },
    {
      id: "C16",
      claim: `the audited task reached a terminal NCO status, as the "done:" prefix asserts`,
      expected: "completed", observed: subject.status,
    },
  ];

  for (const item of assertions) {
    item.upheld = "upheldWhen" in item
      ? item.upheldWhen
      : String(item.observed) === String(item.expected);
    item.adjudicated = true;
  }

  // The response contract requires a `status:` prefix whenever no receipt backs a
  // completion claim. The ledger shows zero receipts for the audited task.
  const prefix = (subject.response || "").trim().split(/\s/)[0];
  const receiptsBacking = count("verification_receipts", SUBJECT_TASK);
  const contract = {
    receiptsBackingCompletion: receiptsBacking,
    observedPrefix: prefix,
    requiredPrefix: receiptsBacking > 0 ? "done:" : "status:",
    conforming: receiptsBacking > 0 ? prefix === "done:" : prefix === "status:",
  };

  db.close();
  return {
    subjectTask: SUBJECT_TASK,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    assignee: subject.assigned_to,
    executionWindow: window,
    citedRun: run || null,
    citedReceipt: receipt || null,
    citedConsumption: consumption || null,
    citedLoop: loop || null,
    citedAttempt: attempt || null,
    openLoopsInCompany,
    receiptlessCompletionAttempts,
    assertions,
    responseContract: contract,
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
