#!/usr/bin/env node
/**
 * Independent machine evidence collector for
 *   company = org_ui-inspection / team = team_ui-ux-design
 *   subject task = task_oXcc8iIdQhNQbUu6
 *
 * Reads the NCO and Nova-AX SQLite files directly (ground truth, no API, no LLM
 * claim) and emits a deterministic JSON evidence bundle. Producer identity is
 * this script — never the submitting actor.
 */
const Database = require("better-sqlite3");
const { createHash } = require("node:crypto");
const { writeFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");

const SUBJECT_TASK = "task_oXcc8iIdQhNQbUu6";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-ux-design";
const PRODUCER = "nova-ax-ui-ux-design-evidence-collector";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const OUT_DIR = join(__dirname, "..", "evidence");

const observedAt = process.env.EVIDENCE_OBSERVED_AT || new Date().toISOString();

const nco = new Database(NCO_DB, { readonly: true });
const ax = new Database(AX_DB, { readonly: true });

const subject = nco.prepare(`
  SELECT k.id, k.status, k.assigned_to, k.team_id, k.created_at, k.updated_at,
         k.completed_at, k.metadata_json, t.organization_id
  FROM tasks k LEFT JOIN teams t ON t.id = k.team_id
  WHERE k.id = ?
`).get(SUBJECT_TASK);

const teamTaskStats = nco.prepare(`
  SELECT status, COUNT(*) AS n FROM tasks WHERE team_id = ? GROUP BY status
`).all(TEAM);

const teamTaskTotal = teamTaskStats.reduce((sum, row) => sum + row.n, 0);

const teamWorkReports = nco.prepare(`
  SELECT id, report_date, report_slot, status, source_task_id, submitted_at
  FROM work_reports WHERE team_id = ? ORDER BY report_date DESC, report_slot DESC
`).all(TEAM);

const teamRow = nco.prepare(`
  SELECT id, name, organization_id, is_active FROM teams WHERE id = ?
`).get(TEAM);

const axRuns = ax.prepare(`
  SELECT id, task_id, actor_id, task_type, status, passed_institutions, created_at
  FROM verification_runs WHERE company_id = ? AND team_id = ?
  ORDER BY created_at DESC
`).all(COMPANY, TEAM);

const axReceipts = ax.prepare(`
  SELECT r.id, r.run_id, r.task_id, r.actor_id, r.issued_at,
         (SELECT COUNT(*) FROM verification_receipt_consumptions c WHERE c.receipt_id = r.id) AS consumed
  FROM verification_receipts r WHERE r.company_id = ? AND r.team_id = ?
  ORDER BY r.issued_at DESC
`).all(COMPANY, TEAM);

const axLoops = ax.prepare(`
  SELECT id, task_id, status, current_iteration, max_iterations, latest_run_id
  FROM verification_loops WHERE company_id = ? AND team_id = ?
`).all(COMPANY, TEAM);

const openLoops = axLoops.filter(loop =>
  loop.status === "action_required" || loop.status === "resubmitted");

const axDirectives = ax.prepare(`
  SELECT id, subject_task_id, status, type, attempt_count, last_error
  FROM verification_directives WHERE company_id = ? AND team_id = ?
  ORDER BY rowid DESC
`).all(COMPANY, TEAM);

const scopeRow = ax.prepare(`
  SELECT company_id, team_id, active FROM verification_scopes
  WHERE company_id = ? AND team_id = ?
`).get(COMPANY, TEAM);

const subjectPriorRuns = axRuns.filter(run => run.task_id === SUBJECT_TASK);

const bundle = {
  schema: "nova-ax/team-scope-evidence/v1",
  producer: PRODUCER,
  machineProduced: true,
  observedAt,
  sources: [
    { path: NCO_DB, kind: "sqlite", access: "readonly" },
    { path: AX_DB, kind: "sqlite", access: "readonly" },
  ],
  scope: { companyId: COMPANY, teamId: TEAM, subjectTaskId: SUBJECT_TASK },
  team: teamRow || null,
  scopeRegistry: scopeRow || null,
  subjectTask: subject
    ? {
        id: subject.id,
        status: subject.status,
        assignedTo: subject.assigned_to,
        teamId: subject.team_id,
        organizationId: subject.organization_id,
        createdAt: subject.created_at,
        updatedAt: subject.updated_at,
        completedAt: subject.completed_at,
        hasVerificationMetadata: /verificationReceiptId/.test(subject.metadata_json || ""),
      }
    : null,
  ncoTaskStats: { total: teamTaskTotal, byStatus: teamTaskStats },
  ncoWorkReports: teamWorkReports,
  axVerificationRuns: axRuns,
  axReceipts,
  axLoops,
  axOpenLoops: openLoops,
  axDirectives,
  derived: {
    subjectPriorApprovedRunCount: subjectPriorRuns.filter(r => r.status === "approved").length,
    scopeApprovedRunCount: axRuns.filter(r => r.status === "approved").length,
    scopeRejectedRunCount: axRuns.filter(r => r.status === "rejected").length,
    scopeConsumedReceiptCount: axReceipts.filter(r => r.consumed > 0).length,
    openRemediationLoopCount: openLoops.length,
    queuedDirectiveForSubject: axDirectives.filter(
      d => d.subject_task_id === SUBJECT_TASK && d.status !== "completed" && d.status !== "cancelled"
    ).length,
    subjectTaskAwaitingVerification: subject ? subject.status === "reviewing" : false,
  },
  status: "final",
};

const json = JSON.stringify(bundle, null, 2);
mkdirSync(OUT_DIR, { recursive: true });
const outPath = join(OUT_DIR, `ui-ux-design-${SUBJECT_TASK}-evidence.json`);
writeFileSync(outPath, json);

const sha256 = createHash("sha256").update(Buffer.from(json)).digest("hex");
process.stdout.write(JSON.stringify({ outPath, sha256, byteSize: Buffer.byteLength(json), observedAt }) + "\n");
