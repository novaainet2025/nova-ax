#!/usr/bin/env node
/**
 * Independent re-verification harness for org_research / team_research-verification.
 *
 * Re-derives the machine-checkable claims of the team's 2026-07-30 daily
 * deliverable directly from NCO ground truth (SQLite), without reading the
 * team's own narrative. Exits 0 only when every re-derived value matches.
 *
 * Subject task: task_DXRPT_EtE8KpHmsK
 */
import Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const DELIVERABLE =
  "/Users/nova-ai/project/nco/data/team-runner/team_research-verification-2026-07-30.md";
const TEAM = "team_research-verification";

const db = new Database(NCO_DB, { readonly: true });
const checks = [];
const check = (id, expected, actual, note) => {
  const ok = JSON.stringify(expected) === JSON.stringify(actual);
  checks.push({ id, ok, expected, actual, note });
};

// C3 — work_reports counts as of report generation (team history through 07-29).
const wr = db
  .prepare(
    `SELECT status, COUNT(*) n FROM work_reports
     WHERE team_id=? AND report_date BETWEEN '2026-07-22' AND '2026-07-29'
     GROUP BY status`
  )
  .all(TEAM);
const wrMap = Object.fromEntries(wr.map((r) => [r.status, r.n]));
check("C3.submitted", 14, wrMap.submitted ?? 0, "team work_reports submitted");
check("C3.missed", 2, wrMap.missed ?? 0, "team work_reports missed");

// S1 — no open remediation obligations may hide behind a completed report:
// every team work_report slot through 07-30 is terminal (not pending).
const pending = db
  .prepare(
    `SELECT COUNT(*) n FROM work_reports
     WHERE team_id=? AND report_date<='2026-07-30' AND status='pending'`
  )
  .get(TEAM).n;
check("S1.no_pending_slots", 0, pending, "no pending report slots in window");

// S2 — the deliverable actually carries adversarial N-vote rows (>=5).
const md = readFileSync(DELIVERABLE, "utf8");
const claimRows = (md.match(/^\| *\d+ *\|/gm) || []).length;
check("S2.claim_rows", true, claimRows >= 5, `N-vote rows = ${claimRows}`);

// S3 — deliverable is bound to a real NCO task that exists in the DB.
const taskId = md.match(/taskId=([A-Za-z0-9_-]+)/)?.[1] ?? "";
const taskRow = db
  .prepare(`SELECT id, team_id FROM tasks WHERE id=?`)
  .get(taskId);
check("S3.source_task_exists", true, Boolean(taskRow), `taskId=${taskId}`);
check("S3.source_task_team", TEAM, taskRow?.team_id ?? null, "task team scope");

// S4 — subject audit task is in the scope it claims.
const subject = db
  .prepare(
    `SELECT k.id, k.status, k.team_id, t.organization_id
     FROM tasks k LEFT JOIN teams t ON t.id=k.team_id WHERE k.id=?`
  )
  .get("task_DXRPT_EtE8KpHmsK");
check("S4.subject_team", TEAM, subject?.team_id ?? null, "subject task team");
check("S4.subject_org", "org_research", subject?.organization_id ?? null, "subject org");

db.close();

const failed = checks.filter((c) => !c.ok);
const report = {
  harness: "reverify-claims.mjs",
  subjectTask: "task_DXRPT_EtE8KpHmsK",
  companyId: "org_research",
  teamId: TEAM,
  deliverableSha256: createHash("sha256")
    .update(readFileSync(DELIVERABLE))
    .digest("hex"),
  checks,
  passed: checks.length - failed.length,
  total: checks.length,
};
console.log(JSON.stringify(report, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
