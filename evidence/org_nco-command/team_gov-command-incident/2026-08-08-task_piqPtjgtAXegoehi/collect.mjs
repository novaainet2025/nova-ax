#!/usr/bin/env node
/**
 * Independent T1 evidence collector — org_nco-command / team_gov-command-incident
 * Subject: task_piqPtjgtAXegoehi — a periodic Nova-AX audit directive subject.
 *
 * Per project_ax_subject_row_missing_from_nco: a 404/COUNT=0 subject is a distinct terminal
 * state from a cancelled-409 subject. Per project_ax_completion_bridge_churn_distinct_from_audit_run_churn:
 * the AX verification_directives.attempt_count (audit dispatch retries) is a SEPARATE counter
 * from the NCO nco-completion-gate quarantine events (self-completion retries) — this collector
 * measures both independently rather than conflating them.
 * Per project_ax_directive_work_report_id_field_can_be_non_wr_string: this directive's
 * work_report_id field is a descriptive label, not a real wr_ id — no work_reports row targets
 * this subject at all (checked directly), so this audit discloses that absence rather than
 * fabricating a sibling-attribution finding that does not apply here.
 * Per project_ax_auditor_must_not_fabricate_subject_work_report, this audit does not submit any
 * team's work report on the team's behalf.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const NCO_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const NCO_LIVE = "http://127.0.0.1:6200";
const TASK_ID = "task_piqPtjgtAXegoehi";
const COMPANY_ID = "org_nco-command";
const TEAM_ID = "team_gov-command-incident";
const DIRECTIVE_ID = "vdir_f5150909-ac03-47f5-acd5-6edba57b1513";
const DISPATCHED_WORKER_TASK_ID = "task_7OTji5fVEYw2nxIv";
const CURRENT_PERIOD_DATE = "2026-08-08";
/** pinned so churn count cannot drift between dry-run and live POST — activity_log.created_at is
 * UTC "YYYY-MM-DD HH:MM:SS". This directive is still `dispatched` (not yet cancelled) at
 * authoring time, and its own dispatched worker task is `running` — this audit run IS that
 * dispatched worker's execution, which this collector discloses rather than hides. */
const CHURN_CUTOFF = "2026-08-08 01:12:30";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const writeText = (name, content) => {
  fs.writeFileSync(path.join(DIR, name), content);
  return content;
};
const writeJson = (name, obj) => writeText(name, `${JSON.stringify(obj, null, 2)}\n`);

const runSqlite = (label, db, sql) => {
  const startedAt = Date.now();
  let status = 0;
  let output = "";
  try {
    output = execFileSync("sqlite3", [db, sql], { encoding: "utf8" });
  } catch (err) {
    status = 1;
    output = String((err && err.message) || err);
  }
  return { label, status, output, durationMs: Math.max(1, Date.now() - startedAt) };
};

// P1: live HTTP GET — is the subject retrievable via the NCO gateway itself?
const httpProbeStart = Date.now();
let liveGetTask = { httpStatus: null, body: null };
try {
  const out = execFileSync("curl", ["-s", "-w", "\n%{http_code}", `${NCO_LIVE}/api/tasks/${TASK_ID}`], {
    encoding: "utf8", timeout: 15000,
  });
  const idx = out.lastIndexOf("\n");
  liveGetTask.httpStatus = Number(out.slice(idx + 1).trim());
  try { liveGetTask.body = JSON.parse(out.slice(0, idx)); } catch { liveGetTask.body = out.slice(0, idx); }
} catch (e) {
  liveGetTask.error = String(e.message || e);
}
writeJson("nco-get-task-response.json", { ...liveGetTask, durationMs: Date.now() - httpProbeStart });

// P2: subject task row in the live NCO ledger
const subjectRowProbe = runSqlite("subject-task-row", NCO_DB,
  `SELECT id,status,assigned_to,team_id,created_at,updated_at,completed_at FROM tasks WHERE id='${TASK_ID}';`);
writeText("subject-task-row.txt", subjectRowProbe.output);

// P3: the audit directive that named this subject, and its dispatch history
const directiveProbe = runSqlite("directive-check", AX_DB,
  `SELECT id,company_id,team_id,subject_task_id,loop_id,type,status,work_report_id,task_id,dispatched_at,last_error,attempt_count,next_attempt_at,created_at,updated_at FROM verification_directives WHERE id='${DIRECTIVE_ID}';`);
