#!/usr/bin/env node
import "dotenv/config";
import { createHmac } from "node:crypto";
import { writeFileSync } from "node:fs";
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
const runId = "vrun_255516c1-070a-47ff-b03b-13ee231830c0";
const receiptId = "vrcpt_6f04e0f2-f226-4214-94ed-a8acd4722e51";
const loopId = "vloop_609edb32-eec5-4e5e-86ba-e9ece1d5b7ad";
const remediationRunId = "vrun_d3c624e7-3c71-413f-ab3f-07d7d4ea21c0";

const nova = new Database(novaDbPath, {
  readonly: true,
  fileMustExist: true,
});
const nco = new Database(ncoDbPath, {
  readonly: true,
  fileMustExist: true,
});
const run = nova.prepare(`
  SELECT id,task_id,company_id,team_id,actor_id,status,passed_institutions,
    evidence_digest,results_json,created_at
  FROM verification_runs
  WHERE id=?
`).get(runId);
const receipt = nova.prepare(`
  SELECT *
  FROM verification_receipts
  WHERE id=?
`).get(receiptId);
const loop = nova.prepare(`
  SELECT id,original_run_id,task_id,company_id,team_id,source_actor_id,status,
    current_iteration,max_iterations,latest_run_id,created_at,updated_at
  FROM verification_loops
  WHERE id=?
`).get(loopId);
const attempt = nova.prepare(`
  SELECT id,loop_id,iteration,actor_id,run_id,decision,created_at
  FROM verification_loop_attempts
  WHERE loop_id=? AND run_id=?
`).get(loopId, remediationRunId);
const openLoops = nova.prepare(`
  SELECT id,task_id,source_actor_id,status,current_iteration,max_iterations
  FROM verification_loops
  WHERE company_id=? AND team_id=?
    AND status IN ('action_required','resubmitted')
  ORDER BY created_at,id
`).all(companyId, teamId);
const consumptions = nova.prepare(`
  SELECT id,receipt_id,event_id,consumed_at
  FROM verification_receipt_consumptions
  WHERE receipt_id=?
`).all(receiptId);
const task = nco.prepare(`
  SELECT id,status,metadata_json,completed_at,updated_at
  FROM tasks
  WHERE id=?
`).get(taskId);
const novaQuickCheck = nova.pragma("quick_check", { simple: true });
const ncoQuickCheck = nco.pragma("quick_check", { simple: true });
nova.close();
nco.close();

let results = [];
let metadata = {};
try {
  results = run?.results_json ? JSON.parse(run.results_json) : [];
} catch {
  results = [];
}
try {
  metadata = task?.metadata_json ? JSON.parse(task.metadata_json) : {};
} catch {
  metadata = { parseError: true };
}
const secret =
  process.env.AX_VERIFICATION_SECRET
  || process.env.AX_NCO_SECRET
  || process.env.AX_API_TOKEN;
let receiptSignatureValid = false;
if (receipt && secret) {
  const canonical = [
    receipt.id,
    receipt.run_id,
    receipt.task_id,
    receipt.company_id,
    receipt.team_id,
    receipt.actor_id,
    receipt.evidence_digest,
    receipt.issued_at,
  ].join("\n");
  receiptSignatureValid =
    createHmac("sha256", secret).update(canonical).digest("hex")
    === receipt.signature;
}

const checks = {
  databaseQuickChecksOk:
    novaQuickCheck === "ok" && ncoQuickCheck === "ok",
  originalRunApprovedSixOfSix:
    run?.task_id === taskId
    && run?.company_id === companyId
    && run?.team_id === teamId
    && run?.status === "approved"
    && run?.passed_institutions === 6
    && results.length === 6
    && results.every((result) => result.passed === true),
  receiptSubjectMatches:
    receipt?.run_id === runId
    && receipt?.task_id === taskId
    && receipt?.company_id === companyId
    && receipt?.team_id === teamId
    && receipt?.actor_id === "codex",
  receiptSignatureValid,
  remediationLoopCompleted:
    loop?.status === "completed"
    && loop?.latest_run_id === remediationRunId,
  remediationAttemptApproved:
    attempt?.decision === "approved"
    && attempt?.run_id === remediationRunId,
  noOpenScopeLoops: openLoops.length === 0,
  receiptConsumed: consumptions.length === 1,
  ncoTaskBound:
    task?.status === "completed"
    && metadata.verificationStatus === "approved"
    && metadata.verificationReceiptId === receiptId,
};
const output = {
  verifiedAt: new Date().toISOString(),
  evidenceTier: 1,
  databaseIntegrity: {
    novaQuickCheck,
    ncoQuickCheck,
  },
  run: run
    ? {
        id: run.id,
        taskId: run.task_id,
        companyId: run.company_id,
        teamId: run.team_id,
        actorId: run.actor_id,
        status: run.status,
        passedInstitutions: run.passed_institutions,
        evidenceDigest: run.evidence_digest,
        createdAt: run.created_at,
        results,
      }
    : null,
  receipt: receipt
    ? {
        id: receipt.id,
        runId: receipt.run_id,
        taskId: receipt.task_id,
        companyId: receipt.company_id,
        teamId: receipt.team_id,
        actorId: receipt.actor_id,
        evidenceDigest: receipt.evidence_digest,
        issuedAt: receipt.issued_at,
        signatureValid: receiptSignatureValid,
      }
    : null,
  remediation: {
    loop: loop ?? null,
    attempt: attempt ?? null,
    openScopeLoops: openLoops,
  },
  completion: {
    receiptConsumptions: consumptions,
    ncoTask: task
      ? {
          id: task.id,
          status: task.status,
          completedAt: task.completed_at,
          updatedAt: task.updated_at,
          verificationStatus: metadata.verificationStatus ?? null,
          verificationReceiptId: metadata.verificationReceiptId ?? null,
        }
      : null,
  },
  checks,
  authoritativeComplete: Object.values(checks).every(Boolean),
  unverifiedRemaining: [
    ...(!checks.receiptConsumed
      ? ["Nova-AX receipt consumption by the NCO completion event"]
      : []),
    ...(!checks.ncoTaskBound
      ? ["NCO POST /api/tasks/task_UcTeoNlvuMZLj8DH/verification and completed task binding"]
      : []),
  ],
};
writeFileSync(
  resolve(evidenceDir, "final-verification.json"),
  `${JSON.stringify(output, null, 2)}\n`,
);
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
process.exitCode = output.authoritativeComplete ? 0 : 4;
