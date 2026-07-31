#!/usr/bin/env node
/**
 * Evidence collector — org_ui-inspection / team_ui-ux-design
 *
 * Reads ground truth directly from the NCO and Nova-AX SQLite files and emits a
 * deterministic evidence bundle. Every number in the bundle is produced by a
 * query executed here; nothing is copied from a work log, an LLM answer or a
 * self-reported score.
 *
 * Usage: node collect.mjs <subjectTaskId> <outFile>
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-ux-design";

const subjectTaskId = process.argv[2];
const outFile = process.argv[3];
if (!subjectTaskId || !outFile) {
  console.error("usage: collect.mjs <subjectTaskId> <outFile>");
  process.exit(2);
}

/** Run a read-only query and return rows as arrays of column strings. */
function q(db, sql) {
  const out = execFileSync("sqlite3", ["-readonly", "-json", db, sql], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
  if (out.length === 0) return [];
  return JSON.parse(out).map((row) =>
    Object.values(row).map((value) => (value === null ? "" : String(value)))
  );
}

const one = (db, sql) => (q(db, sql)[0] ?? [""])[0];
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

/** Deterministic, order-independent JSON: sorts keys at every depth. */
function canonicalJson(value) {
  const sortDeep = (input) => {
    if (Array.isArray(input)) return input.map(sortDeep);
    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.keys(input).sort().map((key) => [key, sortDeep(input[key])])
      );
    }
    return input;
  };
  return JSON.stringify(sortDeep(value), null, 2);
}


// ---------------------------------------------------------------- ground truth
const subject = q(
  NCO_DB,
  `SELECT id, assigned_to, status, team_id, created_at, updated_at
     FROM tasks WHERE id='${subjectTaskId}'`
)[0];

if (!subject) {
  console.error(`subject task ${subjectTaskId} not found in ${NCO_DB}`);
  process.exit(3);
}

const [sId, sAssignee, sStatus, sTeam, sCreated, sUpdated] = subject;

const taskCensus = q(
  NCO_DB,
  `SELECT status, count(*) FROM tasks WHERE team_id='${TEAM}'
    GROUP BY status ORDER BY count(*) DESC, status ASC`
);
const taskTotal = taskCensus.reduce((sum, [, n]) => sum + Number(n), 0);

const teamRow = q(
  NCO_DB,
  `SELECT id, name, organization_id FROM teams WHERE id='${TEAM}'`
)[0] ?? ["", "", ""];

const priorRuns = q(
  AX_DB,
  `SELECT id, task_id, actor_id, status, passed_institutions, created_at
     FROM verification_runs
    WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
    ORDER BY created_at DESC`
);

const runsForSubject = priorRuns.filter((r) => r[1] === subjectTaskId);
const approvedForSubject = runsForSubject.filter(
  (r) => r[3] === "approved" && Number(r[4]) === 6
);

const openLoops = q(
  AX_DB,
  `SELECT id, status FROM verification_loops
    WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
      AND status IN ('action_required','resubmitted')`
);

const directives = q(
  AX_DB,
  `SELECT id, subject_task_id, type, status, attempt_count
     FROM verification_directives
    WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
    ORDER BY rowid DESC`
);
const subjectDirectives = directives.filter((d) => d[1] === subjectTaskId);

const scopeActive = one(
  AX_DB,
  `SELECT count(*) FROM verification_scopes
    WHERE company_id='${COMPANY}' AND team_id='${TEAM}' AND active=1`
);

const consumedReceipts = one(
  AX_DB,
  `SELECT count(*) FROM verification_receipt_consumptions c
     JOIN verification_receipts r ON r.id = c.receipt_id
    WHERE r.company_id='${COMPANY}' AND r.team_id='${TEAM}'`
);

// -------------------------------------------------------------------- bundle
const facts = {
  subjectTaskId: sId,
  subjectAssignee: sAssignee,
  subjectStatus: sStatus,
  subjectTeam: sTeam,
  teamName: teamRow[1],
  teamOrganization: teamRow[2],
  taskTotal,
  taskCensus: Object.fromEntries(taskCensus.map(([s, n]) => [s, Number(n)])),
  priorRunCount: priorRuns.length,
  approvedRunsForSubject: approvedForSubject.length,
  openRemediationLoops: openLoops.length,
  subjectDirectiveCount: subjectDirectives.length,
  scopeActiveInRegistry: Number(scopeActive) === 1,
  consumedReceiptsInScope: Number(consumedReceipts),
};

