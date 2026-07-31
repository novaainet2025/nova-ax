#!/usr/bin/env node
/**
 * Falsifiability proof for the ax-docs conformance test.
 *
 * Producer identity: axdocs-negative-control-runner
 *
 * A conformance suite that cannot fail proves nothing. This control takes the
 * real inventory, injects one targeted fault per check (C1..C5) into an
 * in-memory copy, and asserts the checker flags THAT check every time — and
 * that the untouched inventory still passes.
 *
 * Exit 0 = all five checks demonstrably reject their fault (suite is
 * non-vacuous). Exit 1 = at least one check silently accepted a fault.
 */
import { extractInventory, runChecks } from "./verify-deliverables.mjs";

const clone = (value) => JSON.parse(JSON.stringify(value));
const baseline = extractInventory();

const baselineResult = runChecks(baseline);
const cases = [];

cases.push({
  name: "control-baseline-must-pass",
  expect: "pass",
  detected: baselineResult.passed,
  detail: baselineResult.findings.slice(0, 3),
});

/** C1 — hollow out a submitted report body. */
{
  const mutated = clone(baseline);
  const target = mutated.reports.find((report) => report.status === "submitted");
  target.bodyChars = 12;
  const result = runChecks(mutated);
  cases.push({
    name: "C1_substantive_body",
    expect: "reject",
    detected: result.findings.some((finding) => finding.startsWith("C1")),
    detail: result.findings.filter((finding) => finding.startsWith("C1")),
  });
}

/** C2 — duplicate one (date, slot) pair. */
{
  const mutated = clone(baseline);
  mutated.reports.push(clone(mutated.reports[mutated.reports.length - 1]));
  const result = runChecks(mutated);
  cases.push({
    name: "C2_slot_uniqueness",
    expect: "reject",
    detected: result.findings.some((finding) => finding.startsWith("C2")),
    detail: result.findings.filter((finding) => finding.startsWith("C2")),
  });
}

/** C3 — reparent a report under the wrong organization path. */
{
  const mutated = clone(baseline);
  mutated.reports[0].orgPath = "nova-ax/ax-security";
  mutated.reports[0].orgDepth = 4;
  const result = runChecks(mutated);
  cases.push({
    name: "C3_org_placement",
    expect: "reject",
    detected: result.findings.some((finding) => finding.startsWith("C3")),
    detail: result.findings.filter((finding) => finding.startsWith("C3")),
  });
}

/** C4 — break source-task linkage inside the linkage era. */
{
  const mutated = clone(baseline);
  const target = mutated.reports.find(
    (report) => report.status === "submitted" && report.reportDate >= "2026-07-10"
  );
  target.sourceTaskResolvable = false;
  target.sourceTaskId = "task_does_not_exist";
  const result = runChecks(mutated);
  cases.push({
    name: "C4_source_task_linkage",
    expect: "reject",
    detected: result.findings.some((finding) => finding.startsWith("C4")),
    detail: result.findings.filter((finding) => finding.startsWith("C4")),
  });
}

/** C5 — point a mirror at the wrong date, and empty another. */
{
  const mutated = clone(baseline);
  mutated.diskFiles[0].referencedBy = "1999-01-01/am";
  mutated.diskFiles[1].byteSize = 0;
  const result = runChecks(mutated);
  cases.push({
    name: "C5_disk_mirror_integrity",
    expect: "reject",
    detected: result.findings.some((finding) => finding.startsWith("C5")),
    detail: result.findings.filter((finding) => finding.startsWith("C5")),
  });
}

const failures = cases.filter((entry) => entry.detected !== true);
console.log(JSON.stringify({
  runner: "axdocs-negative-control-runner",
  inventorySize: {
    reports: baseline.reports.length,
    diskFiles: baseline.diskFiles.length,
  },
  cases,
  nonVacuous: failures.length === 0,
  failedCases: failures.map((entry) => entry.name),
}, null, 2));
process.exit(failures.length === 0 ? 0 : 1);
