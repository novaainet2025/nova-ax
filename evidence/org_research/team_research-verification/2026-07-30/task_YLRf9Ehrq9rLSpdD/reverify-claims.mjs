#!/usr/bin/env node
/**
 * Independent re-verification harness (performance-institution test run).
 *
 * Deliberately does NOT import anything from collect-evidence.mjs. It reopens
 * the same ground-truth sources and re-derives every adjudication from scratch,
 * then asserts the collector's recorded verdicts reproduce exactly. It also
 * re-asserts the ground-truth invariants the audit relies on.
 *
 * exit 0  -> every adjudication reproduced and every invariant holds
 * exit 1  -> at least one check did not reproduce
 */
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const SUBJECT_TASK = "task_YLRf9Ehrq9rLSpdD";
const COMPANY_ID = "org_research";
const TEAM_ID = "team_research-verification";

const ax = new Database(AX_DB, { readonly: true });
const nco = new Database(NCO_DB, { readonly: true });
const adjudication = JSON.parse(readFileSync(join(HERE, "claim-adjudication.json"), "utf8"));
const artifact = JSON.parse(readFileSync(join(HERE, "audit-artifact.json"), "utf8"));

const checks = [];
const check = (id, expected, actual, note) =>
  checks.push({
    id,
    ok: JSON.stringify(expected) === JSON.stringify(actual),
    expected,
    actual,
    note,
  });

// R1 — the audited narrative is byte-identical to what the collector hashed.
const narrative = String(
  nco.prepare(`SELECT response FROM tasks WHERE id=?`).get(SUBJECT_TASK)?.response || ""
);
check(
  "R1.narrative_digest_stable",
  adjudication.narrativeSha256,
  createHash("sha256").update(narrative).digest("hex"),
  "nco.db tasks.response digest"
);

// R2 — every recorded adjudication reproduces against a fresh query.
for (const item of adjudication.adjudications) {
  let actual;
  if (item.kind === "identifier" && item.id.startsWith("C-run-")) {
    const runId = item.claim.match(/vrun_[0-9a-fA-F-]+/)[0];
    actual = { exists: Boolean(ax.prepare(`SELECT 1 FROM verification_runs WHERE id=?`).get(runId)) };
  } else if (item.kind === "identifier") {
    const receiptId = item.claim.match(/vrcpt_[0-9a-fA-F-]+/)[0];
    actual = {
      exists: Boolean(ax.prepare(`SELECT 1 FROM verification_receipts WHERE id=?`).get(receiptId)),
    };
  } else if (item.kind === "evidence_path") {
    const path = item.claim.match(/\/Users\/\S+/)[0];
    actual = { exists: existsSync(path), byteSize: null };
  } else if (item.kind === "binding") {
    const target = item.claim.match(/task_[A-Za-z0-9_-]+/g).at(-1);
    const runs = ax
      .prepare(`SELECT COUNT(*) n FROM verification_runs WHERE task_id=? AND status='approved'`)
      .get(target).n;
    const receipts = ax
      .prepare(`SELECT COUNT(*) n FROM verification_receipts WHERE task_id=?`)
      .get(target).n;
    const consumed = ax
      .prepare(
        `SELECT COUNT(*) n FROM verification_receipt_consumptions c
         JOIN verification_receipts r ON r.id=c.receipt_id WHERE r.task_id=?`
      )
      .get(target).n;
    actual = {
      approvedRuns: runs >= 1 ? ">=1" : String(runs),
      receipts: receipts >= 1 ? ">=1" : String(receipts),
      consumptions: consumed >= 1 ? ">=1" : String(consumed),
    };
  } else if (item.id === "C-status-no-remaining-failure") {
    actual = {
      rejectedRuns: ax
        .prepare(`SELECT COUNT(*) n FROM verification_runs WHERE task_id=? AND status='rejected'`)
        .get(SUBJECT_TASK).n,
    };
  } else {
    actual = {
      openLoops: ax
        .prepare(
          `SELECT COUNT(*) n FROM verification_loops WHERE task_id=?
           AND status IN ('action_required','resubmitted')`
        )
        .get(SUBJECT_TASK).n,
    };
  }
  check(`R2.${item.id}`, item.observed, actual, item.method);
}

// R3 — ground truth: the subject task really was closed by an approved 6/6 run
// whose receipt was consumed and left a task_complete activity row.
const approved = ax
  .prepare(
    `SELECT id, actor_id, passed_institutions FROM verification_runs
     WHERE task_id=? AND status='approved' ORDER BY created_at DESC LIMIT 1`
  )
  .get(SUBJECT_TASK);
check("R3.approved_run_exists", true, Boolean(approved), "approved run for subject task");
check("R3.approved_run_six_of_six", 6, approved?.passed_institutions ?? null, "passed institutions");
const receipt = approved
  ? ax.prepare(`SELECT id FROM verification_receipts WHERE run_id=?`).get(approved.id)
  : null;
check("R3.receipt_issued", true, Boolean(receipt), "receipt issued for the approved run");
const consumption = receipt
  ? ax
      .prepare(`SELECT event_id FROM verification_receipt_consumptions WHERE receipt_id=?`)
      .get(receipt.id)
  : null;
check("R3.receipt_consumed", true, Boolean(consumption), "receipt consumption row");
const activity = ax
  .prepare(`SELECT COUNT(*) n FROM activity_log WHERE task_id=? AND action='task_complete'`)
  .get(SUBJECT_TASK).n;
check("R3.task_complete_activity", true, activity >= 1, `task_complete rows = ${activity}`);

// R4 — no open remediation loop anywhere in the audited scope.
const openScopeLoops = ax
  .prepare(
    `SELECT COUNT(*) n FROM verification_loops WHERE company_id=? AND team_id=?
     AND status IN ('action_required','resubmitted')`
  )
  .get(COMPANY_ID, TEAM_ID).n;
check("R4.no_open_loops_in_scope", 0, openScopeLoops, "org_research/team_research-verification");

// R5 — every loop ever opened on the subject task carries an approved attempt.
const loops = ax.prepare(`SELECT id, status FROM verification_loops WHERE task_id=?`).all(SUBJECT_TASK);
const loopsWithApprovedAttempt = loops.filter(
  loop =>
    ax
      .prepare(
        `SELECT COUNT(*) n FROM verification_loop_attempts WHERE loop_id=? AND decision='approved'`
      )
      .get(loop.id).n >= 1
).length;
check("R5.every_loop_closed_by_approved_attempt", loops.length, loopsWithApprovedAttempt, `loops = ${loops.length}`);

// R6 — the deliverable's headline count matches the reproduced adjudications.
check(
  "R6.finding_count_consistent",
  artifact.finding.claimsUnsubstantiated,
  adjudication.unsubstantiated.length,
  "artifact finding vs adjudication file"
);

ax.close();
nco.close();

const failed = checks.filter(c => !c.ok);
console.log(
  JSON.stringify(
    {
      harness: "reverify-claims.mjs",
      subjectTask: SUBJECT_TASK,
      companyId: COMPANY_ID,
      teamId: TEAM_ID,
      total: checks.length,
      passed: checks.length - failed.length,
      failed: failed.length,
      checks,
    },
    null,
    2
  )
);
process.exit(failed.length === 0 ? 0 : 1);
