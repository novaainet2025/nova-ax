#!/usr/bin/env node
/**
 * Independent machine measurement collector for task_audit_6.
 *
 * Producer identity: nco-work-report-ledger-probe (NOT the submitting actor).
 * Reads the NCO ledger and the Nova-AX scope registry read-only and emits a
 * machine-produced measurement file. No LLM text, no self-reported score.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const OUT = new URL("./measurement.json", import.meta.url).pathname;
const TIMING = new URL("./measurement-timing.json", import.meta.url).pathname;

const q = (db, sql) => {
  const raw = execFileSync("sqlite3", ["-json", `file:${db}?mode=ro`, sql], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
  return raw ? JSON.parse(raw) : [];
};

// UTC day boundaries — the ledger stores report_date as a plain UTC date string.
const now = new Date();
const today = now.toISOString().slice(0, 10);
const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);

const ACCEPTED = "('submitted','waived')";
const NONCOMPLIANT = "('pending','late','missed')";

const started = performance.now();

const dayRow = date => q(
  NCO_DB,
  `SELECT '${date}' AS report_date,
          COUNT(*) AS total,
          SUM(CASE WHEN status='submitted' THEN 1 ELSE 0 END) AS submitted,
          SUM(CASE WHEN status='waived' THEN 1 ELSE 0 END) AS waived,
          SUM(CASE WHEN status IN ${NONCOMPLIANT} THEN 1 ELSE 0 END) AS noncompliant
     FROM work_reports WHERE report_date='${date}'`
)[0];

const todayTotals = dayRow(today);
const baselineTotals = dayRow(yesterday);

// Per company/team breakdown for today — this is the "모든 회사·팀" obligation view.
const subjectBreakdown = q(
  NCO_DB,
  `SELECT subject_kind, unit_level, COUNT(DISTINCT subject_id) AS subjects,
          COUNT(*) AS obligations,
          SUM(CASE WHEN status IN ${ACCEPTED} THEN 1 ELSE 0 END) AS accepted,
          SUM(CASE WHEN status IN ${NONCOMPLIANT} THEN 1 ELSE 0 END) AS noncompliant
     FROM work_reports WHERE report_date='${today}'
    GROUP BY subject_kind, unit_level ORDER BY subject_kind, unit_level`
);

// Any subject that is not fully accepted today (must be empty to pass the guard).
const outstandingSubjects = q(
  NCO_DB,
  `SELECT subject_kind, subject_id, report_slot, status, due_at
     FROM work_reports
    WHERE report_date='${today}' AND status IN ${NONCOMPLIANT}
    ORDER BY subject_id, report_slot`
);

// Target scope rows.
const targetScopeRows = q(
  NCO_DB,
  `SELECT id, report_slot, status, submitted_at, source_task_id, due_at, lateness_minutes
     FROM work_reports
    WHERE report_date='${today}' AND subject_id='team_gov-command-routing'
    ORDER BY report_slot`
);

// Nova-AX scope registry state for the audited scope.
const axScope = q(
  AX_DB,
  `SELECT company_id, team_id, team_name, active, source, last_seen_at FROM verification_scopes
    WHERE company_id='org_nco-command' AND team_id='team_gov-command-routing'`
);
const axScopeTotals = q(
  AX_DB,
  `SELECT COUNT(*) AS scopes, SUM(active) AS active_scopes FROM verification_scopes`
)[0];

const durationMs = Math.round((performance.now() - started) * 1000) / 1000;
const observedAt = new Date().toISOString();

const num = v => Number(v ?? 0);
const acceptanceRate = row => {
  const total = num(row.total);
  return total === 0 ? 0 : Math.round(((num(row.submitted) + num(row.waived)) / total) * 10_000) / 100;
};

const payload = {
  producer: "nco-work-report-ledger-probe",
  machineProduced: true,
  observedAt,
  measurementDurationMs: durationMs,
  sources: [
    { db: NCO_DB, table: "work_reports", mode: "read-only" },
    { db: AX_DB, table: "verification_scopes", mode: "read-only" },
  ],
  window: { current: today, baseline: yesterday },
  totals: { current: todayTotals, baseline: baselineTotals },
  derived: {
    noncompliant: { baseline: num(baselineTotals.noncompliant), current: num(todayTotals.noncompliant), target: 0 },
    acceptanceRatePct: { baseline: acceptanceRate(baselineTotals), current: acceptanceRate(todayTotals), target: 100 },
    sampleSize: num(todayTotals.total),
  },
  subjectBreakdown,
  outstandingSubjects,
  targetScopeRows,
  axScope,
  axScopeTotals,
};

writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`);
writeFileSync(
  TIMING,
  `${JSON.stringify({ producer: payload.producer, observedAt, durationMs, queries: 7 }, null, 2)}\n`
);
process.stdout.write(`${JSON.stringify(payload.derived)}\n`);
