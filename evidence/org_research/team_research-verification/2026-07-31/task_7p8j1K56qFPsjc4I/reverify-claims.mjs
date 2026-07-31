#!/usr/bin/env node
/**
 * Independent re-verification harness for task_7p8j1K56qFPsjc4I.
 * Does NOT import collect-evidence.mjs — reopens SQLite and re-derives.
 */
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AX_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const SUBJECT_TASK = "task_7p8j1K56qFPsjc4I";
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

const narrative = String(
  nco.prepare(`SELECT response FROM tasks WHERE id=?`).get(SUBJECT_TASK)?.response || ""
);
check(
  "R1.narrative_digest_stable",
  adjudication.narrativeSha256,
  createHash("sha256").update(narrative).digest("hex"),
  "nco.db tasks.response digest"
);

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
  } else if (item.kind === "ownership" && item.id.startsWith("C-run-owner-")) {
    const runId = item.claim.match(/vrun_[0-9a-fA-F-]+/)[0];
    const row = ax.prepare(`SELECT task_id FROM verification_runs WHERE id=?`).get(runId);
    actual = { taskId: row?.task_id };
  } else if (item.kind === "ownership" && item.id.startsWith("C-run-not-subject-")) {
    const runId = item.claim.match(/vrun_[0-9a-fA-F-]+/)[0];
    const row = ax.prepare(`SELECT task_id FROM verification_runs WHERE id=?`).get(runId);
    actual = { ownedBySubject: row?.task_id === SUBJECT_TASK };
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
  } else if (item.id === "C-status-no-open-loop") {
    actual = {
      openLoops: ax
        .prepare(
          `SELECT COUNT(*) n FROM verification_loops WHERE task_id=?
           AND status IN ('action_required','resubmitted')`
        )
        .get(SUBJECT_TASK).n,
    };
  } else if (item.id === "C-self-nco-status-completed") {
    actual = {
      status: nco.prepare(`SELECT status FROM tasks WHERE id=?`).get(SUBJECT_TASK)?.status,
    };
  } else if (item.id === "C-self-approved-run") {
    const n = ax
      .prepare(`SELECT COUNT(*) n FROM verification_runs WHERE task_id=? AND status='approved'`)
      .get(SUBJECT_TASK).n;
    actual = { approvedRuns: n >= 1 ? ">=1" : String(n) };
  } else if (item.id === "C-self-receipt-consumed") {
    const receipts = ax
      .prepare(`SELECT COUNT(*) n FROM verification_receipts WHERE task_id=?`)
      .get(SUBJECT_TASK).n;
    const consumptions = ax
      .prepare(
        `SELECT COUNT(*) n FROM verification_receipt_consumptions c
         JOIN verification_receipts r ON r.id=c.receipt_id WHERE r.task_id=?`
      )
      .get(SUBJECT_TASK).n;
    actual = {
      receipts: receipts >= 1 ? ">=1" : String(receipts),
      consumptions: consumptions >= 1 ? ">=1" : String(consumptions),
    };
  } else {
    actual = { unhandled: item.id };
  }
  check(`R2.${item.id}`, item.observed, actual, item.method);
}

const subjectStatus = nco.prepare(`SELECT status FROM tasks WHERE id=?`).get(SUBJECT_TASK)?.status;
check("R3.subject_still_reviewing", "reviewing", subjectStatus, "nco.db tasks.status");
const approvedCount = ax
  .prepare(`SELECT COUNT(*) n FROM verification_runs WHERE task_id=? AND status='approved'`)
  .get(SUBJECT_TASK).n;
check("R3.subject_zero_approved_runs", 0, approvedCount, "subject has no own approved run yet");
const receiptCount = ax
  .prepare(`SELECT COUNT(*) n FROM verification_receipts WHERE task_id=?`)
  .get(SUBJECT_TASK).n;
check("R3.subject_zero_receipts", 0, receiptCount, "subject has no own receipt yet");

const openScopeLoops = ax
  .prepare(
    `SELECT COUNT(*) n FROM verification_loops WHERE company_id=? AND team_id=?
     AND status IN ('action_required','resubmitted')`
  )
  .get(COMPANY_ID, TEAM_ID).n;
check("R4.no_open_loops_in_scope", 0, openScopeLoops, "org_research/team_research-verification");

check(
  "R5.finding_count_consistent",
  artifact.finding.claimsUnsubstantiated,
  adjudication.unsubstantiated.length,
  "artifact finding vs adjudication file"
);

const citedRun = adjudication.extraction.runIds[0];
if (citedRun) {
  const owner = ax.prepare(`SELECT task_id FROM verification_runs WHERE id=?`).get(citedRun)?.task_id;
  check(
    "R6.cited_run_not_owned_by_subject",
    true,
    owner !== SUBJECT_TASK,
    `cited run owner=${owner}`
  );
}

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
