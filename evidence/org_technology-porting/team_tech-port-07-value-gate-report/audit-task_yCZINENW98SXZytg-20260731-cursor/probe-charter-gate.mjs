#!/usr/bin/env node
// Independent cross-check of the charter gate KPIs.
// Deliberately re-derives every figure straight from the NCO DB instead of reading
// charter-compliance.json, so a corrupted collector output cannot pass this probe.
// exit 0 = every asserted invariant holds; exit 1 = at least one failed.
import Database from "/Users/nova-ai/project/nova-ax/node_modules/better-sqlite3/lib/index.js";
import { writeFileSync } from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const WINDOW_SPLIT = "2026-07-29T00:00:00.000Z";
const TEAM_ID = "team_tech-port-07-value-gate-report";
const FIRST_LINE = /^PORT_DECISION:\s*(APPROVE|REJECT)\s*$/;
const LEAKS = [/^<thinking>/i, /^\{\s*"name"\s*:\s*"[a-zA-Z]/];

const db = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });
const now = new Date().toISOString();
const rows = db.prepare(`
  SELECT id, status, due_at, COALESCE(body_md,'') body_md
  FROM work_reports WHERE team_id=? AND due_at<=? ORDER BY due_at
`).all(TEAM_ID, now);
db.close();

const head = row => (row.body_md.split("\n").find(line => line.trim().length > 0) || "").trim();
const current = rows.filter(row => row.due_at >= WINDOW_SPLIT);
const baseline = rows.filter(row => row.due_at < WINDOW_SPLIT);
const received = subset => subset.filter(row => ["submitted", "late"].includes(row.status)).length;
const compliant = subset => subset.filter(row => FIRST_LINE.test(head(row))).length;
const leaking = subset => subset.filter(row => LEAKS.some(re => re.test(head(row)))).length;

const assertions = [
  ["current-window has reports to judge", current.length > 0],
  ["current-window reception is complete", received(current) === current.length],
  ["current-window charter gate is fully honoured", compliant(current) === current.length],
  ["current-window has no agent-protocol residue", leaking(current) === 0],
  ["charter gate improved over the baseline window",
    compliant(current) / current.length > compliant(baseline) / Math.max(baseline.length, 1)],
  ["all-time reception is NOT claimed complete (open failures stay visible)",
    received(rows) < rows.length],
];

const failed = assertions.filter(([, ok]) => !ok);
const output = {
  probe: "charter-gate",
  producedBy: "techport07-charter-gate-probe",
  observedAt: now,
  counts: {
    baseline: { due: baseline.length, received: received(baseline), compliant: compliant(baseline), leaks: leaking(baseline) },
    current: { due: current.length, received: received(current), compliant: compliant(current), leaks: leaking(current) },
    allTime: { due: rows.length, received: received(rows), compliant: compliant(rows), leaks: leaking(rows) },
  },
  assertions: assertions.map(([name, ok]) => ({ name, passed: ok })),
  passed: failed.length === 0,
};
writeFileSync(path.join(DIR, "probe-charter-gate.json"), `${JSON.stringify(output, null, 2)}\n`);
console.log(JSON.stringify(output, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
