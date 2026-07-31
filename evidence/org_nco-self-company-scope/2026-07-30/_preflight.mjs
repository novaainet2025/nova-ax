#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const rows = (db, sql) => {
  const out = execFileSync("sqlite3", ["-json", `file:${db}?mode=ro`, sql], { encoding: "utf8" }).trim();
  return out ? JSON.parse(out) : [];
};

const health = await fetch("http://localhost:6300/api/health").then(r => r.text());
const oversight = await fetch(
  "http://localhost:6300/api/verification/oversight?companyId=org_nco-self&teamId=company-scope"
).then(r => r.json());

const directives = rows(
  "/Users/nova-ai/project/nova-ax/db/nova-ax.db",
  "SELECT id, type, status, task_id, work_report_id FROM verification_directives WHERE company_id='org_nco-self' AND team_id='company-scope' ORDER BY created_at DESC LIMIT 5"
);
const teams = rows(
  "/Users/nova-ai/project/nco/db/nco.db",
  "SELECT id, name FROM teams WHERE organization_id='org_nco-self' AND is_active=1"
);

writeFileSync(join(HERE, "oversight-before.json"), JSON.stringify(oversight, null, 2));
writeFileSync(join(HERE, "preflight.json"), JSON.stringify({ health: health.slice(0, 300), directives, teams }, null, 2));

console.log("=== HEALTH (first 300 chars) ===");
console.log(health.slice(0, 300));
console.log("\n=== OVERSIGHT (first 150 lines) ===");
console.log(JSON.stringify(oversight, null, 2).split("\n").slice(0, 150).join("\n"));
console.log("\n=== DIRECTIVES ===");
console.log(JSON.stringify(directives, null, 2));
console.log("\n=== TEAMS ===");
console.log(JSON.stringify(teams, null, 2));
