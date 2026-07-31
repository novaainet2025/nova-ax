// 승인 영수증을 완료 이벤트에 결박한다.
// NCO 원본 작업(task_JGJqGh0ww2zf_5Z3)은 이미 completed 상태라 게이트웨이 결박 경로
// (POST :6200/api/tasks/:id/verification)는 적용되지 않는다. 따라서 라이브 AX 서버에
// 직접 action="task_complete"로 소비한다. ("completed"는 200이 오지만 영수증 게이트를
// 타지 않으므로 절대 쓰지 않는다.)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectDir = resolve(evidenceDir, "../../../../..");
const base = process.env.AX_BASE_URL || "http://localhost:6300";

const outcome = JSON.parse(readFileSync(join(evidenceDir, "submission-outcome.json"), "utf8"));
const { runId, receiptId, loopId } = outcome;
const taskId = "task_JGJqGh0ww2zf_5Z3";
const companyId = "org_nova-ax";
const teamId = "team_support-lead";
const actorId = "hermes-agent";

const writeJson = (name, value) => {
  writeFileSync(join(evidenceDir, name), `${JSON.stringify(value, null, 2)}\n`);
};
const post = async payload => {
  const response = await fetch(`${base}/api/activity`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }
  return { statusCode: response.status, body };
};

const eventId = `support-lead-remediation-${loopId}-${runId}`;
const completion = {
  id: eventId,
  agentId: actorId,
  agentName: actorId,
  action: "task_complete",
  description: "org_nova-ax / team_support-lead 반시드 루프 교정 감사 완료",
  taskId,
  companyId,
  teamId,
  receiptId,
};
writeJson("completion-request.json", completion);

// 이미 소비된 영수증에 다시 POST하면 반려 이벤트만 쌓이므로, 소비 여부를 먼저 확인한다.
const probe = new Database(join(projectDir, "db/nova-ax.db"), { readonly: true, fileMustExist: true });
const alreadyConsumed = probe.prepare(
  "SELECT id FROM verification_receipt_consumptions WHERE receipt_id=?"
).get(receiptId);
probe.close();

let primary;
let replay;
if (alreadyConsumed) {
  // 결박은 이전 실행에서 이미 완료됐다. 응답 파일을 그대로 재사용한다.
  primary = JSON.parse(readFileSync(join(evidenceDir, "completion-response.json"), "utf8"));
  replay = JSON.parse(readFileSync(join(evidenceDir, "completion-replay-response.json"), "utf8"));
} else {
  primary = await post(completion);
  writeJson("completion-response.json", primary);
  // 재사용 프로브 — 같은 영수증이 다시 소비되면 안 된다.
  replay = await post({ ...completion, id: `${eventId}-replay` });
  writeJson("completion-replay-response.json", replay);
}

// T1 지상 진실: DB에서 소비 row와 감사 이벤트를 직접 읽는다.
const db = new Database(join(projectDir, "db/nova-ax.db"), { readonly: true, fileMustExist: true });
const consumption = db.prepare(`
  SELECT id, receipt_id AS receiptId, event_id AS eventId, consumed_at AS consumedAt
  FROM verification_receipt_consumptions
  WHERE receipt_id=?
`).get(receiptId);
const receiptRow = db.prepare(`
  SELECT id, run_id AS runId, task_id AS taskId, company_id AS companyId,
    team_id AS teamId, actor_id AS actorId
  FROM verification_receipts WHERE id=?
`).get(receiptId);
const auditEvents = db.prepare(`
  SELECT event_type AS eventType, run_id AS runId, receipt_id AS receiptId,
    actor_id AS actorId, created_at AS createdAt
  FROM verification_audit
  WHERE task_id=? AND created_at > datetime('now','-30 minutes')
  ORDER BY created_at DESC
  LIMIT 15
`).all(taskId);
const loopRow = db.prepare(`
  SELECT id, status, current_iteration AS currentIteration, latest_run_id AS latestRunId
  FROM verification_loops WHERE id=?
`).get(loopId);
const runRow = db.prepare(`
  SELECT id, status, passed_institutions AS passedInstitutions FROM verification_runs WHERE id=?
`).get(runId);
const unresolvedActions = db.prepare(`
  SELECT COUNT(*) AS n FROM verification_remediations WHERE loop_id=? AND status!='resolved'
`).get(loopId).n;
const openLoops = db.prepare(`
  SELECT id, task_id AS taskId, company_id AS companyId, team_id AS teamId,
    source_actor_id AS actorId, status
  FROM verification_loops
  WHERE status!='completed' AND status!='exhausted'
  ORDER BY created_at DESC
`).all();
const activityRow = db.prepare(`
  SELECT id, action, receipt_id AS receiptId, result FROM activity_log WHERE id=?
`).get(eventId);
db.close();

const verdict = {
  observedAt: new Date().toISOString(),
  runId,
  receiptId,
  loopId,
  completionStatusCode: primary.statusCode,
  completionAccepted: primary.body?.accepted === true || primary.statusCode === 200,
  replayStatusCode: replay.statusCode,
  replayRejected: replay.statusCode !== 200 || replay.body?.accepted === false,
  consumption,
  receiptRow,
  activityRow,
  loopRow,
  runRow,
  unresolvedActions,
  auditEvents,
  openLoopsRemaining: openLoops,
  bound:
    Boolean(consumption)
    && consumption.receiptId === receiptId
    && consumption.eventId === eventId
    && receiptRow?.taskId === taskId
    && receiptRow?.actorId === actorId
    && loopRow?.status === "completed"
    && runRow?.status === "approved"
    && runRow?.passedInstitutions === 6,
};
writeJson("binding-verdict.json", verdict);

process.stdout.write(`${JSON.stringify({
  completion: `HTTP ${primary.statusCode}`,
  replay: `HTTP ${replay.statusCode} ${JSON.stringify(replay.body?.reason || replay.body?.error || "")}`,
  consumptionRow: consumption ? consumption.id : null,
  activityAction: activityRow?.action,
  loopStatus: loopRow?.status,
  runStatus: `${runRow?.status} ${runRow?.passedInstitutions}/6`,
  unresolvedActions,
  bound: verdict.bound,
  openLoopsRemaining: openLoops.length,
}, null, 2)}\n`);
