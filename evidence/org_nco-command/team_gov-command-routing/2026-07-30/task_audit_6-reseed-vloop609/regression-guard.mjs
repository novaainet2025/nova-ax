#!/usr/bin/env node
/**
 * Work-report obligation regression guard for task_audit_6.
 *
 * Producer identity: work-report-regression-guard (NOT the submitting actor).
 * Asserts, against the machine measurement, that:
 *   1. no company/department/team obligation is pending, late, or missed today;
 *   2. today's noncompliance did not regress against the previous UTC day;
 *   3. the audited scope's am and pm slots are both in an accepted state;
 *   4. the Nova-AX scope registry still lists the audited scope as active.
 * Exit code 0 means the guard passed. Any assertion failure exits 1.
 */
import { readFileSync, writeFileSync } from "node:fs";

const dir = new URL("./", import.meta.url).pathname;
const m = JSON.parse(readFileSync(`${dir}measurement.json`, "utf8"));

const checks = [];
const assert = (name, ok, detail) => {
  checks.push({ name, passed: Boolean(ok), detail });
  return Boolean(ok);
};

assert(
  "no_noncompliant_obligations_today",
  m.derived.noncompliant.current === 0 && m.outstandingSubjects.length === 0,
  { current: m.derived.noncompliant.current, outstanding: m.outstandingSubjects.length }
);
assert(
  "noncompliance_did_not_regress",
  m.derived.noncompliant.current <= m.derived.noncompliant.baseline,
  { baseline: m.derived.noncompliant.baseline, current: m.derived.noncompliant.current }
);
assert(
  "acceptance_rate_did_not_regress",
  m.derived.acceptanceRatePct.current >= m.derived.acceptanceRatePct.baseline,
  { baseline: m.derived.acceptanceRatePct.baseline, current: m.derived.acceptanceRatePct.current }
);
assert(
  "every_subject_level_fully_accepted",
  m.subjectBreakdown.length > 0
    && m.subjectBreakdown.every(row => row.noncompliant === 0 && row.accepted === row.obligations),
  m.subjectBreakdown
);
const slots = m.targetScopeRows.map(row => row.report_slot).sort();
assert(
  "audited_scope_am_pm_accepted",
  slots.join(",") === "am,pm"
    && m.targetScopeRows.every(row => ["submitted", "waived"].includes(row.status)),
  m.targetScopeRows.map(row => ({ slot: row.report_slot, status: row.status }))
);
assert(
  "ax_scope_registry_active",
  m.axScope.length === 1 && m.axScope[0].active === 1,
  m.axScope
);

const passed = checks.every(check => check.passed);
const report = {
  producer: "work-report-regression-guard",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  measurementObservedAt: m.observedAt,
  regressionGuardPassed: passed,
  baselineWindow: m.window.baseline,
  currentWindow: m.window.current,
  checks,
};
writeFileSync(`${dir}regression-guard.json`, `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ regressionGuardPassed: passed, checks: checks.map(c => `${c.name}=${c.passed}`) })}\n`);
process.exit(passed ? 0 : 1);
