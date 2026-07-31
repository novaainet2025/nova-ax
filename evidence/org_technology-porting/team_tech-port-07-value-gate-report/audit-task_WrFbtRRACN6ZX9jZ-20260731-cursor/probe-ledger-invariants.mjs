#!/usr/bin/env node
// Reproduces the blocking ledger defect for this scope so the finding is machine-checkable
// rather than asserted in prose.
//
// Claim under test: the scope cannot reach compliantScopes=1 through any legitimate
// submission, because compliance groups runs by task_id and one group has task_id=''.
// SupremeVerificationAuthority.submit() runs validId() over taskId first, so a run whose
// taskId is '' is rejected by all six institutions by construction — the '' group can
// never flip to approved. exit 0 = the deadlock reproduces exactly as described.
import Database from "/Users/nova-ai/project/nova-ax/node_modules/better-sqlite3/lib/index.js";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DIR = path.dirname(new URL(import.meta.url).pathname);
const COMPANY_ID = "org_technology-porting";
const TEAM_ID = "team_tech-port-07-value-gate-report";
const AUTHORITY_SRC = "/Users/nova-ai/project/nova-ax/src/core/verification-authority.ts";

const db = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const latest = db.prepare(`
  WITH task_latest AS (
    SELECT task_id, status, id, created_at,
      ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY created_at DESC, rowid DESC) position
    FROM verification_runs
    WHERE company_id=? AND team_id=? AND created_at > datetime('now','-30 days')
  )
  SELECT task_id, status, id runId, created_at FROM task_latest WHERE position=1
`).all(COMPANY_ID, TEAM_ID);
const openLoops = db.prepare(`
  SELECT id, status FROM verification_loops
  WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')
`).all(COMPANY_ID, TEAM_ID);
const scopeDirective = db.prepare(`
  SELECT id, subject_task_id, status, task_id, attempt_count FROM verification_directives
  WHERE company_id=? AND team_id=? AND type='audit_required'
    AND (subject_task_id IS NULL OR subject_task_id='')
`).all(COMPANY_ID, TEAM_ID);
db.close();

// The identity rule the authority actually enforces, lifted verbatim from its source so
// this probe fails loudly if the rule is ever relaxed upstream.
const src = readFileSync(AUTHORITY_SRC, "utf8");
const idRuleLine = src.split("\n").find(line => line.includes("const ID_RE"));
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$/;
const rejected = latest.filter(row => row.status === "rejected");

const assertions = [
  ["scope has verified task groups", latest.length > 0],
  ["exactly one unresolved failure group remains", rejected.length === 1],
  ["the unresolved group is the empty-taskId group", rejected.every(row => row.task_id === "")],
  ["authority still enforces the identity rule this probe models",
    Boolean(idRuleLine) && idRuleLine.includes("[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}")],
  ["an empty taskId can never satisfy the identity rule", ID_RE.test("") === false],
  ["a valid taskId still satisfies it (rule is not vacuous)", ID_RE.test("task_1Uvs1cwmZdVne4KJ")],
  ["no remediation loop is left open for this scope", openLoops.length === 0],
  ["the scope-level directive is still open with an empty subject",
    scopeDirective.some(row => ["queued", "dispatched"].includes(row.status))],
];

const failed = assertions.filter(([, ok]) => !ok);
const output = {
  probe: "ledger-invariants",
  producedBy: "techport07-ledger-invariant-probe",
  observedAt: new Date().toISOString(),
  latestRunPerTaskGroup: latest,
  unresolvedFailureGroups: rejected,
  openRemediationLoops: openLoops,
  scopeLevelDirectives: scopeDirective,
  assertions: assertions.map(([name, ok]) => ({ name, passed: ok })),
  passed: failed.length === 0,
};
writeFileSync(path.join(DIR, "probe-ledger-invariants.json"), `${JSON.stringify(output, null, 2)}\n`);
console.log(JSON.stringify(output, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
