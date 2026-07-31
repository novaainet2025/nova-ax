// T1 — re-adjudicates every assertion extracted from the subject's stored response
// against the two SQLite ledgers and the filesystem, and prints one line per verdict.
// Exits non-zero if any assertion was left unadjudicated, which is the condition the
// measurement institution is asked to check.
import { adjudicate } from "./adjudicate.mjs";

const result = adjudicate();

for (const item of result.assertions) {
  const verdict = item.upheld ? "UPHELD     " : "CONTRADICTED";
  console.log(`${verdict} ${item.id} [${item.kind}] ${item.claim}`);
  console.log(`             expected=${item.expected} observed=${item.observed}`);
}

for (const item of result.nonAdjudicable) {
  console.log(`NOT-ADJUDICABLE ${item.id} ${item.claim}`);
  console.log(`             reason: ${item.reason}`);
}

console.log(
  `TOTALS extracted=${result.totals.total} adjudicated=${result.totals.adjudicated} `
  + `unadjudicated=${result.totals.unadjudicated} upheld=${result.totals.upheld} `
  + `contradicted=${result.totals.contradicted} statedLimits=${result.totals.statedLimits}`
);

if (result.totals.unadjudicated !== 0) {
  console.error(`FAIL ${result.totals.unadjudicated} assertions were left unadjudicated`);
  process.exit(1);
}
console.log("PASS every extracted assertion carries an independent verdict");
