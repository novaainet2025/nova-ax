#!/usr/bin/env node
import Database from "better-sqlite3";

const nco = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });
const ax = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });

const tasks = nco.prepare(`
  SELECT id, assigned_to, status, team_id, length(response) AS resp_len, created_at, completed_at
  FROM tasks
  WHERE id IN ('task_O5XbZvYOKezHJ5WU', 'task_-QAHjHEzXtfREaqY')
     OR team_id = 'team_computer-use-assurance-2026'
  ORDER BY created_at DESC
  LIMIT 10
`).all();

const runs = ax.prepare(`
  SELECT id, task_id, status, passed_institutions, created_at
  FROM verification_runs
  WHERE company_id = 'org_computer-use' AND team_id = 'team_computer-use-assurance-2026'
  ORDER BY created_at DESC
  LIMIT 5
`).all();

const loops = ax.prepare(`
  SELECT id, status, current_iteration, task_id
  FROM verification_loops
  WHERE company_id = 'org_computer-use' AND team_id = 'team_computer-use-assurance-2026'
`).all();

console.log(JSON.stringify({ tasks, runs, loops }, null, 2));
