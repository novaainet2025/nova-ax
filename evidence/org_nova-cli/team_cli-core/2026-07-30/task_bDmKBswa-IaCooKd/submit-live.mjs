#!/usr/bin/env node
// Live submission into the same db/nova-ax.db the :6300 server serves.
// The signing secret is NEVER overridden here: the live server verifies
// receipts with AX_VERIFICATION_SECRET || AX_NCO_SECRET, and a harness-local
// secret would produce a receipt the live server rejects as "signature is invalid".
import "dotenv/config";
import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Fastify from "fastify";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../../../..");
const novaDbPath = resolve(projectRoot, "db/nova-ax.db");
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const taskId = "task_bDmKBswa-IaCooKd";
const companyId = "org_nova-cli";
const teamId = "team_cli-core";

const submission = JSON.parse(readFileSync(resolve(evidenceDir, "submission.json"), "utf8"));
const collection = JSON.parse(readFileSync(resolve(evidenceDir, "collection-result.json"), "utf8"));
const dryRun = JSON.parse(readFileSync(resolve(evidenceDir, "dry-run-result.json"), "utf8"));
if (collection.passed !== true) throw new Error("evidence collection did not pass");
if (dryRun.sixOfSix !== true) throw new Error("dry-run was not 6/6; refusing to submit live");

const secret = (
  process.env.AX_VERIFICATION_SECRET || process.env.AX_NCO_SECRET || process.env.AX_API_TOKEN || ""
).trim();
if (!secret) throw new Error("verification signing secret is not configured");

const { SupremeVerificationAuthority } = await import(
  pathToFileURL(resolve(projectRoot, "src/core/verification-authority.ts")).href
);
const nova = new Database(novaDbPath, { fileMustExist: true });
nova.pragma("journal_mode = WAL");
nova.pragma("synchronous = NORMAL");
const authority = new SupremeVerificationAuthority(nova, {
  secret,
  allowedRoots: [projectRoot],
  autoStartRemediation: true,
  remediationMaxIterations: 5,
  requireActiveScope: true,
});
const app = Fastify({ logger: false });
app.post("/api/verification/runs", async (request) => authority.submit(request.body));
app.get("/api/verification/runs/:id", async (request, reply) => {
  const run = authority.getRun(request.params.id);
  if (!run) {
    reply.status(404);
    return { error: "Verification run not found" };
  }
  return run;
});
app.get("/api/verification/loops", async (request) =>
  authority.listLoops(request.query.companyId, request.query.teamId));

const postResponse = await app.inject({
  method: "POST", url: "/api/verification/runs", payload: submission,
});
let postBody;
try {
  postBody = JSON.parse(postResponse.body);
} catch {
  postBody = { raw: postResponse.body };
}
const runId = postBody?.runId;
const receiptId = postBody?.receiptId;
const getRunResponse = runId
  ? await app.inject({ method: "GET", url: `/api/verification/runs/${encodeURIComponent(runId)}` })
  : null;
const getLoopsResponse = await app.inject({
  method: "GET",
  url: `/api/verification/loops?companyId=${encodeURIComponent(companyId)}&teamId=${encodeURIComponent(teamId)}`,
});
await app.close();

let getLoopsBody = null;
try {
  getLoopsBody = JSON.parse(getLoopsResponse.body);
} catch {
  getLoopsBody = getLoopsResponse.body;
}

const runRow = runId
  ? nova.prepare(`
      SELECT id,task_id,company_id,team_id,actor_id,task_type,status,
        passed_institutions,evidence_digest,results_json,created_at
      FROM verification_runs WHERE id=?
    `).get(runId)
  : null;
const receiptRow = receiptId
  ? nova.prepare(`
      SELECT id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at,signature
      FROM verification_receipts WHERE id=?
    `).get(receiptId)
  : null;
const loops = nova.prepare(`
  SELECT id,original_run_id,task_id,company_id,team_id,source_actor_id,status,
    current_iteration,max_iterations,latest_run_id,created_at,updated_at
  FROM verification_loops WHERE company_id=? AND team_id=? ORDER BY created_at,id
`).all(companyId, teamId);
const attempts = nova.prepare(`
  SELECT a.id,a.loop_id,a.iteration,a.actor_id,a.run_id,a.decision,a.created_at
  FROM verification_loop_attempts a JOIN verification_loops l ON l.id=a.loop_id
  WHERE l.company_id=? AND l.team_id=? ORDER BY a.created_at,a.id
`).all(companyId, teamId);
const rejectedRuns = nova.prepare(`
  SELECT id,status,created_at FROM verification_runs
  WHERE task_id=? AND status='rejected' ORDER BY created_at
`).all(taskId);
const scope = nova.prepare(`
  SELECT company_id,team_id,team_name,active FROM verification_scopes
  WHERE company_id=? AND team_id=?
`).get(companyId, teamId);
const novaQuickCheck = nova.pragma("quick_check", { simple: true });
nova.close();

