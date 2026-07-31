#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../../../..");
const novaDbPath = resolve(projectRoot, "db/nova-ax.db");
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const taskId = "task_UcTeoNlvuMZLj8DH";
const companyId = "org_nco-command";
const teamId = "team_gov-command-routing";
const novaSubmission = JSON.parse(
  readFileSync(resolve(evidenceDir, "nova-submit-result.json"), "utf8"),
);
const freshRunId = novaSubmission.database.run.id;
const freshReceiptId = novaSubmission.database.receipt.id;

const nova = new Database(novaDbPath, {
  readonly: true,
  fileMustExist: true,
});
const freshRun = nova.prepare(`
  SELECT id,task_id,company_id,team_id,actor_id,status,passed_institutions,
    evidence_digest,results_json,created_at
  FROM verification_runs WHERE id=?
`).get(freshRunId);
const freshReceipt = nova.prepare(`
  SELECT id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at
  FROM verification_receipts WHERE id=?
`).get(freshReceiptId);
const freshConsumptions = nova.prepare(`
  SELECT id,receipt_id,event_id,consumed_at
  FROM verification_receipt_consumptions WHERE receipt_id=?
`).all(freshReceiptId);
const loops = nova.prepare(`
  SELECT id,original_run_id,task_id,company_id,team_id,source_actor_id,status,
    current_iteration,max_iterations,latest_run_id,created_at,updated_at
  FROM verification_loops
  WHERE company_id=? AND team_id=?
  ORDER BY created_at,id
`).all(companyId, teamId);
const attempts = nova.prepare(`
  SELECT a.id,a.loop_id,a.iteration,a.actor_id,a.run_id,a.decision,a.created_at
  FROM verification_loop_attempts a
  JOIN verification_loops l ON l.id=a.loop_id
  WHERE l.company_id=? AND l.team_id=?
  ORDER BY a.created_at,a.id
`).all(companyId, teamId);
const auditEvents = nova.prepare(`
  SELECT id,event_type,run_id,receipt_id,task_id,company_id,team_id,actor_id,
    details_json,created_at
  FROM verification_audit
  WHERE task_id=? AND created_at>=?
  ORDER BY created_at,id
`).all(taskId, freshRun.created_at);
const directive = nova.prepare(`
  SELECT id,company_id,team_id,type,status,work_report_id,task_id,
    subject_task_id,dispatched_at,last_error,attempt_count,created_at,updated_at
  FROM verification_directives
  WHERE subject_task_id=?
  ORDER BY created_at DESC,id DESC
  LIMIT 1
`).get(taskId);
const novaQuickCheck = nova.pragma("quick_check", { simple: true });

const nco = new Database(ncoDbPath, {
  readonly: true,
  fileMustExist: true,
});
const task = nco.prepare(`
  SELECT id,status,assigned_to,team_id,metadata_json,completed_at,updated_at
  FROM tasks WHERE id=?
`).get(taskId);
const ncoQuickCheck = nco.pragma("quick_check", { simple: true });
let metadata = {};
try {
  metadata = task?.metadata_json ? JSON.parse(task.metadata_json) : {};
} catch {
  metadata = { parseError: true };
}
const boundReceiptId = metadata.verificationReceiptId ?? null;
const boundReceipt = boundReceiptId
  ? nova.prepare(`
      SELECT id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,
        issued_at
      FROM verification_receipts WHERE id=?
    `).get(boundReceiptId)
  : null;
const boundRun = boundReceipt
  ? nova.prepare(`
      SELECT id,task_id,company_id,team_id,actor_id,status,passed_institutions,
        evidence_digest,results_json,created_at
      FROM verification_runs WHERE id=?
    `).get(boundReceipt.run_id)
  : null;
const boundConsumptions = boundReceiptId
  ? nova.prepare(`
      SELECT id,receipt_id,event_id,consumed_at
      FROM verification_receipt_consumptions WHERE receipt_id=?
    `).all(boundReceiptId)
  : [];
nova.close();
nco.close();

const parseResults = (run) => {
  try {
    return run?.results_json ? JSON.parse(run.results_json) : [];
  } catch {
    return [];
  }
};
const freshResults = parseResults(freshRun);
const boundResults = parseResults(boundRun);
const openLoops = loops.filter((loop) =>
  loop.status === "action_required" || loop.status === "resubmitted"
);
const completedLoopsHaveApprovedAttempts = loops
  .filter((loop) => loop.status === "completed")
  .every((loop) => attempts.some((attempt) =>
    attempt.loop_id === loop.id
    && attempt.run_id === loop.latest_run_id
    && attempt.decision === "approved"
  ));
