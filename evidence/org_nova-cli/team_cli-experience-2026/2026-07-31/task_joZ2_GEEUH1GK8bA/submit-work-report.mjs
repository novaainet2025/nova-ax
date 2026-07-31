#!/usr/bin/env node

import Fastify from "fastify";
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPORT_ID = "wr_Y7xtV7K3SgjecoM3";
const TASK_ID = "task_joZ2_GEEUH1GK8bA";
const RUN_ID = "vrun_15dada99-5da8-42de-b004-4bd71c6395c4";
const LOOP_ID = "vloop_7c4d3990-836f-4c9d-874a-7b082e47c408";
const NCO_ROOT = "/Users/nova-ai/project/nco";
const NCO_DB_PATH = `${NCO_ROOT}/db/nco.db`;
const EVIDENCE_DIR = dirname(fileURLToPath(import.meta.url));
const reportBody = readFileSync(resolve(EVIDENCE_DIR, "work-report.md"), "utf8");

const { registerWorkReportRoutes } = await import(
  pathToFileURL(`${NCO_ROOT}/dist/server/routes/work-reports.js`).href
);
const { closeDb } = await import(
  pathToFileURL(`${NCO_ROOT}/dist/storage/database.js`).href
);

const app = Fastify({ logger: false });
await registerWorkReportRoutes(app);
const response = await app.inject({
  method: "POST",
  url: `/api/work-reports/${REPORT_ID}/submit`,
  payload: {
    title: "2026년 7월 31일 오전 업무 보고서",
    bodyMd: reportBody,
    summaryJson: {
      source: "audit-remediation",
      taskId: TASK_ID,
      verificationRunId: RUN_ID,
      remediationLoopId: LOOP_ID,
    },
  },
});
const responseBody = JSON.parse(response.body);
writeFileSync(
  resolve(EVIDENCE_DIR, "work-report-submit-response.json"),
  `${JSON.stringify({ httpStatus: response.statusCode, body: responseBody }, null, 2)}\n`,
);
await app.close();
closeDb();

if (response.statusCode !== 200) {
  throw new Error(`work report submit failed: ${response.statusCode} ${response.body}`);
}
if (responseBody?.report?.status !== "submitted") {
  throw new Error(`expected submitted work report, got ${responseBody?.report?.status}`);
}

const db = new Database(NCO_DB_PATH, { readonly: true, fileMustExist: true });
const storedReport = db.prepare(`
  SELECT id, report_date, report_slot, organization_id, team_id, source_task_id,
    status, due_at, submitted_at, lateness_minutes, title, body_md,
    summary_json, created_at, updated_at
  FROM work_reports
  WHERE id=?
`).get(REPORT_ID);
const sourceTask = db.prepare(`
  SELECT id, status, assigned_to, team_id, created_at, updated_at
  FROM tasks
  WHERE id=(SELECT source_task_id FROM work_reports WHERE id=?)
`).get(REPORT_ID);
db.close();

const postState = {
  observedAt: new Date().toISOString(),
  evidenceTier: "T1",
  source: NCO_DB_PATH,
  storedReport: {
    ...storedReport,
    summary_json: JSON.parse(storedReport?.summary_json || "{}"),
  },
  sourceTask,
};
writeFileSync(
  resolve(EVIDENCE_DIR, "work-report-post-state.json"),
  `${JSON.stringify(postState, null, 2)}\n`,
);
console.log(JSON.stringify({
  reportId: storedReport.id,
  status: storedReport.status,
  submittedAt: storedReport.submitted_at,
  latenessMinutes: storedReport.lateness_minutes,
  sourceTaskId: sourceTask.id,
  sourceTaskStatus: sourceTask.status,
}, null, 2));
