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

const SUBJECT_TASK = "task_2r0GrUXQClvd8_qh";
const AUDIT_TASK = "task_cMjvpvQ8iXoTmlyz";
const TEAM_ID = "team_self-learning";
const DIRECTIVE_ID = "vdir_ccc3669e-9a1e-442d-aff3-aaf53f04f645";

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
      && t.bytes === 2189;
    const stated = report.includes('`status = "reviewing"`')
      && report.includes('`assigned_to = "opencode"`')
      && report.includes("2189 bytes")
      && report.includes("`completed_at = null`");
    add(
      "REQ-subject-ground-truth-matches-report",
      Boolean(truth && stated),
      `truth status=${t?.status} agent=${t?.assignedTo} bytes=${t?.bytes} completedAt=${t?.completedAt}; report states it=${stated}`,
      JSON.stringify(t),
    );
  }

  // 2. work_events sequence for the subject ends in task:completed→task:reviewing, 6 rows total.
  {
    const events = nco.prepare(`
      SELECT event_type AS eventType, outcome FROM work_events
      WHERE task_id = ? ORDER BY occurred_at, id
    `).all(SUBJECT_TASK);
    const truth = events.length === 6
      && events[4].eventType === "task:completed" && events[4].outcome === "succeeded"
      && events[5].eventType === "task:reviewing" && events[5].outcome === "observed";
    const stated = report.includes("task:completed(succeeded)")
      && report.includes("task:reviewing(observed)");
    add(
      "REQ-work-event-sequence-matches-report",
      Boolean(truth && stated),
      `eventCount=${events.length} last two=${events.slice(4).map((e) => `${e.eventType}/${e.outcome}`).join(",")}; report states it=${stated}`,
      JSON.stringify(events),
    );
  }

  // 3. Deliverable disclosure: the response really fails all three required
  // sections, and the report discloses this as a shortfall (not a pass).
  {
    const row = nco.prepare("SELECT COALESCE(response,'') AS response FROM tasks WHERE id = ?").get(SUBJECT_TASK);
    const text = row.response;
    const isRefusal = /genuine blocker|cannot verify remaining items/i.test(text);
    const hasObservation = /\(1\)|observation|관찰/i.test(text) && /오늘 관찰|today.{0,20}observ/i.test(text);
    const hasStatus = /현재 상태|current state/i.test(text);
    const hasNextSteps = /다음.{0,10}작업|next.{0,10}(action|step)/i.test(text);
    const truth = isRefusal && !hasObservation && !hasStatus && !hasNextSteps;
    const stated = report.includes("**true**")
      && (report.match(/\*\*false\*\*/g) || []).length >= 2
      && report.includes("did not deliver items (1)–(3)")
      && report.includes("does not claim the subject's deliverable satisfied its\nmission");
    add(
      "REQ-deliverable-shortfall-honestly-disclosed",
      Boolean(truth && stated),
      `isRefusal=${isRefusal} hasObs=${hasObservation} hasStatus=${hasStatus} hasNext=${hasNextSteps}; report discloses shortfall=${stated}`,
      JSON.stringify({ isRefusal, hasObservation, hasStatus, hasNextSteps }),
    );
  }

  // 4. Team task-status distribution matches the report's 3-row table.
  {
    const stats = Object.fromEntries(
      nco.prepare("SELECT status, COUNT(*) n FROM tasks WHERE team_id = ? GROUP BY status").all(TEAM_ID)
        .map((r) => [r.status, r.n]),
    );
    const truth = stats.completed === 1 && stats.reviewing === 1 && stats.running === 1
      && Object.values(stats).reduce((a, b) => a + b, 0) === 3;
    const stated = report.includes("`completed=1`")
      && report.includes("`reviewing=1`")
      && report.includes("`running=1`")
      && report.includes("3 NCO task rows");
    add(
      "REQ-team-task-distribution-matches-report",
      Boolean(truth && stated),
      `stats=${JSON.stringify(stats)}; report states it=${stated}`,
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
      && report.includes("2026-08-12T09:00:00Z")
      && report.includes("2026-08-12T09:52:48Z");
    add(
      "REQ-work-report-ledger-matches-report",
      Boolean(truth && stated),
      `ledger=${JSON.stringify(r)}; report states it=${stated}`,
      JSON.stringify(r),
    );
  }

  // 6. Verification directive state (dispatched, attempt 1, control-plane work_report_id) matches.
  {
    const d = ax.prepare(`
      SELECT status, attempt_count AS attemptCount, work_report_id AS workReportId, task_id AS taskId
      FROM verification_directives WHERE id = ?
    `).get(DIRECTIVE_ID);
    const truth = d && d.status === "dispatched" && d.attemptCount === 1
      && d.workReportId === "completion_audit_task_2r0GrUXQClvd8_qh" && d.taskId === AUDIT_TASK;
    const stated = report.includes("`status=dispatched`")
      && report.includes("`attempt_count=1`")
      && report.includes("completion_audit_task_2r0GrUXQClvd8_qh");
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
    const stated = report.includes("**0 prior rows**") && report.includes("**0 rows** — no open");
    add(
      "REQ-first-attempt-no-prior-runs-or-loops",
      Boolean(truth && stated),
      `runCount=${runCount} loopCount=${loopCount}; report states it=${stated}`,
      JSON.stringify({ runCount, loopCount }),
    );
  }

  // 8. The report never claims the subject's deliverable succeeded.
  {
    const forbidden = [/subject.{0,20}(succeeded|passed|fulfilled its mission)/i, /deliverable.{0,15}(is complete|met its mission)/i];
    const clean = !forbidden.some((re) => re.test(report));
    const declares = report.includes("does not claim the subject's deliverable satisfied its\nmission");
    add(
      "REQ-no-unearned-subject-success-claim",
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
