#!/usr/bin/env node
/**
 * Ground-truth fact collector for the org_sns-blog / team_sns remediation audit.
 *
 * Reads ONLY the live Nova-AX ledger (db/nova-ax.db) and the stored rejected run.
 * Emits facts.json. No self-report, no work journal, no LLM claim is consulted.
 */
import Database from "better-sqlite3";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const DB_PATH = resolve(REPO, "db/nova-ax.db");

const TASK_ID = "task_6uILhkP8bM6xsoqK";
const COMPANY_ID = "org_sns-blog";
const TEAM_ID = "team_sns";
const ACTOR_ID = "antigravity";
const LOOP_ID = "vloop_99e5adb6-5d6f-42d6-b4ee-1f8ee4a3a7fb";

const db = new Database(DB_PATH, { readonly: true });

// --- 1. the rejected source run under remediation -------------------------
const run = db.prepare(
  `SELECT id, task_id, company_id, team_id, actor_id, task_type, status,
          passed_institutions, evidence_summary_json, results_json, created_at
     FROM verification_runs WHERE task_id=? ORDER BY created_at`
).all(TASK_ID);

const rejected = run.filter(r => r.status === "rejected");
const priorRun = rejected[rejected.length - 1] || null;
const priorResults = priorRun ? JSON.parse(priorRun.results_json) : [];
const priorSummary = priorRun ? JSON.parse(priorRun.evidence_summary_json) : {};
const priorFailures = priorResults.flatMap(r =>
  r.failures.map(f => ({ institution: r.institution, failure: f }))
);

// --- 2. completion claims quarantined by the completion gate --------------
const claims = db.prepare(
  `SELECT id, timestamp, agent_id, action, result, receipt_id, metadata_json
     FROM activity_log
    WHERE task_id=? AND action='verification_rejected'
    ORDER BY timestamp`
).all(TASK_ID);

const claimRecords = claims.map(c => {
  let meta = {};
  try { meta = JSON.parse(c.metadata_json || "{}"); } catch { /* keep {} */ }
  return {
    activityId: c.id,
    observedAt: c.timestamp,
    claimant: c.agent_id,
    originalAction: meta.originalAction || null,
    gateVerdict: c.result,
    receiptId: c.receipt_id || null,
    quarantined: meta.quarantined === true,
  };
});

// A claim is UNADJUDICATED while it carries no verification receipt.
const unadjudicatedClaims = claimRecords.filter(c => !c.receiptId);

// --- 3. remediation loop + pending actions --------------------------------
const loop = db.prepare(`SELECT * FROM verification_loops WHERE id=?`).get(LOOP_ID) || null;
const actions = db.prepare(
  `SELECT id, iteration, institution, failure, action, pass_criteria,
          evidence_required_json, priority, status
     FROM verification_remediations WHERE loop_id=? ORDER BY rowid`
).all(LOOP_ID);

// --- 4. other open loops in the same scope (must NOT be claimed as fixed) --
const otherOpenLoops = db.prepare(
  `SELECT id, task_id, source_actor_id, status, current_iteration
     FROM verification_loops
    WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')
      AND id != ?`
).all(COMPANY_ID, TEAM_ID, LOOP_ID);

// --- 5. artifact-classification defect in the prior declaration -----------
// CONTENT_TASKS = {blog, social} force an HTTPS-reachable published artifact.
// The prior run declared taskType='blog' while the observed artifact was a
// local, non-HTTP file -> one declaration defect.
const priorArtifactUri = priorSummary?.artifact || null;
const classificationDefects = [];
if (priorRun && ["blog", "social"].includes(priorRun.task_type)) {
  const inspection = priorResults.find(r => r.institution === "inspection");
  const liveHttpFailure = (inspection?.failures || []).includes(
    "published content requires a live HTTP artifact"
  );
  if (liveHttpFailure) {
    classificationDefects.push({
      runId: priorRun.id,
      declaredTaskType: priorRun.task_type,
      declaredAsPublishedContent: true,
      observedContentType: priorSummary?.artifact?.contentType || null,
      observedOverHttp: false,
      defect: "audit-record deliverable declared as published web content",
    });
  }
}

const facts = {
  generatedAt: new Date().toISOString(),
  producer: "nova-ax-sns-remediation-fact-collector",
  source: { database: "db/nova-ax.db", mode: "readonly" },
  subject: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID },
  priorRun: priorRun
    ? {
        runId: priorRun.id,
        taskType: priorRun.task_type,
        status: priorRun.status,
        passedInstitutions: priorRun.passed_institutions,
        createdAt: priorRun.created_at,
        failures: priorFailures,
        observedArtifact: priorArtifactUri,
      }
    : null,
  completionClaims: {
    total: claimRecords.length,
    unadjudicated: unadjudicatedClaims.length,
    records: claimRecords,
  },
  remediationLoop: loop
    ? {
        loopId: loop.id,
        status: loop.status,
        currentIteration: loop.current_iteration,
        maxIterations: loop.max_iterations,
        sourceActorId: loop.source_actor_id,
        originalRunId: loop.original_run_id,
        actions: actions.map(a => ({
          ...a,
          evidenceRequired: JSON.parse(a.evidence_required_json),
        })),
      }
    : null,
  outstandingScopeRisks: otherOpenLoops,
  classificationDefects,
};

const out = resolve(HERE, "facts.json");
writeFileSync(out, JSON.stringify(facts, null, 2) + "\n");
console.log(`facts written: ${out}`);
console.log(`prior rejected run: ${priorRun?.id} (${priorRun?.passed_institutions}/6, taskType=${priorRun?.task_type})`);
console.log(`completion claims: total=${claimRecords.length} unadjudicated=${unadjudicatedClaims.length}`);
console.log(`classification defects: ${classificationDefects.length}`);
console.log(`other open loops in scope: ${otherOpenLoops.length}`);
db.close();