writeText("directive-check.txt", directiveProbe.output);

// P3b: the dispatched worker task's own live status — this audit run is that worker's execution
const dispatchedWorkerProbe = runSqlite("dispatched-worker-task-row", NCO_DB,
  `SELECT id,status,assigned_to,team_id,created_at,updated_at,completed_at FROM tasks WHERE id='${DISPATCHED_WORKER_TASK_ID}';`);
writeText("dispatched-worker-task-row.txt", dispatchedWorkerProbe.output);

// P4: any verification_loops / verification_runs pinned to this exact subject
const loopsForTaskProbe = runSqlite("loops-for-task", AX_DB,
  `SELECT id,status,task_id,source_actor_id,created_at FROM verification_loops WHERE task_id='${TASK_ID}';`);
writeText("loops-for-task.txt", loopsForTaskProbe.output);

const priorRunsProbe = runSqlite("prior-runs-for-task", AX_DB,
  `SELECT id,status,passed_institutions,created_at FROM verification_runs WHERE task_id='${TASK_ID}' ORDER BY created_at;`);
writeText("prior-runs-for-task.txt", priorRunsProbe.output);

// P5: nco-completion-gate quarantine churn volume for this exact subject (separate counter from
// directive.attempt_count — see project_ax_completion_bridge_churn_distinct_from_audit_run_churn)
const churnProbe = runSqlite("completion-quarantine-churn", AX_DB,
  `SELECT COUNT(*) AS n, MIN(created_at) AS first_at, MAX(created_at) AS last_at FROM activity_log WHERE task_id='${TASK_ID}' AND action='verification_rejected' AND created_at <= '${CHURN_CUTOFF}';`);
const churnLiveProbe = runSqlite("completion-quarantine-churn-live", AX_DB,
  `SELECT COUNT(*) AS n, MAX(created_at) AS last_at FROM activity_log WHERE task_id='${TASK_ID}' AND action='verification_rejected';`);
writeText("completion-quarantine-churn-live.txt", churnLiveProbe.output);
writeText("completion-quarantine-churn.txt", churnProbe.output);

// P6: team-scope open remediation loops (any subject, current state)
const openLoopsProbe = runSqlite("open-loops-check", AX_DB,
  `SELECT id,status,task_id,source_actor_id,current_iteration,max_iterations,created_at,updated_at FROM verification_loops WHERE company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}' AND status IN ('action_required','resubmitted') ORDER BY created_at;`);
writeText("open-loops-check.txt", openLoopsProbe.output);

// P7: does ANY work_reports row target this subject as source_task_id? (directive.work_report_id
// is a non-wr_ descriptive string here, so this checks the ground truth directly)
const targetSlotProbe = runSqlite("target-work-report-slot-by-source-task", NCO_DB,
  `SELECT id,report_date,report_slot,subject_id,status,due_at,submitted_at,source_task_id FROM work_reports WHERE source_task_id='${TASK_ID}';`);
writeText("target-work-report-slot-by-source-task.txt", targetSlotProbe.output);

// P8: current-period (today) work-report obligations for team + org scope
const currentPeriodProbe = runSqlite("work-reports-current-period", NCO_DB,
  `SELECT id,subject_kind,subject_id,report_slot,status,due_at,submitted_at,source_task_id,LENGTH(COALESCE(body_md,'')) AS body_len FROM work_reports WHERE report_date='${CURRENT_PERIOD_DATE}' AND ((subject_kind='organization' AND subject_id='${COMPANY_ID}') OR (subject_kind='team' AND subject_id='${TEAM_ID}')) ORDER BY subject_kind, report_slot;`);
writeText("work-reports-current-period.txt", currentPeriodProbe.output);

// P9: prior receipt consumptions in this team scope — independent confirmation the pipeline
// genuinely closes loops here (not merely asserted by a prior self-report)
const consumptionsProbe = runSqlite("team-scope-receipt-consumptions", AX_DB,
  `SELECT c.event_id,c.receipt_id,c.consumed_at FROM verification_receipt_consumptions c JOIN verification_receipts r ON r.id = c.receipt_id WHERE r.company_id='${COMPANY_ID}' AND r.team_id='${TEAM_ID}' ORDER BY c.consumed_at DESC LIMIT 8;`);
