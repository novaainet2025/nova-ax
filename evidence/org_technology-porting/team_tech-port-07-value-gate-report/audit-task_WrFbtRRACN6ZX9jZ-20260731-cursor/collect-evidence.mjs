#!/usr/bin/env node
// Independent evidence collector for the Nova-AX scope audit of
// org_technology-porting / team_tech-port-07-value-gate-report.
//
// Every number below is derived from a ground-truth store, never from an agent claim:
//   - NCO SQLite  (db/nco.db)      : work_reports, tasks, teams  -> charter + reception KPIs
//   - Nova-AX SQLite (db/nova-ax.db): verification_runs/directives -> ledger state
// Self-reported scores, work journals and LLM prose are deliberately not read.
//
// Charter under audit (teams.charter, NCO DB):
//   "첫 부분에 정확히 한 줄 PORT_DECISION: APPROVE 또는 PORT_DECISION: REJECT를 기록"
// so charter compliance is decidable by looking at the first non-empty line of body_md.

import Database from "/Users/nova-ai/project/nova-ax/node_modules/better-sqlite3/lib/index.js";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const COMPANY_ID = "org_technology-porting";
const TEAM_ID = "team_tech-port-07-value-gate-report";

// Split point = midpoint of the observed report history (first row 2026-07-24,
// last due row 2026-07-30). Chosen before any KPI was computed and disclosed here
// so the window cannot be read as cherry-picked; all-time figures are reported too.
const WINDOW_SPLIT = "2026-07-29T00:00:00.000Z";

const sha256 = value => createHash("sha256").update(value).digest("hex");
const writeJson = (name, value) => {
  const body = `${JSON.stringify(value, null, 2)}\n`;
  writeFileSync(path.join(DIR, name), body);
  return sha256(body);
};

const nco = new Database(NCO_DB, { readonly: true });
const ax = new Database(AX_DB, { readonly: true });

const observedAt = new Date().toISOString();

// ---------------------------------------------------------------- charter gate
const charter = nco.prepare("SELECT charter, lead, description FROM teams WHERE id=?").get(TEAM_ID);

const reports = nco.prepare(`
  SELECT id, report_date, report_slot, status, due_at, submitted_at,
         lateness_minutes, source_task_id, COALESCE(body_md,'') body_md
  FROM work_reports
  WHERE team_id=? ORDER BY due_at
`).all(TEAM_ID);

const nowIso = observedAt;
const due = reports.filter(r => r.due_at <= nowIso);

