#!/usr/bin/env node
/**
 * Claim-reproduction suite — org_technology-porting / team_tech-port-02-safety-license.
 *
 * This team's deliverable is a text-only safety/licence review report, so the
 * report itself cannot be its own proof. Each stored report is therefore treated
 * as a CLAIM and re-derived from an independent source: the completed NCO task
 * whose agent response produced it. A report that cannot be traced byte-for-byte
 * to a real completed task is a finding, not a pass.
 *
 * Set PROVENANCE_INJECT_FABRICATION=1 to run the falsifiability control, which
 * feeds the same checks a fabricated report and expects them to fail.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const TEAM_ID = "team_tech-port-02-safety-license";
const WINDOW_DAYS = 7;
const INJECT = process.env.PROVENANCE_INJECT_FABRICATION === "1";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

export function sql(query) {
  const out = execFileSync("sqlite3", ["-json", "-readonly", NCO_DB, query], {
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
  }).trim();
  return out ? JSON.parse(out) : [];
}

export function loadReports() {
  return sql(`
    SELECT id, report_date, report_slot, status, submitted_at, lateness_minutes,
           source_task_id, COALESCE(body_md,'') AS body_md
    FROM work_reports
    WHERE team_id='${TEAM_ID}' AND report_date >= date('now','-${WINDOW_DAYS} days')
    ORDER BY report_date DESC, report_slot
  `);
}

/**
 * A report body is either the raw agent response or that response prefixed with
 * a generated "# <team> — 일일 산출물 (...)" header line. Both shapes must reduce
 * to the source task's response, so the response has to appear verbatim.
 */
function traceToTask(report) {
  const body = report.body_md || "";
  // The header, when present, names the task the body came from.
  const headerMatch = body.match(/taskId=(task_[A-Za-z0-9_-]+)/);
  const citedTaskId = headerMatch ? headerMatch[1] : null;
  const taskId = report.source_task_id || citedTaskId;
  if (!taskId) {
    return { ok: false, reason: "no source task id and no cited task id in body", taskId: null };
  }
  const rows = sql(`
    SELECT id, status, team_id, assigned_to, created_at, COALESCE(response,'') AS response
    FROM tasks WHERE id='${taskId.replace(/'/g, "''")}'
  `);
  if (rows.length === 0) return { ok: false, reason: `cited task ${taskId} does not exist`, taskId };
  const task = rows[0];
  if (task.team_id !== TEAM_ID) {
    return { ok: false, reason: `cited task ${taskId} belongs to ${task.team_id}`, taskId };
  }
  if (task.status !== "completed") {
    return { ok: false, reason: `cited task ${taskId} is ${task.status}, not completed`, taskId };
  }
  const response = (task.response || "").trim();
  if (response.length === 0) {
    return { ok: false, reason: `cited task ${taskId} produced an empty response`, taskId };
  }
  // Verbatim containment is the independence test: the report may add a header
  // but may not invent prose the agent never produced.
  const contained = body.includes(response);
  if (!contained) {
    return {
      ok: false,
      reason: `report body is not derived from ${taskId} (response not contained verbatim)`,
      taskId,
    };
  }
  return {
    ok: true,
    taskId,
    assignedTo: task.assigned_to,
    responseSha256: sha256(response),
    responseBytes: Buffer.byteLength(response, "utf8"),
    addedBytes: Buffer.byteLength(body, "utf8") - Buffer.byteLength(response, "utf8"),
  };
}

const reports = loadReports();
if (INJECT) {
  reports.push({
    id: "wr_FABRICATED_CONTROL",
    report_date: "2026-07-30",
    report_slot: "pm",
    status: "submitted",
    submitted_at: "2026-07-30T00:00:00.000Z",
    lateness_minutes: 0,
    source_task_id: "task_DoesNotExist000",
    body_md: "# fabricated control report with no real source task",
  });
  reports.push({
    id: "wr_UNTRACEABLE_CONTROL",
    report_date: "2026-07-29",
    report_slot: "pm",
    status: "submitted",
    submitted_at: "2026-07-29T00:00:00.000Z",
    lateness_minutes: 0,
    // Real completed task, but body prose the agent never produced.
    source_task_id: "task_ld660vNFSDKZr0Oc",
    body_md: "이 문단은 어떤 에이전트도 생성한 적 없는 날조된 본문입니다.",
  });
}

const checks = reports.map((report) => {
  const trace = traceToTask(report);
  return {
    reportId: report.id,
    reportDate: report.report_date,
    slot: report.report_slot,
    status: report.status,
    latenessMinutes: Number(report.lateness_minutes || 0),
    hadSourceTaskColumn: Boolean(report.source_task_id),
    bodyBytes: Buffer.byteLength(report.body_md || "", "utf8"),
    bodySha256: sha256(report.body_md || ""),
    ...trace,
  };
});

const passed = checks.filter((check) => check.ok).length;
const failed = checks.filter((check) => !check.ok);
const backfilled = checks.filter((check) => !check.hadSourceTaskColumn);

const summary = {
  suite: "techport02-report-provenance",
  teamId: TEAM_ID,
  windowDays: WINDOW_DAYS,
  injectedFabrication: INJECT,
  totalReports: checks.length,
  tracedToCompletedTask: passed,
  untraceable: failed.length,
  provenanceConformancePct: checks.length
    ? Number(((passed / checks.length) * 100).toFixed(2))
    : 0,
  backfilledWithoutSourceColumn: backfilled.map((check) => ({
    reportId: check.reportId,
    reportDate: check.reportDate,
    slot: check.slot,
    latenessMinutes: check.latenessMinutes,
    recoveredVia: check.ok ? `cited taskId ${check.taskId}` : null,
    ok: check.ok,
  })),
  failures: failed.map((check) => ({
    reportId: check.reportId,
    reportDate: check.reportDate,
    reason: check.reason,
  })),
  checks,
};

process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
// The suite fails when any report cannot be traced. Under the injected control
// that is the expected outcome, so the control runner inverts the exit code.
const clean = failed.length === 0;
process.exit(INJECT ? (clean ? 1 : 0) : (clean ? 0 : 2));
