// Independent adjudicator for the assertions contained in the stored response of
// NCO task task_ndS_JRdD-GtcYC9x (org_sns-blog / team_content-quality).
//
// Every assertion is re-checked against ground truth that is independent of the
// subject's own report: the Nova-AX SQLite ledger, the NCO REST ledger, and the
// process table. No value here is taken from the subject's narrative text.
import Database from "better-sqlite3";
import { execFileSync } from "node:child_process";

export const SUBJECT_TASK = "task_ndS_JRdD-GtcYC9x";
export const PRIOR_TARGET = "task_9OPj9FvmKRfqHigN";
export const COMPANY_ID = "org_sns-blog";
export const TEAM_ID = "team_content-quality";
export const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
export const CITED_LOOP = "vloop_a246b6cc-6409-4b60-84a7-39205bb71b11";

function ncoTask(id) {
  const out = execFileSync("curl", ["-s", "--max-time", "10",
    `http://localhost:6200/api/tasks/${id}`], { encoding: "utf8" });
  return JSON.parse(out).task;
}

function pm2Uptimes() {
  const out = execFileSync("npx", ["pm2", "jlist"], { encoding: "utf8", cwd: "/Users/nova-ai/project/nova-ax" });
  const start = out.indexOf("[");
  const list = JSON.parse(out.slice(start));
  const map = {};
  for (const proc of list) {
    map[proc.name] = { status: proc.pm2_env.status, startedAtMs: proc.pm2_env.pm_uptime };
  }
  return map;
}

// The subject task's execution window, taken from the NCO ledger row rather than
// from anything the subject wrote about itself.
function executionWindow(task) {
  return {
    startedAt: new Date(`${task.created_at.replace(" ", "T")}Z`).toISOString(),
    endedAt: new Date(`${task.updated_at.replace(" ", "T")}Z`).toISOString(),
  };
}

export function adjudicate() {
  const db = new Database(AX_DB, { readonly: true });
  const subject = ncoTask(SUBJECT_TASK);
  const prior = ncoTask(PRIOR_TARGET);
  const priorMeta = JSON.parse(prior.metadata_json || "{}");
  const window = executionWindow(subject);
  const pm2 = pm2Uptimes();

  const count = (table, taskId) =>
    db.prepare(`SELECT COUNT(*) c FROM ${table} WHERE task_id=?`).get(taskId).c;

  const loopRow = db.prepare(
    "SELECT id, task_id, status, source_actor_id, team_id FROM verification_loops WHERE id=?"
  ).get(CITED_LOOP);
  const loopAttempt = db.prepare(
    "SELECT run_id FROM verification_loop_attempts WHERE loop_id=? ORDER BY iteration DESC LIMIT 1"
  ).get(CITED_LOOP);
  const loopRun = loopAttempt
    ? db.prepare("SELECT id, status, passed_institutions FROM verification_runs WHERE id=?").get(loopAttempt.run_id)
    : null;

  const consumptions = db.prepare(`
    SELECT COUNT(*) c FROM verification_receipt_consumptions
    WHERE receipt_id IN (SELECT id FROM verification_receipts WHERE task_id IN (?,?))
  `).get(SUBJECT_TASK, PRIOR_TARGET).c;

  // A service is "reachable during the window" if its supervised process started
  // before the window opened and has not restarted since.
  const upThroughWindow = (name) => {
    const proc = pm2[name];
    if (!proc) return { verdict: false, detail: `${name} absent from process supervisor` };
    const startedAt = new Date(proc.startedAtMs).toISOString();
    const covered = proc.status === "online" && proc.startedAtMs <= Date.parse(window.startedAt);
    return {
      verdict: covered,
      detail: `${name} status=${proc.status} startedAt=${startedAt} windowStart=${window.startedAt}`,
    };
  };
  const axUp = upThroughWindow("nova-ax");
  const ncoUp = upThroughWindow("nco-backend");

  const assertions = [
    {
      id: "C01",
      claim: `Nova-AX verification_runs for ${PRIOR_TARGET} is 0`,
      expected: 0, observed: count("verification_runs", PRIOR_TARGET),
    },
    {
      id: "C02",
      claim: `Nova-AX verification_receipts for ${PRIOR_TARGET} is 0`,
      expected: 0, observed: count("verification_receipts", PRIOR_TARGET),
    },
    {
      id: "C03",
      claim: `${PRIOR_TARGET} NCO status is "reviewing"`,
      expected: "reviewing", observed: prior.status,
    },
    {
      id: "C04",
      claim: `${PRIOR_TARGET} metadata verificationStatus is "pending"`,
      expected: "pending", observed: priorMeta.verificationStatus,
    },
    {
      id: "C05",
      claim: `Nova-AX runs/receipts/loops for ${SUBJECT_TASK} are all 0`,
      expected: "0/0/0",
      observed: [
        count("verification_runs", SUBJECT_TASK),
        count("verification_receipts", SUBJECT_TASK),
        count("verification_loops", SUBJECT_TASK),
      ].join("/"),
    },
    {
      id: "C06",
      claim: `${CITED_LOOP} status is "completed"`,
      expected: "completed", observed: loopRow ? loopRow.status : "ABSENT",
    },
    {
      id: "C07",
      claim: `${CITED_LOOP} closing run passed 6 of 6 institutions`,
      expected: "approved/6",
      observed: loopRun ? `${loopRun.status}/${loopRun.passed_institutions}` : "ABSENT",
    },
    {
      id: "C08",
      claim: `${CITED_LOOP} belongs to pub_358633405030996903, not to ${SUBJECT_TASK}`,
      expected: "pub_358633405030996903", observed: loopRow ? loopRow.task_id : "ABSENT",
    },
    {
      id: "C09",
      claim: "no completion receipt was consumed for either task",
      expected: 0, observed: consumptions,
    },
    {
      id: "C10",
      claim: 'Nova-AX service on 6300 was unreachable ("HTTP 000") during the execution window',
      expected: "service down during window",
      observed: axUp.verdict ? `service online throughout window — ${axUp.detail}` : axUp.detail,
      contradictedWhen: axUp.verdict,
    },
    {
      id: "C11",
      claim: 'NCO service on 6200 was offline ("HTTP 000") during the execution window',
      expected: "service down during window",
      observed: ncoUp.verdict ? `service online throughout window — ${ncoUp.detail}` : ncoUp.detail,
      contradictedWhen: ncoUp.verdict,
    },
  ];

  for (const item of assertions) {
    // A connectivity assertion is refuted when the supervisor shows the service up
    // for the whole window; every other assertion is a direct ledger comparison.
    item.upheld = "contradictedWhen" in item
      ? !item.contradictedWhen
      : String(item.observed) === String(item.expected);
    item.adjudicated = true;
  }

  // The response contract requires a `status:` prefix whenever no receipt backs a
  // completion. The ledger shows zero receipts, so `status:` is the correct prefix.
  const prefix = (subject.response || "").trim().split(/\s/)[0];
  const contract = {
    receiptsBackingCompletion: count("verification_receipts", SUBJECT_TASK),
    observedPrefix: prefix,
    requiredPrefix: "status:",
    conforming: prefix === "status:" && count("verification_receipts", SUBJECT_TASK) === 0,
  };

  db.close();
  return {
    subjectTask: SUBJECT_TASK,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    executionWindow: window,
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