const PORT_DECISION_FIRST_LINE = /^PORT_DECISION:\s*(APPROVE|REJECT)\s*$/;
// Raw agent-protocol residue that must never reach a published report body.
const PROTOCOL_LEAK = [
  { id: "thinking-tag", re: /^<thinking>/i },
  { id: "raw-tool-call-json", re: /^\{\s*"name"\s*:\s*"[a-zA-Z]/ },
];

const classify = row => {
  const firstLine = (row.body_md.split("\n").find(line => line.trim().length > 0) || "").trim();
  const received = row.status === "submitted" || row.status === "late";
  const leak = PROTOCOL_LEAK.find(item => item.re.test(firstLine.trim()))?.id || null;
  return {
    id: row.id,
    date: `${row.report_date} ${row.report_slot}`,
    dueAt: row.due_at,
    status: row.status,
    received,
    bodyBytes: Buffer.byteLength(row.body_md, "utf8"),
    firstLine: firstLine.slice(0, 120),
    charterCompliant: PORT_DECISION_FIRST_LINE.test(firstLine),
    protocolLeak: leak,
    window: row.due_at < WINDOW_SPLIT ? "baseline" : "current",
  };
};

const rows = due.map(classify);
const slice = name => rows.filter(row => row.window === name);
const rate = (numerator, denominator) =>
  denominator === 0 ? 0 : Math.round((numerator / denominator) * 10000) / 100;

const summarize = subset => ({
  dueReports: subset.length,
  received: subset.filter(row => row.received).length,
  receptionRatePct: rate(subset.filter(row => row.received).length, subset.length),
  charterCompliant: subset.filter(row => row.charterCompliant).length,
  charterComplianceRatePct: rate(subset.filter(row => row.charterCompliant).length, subset.length),
  protocolLeaks: subset.filter(row => row.protocolLeak).length,
  protocolLeakRatePct: rate(subset.filter(row => row.protocolLeak).length, subset.length),
});

const charterEvidence = {
  producedBy: "techport07-charter-gate-collector",
  observedAt,
  source: { db: NCO_DB, table: "work_reports", teamId: TEAM_ID },
  charterRule: charter?.charter || null,
  charterFirstLinePattern: PORT_DECISION_FIRST_LINE.source,
  windowSplitAt: WINDOW_SPLIT,
  allTime: summarize(rows),
  baselineWindow: summarize(slice("baseline")),
  currentWindow: summarize(slice("current")),
  rows,
};
const charterHash = writeJson("charter-compliance.json", charterEvidence);

const receptionEvidence = {
  producedBy: "techport07-report-reception-collector",
  observedAt,
  definition: "received = work_reports.status IN ('submitted','late'); denominator = rows whose due_at <= now",
  allTime: {
    due: rows.length,
    received: rows.filter(row => row.received).length,
    missed: rows.filter(row => row.status === "missed").map(row => ({ id: row.id, date: row.date })),
    receptionRatePct: summarize(rows).receptionRatePct,
  },
  baselineWindow: summarize(slice("baseline")),
  currentWindow: summarize(slice("current")),
  notYetDue: reports
    .filter(row => row.due_at > nowIso)
    .map(row => ({ id: row.id, date: `${row.report_date} ${row.report_slot}`, dueAt: row.due_at, status: row.status })),
};
const receptionHash = writeJson("report-reception.json", receptionEvidence);

// ------------------------------------------------------------- ledger snapshot
const runs = ax.prepare(`
  SELECT id, task_id, actor_id, status, passed_institutions, created_at
  FROM verification_runs WHERE company_id=? AND team_id=? ORDER BY created_at
`).all(COMPANY_ID, TEAM_ID);

const latestByTask = ax.prepare(`
  WITH task_latest AS (
    SELECT task_id, status, id, created_at,
      ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY created_at DESC, rowid DESC) position
    FROM verification_runs
    WHERE company_id=? AND team_id=? AND created_at > datetime('now','-30 days')
  )
  SELECT task_id, status, id runId, created_at FROM task_latest WHERE position=1 ORDER BY created_at
`).all(COMPANY_ID, TEAM_ID);

const directives = ax.prepare(`
  SELECT id, subject_task_id, status, task_id, attempt_count, work_report_id, last_error, created_at
  FROM verification_directives WHERE company_id=? AND team_id=? ORDER BY created_at
`).all(COMPANY_ID, TEAM_ID);

const loops = ax.prepare(`
  SELECT id, task_id, source_actor_id, status, current_iteration, latest_run_id
  FROM verification_loops WHERE company_id=? AND team_id=?
`).all(COMPANY_ID, TEAM_ID);

const unresolved = latestByTask.filter(row => row.status === "rejected");

const ledgerEvidence = {
  producedBy: "techport07-ledger-snapshot-collector",
  observedAt,
  source: { db: AX_DB, tables: ["verification_runs", "verification_directives", "verification_loops"] },
  runs,
  latestRunPerTaskGroup: latestByTask,
  unresolvedFailureGroups: unresolved,
  openRemediationLoops: loops.filter(loop => ["action_required", "resubmitted"].includes(loop.status)),
  allRemediationLoops: loops,
  directives,
  openDirectives: directives.filter(row => ["queued", "dispatched"].includes(row.status)).length,
};
const ledgerHash = writeJson("verification-ledger.json", ledgerEvidence);

nco.close();
ax.close();

writeFileSync(path.join(DIR, "collector-manifest.json"), `${JSON.stringify({
  observedAt,
  hashes: {
    "charter-compliance.json": charterHash,
    "report-reception.json": receptionHash,
    "verification-ledger.json": ledgerHash,
  },
}, null, 2)}\n`);

console.log(JSON.stringify({
  observedAt,
  charter: { baseline: charterEvidence.baselineWindow, current: charterEvidence.currentWindow, allTime: charterEvidence.allTime },
  unresolvedFailureGroups: unresolved,
  openDirectives: ledgerEvidence.openDirectives,
  hashes: { charterHash, receptionHash, ledgerHash },
}, null, 2));
