import "dotenv/config";
import Database from "better-sqlite3";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  SupremeVerificationAuthority,
  type VerificationSubmission,
} from "../../../../src/core/verification-authority.js";

const taskId = "task_6ri7yR6wsyJxciMd";
const companyId = "org_nova-ax";
const teamId = "team_marketing-lead";
const actorId = "cursor-agent";
const loopId = "vloop_2a8ad0a3-b515-46c2-8de6-25d8ccaeb388";
const eventId = "axevt_task_6ri7yR6wsyJxciMd_remediation_1";
const scopeEvidenceHash = "1c8e32f8421861b9143e8ed1d7de8cdc5ae563f49f596152947c2243e557bdc6";
const testOutputHash = "eb27f7da606d7108bc891cf8f88973f3621a991a011599eb406f5c3010305474";

const db = new Database(resolve("db/nova-ax.db"));
const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN
  || "";
if (secret.length < 16) {
  throw new Error("Nova-AX verification secret is unavailable");
}

const scope = db.prepare(`
  SELECT company_id companyId, team_id teamId, active
  FROM verification_scopes
  WHERE company_id=? AND team_id=?
`).get(companyId, teamId) as
  | { companyId: string; teamId: string; active: number }
  | undefined;
if (!scope || scope.active !== 1) {
  throw new Error("target verification scope is not active");
}
if (db.prepare("SELECT 1 FROM activity_log WHERE id=?").get(eventId)) {
  throw new Error(`completion event already exists: ${eventId}`);
}

const authority = new SupremeVerificationAuthority(db, {
  secret,
  allowedRoots: [resolve(".")],
  autoStartRemediation: true,
  remediationMaxIterations: 5,
  requireActiveScope: true,
});
const submission = JSON.parse(
  await readFile(
    resolve("evidence/org_nova-ax/team_marketing-lead/2026-07-30/submission-remediation.json"),
    "utf8"
  )
) as VerificationSubmission;

const decision = await authority.submit(submission);
if (
  decision.status !== "approved"
  || decision.passedInstitutions !== 6
  || decision.results.length !== 6
  || decision.results.some(result => !result.passed)
  || !decision.receiptId
) {
  throw new Error(`new verification run was not 6/6 approved: ${JSON.stringify(decision)}`);
}

const loopBeforeAttempt = authority.getLoop(loopId);
if (
  !loopBeforeAttempt
  || loopBeforeAttempt.status !== "action_required"
  || loopBeforeAttempt.currentIteration !== 1
) {
  throw new Error(`loop is not ready for iteration 1: ${JSON.stringify(loopBeforeAttempt)}`);
}

const criteria = loopBeforeAttempt.actions
  .filter(action => action.iteration === 1 && action.status === "pending")
  .map(action => ({
    actionId: action.id,
    evidenceHashes: [
      action.institution === "performance"
        ? testOutputHash
        : action.failure.startsWith("audit-scope-evidence")
          ? scopeEvidenceHash
          : testOutputHash,
    ],
  }));
if (criteria.length !== 3) {
  throw new Error(`expected three pending remediation criteria, received ${criteria.length}`);
}

const loopAfterAttempt = authority.submitAttempt(loopId, {
  actorId,
  runId: decision.runId,
  criteria,
});
if (loopAfterAttempt.status !== "completed") {
  throw new Error(`remediation loop did not complete: ${JSON.stringify(loopAfterAttempt)}`);
}

const completion = authority.consumeCompletionReceipts({
  receiptId: decision.receiptId,
  taskId,
  companyId,
  teamId,
  actorId,
  eventId,
});
if (!completion.accepted || completion.runId !== decision.runId) {
  throw new Error(`completion receipt was not accepted: ${JSON.stringify(completion)}`);
}

const completedAt = new Date().toISOString();
db.prepare(`
  INSERT INTO activity_log (
    id,timestamp,agent_id,agent_name,action,description,result,duration,
    task_id,company_id,team_id,receipt_id,metadata_json
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
`).run(
  eventId,
  completedAt,
  actorId,
  "Cursor Agent",
  "task_complete",
  "Marketing Lead audit remediation completed with a consumed 6/6 receipt.",
  "approved",
  15736,
  taskId,
  companyId,
  teamId,
  decision.receiptId,
  JSON.stringify({
    verificationRunId: decision.runId,
    remediationLoopId: loopId,
    iteration: 1,
    evidence: {
      scope: "evidence/org_nova-ax/team_marketing-lead/2026-07-30/audit-scope-remediation.json",
      test: "evidence/org_nova-ax/team_marketing-lead/2026-07-30/verification-suite-remediation.log",
    },
  })
);

const proof = {
  executedAt: completedAt,
  scope,
  decision,
  loop: authority.getLoop(loopId),
  completion,
  database: {
    run: db.prepare(`
      SELECT id,task_id taskId,company_id companyId,team_id teamId,
             actor_id actorId,status,passed_institutions passedInstitutions,
             evidence_digest evidenceDigest,created_at createdAt
      FROM verification_runs WHERE id=?
    `).get(decision.runId),
    receipt: db.prepare(`
      SELECT id,run_id runId,task_id taskId,company_id companyId,team_id teamId,
             actor_id actorId,evidence_digest evidenceDigest,issued_at issuedAt
      FROM verification_receipts WHERE id=?
    `).get(decision.receiptId),
    consumption: db.prepare(`
      SELECT receipt_id receiptId,event_id eventId,consumed_at consumedAt
      FROM verification_receipt_consumptions WHERE receipt_id=?
    `).get(decision.receiptId),
    activity: db.prepare(`
      SELECT id,timestamp,agent_id agentId,action,task_id taskId,
             company_id companyId,team_id teamId,receipt_id receiptId,metadata_json metadata
      FROM activity_log WHERE id=?
    `).get(eventId),
  },
};

console.log(JSON.stringify(proof, null, 2));
db.close();
