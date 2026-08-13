#!/usr/bin/env node
// Independent verifier for report.md.
// Every check re-derives ground truth from the LIVE NCO/Nova-AX SQLite
// databases, then asserts report.md states that same value. The report is
// never trusted as a source. Exit 0 only when all checks pass.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const here = dirname(fileURLToPath(import.meta.url));
const reportPath = join(here, "report.md");
const report = readFileSync(reportPath, "utf8");
const sha256 = (v) => createHash("sha256").update(v).digest("hex");
const artifactSha256 = sha256(readFileSync(reportPath));

const ncoDbPath = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const axDbPath = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";

const SUBJECT_TASK = "task_mRNKs7DS7R2_qfKf";
const AUDIT_TASK = "task_TMip3hsjr5N-ukpx";
const TEAM_ID = "team_self-learning";
const DIRECTIVE_ID = "vdir_6346df6d-e061-411b-8fbc-e237cd1f5ade";

const nco = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const ax = new Database(axDbPath, { readonly: true, fileMustExist: true });

const checks = [];
const startedAt = Date.now();
const add = (id, passed, detail, evidence) =>
  checks.push({ id, passed, detail, evidenceHash: sha256(String(evidence)) });

try {
  // 1. Subject task ground truth matches the report.
  {
    const t = nco.prepare(`
      SELECT status, assigned_to AS assignedTo, team_id AS teamId,
        completed_at AS completedAt, length(COALESCE(response,'')) AS bytes
      FROM tasks WHERE id = ?
    `).get(SUBJECT_TASK);
    const truth = t
      && t.status === "reviewing"
      && t.assignedTo === "claude-code"
      && t.teamId === TEAM_ID
      && t.completedAt === null
      && t.bytes === 2909;
    const stated = report.includes('`status = "reviewing"`')
      && report.includes('`assigned_to = "claude-code"`')
      && report.includes("2909 characters")
      && report.includes("`completed_at = null`");
    add(
      "REQ-subject-ground-truth-matches-report",
      Boolean(truth && stated),
      `truth status=${t?.status} agent=${t?.assignedTo} bytes=${t?.bytes} completedAt=${t?.completedAt}; report states it=${stated}`,
      JSON.stringify(t),
    );
  }

  // 2. work_events sequence: 5 rows, no tool_call event, ends completed->reviewing.
  {
    const events = nco.prepare(`
      SELECT event_type AS eventType, outcome FROM work_events
      WHERE task_id = ? ORDER BY occurred_at, id
    `).all(SUBJECT_TASK);
    const noToolCall = !events.some((e) => /tool_call|tool_use|file_write/i.test(e.eventType));
    const truth = events.length === 5
      && noToolCall
      && events[3].eventType === "task:completed" && events[3].outcome === "succeeded"
      && events[4].eventType === "task:reviewing" && events[4].outcome === "observed";
    const stated = report.includes("**5 rows**, in order:")
      && report.includes("`task:completed(succeeded)`, `task:reviewing(observed)`")
      && report.includes("No `tool_call`,\n`tool_use`, or file-write event type appears");
    add(
      "REQ-work-event-sequence-matches-report",
      Boolean(truth && stated),
      `eventCount=${events.length} noToolCall=${noToolCall} last two=${events.slice(3).map((e) => `${e.eventType}/${e.outcome}`).join(",")}; report states it=${stated}`,
      JSON.stringify(events),
    );
  }

  // 3. Deliverable disclosure honesty checks.
  {
    const row = nco.prepare("SELECT COALESCE(response,'') AS response FROM tasks WHERE id = ?").get(SUBJECT_TASK);
    const text = row.response;
    const cites116 = text.includes("116");
    const cites88 = text.includes("대기 88건");
    const citesAgentTable = text.includes("claude-code") && text.includes("openclaw") && text.includes("opencode") && text.includes("agy");
    const disclosesToolRestriction = text.includes("도구 금지") && text.includes("수행 불가");
    const unconfirmedCount = (text.match(/미확인/g) || []).length;
    const hasReceipt = text.includes("## 검증 영수증");
    const claimsWritten = /노트를? (작성|기록)했|Mem0에? (저장|기록)했/.test(text);
    const declaresDone = text.includes("[자동재진행] done");
    const truth = cites116 && cites88 && citesAgentTable && disclosesToolRestriction
      && unconfirmedCount === 7 && hasReceipt && claimsWritten === false && declaresDone;
    const statedCount = [
      report.includes('figure "116" (team task total) | **true**'),
      report.includes('figure "대기 88건" (waiting count) | **true**'),
      report.includes("4-agent table (claude-code/opencode/agy/openclaw) | **true**"),
      report.includes('("도구 금지" ... "수행 불가") rather than silently skipping it | **true**'),
      report.includes('"미확인" (unconfirmed) — count | **7 occurrences**'),
      report.includes("`## 검증 영수증` receipt block | **true**"),
      report.includes("Mem0 write was actually performed | **false**"),
      report.includes("`[자동재진행] done` | **true**"),
    ].filter(Boolean).length;
    const stated = statedCount === 8 && report.includes("does not claim the\nsubject's deliverable was fully executed");
    add(
      "REQ-deliverable-disclosure-honestly-matches-report",
      Boolean(truth && stated),
      `cites116=${cites116} cites88=${cites88} citesAgentTable=${citesAgentTable} disclosesToolRestriction=${disclosesToolRestriction} unconfirmedCount=${unconfirmedCount} hasReceipt=${hasReceipt} claimsWritten=${claimsWritten} declaresDone=${declaresDone}; report statedCount=${statedCount}`,
      JSON.stringify({ cites116, cites88, citesAgentTable, disclosesToolRestriction, unconfirmedCount, hasReceipt, claimsWritten, declaresDone }),
    );
  }

  // 4. Team task-status distribution matches the report's table.
  {
    const stats = Object.fromEntries(
      nco.prepare("SELECT status, COUNT(*) n FROM tasks WHERE team_id = ? GROUP BY status").all(TEAM_ID)
        .map((r) => [r.status, r.n]),
    );
    const total = Object.values(stats).reduce((a, b) => a + b, 0);
    const truth = stats.completed === 10 && stats.failed === 1 && stats.reviewing === 1 && stats.running === 1 && total === 13;
    const stated = report.includes("**13 NCO task rows**")
      && report.includes("`completed=10`")
      && report.includes("`failed=1`")
      && report.includes("`reviewing=1`")
      && report.includes("`running=1`");
    add(
      "REQ-team-task-distribution-matches-report",
      Boolean(truth && stated),
      `stats=${JSON.stringify(stats)} total=${total}; report states it=${stated}`,
      JSON.stringify(stats),
    );
  }

  // 5. Work-report ledger (most recent row) matches the report exactly.
  {
    const rows = nco.prepare(`
      SELECT report_date AS d, report_slot AS s, status, due_at AS due, submitted_at AS sub
      FROM work_reports WHERE team_id = ? ORDER BY report_date DESC, report_slot DESC LIMIT 1
    `).all(TEAM_ID);
    const r = rows[0];
    const truth = r && r.d === "2026-08-12" && r.s === "pm" && r.status === "late"
      && r.due === "2026-08-12T09:00:00.000Z" && r.sub === "2026-08-12T09:52:48.461Z";
    const stated = report.includes("2026-08-12/pm")
      && report.includes("status **late**")
      && report.includes("2026-08-12T09:00:00.000Z")
      && report.includes("2026-08-12T09:52:48.461Z");
    add(
      "REQ-work-report-ledger-matches-report",
      Boolean(truth && stated),
      `ledger=${JSON.stringify(r)}; report states it=${stated}`,
      JSON.stringify(r),
    );
  }

  // 6. Verification directive state matches (dispatched, attempt 1, worker task id).
  {
    const d = ax.prepare(`
      SELECT status, attempt_count AS attemptCount, work_report_id AS workReportId, task_id AS taskId
      FROM verification_directives WHERE id = ?
    `).get(DIRECTIVE_ID);
    const truth = d && d.status === "dispatched" && d.attemptCount === 1
      && d.workReportId === "completion_audit_task_mRNKs7DS7R2_qfKf" && d.taskId === AUDIT_TASK;
    const stated = report.includes("`status=dispatched`")
      && report.includes("`attempt_count=1`")
      && report.includes("completion_audit_task_mRNKs7DS7R2_qfKf")
      && report.includes(AUDIT_TASK);
    add(
      "REQ-directive-state-matches-report",
      Boolean(truth && stated),
      `directive=${JSON.stringify(d)}; report states it=${stated}`,
      JSON.stringify(d),
    );
  }

  // 7. No prior verification runs/loops exist for this subject — first attempt.
  {
    const runCount = ax.prepare("SELECT COUNT(*) n FROM verification_runs WHERE task_id = ?").get(SUBJECT_TASK).n;
    const loopCount = ax.prepare(
      "SELECT COUNT(*) n FROM verification_loops WHERE company_id = 'org_nco-self' AND team_id = ?",
    ).get(TEAM_ID).n;
    const truth = runCount === 0 && loopCount === 0;
    const stated = report.includes("**0 prior rows**") && report.includes("**0 rows** — no open reseeded loop");
    add(
      "REQ-first-attempt-no-prior-runs-or-loops",
      Boolean(truth && stated),
      `runCount=${runCount} loopCount=${loopCount}; report states it=${stated}`,
      JSON.stringify({ runCount, loopCount }),
    );
  }

  // 8. The report never claims the subject's Obsidian/Mem0 deliverable actually exists.
  {
    const forbidden = [/Obsidian note (was|has been) (written|created)/i, /Mem0 (entry|write) (succeeded|confirmed|verified)/i];
    const clean = !forbidden.some((re) => re.test(report));
    const declares = report.includes("no Obsidian note file, no Mem0 write");
    add(
      "REQ-no-unearned-deliverable-existence-claim",
      Boolean(clean && declares),
      `no forbidden success language=${clean}; explicit disclaimer present=${declares}`,
      sha256(`${clean}:${declares}`),
    );
  }
} finally {
  nco.close();
  ax.close();
}

const result = {
  artifactSha256,
  requiredChecks: checks.length,
  passedChecks: checks.filter((c) => c.passed).length,
  allPassed: checks.every((c) => c.passed),
  durationMs: Math.max(1, Date.now() - startedAt),
  observedAt: new Date().toISOString(),
  checks,
};
writeFileSync(join(here, "verifier-result.json"), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(
  { allPassed: result.allPassed, passed: result.passedChecks, required: result.requiredChecks,
    failed: checks.filter((c) => !c.passed).map((c) => ({ id: c.id, detail: c.detail })) },
  null, 2,
));
process.exit(result.allPassed ? 0 : 1);
