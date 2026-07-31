// Test run 1 — re-adjudicates every subject assertion from ground truth and fails
// if any assertion is left unadjudicated. Deterministic output (no timestamps) so
// the output hash is stable for the evidence bundle.
import { adjudicate, collectGroundTruth } from "./adjudicate.mjs";

const { claims, findings } = adjudicate(collectGroundTruth());

const lines = [];
for (const c of claims) {
  lines.push(`${c.id} ${c.verdict} :: ${c.claim}`);
  lines.push(`     observed: ${c.observed}`);
  lines.push(`     source:   ${c.source}`);
}
for (const f of findings) lines.push(`${f.id} [${f.severity}] from ${f.fromClaim} :: ${f.title}`);

const unadjudicated = claims.filter(c => !c.verdict || c.verdict === "unadjudicated");
const tally = claims.reduce((acc, c) => ({ ...acc, [c.verdict]: (acc[c.verdict] ?? 0) + 1 }), {});

lines.push(`claims_total=${claims.length}`);
lines.push(`claims_unadjudicated=${unadjudicated.length}`);
lines.push(`tally=${JSON.stringify(tally)}`);
lines.push(`findings_total=${findings.length}`);

console.log(lines.join("\n"));

if (unadjudicated.length > 0) {
  console.error(`FAIL: ${unadjudicated.length} claim(s) left unadjudicated`);
  process.exit(1);
}
