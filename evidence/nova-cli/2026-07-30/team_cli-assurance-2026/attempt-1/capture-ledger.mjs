#!/usr/bin/env node

import Database from "../../../../../node_modules/better-sqlite3/lib/index.js";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const dbPath = join(
  evidenceDir,
  "../../../../../db/nova-ax.db",
);
const taskId = "nova-cli-readiness-audit-20260730-team_cli-assurance-2026";
const loopId = "vloop_1bf7fffc-9aa4-4dfe-a4f2-936ff62e9111";
const db = new Database(dbPath, {
  readonly: true,
  fileMustExist: true,
});

const runs = db
  .prepare(
    `SELECT id, task_id, company_id, team_id, actor_id, task_type, status,
            passed_institutions, evidence_digest, results_json, created_at
       FROM verification_runs
      WHERE task_id=?
      ORDER BY created_at, rowid`,
  )
  .all(taskId)
  .map((row) => ({
    id: row.id,
    taskId: row.task_id,
    companyId: row.company_id,
    teamId: row.team_id,
    actorId: row.actor_id,
    taskType: row.task_type,
    status: row.status,
    passedInstitutions: Number(row.passed_institutions),
    evidenceDigest: row.evidence_digest,
    results: JSON.parse(row.results_json),
    createdAt: row.created_at,
  }));
const loop = db
  .prepare(
    `SELECT id, original_run_id, task_id, company_id, team_id, source_actor_id,
            status, current_iteration, max_iterations, latest_run_id,
            created_at, updated_at
       FROM verification_loops
      WHERE id=?`,
  )
  .get(loopId);
const actions = db
  .prepare(
    `SELECT id, iteration, institution, failure, action, pass_criteria,
            evidence_required_json, priority, status, created_at, updated_at
       FROM verification_remediations
      WHERE loop_id=?
      ORDER BY iteration, institution, failure, id`,
  )
  .all(loopId)
  .map((row) => ({
    ...row,
    evidence_required: JSON.parse(row.evidence_required_json),
    evidence_required_json: undefined,
  }));
const attempts = db
  .prepare(
    `SELECT id, iteration, actor_id, run_id, criteria_json, decision, created_at
       FROM verification_loop_attempts
      WHERE loop_id=?
      ORDER BY iteration, created_at, id`,
  )
  .all(loopId)
  .map((row) => ({
    ...row,
    criteria: JSON.parse(row.criteria_json),
    criteria_json: undefined,
  }));
const receipts = db
  .prepare(
    `SELECT r.id, r.run_id, r.task_id, r.company_id, r.team_id, r.actor_id,
            r.evidence_digest, r.issued_at,
            c.id AS consumption_id, c.event_id, c.consumed_at
       FROM verification_receipts r
       JOIN verification_runs v ON v.id=r.run_id
       LEFT JOIN verification_receipt_consumptions c ON c.receipt_id=r.id
      WHERE v.task_id=?
      ORDER BY r.issued_at, r.id`,
  )
  .all(taskId);

const snapshot = {
  schema: "nova-ax-verification-ledger-snapshot.v1",
  capturedAt: new Date().toISOString(),
  source: dbPath,
  taskId,
  loopId,
  runs,
  loop: loop
    ? {
        id: loop.id,
        originalRunId: loop.original_run_id,
        taskId: loop.task_id,
        companyId: loop.company_id,
        teamId: loop.team_id,
        sourceActorId: loop.source_actor_id,
        status: loop.status,
        currentIteration: Number(loop.current_iteration),
        maxIterations: Number(loop.max_iterations),
        latestRunId: loop.latest_run_id,
        createdAt: loop.created_at,
        updatedAt: loop.updated_at,
      }
    : null,
  actions,
  attempts,
  receipts,
};

const outputPath = join(evidenceDir, "nova-ax-ledger.json");
writeFileSync(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
db.close();

process.stdout.write(
  `${JSON.stringify({
    outputPath,
    runCount: runs.length,
    loopStatus: snapshot.loop?.status ?? null,
    pendingActions: actions.filter((action) => action.status === "pending").length,
    attemptCount: attempts.length,
    receiptCount: receipts.length,
  })}\n`,
);