const nco = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const task = nco.prepare("SELECT id,status,metadata_json,completed_at,updated_at FROM tasks WHERE id=?").get(taskId);
nco.close();
let taskMetadata = {};
try {
  taskMetadata = task?.metadata_json ? JSON.parse(task.metadata_json) : {};
} catch {
  taskMetadata = { parseError: true };
}
let storedResults = [];
try {
  storedResults = runRow?.results_json ? JSON.parse(runRow.results_json) : [];
} catch {
  storedResults = [];
}

// Recompute the receipt HMAC exactly as the live server will.
let signatureValid = false;
if (receiptRow) {
  const canonical = [
    receiptRow.id, receiptRow.run_id, receiptRow.task_id, receiptRow.company_id,
    receiptRow.team_id, receiptRow.actor_id, receiptRow.evidence_digest, receiptRow.issued_at,
  ].join("\n");
  signatureValid =
    createHmac("sha256", secret).update(canonical).digest("hex") === receiptRow.signature;
}
const openLoops = loops.filter((loop) =>
  loop.status === "action_required" || loop.status === "resubmitted");
const completedLoopsHaveApprovedAttempts = loops
  .filter((loop) => loop.status === "completed")
  .every((loop) => attempts.some((attempt) =>
    attempt.loop_id === loop.id && attempt.run_id === loop.latest_run_id
    && attempt.decision === "approved"));

const checks = {
  postStatus200: postResponse.statusCode === 200,
  newRunApprovedSixOfSix:
    postBody?.status === "approved" && postBody?.passedInstitutions === 6
    && postBody?.requiredInstitutions === 6 && Array.isArray(postBody?.results)
    && postBody.results.length === 6 && postBody.results.every((r) => r.passed === true),
  receiptIssued: typeof receiptId === "string" && receiptId.length > 0,
  storedRunMatches:
    runRow?.task_id === taskId && runRow?.company_id === companyId
    && runRow?.team_id === teamId && runRow?.actor_id === submission.actorId
    && runRow?.status === "approved" && runRow?.passed_institutions === 6
    && storedResults.length === 6 && storedResults.every((r) => r.passed === true),
  receiptSubjectMatches:
    receiptRow?.run_id === runId && receiptRow?.task_id === taskId
    && receiptRow?.company_id === companyId && receiptRow?.team_id === teamId
    && receiptRow?.actor_id === submission.actorId,
  receiptSignatureValid: signatureValid,
  activeScope: scope?.active === 1,
  noRejectedRunsForTask: rejectedRuns.length === 0,
  noOpenScopeLoops: openLoops.length === 0,
  completedLoopsHaveApprovedAttempts,
  databaseQuickCheckOk: novaQuickCheck === "ok",
};
const output = {
  submittedAt: new Date().toISOString(),
  evidenceTier: 1,
  runId, receiptId,
  http: {
    postRun: { statusCode: postResponse.statusCode, body: postBody },
    getRun: getRunResponse ? { statusCode: getRunResponse.statusCode } : null,
    getLoops: { statusCode: getLoopsResponse.statusCode, body: getLoopsBody },
  },
  database: {
    novaQuickCheck,
    run: runRow ? { ...runRow, results_json: undefined, results: storedResults } : null,
    receipt: receiptRow ? { ...receiptRow, signature: undefined, signatureValid } : null,
    rejectedRuns, scope, loops, attempts,
    ncoTask: task
      ? {
          id: task.id, status: task.status, completedAt: task.completed_at,
          verificationStatus: taskMetadata.verificationStatus ?? null,
          verificationReceiptId: taskMetadata.verificationReceiptId ?? null,
        }
      : null,
  },
  checks,
  novaSubmissionComplete: Object.values(checks).every(Boolean),
  unverifiedRemaining: [
    "NCO POST /api/tasks/task_bDmKBswa-IaCooKd/verification",
    "single-use receipt consumption by the completion event",
    "NCO task completed binding",
  ],
};
writeFileSync(resolve(evidenceDir, "live-submit-result.json"), `${JSON.stringify(output, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
process.exitCode = output.novaSubmissionComplete ? 0 : 4;
