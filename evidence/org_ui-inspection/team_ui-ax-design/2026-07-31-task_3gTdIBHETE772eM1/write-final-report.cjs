const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const ev = __dirname;
const RUN_ID = "vrun_9acf61d5-a811-42f3-a47f-2075be026d2b";
const RECEIPT_ID = "vrcpt_850c4365-f06b-487d-8b75-78dac4374954";
const LOOP_ID = "vloop_8ecabc82-2d2a-439a-8151-2cf409a455e8";
const TASK_ID = "task_3gTdIBHETE772eM1";

const ax = new Database(path.resolve(ev, "../../../../db/nova-ax.db"), { readonly: true });
const nco = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });

const run = ax.prepare(
  "SELECT id,task_id,company_id,team_id,actor_id,status,passed_institutions,evidence_digest,created_at,results_json FROM verification_runs WHERE id=?"
).get(RUN_ID);

const report = {
  schema: "nova-ax.team-verification-audit-report.v1",
  generatedAt: new Date().toISOString(),
  scope: {
    taskId: TASK_ID,
    companyId: "org_ui-inspection",
    teamId: "team_ui-ax-design",
    actorId: "hermes",
  },
  verificationRun: { ...run, results_json: undefined },
  institutionResults: JSON.parse(run.results_json),
  receipt: ax.prepare(
    "SELECT id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at FROM verification_receipts WHERE id=?"
  ).get(RECEIPT_ID),
  receiptConsumption: ax.prepare(
    "SELECT id,receipt_id,event_id,consumed_at FROM verification_receipt_consumptions WHERE receipt_id=?"
  ).get(RECEIPT_ID),
  remediationLoops: ax.prepare(
    "SELECT id,task_id,status,current_iteration,latest_run_id FROM verification_loops WHERE team_id=?"
  ).all("team_ui-ax-design"),
  openRemediationLoops: ax.prepare(
    "SELECT COUNT(*) n FROM verification_loops WHERE team_id=? AND status IN ('action_required','resubmitted')"
  ).get("team_ui-ax-design").n,
  unresolvedRemediationActions: ax.prepare(
    "SELECT COUNT(*) n FROM verification_remediations r JOIN verification_loops l ON l.id=r.loop_id WHERE l.team_id=? AND r.status!='resolved'"
  ).get("team_ui-ax-design").n,
  loopAttempts: ax.prepare(
    "SELECT id,loop_id,iteration,actor_id,run_id,decision,created_at FROM verification_loop_attempts WHERE loop_id=?"
  ).all(LOOP_ID),
  ncoTaskAfter: nco.prepare(
    "SELECT id,status,completed_at, json_extract(metadata_json,'$.verificationStatus') AS verificationStatus, json_extract(metadata_json,'$.verificationReceiptId') AS verificationReceiptId FROM tasks WHERE id=?"
  ).get(TASK_ID),
  auditTrail: ax.prepare(
    "SELECT event_type,created_at,details_json FROM verification_audit WHERE task_id=? ORDER BY created_at DESC LIMIT 10"
  ).all(TASK_ID),
  residualIssue: {
    directive: ax.prepare(
      "SELECT id,type,status,attempt_count,dispatched_at,task_id,subject_task_id,updated_at FROM verification_directives WHERE subject_task_id=?"
    ).get(TASK_ID),
    cause:
      "A duplicate event-bus delivery of the same completion event is re-evaluated after the receipt has already been consumed. completion_rejected then re-opens the audit_required directive (src/core/verification-authority.ts:1246-1252), so the identical audit instruction is dispatched again.",
    impactOnThisAudit:
      "none — tasks.status=completed and verification_receipt_consumptions both confirm the binding independently of the activity_log duplicate",
    state: "known, unfixed, awaiting commander approval",
  },
};

const files = [
  "probe.cjs",
  "collect-and-submit.mjs",
  "machine-probe.json",
  "audit-deliverable.json",
  "submission.json",
  "verification-response.json",
  "nco-binding-response.json",
];
report.evidenceFiles = files.map(file => ({
  file,
  path: path.join(ev, file),
  sha256: createHash("sha256").update(fs.readFileSync(path.join(ev, file))).digest("hex"),
}));

fs.writeFileSync(path.join(ev, "final-audit-report.json"), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(
  `${JSON.stringify(
    {
      reportPath: path.join(ev, "final-audit-report.json"),
      passedInstitutions: run.passed_institutions,
      runStatus: run.status,
      ncoTaskAfter: report.ncoTaskAfter,
      openRemediationLoops: report.openRemediationLoops,
      unresolvedRemediationActions: report.unresolvedRemediationActions,
      consumption: report.receiptConsumption,
      residualDirective: report.residualIssue.directive,
    },
    null,
    2
  )}\n`
);
