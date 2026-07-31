// T1 — re-adjudicates every assertion in the subject's stored report.
//
// This probe guards the determinacy of the audit, not the success of the subject.
// It exits 0 when every extracted assertion received a definite verdict from
// independent ground truth and the verdict set matches what the audit recorded.
// The subject's contradictions are findings, not probe failures.
import { adjudicate } from "./adjudicate.mjs";

const EXPECTED_TOTAL = 13;
const EXPECTED_CONTRADICTED = ["C06", "C07", "C08", "C13"];

const report = await adjudicate();
const failures = [];

if (report.totals.unadjudicated !== 0) {
  failures.push(`${report.totals.unadjudicated} assertion(s) left without a verdict`);
}
if (report.totals.total !== EXPECTED_TOTAL) {
  failures.push(`expected ${EXPECTED_TOTAL} extracted assertions, found ${report.totals.total}`);
}
const observedContradicted = report.contradictedIds.join(",");
if (observedContradicted !== EXPECTED_CONTRADICTED.join(",")) {
  failures.push(`contradiction set drifted: expected [${EXPECTED_CONTRADICTED.join(",")}], observed [${observedContradicted}]`);
}

for (const item of report.assertions) {
  console.log(`${item.id} ${item.verdict.toUpperCase()}${item.supersededNow ? " (superseded-since)" : ""} :: ${item.claim}`);
  console.log(`     expected: ${item.expected}`);
  console.log(`     observed: ${item.observed}`);
  console.log(`     source:   ${item.source}`);
}
console.log(`totals ${JSON.stringify(report.totals)}`);
console.log(`contradicted ${report.contradictedIds.join(",") || "(none)"}`);
console.log(`serviceUptime ${JSON.stringify(report.serviceUptime)}`);
console.log(`subject ${report.subjectStatus} progress=${report.subjectProgress} prefix=${report.subjectReportPrefix}`);

if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log("PASS all assertions adjudicated against independent ground truth");
