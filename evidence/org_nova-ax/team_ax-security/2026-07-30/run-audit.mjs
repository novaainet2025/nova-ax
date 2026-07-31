#!/usr/bin/env node
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = "/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_ax-security/2026-07-30";
mkdirSync(EVIDENCE_DIR, { recursive: true });

const BASE = "http://localhost:6300";
const NOVA_AX_DB = "/Users/nova-ai/project/nova-ax/nova-ax.db";
const TEAM_ID = "team_ax-security";
const require = createRequire(import.meta.url);

async function main() {
  const out = { steps: {} };

  try {
    const healthRes = await fetch(`${BASE}/api/health`);
    out.steps.health = { status: healthRes.status, body: (await healthRes.text()).slice(0, 300) };
  } catch (error) {
    out.steps.health = { error: error instanceof Error ? error.message : String(error) };
  }

  try {
    const oversightRes = await fetch(`${BASE}/api/verification/oversight?companyId=org_nova-ax&teamId=${TEAM_ID}`);
    out.steps.oversight = { status: oversightRes.status, body: await oversightRes.json() };
  } catch (error) {
    out.steps.oversight = { error: error instanceof Error ? error.message : String(error) };
  }

  try {
    const Database = require("/Users/nova-ai/project/nco/node_modules/better-sqlite3");
    const db = new Database(NOVA_AX_DB, { readonly: true, fileMustExist: true });
    out.steps.existingRuns = db.prepare(`
      SELECT id, status, passed_institutions, task_id, created_at
      FROM verification_runs WHERE team_id = ? ORDER BY created_at DESC LIMIT 3
    `).all(TEAM_ID);
    db.close();
  } catch (error) {
    out.steps.existingRuns = { error: error instanceof Error ? error.message : String(error) };
  }

  const approved = Array.isArray(out.steps.existingRuns)
    && out.steps.existingRuns.some((row) => row.status === "approved");
  out.steps.approvedRunExists = approved;

  if (!approved) {
    execSync("node collect-security-evidence.mjs", { cwd: EVIDENCE_DIR, stdio: "inherit" });
    out.steps.collect = "done";
    execSync("node submit-audit.mjs", { cwd: EVIDENCE_DIR, stdio: "inherit" });
    out.steps.submit = "done";
  } else {
    out.steps.skipped = "approved run already exists";
  }

  try {
    out.auditResult = JSON.parse(readFileSync(resolve(EVIDENCE_DIR, "audit-result.json"), "utf8"));
  } catch {
    out.auditResult = null;
  }

  writeFileSync(resolve(EVIDENCE_DIR, "run-audit-output.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
