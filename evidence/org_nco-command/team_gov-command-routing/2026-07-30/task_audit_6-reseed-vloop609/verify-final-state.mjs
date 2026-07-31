#!/usr/bin/env node
/**
 * Post-binding ground-truth snapshot for task_audit_6.
 * Reads the live Nova-AX database directly — no API status strings are trusted.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const dir = new URL("./", import.meta.url).pathname;
const q = sql => {
  const raw = execFileSync("sqlite3", ["-json", `file:${AX_DB}?mode=ro`, sql], { encoding: "utf8" }).trim();
  return raw ? JSON.parse(raw) : [];
};

const TASK = "task_audit_6";
const LOOP = "vloop_609edb32-eec5-4e5e-86ba-e9ece1d5b7ad";
const RUN = "vrun_dc92c0b7-8796-4bf7-bc62-5f1c1a50e0a9";
const RECEIPT = "vrcpt_4cc77321-23e4-417a-b76a-215920814347";

const state = {
  producer: "post-binding-state-probe",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  run: q(`SELECT id,task_id,company_id,team_id,actor_id,task_type,status,passed_institutions,evidence_digest,created_at
            FROM verification_runs WHERE id='${RUN}'`)[0],
  institutionResults: JSON.parse(
    q(`SELECT results_json FROM verification_runs WHERE id='${RUN}'`)[0].results_json
  ).map(r => ({ institution: r.institution, passed: r.passed, failures: r.failures })),
  receipt: q(`SELECT id,run_id,task_id,actor_id,evidence_digest,issued_at FROM verification_receipts WHERE id='${RECEIPT}'`)[0],
  consumption: q(`SELECT id,receipt_id,event_id,consumed_at FROM verification_receipt_consumptions WHERE receipt_id='${RECEIPT}'`),
  completionEvents: q(`SELECT event_type,run_id,receipt_id,actor_id,created_at FROM verification_audit
                        WHERE task_id='${TASK}' AND event_type LIKE 'completion%' ORDER BY created_at`),
  completionActivity: q(`SELECT id,action,agent_id,task_id,receipt_id,timestamp FROM activity_log
                          WHERE task_id='${TASK}' AND action='task_complete'`),
  loop: q(`SELECT id,status,current_iteration,max_iterations,latest_run_id,updated_at FROM verification_loops WHERE id='${LOOP}'`)[0],
  loopAttempts: q(`SELECT id,iteration,run_id,decision,created_at FROM verification_loop_attempts WHERE loop_id='${LOOP}'`),
  remediationActions: q(`SELECT institution,status,COUNT(*) AS actions FROM verification_remediations
                          WHERE loop_id='${LOOP}' GROUP BY institution,status`),
  openLoopsInScope: q(`SELECT id,task_id,status FROM verification_loops
                        WHERE company_id='org_nco-command' AND team_id='team_gov-command-routing'
                          AND status IN ('action_required','resubmitted')`),
  latestRunPerTaskInScope: q(`WITH t AS (
      SELECT task_id,status,created_at,ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY created_at DESC, rowid DESC) p
        FROM verification_runs
       WHERE company_id='org_nco-command' AND team_id='team_gov-command-routing'
         AND created_at > datetime('now','-30 days'))
    SELECT task_id,status,created_at FROM t WHERE p=1 ORDER BY created_at DESC`),
  scopeDirectives: q(`SELECT id,type,status,subject_task_id,task_id,last_error,updated_at FROM verification_directives
                       WHERE company_id='org_nco-command' AND team_id='team_gov-command-routing' ORDER BY updated_at DESC`),
  unconsumedReceiptsForTask: q(`SELECT r.id,r.run_id,r.issued_at FROM verification_receipts r
      LEFT JOIN verification_receipt_consumptions c ON c.receipt_id=r.id
     WHERE r.task_id='${TASK}' AND c.receipt_id IS NULL`),
};

state.verdict = {
  newRunApproved: state.run?.status === "approved" && state.run?.passed_institutions === 6,
  allSixInstitutionsPassed: state.institutionResults.every(r => r.passed),
  receiptConsumed: state.consumption.length === 1,
  completionAccepted: state.completionEvents.some(
    e => e.event_type === "completion_accepted" && e.receipt_id === RECEIPT && e.actor_id === state.receipt.actor_id
  ),
  loopCompleted: state.loop?.status === "completed",
  allRemediationActionsResolved: state.remediationActions.every(r => r.status === "resolved"),
  noOpenLoopsInScope: state.openLoopsInScope.length === 0,
  noRejectedLatestRunInScope: state.latestRunPerTaskInScope.every(r => r.status === "approved"),
};
state.verdict.allPassed = Object.values(state.verdict).every(Boolean);

writeFileSync(`${dir}final-state.json`, `${JSON.stringify(state, null, 2)}\n`);
console.log(JSON.stringify(state.verdict, null, 2));
process.exit(state.verdict.allPassed ? 0 : 1);
