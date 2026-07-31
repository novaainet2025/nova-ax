// T1 — re-adjudicates every assertion in the subject's stored report.
//
// This probe guards the determinacy of the audit, not the success of the subject.
// It exits 0 when every extracted assertion received a definite verdict from
// independent ground truth and the verdict set matches what the audit recorded.
// The subject's contradictions are findings, not probe failures.
import { adjudicate } from "./adjudicate.mjs";

const EXPECTED_TOTAL = 16;
const EXPECTED_CONTRADICTED = ["C09", "C10", "C11", "C12", "C13", "C14", "C15", "C16"];

const report = adjudicate();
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
  console.log(`${item.id} ${item.upheld ? "UPHELD" : "CONTRADICTED"} :: ${item.claim}`);
  console.log(`     expected: ${item.expected}`);
  console.log(`     observed: ${item.observed}`);
}
console.log(`totals ${JSON.stringify(report.totals)}`);
console.log(`contradicted ${report.contradictedIds.join(",") || "(none)"}`);
console.log(`responseContract ${JSON.stringify(report.responseContract)}`);
console.log(`receiptlessCompletionAttempts ${JSON.stringify(report.receiptlessCompletionAttempts)}`);

if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log("PASS all assertions adjudicated against independent ground truth");