writeText("team-scope-receipt-consumptions.txt", consumptionsProbe.output);

// P10: other verification_directives currently active in this team scope (concurrency disclosure)
const teamDirectivesProbe = runSqlite("team-scope-recent-directives", AX_DB,
  `SELECT id,subject_task_id,status,attempt_count,created_at,updated_at FROM verification_directives WHERE company_id='${COMPANY_ID}' AND team_id='${TEAM_ID}' ORDER BY created_at DESC LIMIT 8;`);
writeText("team-scope-recent-directives.txt", teamDirectivesProbe.output);

// ---- derive facts ----
const subjectRowPresent = subjectRowProbe.output.trim().length > 0
  && subjectRowProbe.output.trim().split("|")[0] === TASK_ID;
const liveGetTaskPresent = liveGetTask.httpStatus === 200;

const directiveRow = directiveProbe.output.trim();
const directiveCols = directiveRow.split("|");
const directiveStatus = directiveCols[6] ?? null;
const directiveAttemptCount = directiveCols[11] ? Number(directiveCols[11]) : null;
const directiveLoopId = directiveCols[4] ?? "";
const directiveWorkReportIdField = directiveCols[7] ?? null;
const directiveDispatchedTaskId = directiveCols[8] ?? null;

const workerRow = dispatchedWorkerProbe.output.trim();
const workerCols = workerRow.split("|");
const workerStatus = workerCols[1] ?? null;
const workerAssignedTo = workerCols[2] ?? null;

const noLoopsForThisTask = loopsForTaskProbe.output.trim().length === 0;
const noPriorRunsForThisTask = priorRunsProbe.output.trim().length === 0;

const churnCols = churnProbe.output.trim().split("|");
const churnCount = Number(churnCols[0] ?? 0);
const churnFirstAt = churnCols[1] || null;
const churnLastAt = churnCols[2] || null;

const churnLiveCols = churnLiveProbe.output.trim().split("|");
const churnLiveCount = Number(churnLiveCols[0] ?? 0);
const churnLiveLastAt = churnLiveCols[1] || null;
const churnStillGrowingPastCutoff = churnLiveCount > churnCount;

const openLoopLines = openLoopsProbe.output.trim().length
  ? openLoopsProbe.output.trim().split("\n") : [];
const openLoopIds = openLoopLines.map((l) => l.split("|")[0]);
const openLoopsAllForOtherSubject = openLoopLines.every((l) => l.split("|")[2] !== TASK_ID);

const noWorkReportTargetsThisSubject = targetSlotProbe.output.trim().length === 0;

const periodLines = currentPeriodProbe.output.trim().split("\n").filter((l) => l.trim().length > 0);
const teamLines = periodLines.filter((l) => l.includes(TEAM_ID));
const orgLines = periodLines.filter((l) => l.includes(COMPANY_ID) && !l.includes(TEAM_ID));
const teamAmStatus = teamLines.find((l) => l.includes("|am|"))?.split("|")[4] ?? null;
const teamPmStatus = teamLines.find((l) => l.includes("|pm|"))?.split("|")[4] ?? null;
const orgAmStatus = orgLines.find((l) => l.includes("|am|"))?.split("|")[4] ?? null;
const orgPmStatus = orgLines.find((l) => l.includes("|pm|"))?.split("|")[4] ?? null;

const hasPriorApprovedConsumption = consumptionsProbe.output.trim().length > 0;

const teamDirectiveLines = teamDirectivesProbe.output.trim().split("\n").filter((l) => l.trim().length > 0);
const concurrentOtherActiveDirectives = teamDirectiveLines
  .filter((l) => {
    const cols = l.split("|");
    return cols[0] !== DIRECTIVE_ID && ["queued", "dispatched"].includes(cols[2]);
  })
  .map((l) => l.split("|")[0]);

