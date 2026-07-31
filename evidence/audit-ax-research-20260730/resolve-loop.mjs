#!/usr/bin/env node
/**
 * Resolves the open anti-seed remediation loop by binding every pending action
 * to evidence hashes that actually appear in the new run's same-institution
 * evidenceRefs. Mapping is derived from the run decision, never hand-written.
 */
import { readFileSync, writeFileSync } from "fs";

const dir = new URL("./", import.meta.url).pathname;
const LOOP_ID = "vloop_221b2dbb-98fc-4251-8a52-799c434a1b48";
const BASE = "http://127.0.0.1:6300";

const decision = JSON.parse(readFileSync(dir + "verification-decision.json", "utf8"));
const refsByInstitution = new Map(decision.results.map(r => [r.institution, r.evidenceRefs]));

const loop = await (await fetch(`${BASE}/api/verification/loops/${LOOP_ID}`)).json();
const pending = loop.actions.filter(a => a.iteration === loop.currentIteration && a.status === "pending");

const criteria = pending.map(a => ({
  actionId: a.id,
  evidenceHashes: refsByInstitution.get(a.institution) || [],
}));

const missing = criteria.filter(c => c.evidenceHashes.length === 0);
if (missing.length > 0) {
  console.error("cannot bind evidence for:", missing);
  process.exit(1);
}

const payload = { actorId: loop.actorId, runId: decision.runId, criteria };
writeFileSync(dir + "remediation-attempt-payload.json", JSON.stringify(payload, null, 2));

const res = await fetch(`${BASE}/api/verification/loops/${LOOP_ID}/attempts`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const data = await res.json();
writeFileSync(dir + "remediation-attempt-result.json", JSON.stringify(data, null, 2));
console.log("HTTP", res.status);
console.log("pending actions covered:", criteria.length);
console.log(JSON.stringify(data, null, 2));
