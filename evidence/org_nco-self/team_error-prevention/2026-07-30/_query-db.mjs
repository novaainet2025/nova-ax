#!/usr/bin/env node
import Database from "better-sqlite3";

const nco = new Database("/Users/nova-ai/project/nco/db/nco.db", {
  readonly: true,
});
const latestReport = nco
  .prepare(
    `SELECT id, report_date, report_slot, status, source_task_id, submitted_at, title
     FROM work_reports
     WHERE team_id='team_error-prevention'
     ORDER BY report_date DESC, created_at DESC
     LIMIT 1`
  )
  .get();
const task = nco
  .prepare(
    `SELECT id, status, assigned_to, team_id, priority, created_at, updated_at
     FROM tasks WHERE id='task_Uqdey7BO9DgzF_w_'`
  )
  .get();
nco.close();

const ax = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", {
  readonly: true,
});
const scope = ax
  .prepare(
    `SELECT company_id, team_id, team_name, active, source, last_seen_at
     FROM verification_scopes
     WHERE company_id='org_nco-self' AND team_id='team_error-prevention'`
  )
  .get();
const priorRuns = ax
  .prepare(
    `SELECT id, task_id, status, passed_institutions, created_at
     FROM verification_runs
     WHERE company_id='org_nco-self' AND team_id='team_error-prevention'
     ORDER BY created_at DESC LIMIT 5`
  )
  .all();
const openLoops = ax
  .prepare(
    `SELECT id, original_run_id, latest_run_id, task_id, status,
            current_iteration, max_iterations, created_at
     FROM verification_loops
     WHERE company_id='org_nco-self' AND team_id='team_error-prevention'
       AND status IN ('action_required','resubmitted')`
  )
  .all();
const directives = ax
  .prepare(
    `SELECT id, type, status, loop_id, work_report_id, task_id,
            attempt_count, dispatched_at, last_error, created_at
     FROM verification_directives
     WHERE company_id='org_nco-self' AND team_id='team_error-prevention'
     ORDER BY created_at DESC LIMIT 5`
  )
  .all();
ax.close();

console.log(
  JSON.stringify({ latestReport, task, scope, priorRuns, openLoops, directives }, null, 2)
);