const summary = {
  schema: "nova-ax.gov-command-incident.subject-purged-in-flight-directive-audit.v1",
  observedAt: new Date().toISOString(),
  evidenceTier: "T1 direct sqlite3 read-only re-query (2 DBs) + T1 direct live HTTP GET",
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  directiveId: DIRECTIVE_ID,
  dispatchedWorkerTaskId: DISPATCHED_WORKER_TASK_ID,
  currentPeriodDate: CURRENT_PERIOD_DATE,
  facts: {
    subjectRowPresent,
    liveGetTaskPresent,
    liveGetTaskHttpStatus: liveGetTask.httpStatus,
    directiveRowRaw: directiveRow,
    directiveStatus,
    directiveAttemptCount,
    directiveLoopId,
    directiveHasNoLoop: !directiveLoopId,
    directiveWorkReportIdField,
    directiveWorkReportIdFieldIsRealWrId: /^wr_/.test(directiveWorkReportIdField || ""),
    directiveDispatchedTaskId,
    workerStatus,
    workerAssignedTo,
    workerIsThisAuditRun: directiveDispatchedTaskId === DISPATCHED_WORKER_TASK_ID && workerStatus === "running",
    noLoopsForThisTask,
    noPriorRunsForThisTask,
    churnCount,
    churnFirstAt,
    churnLastAt,
    churnCutoffUtc: CHURN_CUTOFF,
    churnLiveCount,
    churnLiveLastAt,
    churnStillGrowingPastCutoff,
    openLoopIds,
    openLoopCount: openLoopIds.length,
    openLoopsAllForOtherSubject,
    noWorkReportTargetsThisSubject,
    teamAmStatus,
    teamPmStatus,
    orgAmStatus,
    orgPmStatus,
    hasPriorApprovedConsumption,
    concurrentOtherActiveDirectives,
    concurrentOtherActiveDirectiveCount: concurrentOtherActiveDirectives.length,
  },
  hashes: {
    ncoGetTaskResponse: sha256(JSON.stringify(liveGetTask)),
    subjectTaskRow: sha256(subjectRowProbe.output),
    directiveCheck: sha256(directiveProbe.output),
    dispatchedWorkerTaskRow: sha256(dispatchedWorkerProbe.output),
    loopsForTask: sha256(loopsForTaskProbe.output),
    priorRunsForTask: sha256(priorRunsProbe.output),
    completionQuarantineChurn: sha256(churnProbe.output),
    completionQuarantineChurnLive: sha256(churnLiveProbe.output),
    openLoopsCheck: sha256(openLoopsProbe.output),
    targetWorkReportSlotBySourceTask: sha256(targetSlotProbe.output),
    workReportsCurrentPeriod: sha256(currentPeriodProbe.output),
    teamScopeReceiptConsumptions: sha256(consumptionsProbe.output),
    teamScopeRecentDirectives: sha256(teamDirectivesProbe.output),
  },
  probes: {
    subjectRowProbe: { exitCode: subjectRowProbe.status, durationMs: subjectRowProbe.durationMs },
    directiveProbe: { exitCode: directiveProbe.status, durationMs: directiveProbe.durationMs },
    dispatchedWorkerProbe: { exitCode: dispatchedWorkerProbe.status, durationMs: dispatchedWorkerProbe.durationMs },
    loopsForTaskProbe: { exitCode: loopsForTaskProbe.status, durationMs: loopsForTaskProbe.durationMs },
    priorRunsProbe: { exitCode: priorRunsProbe.status, durationMs: priorRunsProbe.durationMs },
    churnProbe: { exitCode: churnProbe.status, durationMs: churnProbe.durationMs },
    churnLiveProbe: { exitCode: churnLiveProbe.status, durationMs: churnLiveProbe.durationMs },
    openLoopsProbe: { exitCode: openLoopsProbe.status, durationMs: openLoopsProbe.durationMs },
    targetSlotProbe: { exitCode: targetSlotProbe.status, durationMs: targetSlotProbe.durationMs },
    currentPeriodProbe: { exitCode: currentPeriodProbe.status, durationMs: currentPeriodProbe.durationMs },
    consumptionsProbe: { exitCode: consumptionsProbe.status, durationMs: consumptionsProbe.durationMs },
    teamDirectivesProbe: { exitCode: teamDirectivesProbe.status, durationMs: teamDirectivesProbe.durationMs },
  },
};
writeJson("ground-truth-summary.json", summary);
console.log(JSON.stringify(summary, null, 2));
