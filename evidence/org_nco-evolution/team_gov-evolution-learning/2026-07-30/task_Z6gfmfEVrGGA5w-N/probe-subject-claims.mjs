// T1 — re-adjudicates every assertion in the subject's stored report.
// Exits 0 only when all extracted assertions received a definite verdict from
// ground truth independent of the report itself.
import { adjudicate } from "./adjudicate.mjs";

const EXPECTED_ASSERTIONS = 14;
const report = adjudicate();
const failures = [];

if (report.totals.unadjudicated !== 0) {
  failures.push(`${report.totals.unadjudicated} assertion(s) left without a verdict`);
}
if (report.totals.total !== EXPECTED_ASSERTIONS) {
  failures.push(`expected ${EXPECTED_ASSERTIONS} extracted assertions, found ${report.totals.total}`);
}
// Every assertion must be backed by one of the three independent ground-truth
// sources; a bare narrative restatement would carry no kind.
for (const item of report.assertions) {
  if (!["ledger", "attribution", "filesystem"].includes(item.kind)) {
    failures.push(`${item.id}: unknown evidence kind "${item.kind}"`);
  }
}

for (const item of report.assertions) {
  console.log(`${item.id} [${item.kind}] ${item.upheld ? "UPHELD" : "CONTRADICTED"} :: ${item.claim}`);
  console.log(`     observed: ${item.observed}${item.detail ? ` (${item.detail})` : ""}`);
}
console.log(`window ${report.executionWindow.startedAt} .. ${report.executionWindow.endedAt}`);
console.log(`totals ${JSON.stringify(report.totals)}`);
console.log(`contradicted ${report.contradictedIds.join(",") || "(none)"}`);

if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log("PASS all assertions adjudicated against independent ground truth");