const postApprovalRejections = auditEvents.filter((event) =>
  event.event_type === "completion_rejected"
);
const checks = {
  databaseQuickChecksOk:
    novaQuickCheck === "ok" && ncoQuickCheck === "ok",
  freshRunApprovedSixOfSix:
    freshRun?.task_id === taskId
    && freshRun?.company_id === companyId
    && freshRun?.team_id === teamId
    && freshRun?.status === "approved"
    && freshRun?.passed_institutions === 6
    && freshResults.length === 6
    && freshResults.every((result) => result.passed === true),
  freshReceiptIssued:
    freshReceipt?.run_id === freshRunId
    && freshReceipt?.task_id === taskId,
  noOpenScopeLoops: openLoops.length === 0,
  completedLoopsHaveApprovedAttempts,
  originalTaskCompleted:
    task?.status === "completed"
    && task?.completed_at != null
    && metadata.verificationStatus === "approved",
  boundReceiptApprovedSixOfSix:
    boundReceipt?.task_id === taskId
    && boundReceipt?.company_id === companyId
    && boundReceipt?.team_id === teamId
    && boundRun?.status === "approved"
    && boundRun?.passed_institutions === 6
    && boundResults.length === 6
    && boundResults.every((result) => result.passed === true),
  boundReceiptConsumedExactlyOnce: boundConsumptions.length === 1,
  freshReceiptBoundToCompletion:
    boundReceiptId === freshReceiptId
    && freshConsumptions.length === 1,
  noPostApprovalCompletionRejection: postApprovalRejections.length === 0,
  directiveClosed:
    directive == null
    || directive.status === "completed"
    || directive.status === "cancelled",
};
const minimalAcceptance =
  checks.databaseQuickChecksOk
  && checks.freshRunApprovedSixOfSix
  && checks.freshReceiptIssued
  && checks.noOpenScopeLoops
  && checks.completedLoopsHaveApprovedAttempts
  && checks.originalTaskCompleted
  && checks.boundReceiptApprovedSixOfSix
  && checks.boundReceiptConsumedExactlyOnce;
const exactRequestedFreshReceiptBinding =
  minimalAcceptance
  && checks.freshReceiptBoundToCompletion;
const cleanFinalState =
  exactRequestedFreshReceiptBinding
  && checks.noPostApprovalCompletionRejection
  && checks.directiveClosed;
const output = {
  verifiedAt: new Date().toISOString(),
  evidenceTier: 1,
  databaseIntegrity: {
    novaQuickCheck,
    ncoQuickCheck,
  },
  freshVerification: {
    run: freshRun
      ? { ...freshRun, results_json: undefined, results: freshResults }
      : null,
    receipt: freshReceipt,
    consumptions: freshConsumptions,
  },
  completionBinding: {
    ncoTask: task
      ? {
          id: task.id,
          status: task.status,
          assignedTo: task.assigned_to,
          teamId: task.team_id,
          completedAt: task.completed_at,
          updatedAt: task.updated_at,
          verificationStatus: metadata.verificationStatus ?? null,
          verificationReceiptId: boundReceiptId,
          verificationApprovedAt: metadata.verificationApprovedAt ?? null,
        }
      : null,
    receipt: boundReceipt,
    run: boundRun
      ? { ...boundRun, results_json: undefined, results: boundResults }
      : null,
    consumptions: boundConsumptions,
  },
  remediation: {
    loops,
    attempts,
    openLoops,
  },
  postFreshRunAuditEvents: auditEvents,
  directive,
  checks,
  acceptance: {
    minimalAcceptance,
    exactRequestedFreshReceiptBinding,
    cleanFinalState,
  },
  remainingFailures: [
    ...(!checks.freshReceiptBoundToCompletion
      ? [{
          code: "fresh_receipt_not_bound",
          freshReceiptId,
          boundReceiptId,
        }]
      : []),
    ...(!checks.noPostApprovalCompletionRejection
      ? [{
          code: "post_approval_completion_rejected",
          events: postApprovalRejections.map((event) => ({
            id: event.id,
            actorId: event.actor_id,
            details: event.details_json,
            createdAt: event.created_at,
          })),
        }]
      : []),
    ...(!checks.directiveClosed
      ? [{
          code: "audit_directive_still_open",
          directiveId: directive?.id ?? null,
          status: directive?.status ?? null,
          taskId: directive?.task_id ?? null,
        }]
      : []),
  ],
};
writeFileSync(
  resolve(evidenceDir, "final-state.json"),
  `${JSON.stringify(output, null, 2)}\n`,
);
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
process.exitCode = cleanFinalState ? 0 : 4;
