#!/usr/bin/env node
// Binds the approved 6/6 run to the open remediation loop by submitting one
// criterion per pending action, each carrying an evidence hash taken from the
// new run's own same-institution evidenceRefs.
import { writeFileSync } from "node:fs";

const dir = new URL("./", import.meta.url).pathname;
const LOOP = process.argv[2];
const RUN = process.argv[3];
const ACTOR = "nova-ax-audit";
const base = "http://localhost:6300/api/verification";

const run = await (await fetch(`${base}/runs/${RUN}`)).json();
const loop = await (await fetch(`${base}/loops/${LOOP}`)).json();

const refs = Object.fromEntries(run.results.map((r) => [r.institution, r.evidenceRefs]));
const pending = loop.actions.filter(
  (a) => a.status === "pending" && a.iteration === loop.currentIteration
);

const criteria = pending.map((a) => {
  const available = refs[a.institution] || [];
  if (available.length === 0) throw new Error(`no evidenceRefs for ${a.institution}`);
  return { actionId: a.id, evidenceHashes: [available[0]] };
});

console.log(`loop=${LOOP} iteration=${loop.currentIteration} pendingActions=${pending.length}`);
for (const [inst, list] of Object.entries(refs)) console.log(`  refs ${inst}: ${list.length}`);

const response = await fetch(`${base}/loops/${LOOP}/attempts`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ actorId: ACTOR, runId: RUN, criteria }),
});
const result = await response.json();
writeFileSync(`${dir}loop-attempt-result.json`, JSON.stringify(result, null, 2) + "\n");
console.log(`HTTP ${response.status}`);
console.log(
  `loopStatus=${result.status} iteration=${result.currentIteration} attempts=${result.attempts?.length}`
);
const unresolved = (result.actions || []).filter((a) => a.status === "pending");
console.log(`resolvedActions=${(result.actions || []).filter((a) => a.status === "resolved").length} stillPending=${unresolved.length}`);
process.exit(result.status === "completed" ? 0 : 1);
