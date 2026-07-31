#!/usr/bin/env node
/**
 * Independent contract verifier — org_ui-inspection / team_ui-ux-design
 *
 * Does NOT trust collect.mjs. It re-reads the bundle from disk, re-runs its own
 * queries against the same ground-truth databases, and asserts that every fact
 * printed in the bundle matches a freshly derived value. Exits non-zero on the
 * first contract that fails, so the exit code is meaningful evidence.
 *
 * Usage: node verify-contracts.mjs <subjectTaskId> <bundleFile>
 */
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const COMPANY = "org_ui-inspection";
const TEAM = "team_ui-ux-design";

const subjectTaskId = process.argv[2];
const bundleFile = process.argv[3];
if (!subjectTaskId || !bundleFile) {
  console.error("usage: verify-contracts.mjs <subjectTaskId> <bundleFile>");
  process.exit(2);
}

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
const scalar = (db, sql) => (q(db, sql)[0] ?? [""])[0];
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


const raw = readFileSync(bundleFile, "utf8");
const factMatch = raw.match(/```json\n([\s\S]*?)\n```/);
if (!factMatch) {
  console.error("CONTRACT FAIL: bundle has no machine-readable fact block");
  process.exit(1);
}
const claimed = JSON.parse(factMatch[1]);

const checks = [];
let failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  checks.push({ name, ok, expected, actual });
  console.log(
    `${ok ? "PASS" : "FAIL"} ${name} :: derived=${JSON.stringify(actual)} claimed=${JSON.stringify(expected)}`
  );
}

// ---- C1..C6 : subject task identity, re-derived from NCO -------------------
const subject = q(
  NCO_DB,
  `SELECT id, assigned_to, status, team_id FROM tasks WHERE id='${subjectTaskId}'`
)[0];
check("C1 subject task exists in NCO", Boolean(subject), true);
check("C2 subject taskId matches bundle", subject?.[0], claimed.subjectTaskId);
check("C3 subject assignee matches bundle", subject?.[1], claimed.subjectAssignee);
check("C4 subject status matches bundle", subject?.[2], claimed.subjectStatus);
check("C5 subject team matches bundle", subject?.[3], claimed.subjectTeam);
check("C6 subject team is the audited scope", subject?.[3], TEAM);

// ---- C7..C9 : team registry ------------------------------------------------
const team = q(
  NCO_DB,
  `SELECT id, name, organization_id FROM teams WHERE id='${TEAM}'`
)[0];
check("C7 team row exists", Boolean(team), true);
check("C8 team name matches bundle", team?.[1], claimed.teamName);
check("C9 team organization matches audited company", team?.[2], COMPANY);

// ---- C10..C11 : task census ------------------------------------------------
const census = Object.fromEntries(
  q(
    NCO_DB,
    `SELECT status, count(*) FROM tasks WHERE team_id='${TEAM}' GROUP BY status`
  ).map(([s, n]) => [s, Number(n)])
);
check("C10 task census matches bundle", census, claimed.taskCensus);
check(
  "C11 census total equals reported total",
  Object.values(census).reduce((a, b) => a + b, 0),
  claimed.taskTotal
);

// ---- C12..C15 : Nova-AX ledger --------------------------------------------
check(
  "C12 scope run count matches bundle",
  Number(
    scalar(
      AX_DB,
      `SELECT count(*) FROM verification_runs WHERE company_id='${COMPANY}' AND team_id='${TEAM}'`
    )
  ),
  claimed.priorRunCount
);
check(
  "C13 approved 6/6 runs for subject matches bundle",
  Number(
    scalar(
      AX_DB,
      `SELECT count(*) FROM verification_runs
        WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
          AND task_id='${subjectTaskId}' AND status='approved' AND passed_institutions=6`
    )
  ),
  claimed.approvedRunsForSubject
);
check(
  "C14 open remediation loops matches bundle",
  Number(
    scalar(
      AX_DB,
      `SELECT count(*) FROM verification_loops
        WHERE company_id='${COMPANY}' AND team_id='${TEAM}'
          AND status IN ('action_required','resubmitted')`
    )
  ),
  claimed.openRemediationLoops
);
check(
  "C15 scope is active in the synchronized registry",
  Number(
    scalar(
      AX_DB,
      `SELECT count(*) FROM verification_scopes
        WHERE company_id='${COMPANY}' AND team_id='${TEAM}' AND active=1`
    )
  ) === 1,
  claimed.scopeActiveInRegistry
);

// ---- C16 : directives ------------------------------------------------------
check(
  "C16 subject directive count matches bundle",
  Number(
    scalar(
      AX_DB,
      `SELECT count(*) FROM verification_directives
        WHERE company_id='${COMPANY}' AND team_id='${TEAM}' AND subject_task_id='${subjectTaskId}'`
    )
  ),
  claimed.subjectDirectiveCount
);

// ---- C17..C19 : bundle integrity ------------------------------------------
const factsJson = canonicalJson(claimed);
const printedDigest = raw.match(/Fact-block SHA-256: ([a-f0-9]{64})/)?.[1];
check("C17 fact-block digest is self-consistent", sha256(factsJson), printedDigest);
check("C18 bundle is non-empty", statSync(bundleFile).size > 0, true);
check(
  "C19 bundle carries no draft or placeholder marker",
  /\b(draft|placeholder|lorem ipsum|coming soon)\b/i.test(raw.slice(0, 400)),
  false
);

// ---- C20 : honesty guard ---------------------------------------------------
// The bundle must not assert an approval that the ledger does not contain.
check(
  "C20 bundle claims no unbacked approval for the subject task",
  claimed.approvedRunsForSubject >
    Number(
      scalar(
        AX_DB,
        `SELECT count(*) FROM verification_runs
          WHERE task_id='${subjectTaskId}' AND status='approved' AND passed_institutions=6`
      )
    ),
  false
);

const total = checks.length;
const passed = total - failed;
console.log(
  `\nCONTRACTS ${passed}/${total} passed; artifactSha256=${sha256(raw)}`
);
process.exit(failed === 0 ? 0 : 1);
