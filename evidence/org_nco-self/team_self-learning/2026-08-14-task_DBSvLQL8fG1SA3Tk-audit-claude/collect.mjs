#!/usr/bin/env node
// Independent ground-truth collector for org_nco-self/team_self-learning,
// subject task_DBSvLQL8fG1SA3Tk. Reads the LIVE NCO SQLite and LIVE Nova-AX
// SQLite read-only. Produces source-snapshot.json. No claim in report.md may
// exceed this snapshot.

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const here = dirname(fileURLToPath(import.meta.url));

// Live DB paths (confirmed via `lsof -p <listening pid>` on 6200/6300 —
// these differ from the repo-relative db/ paths per
// project_ax_live_db_path_differs_from_repo_db).
const ncoDbPath = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const axDbPath = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";

const AUDIT_TASK = "task_klX5PLZVzp4l5VPA";
const SUBJECT_TASK = "task_DBSvLQL8fG1SA3Tk";
const COMPANY_ID = "org_nco-self";
const TEAM_ID = "team_self-learning";
const DIRECTIVE_ID = "vdir_a2edb04e-6e83-40e0-b9b3-d3e0e35e755f";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

const nco = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const ax = new Database(axDbPath, { readonly: true, fileMustExist: true });

let snapshot;
try {
  const subjectTask = nco.prepare(`
    SELECT id, status, assigned_to AS assignedTo, team_id AS teamId,
      created_at AS createdAt, updated_at AS updatedAt, completed_at AS completedAt,
      COALESCE(response, '') AS response, length(COALESCE(response, '')) AS responseBytes,
      metadata_json AS metadataJson
    FROM tasks WHERE id = ?
  `).get(SUBJECT_TASK) || null;

  const auditTask = nco.prepare(`
    SELECT id, status, assigned_to AS assignedTo, team_id AS teamId, created_at AS createdAt
    FROM tasks WHERE id = ?
  `).get(AUDIT_TASK) || null;

  const subjectWorkEvents = nco.prepare(`
    SELECT id, event_type AS eventType, outcome, occurred_at AS occurredAt
    FROM work_events WHERE task_id = ? ORDER BY occurred_at, id
  `).all(SUBJECT_TASK);

  const teamTaskStats = nco.prepare(`
    SELECT status, COUNT(*) AS n FROM tasks WHERE team_id = ? GROUP BY status
  `).all(TEAM_ID);

  const workReports = nco.prepare(`
    SELECT id, report_date AS reportDate, report_slot AS reportSlot, status,
      due_at AS dueAt, submitted_at AS submittedAt, source_task_id AS sourceTaskId
    FROM work_reports WHERE team_id = ?
    ORDER BY report_date DESC, report_slot DESC LIMIT 6
  `).all(TEAM_ID);

  // The subject's mission prompt forbade tool/command use and required a
  // text-only 3-part deliverable: (1) 오늘 관찰·분석 (2) 현재 상태
  // (3) 다음에 필요한 작업 제안, grounded only in the injected real-data
  // figures. Machine-checkable proxy below.
  const responseText = subjectTask?.response || "";
  const deliverable = {
    responseBytes: subjectTask?.responseBytes ?? 0,
    isVerificationBlockedPattern: /검증 차단/.test(responseText),
    mentionsInjectedFigure_125: responseText.includes("125"),
    mentionsInjectedFigure_88: responseText.includes("88"),
    hasObservationSection: /\(1\)/.test(responseText) && /오늘 관찰/.test(responseText),
    hasStatusSection: /현재 상태/.test(responseText) && /\(2\)/.test(responseText),
    hasNextStepsSection: /다음.{0,10}작업/.test(responseText) && /\(3\)/.test(responseText),
    declinesFabrication: /성공이나 완료를 표시하지 않는다/.test(responseText),
  };

  const directive = ax.prepare(`
    SELECT id, company_id AS companyId, team_id AS teamId, subject_task_id AS subjectTaskId,
      loop_id AS loopId, type, status, work_report_id AS workReportId, task_id AS taskId,
      attempt_count AS attemptCount, created_at AS createdAt, updated_at AS updatedAt
    FROM verification_directives WHERE id = ?
  `).get(DIRECTIVE_ID) || null;

  const priorRunsForSubject = ax.prepare(`
    SELECT id, task_id AS taskId, status, passed_institutions AS passedInstitutions,
      actor_id AS actorId, created_at AS createdAt
    FROM verification_runs WHERE task_id = ? ORDER BY created_at DESC
  `).all(SUBJECT_TASK);

  const priorLoopsForScope = ax.prepare(`
    SELECT id, status, current_iteration AS currentIteration, max_iterations AS maxIterations,
      task_id AS taskId, updated_at AS updatedAt
    FROM verification_loops WHERE company_id = ? AND team_id = ? ORDER BY updated_at DESC LIMIT 10
  `).all(COMPANY_ID, TEAM_ID);

  const scope = ax.prepare(`
    SELECT company_id AS companyId, team_id AS teamId, team_name AS teamName,
      active, source, last_seen_at AS lastSeenAt
    FROM verification_scopes WHERE company_id = ? AND team_id = ?
  `).get(COMPANY_ID, TEAM_ID) || null;

  snapshot = {
    observedAt: new Date().toISOString(),
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    auditTaskId: AUDIT_TASK,
    subjectTaskId: SUBJECT_TASK,
    subjectTask,
    auditTask,
    subjectWorkEventCount: subjectWorkEvents.length,
    subjectWorkEvents,
    teamTaskStats,
    workReports,
    deliverable,
    directive,
    priorRunsForSubject,
    priorLoopsForScope,
    scope,
  };
} finally {
  nco.close();
  ax.close();
}

writeFileSync(
  join(here, "source-snapshot.json"),
  `${JSON.stringify(snapshot, null, 2)}\n`,
);
console.log(JSON.stringify({
  subjectTaskStatus: snapshot.subjectTask?.status,
  subjectResponseBytes: snapshot.deliverable.responseBytes,
  deliverable: snapshot.deliverable,
  teamTaskStats: snapshot.teamTaskStats,
  workReports: snapshot.workReports.map((r) => `${r.reportDate}/${r.reportSlot}=${r.status}`),
  directiveStatus: snapshot.directive?.status,
  directiveAttemptCount: snapshot.directive?.attemptCount,
  priorRunsForSubject: snapshot.priorRunsForSubject.length,
  priorLoopsForScope: snapshot.priorLoopsForScope.length,
  scopeActive: snapshot.scope?.active,
}, null, 2));
