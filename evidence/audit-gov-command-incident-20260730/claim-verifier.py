#!/usr/bin/env python3
"""Independent machine verifier for the Incident and Continuity Command work report.

Re-derives every numeric claim in the 2026-07-30 AM work report directly from the
NCO operational SQLite database and fails (exit 1) on any mismatch. The report body
itself, the authoring agent's self-report, and any LLM narrative are NOT inputs to
the pass/fail decision -- only the parsed claims (as assertions) and the database
(as ground truth).

Snapshot semantics: each report's rollup window is the 7 days ending at the
creation time of the task that generated it, excluding that task itself (it was
still in flight when the snapshot was taken).

Derived from evidence/gov-command-incident/2026-07-30/verify-claims.py. The only
behavioural change is in the table-cell parser: multi-column delta rows write
percentages with a trailing '%' ("| 완료율 | 69.2% | 75.0% | +5.8%p |"), which the
previous regex could not consume, so baseline.completion_pct was read as None and
reported as a mismatch even though the report and the database agreed (69.2 ==
69.2). The comparison logic is untouched -- a genuinely wrong claim still fails.
Accepts an optional report path argument so the mutation-based negative control can
run the same code against a corrupted copy.
"""
import hashlib
import json
import re
import sqlite3
import sys

NCO_DB = "/Users/nova-ai/project/nco/db/nco.db"
DEFAULT_REPORT = "/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report.md"
TEAM = "team_gov-command-incident"
CURRENT_TASK = "task_y2GeDmiqppbfaIMW"   # 2026-07-30 AM report generator
BASELINE_TASK = "task_XuabiyPIVUSQz6uL"  # 2026-07-29 AM report generator

FAILED_LIKE = ("failed", "timed_out", "cancelled", "lease_expired")
IN_PROGRESS = ("pending", "queued", "assigned", "running", "streaming", "reviewing")

# A numeric table cell, optionally suffixed with a unit ('%', '건', '%p', ...).
NUM = r"([\d.]+)\s*(?:%p|%|건)?\s*"


def rollup(conn, task_id):
    """Recompute the 7-day team rollup as of task_id's snapshot."""
    ts = conn.execute("SELECT created_at FROM tasks WHERE id=?", (task_id,)).fetchone()
    if not ts:
        raise SystemExit(f"snapshot anchor task missing: {task_id}")
    ts = ts[0]
    row = conn.execute(
        f"""
        SELECT COUNT(*),
               SUM(status='completed'),
               SUM(status IN {FAILED_LIKE}),
               SUM(status IN {IN_PROGRESS})
        FROM tasks
        WHERE team_id=? AND created_at >= datetime(?, '-7 days')
          AND created_at <= ? AND id <> ?
        """,
        (TEAM, ts, ts, task_id),
    ).fetchone()
    total, done, failed, running = (int(x or 0) for x in row)
    reports = int(
        conn.execute(
            """
            SELECT COUNT(*) FROM work_reports
            WHERE team_id=? AND status='submitted'
              AND submitted_at <= ? AND submitted_at >= datetime(?, '-7 days')
            """,
            (TEAM, ts, ts),
        ).fetchone()[0]
        or 0
    )
    return {
        "anchor": ts,
        "total": total,
        "completed": done,
        "failed_like": failed,
        "in_progress": running,
        "completion_pct": round(100.0 * done / total, 1) if total else 0.0,
        "reports_submitted": reports,
    }


def claims(text):
    """Parse the assertions the report makes, so they can be checked against truth."""
    def cell(label):
        m = re.search(r"^\|\s*" + label + r"\s*\|\s*" + NUM, text, re.M)
        return float(m.group(1)) if m else None

    def delta_row(label):
        m = re.search(r"^\|\s*" + label + r"\s*\|\s*" + NUM + r"\|\s*" + NUM, text, re.M)
        return (float(m.group(1)), float(m.group(2))) if m else (None, None)

    sub = re.search(r"제출:\s*\*\*(\d+)건", text)
    prev_rep, cur_rep = delta_row("업무보고 제출")
    prev_pct, cur_pct = delta_row("완료율")
    return {
        "current": {
            "total": cell("전체"),
            "completed": cell("완료"),
            "failed_like": cell("실패성"),
            "in_progress": cell("진행"),
            "completion_pct": cell("완료율"),
            "reports_submitted": float(sub.group(1)) if sub else None,
        },
        "baseline": {
            "total": delta_row("태스크 전체")[0],
            "completed": delta_row("완료")[0],
            "failed_like": delta_row("실패성")[0],
            "in_progress": delta_row("진행")[0],
            "completion_pct": prev_pct,
            "reports_submitted": prev_rep,
        },
        "crosscheck": {
            # The delta table's "current" column must agree with the current table.
            "delta_current_completion_pct": cur_pct,
            "delta_current_reports_submitted": cur_rep,
        },
    }


def main():
    report_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_REPORT
    body = open(report_path, "rb").read()
    text = body.decode("utf-8")
    conn = sqlite3.connect(f"file:{NCO_DB}?mode=ro", uri=True)

    truth = {"current": rollup(conn, CURRENT_TASK), "baseline": rollup(conn, BASELINE_TASK)}
    claimed = claims(text)

    checks, mismatches = [], []
    for window in ("current", "baseline"):
        for field in ("total", "completed", "failed_like", "in_progress",
                      "completion_pct", "reports_submitted"):
            want, got = truth[window][field], claimed[window][field]
            ok = got is not None and abs(float(want) - float(got)) < 1e-9
            checks.append({"window": window, "field": field,
                           "database": want, "reported": got, "match": ok})
            if not ok:
                mismatches.append(f"{window}.{field}: db={want} report={got}")

    # The delta table restates the current window; both statements must hold.
    for field in ("completion_pct", "reports_submitted"):
        want = truth["current"][field]
        got = claimed["crosscheck"][f"delta_current_{field}"]
        ok = got is not None and abs(float(want) - float(got)) < 1e-9
        checks.append({"window": "delta_current", "field": field,
                       "database": want, "reported": got, "match": ok})
        if not ok:
            mismatches.append(f"delta_current.{field}: db={want} report={got}")

    out = {
        "reportPath": report_path,
        "artifactSha256": hashlib.sha256(body).hexdigest(),
        "artifactBytes": len(body),
        "team": TEAM,
        "groundTruthSource": NCO_DB,
        "truth": truth,
        "checks": checks,
        "claimsVerified": sum(1 for c in checks if c["match"]),
        "claimsTotal": len(checks),
        "mismatches": mismatches,
        "verdict": "PASS" if not mismatches else "FAIL",
    }
    print(json.dumps(out, indent=2, ensure_ascii=False, sort_keys=True))
    return 0 if not mismatches else 1


if __name__ == "__main__":
    sys.exit(main())
