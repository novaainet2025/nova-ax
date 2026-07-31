#!/usr/bin/env node
// Ground-truth probe D: ledger integrity scan (T1 = DB rows).
// Rule: a 64-char hex string whose characters are all identical cannot be the
// SHA-256 of observed bytes. Read-only.
import Database from "better-sqlite3";

const DEGENERATE = /^([0-9a-f])\1{63}$/i;
const HEX64 = /\b[0-9a-f]{64}\b/gi;

const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const rows = db.prepare(`
  SELECT id, actor_id, status, passed_institutions, created_at, results_json, evidence_summary_json
  FROM verification_runs
  WHERE company_id=? AND team_id=?
  ORDER BY created_at ASC
`).all("org_technology-porting", "team_tech-port-07-value-gate-report");

let runsWithDegenerate = 0;
let approvedWithDegenerate = 0;
const detail = [];

for (const row of rows) {
  const blob = `${row.results_json || ""}${row.evidence_summary_json || ""}`;
  const hashes = [...new Set(blob.match(HEX64) || [])];
  const degenerate = hashes.filter(h => DEGENERATE.test(h));
  if (degenerate.length > 0) {
    runsWithDegenerate++;
    if (row.status === "approved") approvedWithDegenerate++;
    detail.push(`${row.id}|${row.actor_id}|${row.status}|${row.passed_institutions}|${degenerate.length}`);
  }
}

console.log(`scanned_runs=${rows.length}`);
console.log(`runs_with_degenerate_digest=${runsWithDegenerate}`);
console.log(`approved_runs_with_degenerate_digest=${approvedWithDegenerate}`);
for (const line of detail) console.log(`degenerate_run=${line}`);
db.close();
