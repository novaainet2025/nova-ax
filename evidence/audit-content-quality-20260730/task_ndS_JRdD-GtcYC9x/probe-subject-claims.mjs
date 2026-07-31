// T1 — re-adjudicates every assertion in the subject's stored report.
// Exits 0 only when all assertions received a definite verdict from independent
// ground truth and the response-contract prefix matches what the ledger requires.
import { adjudicate } from "./adjudicate.mjs";

const report = adjudicate();
const failures = [];

if (report.totals.unadjudicated !== 0) {
  failures.push(`${report.totals.unadjudicated} assertion(s) left without a verdict`);
}
if (report.totals.total !== 11) {
  failures.push(`expected 11 extracted assertions, found ${report.totals.total}`);
}
if (!report.responseContract.conforming) {
  failures.push(
    `response prefix "${report.responseContract.observedPrefix}" violates the contract ` +
    `(receipts backing completion = ${report.responseContract.receiptsBackingCompletion})`
  );
}

for (const item of report.assertions) {
  console.log(`${item.id} ${item.upheld ? "UPHELD" : "CONTRADICTED"} :: ${item.claim}`);
  console.log(`     observed: ${item.observed}`);
}
console.log(`totals ${JSON.stringify(report.totals)}`);
console.log(`contradicted ${report.contradictedIds.join(",") || "(none)"}`);

if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log("PASS all assertions adjudicated against independent ground truth");
