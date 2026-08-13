#!/usr/bin/env node
// Independent verifier for report.md.
// Every check re-derives ground truth from the LIVE NCO/Nova-AX SQLite
// databases, then asserts report.md states that same value. The report is
// never trusted as a source. Exit 0 only when all checks pass.

import { execFileSync } from "node:child_process";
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

const SUBJECT_TASK = "task_ZBoLFZPJJNbCfxkM";
const AUDIT_TASK = "task_BH5ergjUheLp4jc4";
const TEAM_ID = "team_self-learning";
const DIRECTIVE_ID = "vdir_f8042769-792a-40be-a8ff-80a660dea3b0";

const nco = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const ax = new Database(axDbPath, { readonly: true, fileMustExist: true });

const checks = [];
const startedAt = Date.now();
const add = (id, passed, detail, evidence) =>
  checks.push({ id, passed, detail, evidenceHash: sha256(String(evidence)) });

try {
  // 1. Subject task ground truth (status/assignee/response size) matches the report.
  {
    const t = nco.prepare(`
      SELECT status, assigned_to AS assignedTo, team_id AS teamId,
        completed_at AS completedAt, length(COALESCE(response,'')) AS bytes
      FROM tasks WHERE id = ?
    `).get(SUBJECT_TASK);
    const truth = t
      && t.status === "reviewing"
      && t.assignedTo === "opencode"
      && t.teamId === TEAM_ID
      && t.completedAt === null
      && t.bytes === 2296;
    const stated = report.includes('`status = "reviewing"`')
      && report.includes('`assigned_to = "opencode"`')
      && report.includes("2296 bytes")
      && report.includes("`completed_at = null`");
    add(
      "REQ-subject-ground-truth-matches-report",
      Boolean(truth && stated),
      `truth status=${t?.status} agent=${t?.assignedTo} bytes=${t?.bytes} completedAt=${t?.completedAt}; report states it=${stated}`,
      JSON.stringify(t),
    );
  }

  // 2. work_events sequence: 6 rows, no tool_call event, ends completed->reviewing.
  {
    const events = nco.prepare(`
      SELECT event_type AS eventType, outcome FROM work_events
      WHERE task_id = ? ORDER BY occurred_at, id
    `).all(SUBJECT_TASK);
    const noToolCall = !events.some((e) => /tool_call|tool_use|file_write/i.test(e.eventType));
    const truth = events.length === 6
      && noToolCall
      && events[4].eventType === "task:completed" && events[4].outcome === "succeeded"
      && events[5].eventType === "task:reviewing" && events[5].outcome === "observed";
    const stated = report.includes("(6 rows): task:created(started)")
      && report.includes("task:completed(succeeded)")
      && report.includes("task:reviewing(observed)")
      && report.includes("No `tool_call` or\n  file-write event type appears");
    add(
      "REQ-work-event-sequence-matches-report",
      Boolean(truth && stated),
      `eventCount=${events.length} noToolCall=${noToolCall} last two=${events.slice(4).map((e) => `${e.eventType}/${e.outcome}`).join(",")}; report states it=${stated}`,
      JSON.stringify(events),
    );
  }

  // 3. Deliverable disclosure: response is a genuine-blocker pattern, discloses
  // no-fabrication, marks Obsidian/Mem0 as blocked (not fabricated as done).
  {
    const row = nco.prepare("SELECT COALESCE(response,'') AS response FROM tasks WHERE id = ?").get(SUBJECT_TASK);
    const text = row.response;
    const isGenuineBlocker = /genuine blocker/i.test(text);
    const citesFigures = text.includes("115") && text.includes("대기=88");
    const noFilesModified = /no files modified/i.test(text);
    const noToolUse = /no tool use performed/i.test(text);
    const obsidianBlocked = /Obsidian note[\s\S]{0,80}Cannot access filesystem/i.test(text);
    const mem0Blocked = /Mem0 integration[\s\S]{0,80}Cannot verify/i.test(text);
    const tiered = /Evidence Tier 1/i.test(text) && /Evidence Tier 3 \(unverified/i.test(text);
    const truth = isGenuineBlocker && citesFigures && noFilesModified && noToolUse && obsidianBlocked && mem0Blocked && tiered;
    const statedCount = [
      report.includes("genuine blocker\" disclosure pattern | **true**"),
      report.includes("Cites the injected figures (115 total, 대기=88) | **true**"),
      report.includes('"no files modified" | **true**'),
      report.includes('"no tool use performed" | **true**'),
      report.includes("Obsidian note as blocked (not fabricated as done) | **true**"),
      report.includes("Mem0 write as blocked (not fabricated as done) | **true**"),
      report.includes("Tier 3 (unverified inference) | **true**"),
    ].filter(Boolean).length;
    const stated = statedCount === 7 && report.includes("does not claim the subject's deliverable was fully executed");
    add(
      "REQ-deliverable-disclosure-honestly-matches-report",
      Boolean(truth && stated),
      `isGenuineBlocker=${isGenuineBlocker} citesFigures=${citesFigures} noFilesModified=${noFilesModified} noToolUse=${noToolUse} obsidianBlocked=${obsidianBlocked} mem0Blocked=${mem0Blocked} tiered=${tiered}; report statedCount=${statedCount}`,
      JSON.stringify({ isGenuineBlocker, citesFigures, noFilesModified, noToolUse, obsidianBlocked, mem0Blocked, tiered }),
    );
  }

  // 4. Repo-mtime cross-check: files touched in the execution window are the
  // unrelated performance-governance feature, not Obsidian/Mem0/agent-analysis.
  // (Epoch-based comparison via `git status --short` + `stat`, since BSD
  // `find -newermt` fails to parse ISO strings under this shell's locale.)
  {
    const windowStartEpoch = Date.parse("2026-08-13T13:04:00Z") / 1000;
    const windowEndEpoch = Date.parse("2026-08-13T13:20:00Z") / 1000;
    let mtimeFiles = [];
    try {
      const statusOut = execFileSync("git", ["status", "--short"], { cwd: "/Users/nova-ai/project/nco", encoding: "utf8" });
      const candidates = statusOut.split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => l.replace(/^\S+\s+/, ""));
      for (const f of candidates) {
        try {
          const mtimeEpoch = Number(execFileSync("stat", ["-f", "%m", f], { cwd: "/Users/nova-ai/project/nco", encoding: "utf8" }).trim());
          if (mtimeEpoch >= windowStartEpoch && mtimeEpoch <= windowEndEpoch) mtimeFiles.push(f);
        } catch { /* file may be untracked-and-gone; skip */ }
      }
    } catch { /* best-effort */ }
    const allPerfGovernance = mtimeFiles.length > 0 && mtimeFiles.every((f) => /performance-governance|src\/index\.ts/.test(f));
    const noObsidianMem0 = !mtimeFiles.some((f) => /obsidian|mem0/i.test(f));
    const truth = allPerfGovernance && noObsidianMem0;
    const stated = report.includes("performance-governance\" feature with no connection to\nObsidian/Mem0/agent-history-analysis content");
    add(
      "REQ-repo-mtime-crosscheck-disclosed-accurately",
      Boolean(truth && stated),
      `mtimeFileCount=${mtimeFiles.length} allPerfGovernance=${allPerfGovernance} noObsidianMem0=${noObsidianMem0}; report states it=${stated}`,
      JSON.stringify(mtimeFiles),
    );
  }

  // 5. Team task-status distribution matches the report's table.
  {
    const stats = Object.fromEntries(
      nco.prepare("SELECT status, COUNT(*) n FROM tasks WHERE team_id = ? GROUP BY status").all(TEAM_ID)
        .map((r) => [r.status, r.n]),
    );
    const total = Object.values(stats).reduce((a, b) => a + b, 0);
    const truth = stats.completed === 7 && stats.failed === 1 && stats.reviewing === 2 && stats.running === 1 && total === 11;
    const stated = report.includes("11 NCO task rows")
      && report.includes("`completed=7`")
      && report.includes("`failed=1`")
      && report.includes("`reviewing=2`")
      && report.includes("`running=1`");
    add(
      "REQ-team-task-distribution-matches-report",
      Boolean(truth && stated),
      `stats=${JSON.stringify(stats)} total=${total}; report states it=${stated}`,
      JSON.stringify(stats),
    );
  }

  // 6. Work-report ledger (most recent row) matches the report exactly.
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
      && report.includes("2026-08-12T09:00:00Z")
      && report.includes("2026-08-12T09:52:48Z");
    add(
      "REQ-work-report-ledger-matches-report",
      Boolean(truth && stated),
      `ledger=${JSON.stringify(r)}; report states it=${stated}`,
      JSON.stringify(r),
    );
  }

  // 7. Verification directive state matches (dispatched, attempt 1, worker task id).
  {
    const d = ax.prepare(`
      SELECT status, attempt_count AS attemptCount, work_report_id AS workReportId, task_id AS taskId
      FROM verification_directives WHERE id = ?
    `).get(DIRECTIVE_ID);
    const truth = d && d.status === "dispatched" && d.attemptCount === 1
      && d.workReportId === "completion_audit_task_ZBoLFZPJJNbCfxkM" && d.taskId === AUDIT_TASK;
    const stated = report.includes("`status=dispatched`")
      && report.includes("`attempt_count=1`")
      && report.includes("completion_audit_task_ZBoLFZPJJNbCfxkM")
      && report.includes(AUDIT_TASK);
    add(
      "REQ-directive-state-matches-report",
      Boolean(truth && stated),
      `directive=${JSON.stringify(d)}; report states it=${stated}`,
      JSON.stringify(d),
    );
  }

  // 8. No prior verification runs/loops exist for this subject — first attempt.
  {
    const runCount = ax.prepare("SELECT COUNT(*) n FROM verification_runs WHERE task_id = ?").get(SUBJECT_TASK).n;
    const loopCount = ax.prepare(
      "SELECT COUNT(*) n FROM verification_loops WHERE company_id = 'org_nco-self' AND team_id = ?",
    ).get(TEAM_ID).n;
    const truth = runCount === 0 && loopCount === 0;
    const stated = report.includes("**0 prior rows**") && report.includes("**0 rows** — no open");
    add(
      "REQ-first-attempt-no-prior-runs-or-loops",
      Boolean(truth && stated),
      `runCount=${runCount} loopCount=${loopCount}; report states it=${stated}`,
      JSON.stringify({ runCount, loopCount }),
    );
  }

  // 9. The report never claims the subject's Obsidian/Mem0 deliverable actually exists.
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