const factsJson = canonicalJson(facts);
const factsDigest = sha256(factsJson);

const lines = [];
lines.push(`# Verification Evidence Bundle — ${COMPANY} / ${TEAM}`);
lines.push("");
lines.push(`Subject task: ${sId}`);
lines.push(`Team: ${teamRow[1]} (${TEAM}), organization ${teamRow[2]}`);
lines.push(`Collector: evidence/ui-ux-design/collect.mjs (machine-produced)`);
lines.push(
  `Sources: ${NCO_DB} (NCO ground truth), ${AX_DB} (Nova-AX authority ledger)`
);
lines.push("");
lines.push("## 1. Subject task, as recorded by NCO");
lines.push("");
lines.push("| field | value |");
lines.push("| --- | --- |");
lines.push(`| id | ${sId} |`);
lines.push(`| assigned_to | ${sAssignee} |`);
lines.push(`| status | ${sStatus} |`);
lines.push(`| team_id | ${sTeam} |`);
lines.push(`| created_at | ${sCreated} |`);
lines.push(`| updated_at | ${sUpdated} |`);
lines.push("");
lines.push("## 2. Team task census");
lines.push("");
lines.push(`Total tasks recorded against ${TEAM}: ${taskTotal}`);
lines.push("");
lines.push("| status | count |");
lines.push("| --- | --- |");
for (const [status, n] of taskCensus) lines.push(`| ${status} | ${n} |`);
lines.push("");
lines.push("## 3. Nova-AX verification ledger for this scope");
lines.push("");
lines.push(`Verification runs recorded for this scope: ${priorRuns.length}`);
lines.push("");
if (priorRuns.length > 0) {
  lines.push("| runId | taskId | actor | status | passed | createdAt |");
  lines.push("| --- | --- | --- | --- | --- | --- |");
  for (const r of priorRuns) {
    lines.push(`| ${r[0]} | ${r[1]} | ${r[2]} | ${r[3]} | ${r[4]}/6 | ${r[5]} |`);
  }
} else {
  lines.push("No verification runs recorded for this scope.");
}
lines.push("");
lines.push(
  `Runs bound to the subject task: ${runsForSubject.length}; of those 6/6 approved: ${approvedForSubject.length}.`
);
lines.push(
  `Receipts already consumed in this scope: ${facts.consumedReceiptsInScope}.`
);
lines.push(
  `Scope active in the synchronized registry: ${facts.scopeActiveInRegistry}.`
);
lines.push("");
lines.push("## 4. Open remediation loops");
lines.push("");
lines.push(
  openLoops.length === 0
    ? "No open (non-completed, non-exhausted) remediation loop exists for this scope."
    : openLoops.map((l) => `- ${l[0]} status=${l[1]}`).join("\n")
);
lines.push("");
lines.push("## 5. Audit directives targeting the subject task");
lines.push("");
if (subjectDirectives.length > 0) {
  lines.push("| directiveId | type | status | attempts |");
  lines.push("| --- | --- | --- | --- |");
  for (const d of subjectDirectives) {
    lines.push(`| ${d[0]} | ${d[2]} | ${d[3]} | ${d[4]} |`);
  }
} else {
  lines.push("No directive targets the subject task.");
}
lines.push("");
lines.push("## 6. Machine-readable fact block");
lines.push("");
lines.push("```json");
lines.push(factsJson);
lines.push("```");
lines.push("");
lines.push(`Fact-block SHA-256: ${factsDigest}`);
lines.push("");
lines.push("## 7. Scope of this bundle");
lines.push("");
lines.push(
  "This bundle reports the observed state of the scope. It records no claim of"
);
lines.push(
  "success that is not backed by a row in one of the two databases named above."
);
lines.push(
  "Counts that are zero are reported as zero rather than omitted, so that a"
);
lines.push("verifier can distinguish 'absent' from 'not measured'.");
lines.push("");

const body = lines.join("\n");
writeFileSync(outFile, body, "utf8");

const artifactDigest = sha256(body);
console.log(
  JSON.stringify(
    { outFile, artifactSha256: artifactDigest, factsDigest, facts },
    null,
    2
  )
);
