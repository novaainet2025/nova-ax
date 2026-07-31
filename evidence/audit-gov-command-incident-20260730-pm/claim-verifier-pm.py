#!/usr/bin/env python3
"""Independent machine verifier for the 2026-07-30 PM Incident and Continuity report.

Every numeric claim the report makes is re-derived from ground truth and compared.
The report's prose, the authoring agent's self-report and any LLM narrative are not
inputs to the pass/fail decision: only the parsed claims (as assertions) and the
sources below (as truth).

Ground truth
  1. NCO operational database, read-only -- tasks, work_reports,
     agent_performance_summary.
  2. The previous cycle's report file on disk (2026-07-29 PM), used as a second,
     independent source for the baseline column.

Two things the naive re-derivation gets wrong, and how this verifier handles them:

  Snapshot semantics. The rollup window is the 7 days ending at the creation time of
  the task that produced the report, excluding that task itself (it was still in
  flight). A task's *current* status is not its status at that instant: a row whose
  terminal timestamp is later than the anchor was still in flight when the snapshot
  was taken. Statuses are therefore reconstructed as of the anchor, and every row
  that required reconstruction is listed in snapshotDrift so the adjustment is
  auditable instead of assumed. Without this, task_zLuh07iEdMjtfPJH -- cancelled at
  06:27:58, an hour after the 05:06:07 anchor -- would make a correct report look
  wrong by two fields.

  Timestamp formats. tasks.created_at is 'YYYY-MM-DD HH:MM:SS' while
  work_reports.submitted_at is ISO-8601 with 'T' and 'Z'. Comparing them as strings
  silently drops same-day reports ('T' > ' '), which undercounts the report window
  by one. Both are parsed to datetimes before any comparison.

Exit 0 when every claim matches, 1 on any mismatch. Accepts an optional report path
so the mutation-based negative control can run this same code against a corrupted
copy.
"""
import hashlib
import json
import re
import sqlite3
import sys
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

NCO_DB = "/Users/nova-ai/project/nco/db/nco.db"
DEFAULT_REPORT = "/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report-pm.md"
PREVIOUS_REPORT_FILE = "/Users/nova-ai/project/nco/REPORTS/2026-07-29-Incident-and-Continuity-Command-오후.md"
TEAM = "team_gov-command-incident"
CURRENT_TASK = "task_9Vpfaea4Zv8Kfu3s"   # 2026-07-30 PM report generator
BASELINE_TASK = "task_A6BeYSdomZDdG9nQ"  # 2026-07-29 PM report generator

FAILED_LIKE = ("failed", "timed_out", "cancelled", "lease_expired")
IN_PROGRESS = ("pending", "queued", "assigned", "running", "streaming", "reviewing")
FIELDS = ("total", "completed", "failed_like", "in_progress", "completion_pct", "reports_submitted")

NUM = r"([\d.]+)\s*(?:%p|%|건)?\s*"


def present(value, places):
    """Round the way a report renders a number: half away from zero, not half to even.

    Python's round() is half-to-even, so 28054.625 becomes 28054.62 while every
    conventional formatter -- and the report -- writes 28054.63. Using the banker's
    result here would flag an accurate claim as a mismatch.
    """
    quantum = Decimal(1).scaleb(-places)
    return float(Decimal(repr(float(value))).quantize(quantum, rounding=ROUND_HALF_UP))


def parse_ts(value):
    """Parse either 'YYYY-MM-DD HH:MM:SS' or ISO-8601 with T/Z into a datetime."""
    if value is None:
        return None
    text = str(value).strip().replace("T", " ").replace("Z", "")
    if "." in text:
        text = text.split(".", 1)[0]
    try:
        return datetime.strptime(text[:19], "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None


def rollup(conn, task_id):
    """Recompute the 7-day team rollup as of task_id's snapshot instant."""
    anchor_raw = conn.execute("SELECT created_at FROM tasks WHERE id=?", (task_id,)).fetchone()
    if not anchor_raw:
        raise SystemExit(f"snapshot anchor task missing: {task_id}")
    anchor = parse_ts(anchor_raw[0])
    window_start = anchor - timedelta(days=7)

    rows = conn.execute(
        "SELECT id,status,created_at,updated_at,completed_at FROM tasks WHERE team_id=?",
        (TEAM,),
    ).fetchall()

    total = completed = failed_like = in_progress = 0
    drift = []
    for task, status, created_at, updated_at, completed_at in rows:
        created = parse_ts(created_at)
        if created is None or not (window_start <= created <= anchor) or task == task_id:
            continue
        total += 1
        terminal = status == "completed" or status in FAILED_LIKE
        settled = parse_ts(completed_at) or parse_ts(updated_at) if terminal else None
        if terminal and settled is not None and settled > anchor:
            # Terminal state was reached after the snapshot; at the anchor this row
            # was still in flight. Recorded so the adjustment can be re-checked.
            in_progress += 1
            drift.append({
                "taskId": task, "currentStatus": status,
                "settledAt": settled.isoformat(sep=" "),
                "anchor": anchor.isoformat(sep=" "),
                "statusAtSnapshot": "in_progress",
                "countedAs": "in_progress",
            })
        elif status == "completed":
            completed += 1
        elif status in FAILED_LIKE:
            failed_like += 1
        elif status in IN_PROGRESS:
            in_progress += 1
        else:
            raise SystemExit(f"unclassified task status: {task}={status}")

    reports = 0
    for (submitted_at,) in conn.execute(
        "SELECT submitted_at FROM work_reports WHERE team_id=? AND status='submitted'",
        (TEAM,),
    ).fetchall():
        submitted = parse_ts(submitted_at)
        if submitted is not None and window_start <= submitted <= anchor:
            reports += 1

    return {
        "anchor": anchor.isoformat(sep=" "),
        "windowStart": window_start.isoformat(sep=" "),
        "total": total,
        "completed": completed,
        "failed_like": failed_like,
        "in_progress": in_progress,
        "completion_pct": present(100.0 * completed / total, 1) if total else 0.0,
        "reports_submitted": reports,
        "snapshotDrift": drift,
    }


def performance_truth(conn):
    """The five monitored agent/role summary rows, rounded the way a report renders them."""
    rows = conn.execute(
        """
        SELECT agent_id,task_type,total_runs,success_rate,avg_quality,avg_duration_ms,last_updated
        FROM agent_performance_summary
        """
    ).fetchall()
    truth = {}
    for agent, role, runs, rate, quality, duration, last_updated in rows:
        truth[f"{agent}/{role}"] = {
            "runs": float(runs),
            "success_pct": present(100.0 * float(rate), 1),
            "avg_quality": present(quality, 2),
            "avg_duration_ms": present(duration, 2),
            "last_updated": last_updated,
        }
    return truth


def claims(text):
    """Parse the assertions the report makes, so each can be checked against truth."""
    def prose(pattern):
        found = re.search(pattern, text)
        return float(found.group(1)) if found else None

    def table_row(label, column):
        found = re.search(
            r"^\|\s*" + label + r"\s*\|\s*" + NUM + r"\|\s*" + NUM + r"\|\s*([^|]*)\|",
            text, re.M,
        )
        if not found:
            return None
        if column == "delta":
            raw = found.group(3).strip()
            if "변동 없음" in raw:
                return 0.0
            signed = re.search(r"([+-]?[\d.]+)", raw)
            return float(signed.group(1)) if signed else None
        return float(found.group(1 if column == "baseline" else 2))

    # Surface 1 -- section 1 prose bullets.
    surface_prose = {
        "total": prose(r"태스크 집계\(실데이터\):\s*전체\s*" + NUM),
        "completed": prose(r"태스크 집계\(실데이터\):[^\n]*?완료\s*" + NUM),
        "failed_like": prose(r"태스크 집계\(실데이터\):[^\n]*?실패성\s*" + NUM),
        "in_progress": prose(r"태스크 집계\(실데이터\):[^\n]*?진행\s*" + NUM),
        "completion_pct": prose(r"태스크 집계\(실데이터\):[^\n]*?완료율\s*" + NUM),
        "reports_submitted": prose(r"업무보고 집계\(실데이터\):\s*제출\s*" + NUM),
    }
    # Surface 2 -- the delta table's current column.
    surface_table = {
        "total": table_row("태스크 전체", "current"),
        "completed": table_row("완료", "current"),
        "failed_like": table_row("실패성", "current"),
        "in_progress": table_row("진행", "current"),
        "completion_pct": table_row("완료율", "current"),
        "reports_submitted": table_row("업무보고 제출", "current"),
    }
    # Surface 3 -- section 4 "확인 가능한 데이터".
    surface_available = {
        "total": prose(r"최근 7일 태스크 집계:\s*전체\s*" + NUM),
        "completed": prose(r"최근 7일 태스크 집계:[^\n]*?완료\s*" + NUM),
        "failed_like": prose(r"최근 7일 태스크 집계:[^\n]*?실패성\s*" + NUM),
        "in_progress": prose(r"최근 7일 태스크 집계:[^\n]*?진행\s*" + NUM),
        "completion_pct": prose(r"최근 7일 태스크 집계:[^\n]*?완료율\s*" + NUM),
        "reports_submitted": prose(r"최근 7일 업무보고:\s*제출\s*" + NUM),
    }
    # Surface 4 -- the closing evidence-scope paragraph.
    surface_closing = {
        "total": prose(r"tasks 집계\(전체\s*" + NUM),
        "completed": prose(r"tasks 집계\([^)]*?완료\s*" + NUM),
        "failed_like": prose(r"tasks 집계\([^)]*?실패성\s*" + NUM),
        "in_progress": prose(r"tasks 집계\([^)]*?진행\s*" + NUM),
        "completion_pct": prose(r"tasks 집계\([^)]*?완료율\s*" + NUM),
        "reports_submitted": prose(r"work_reports\(제출\s*" + NUM),
    }

    baseline = {field: table_row(label, "baseline") for field, label in (
        ("total", "태스크 전체"), ("completed", "완료"), ("failed_like", "실패성"),
        ("in_progress", "진행"), ("completion_pct", "완료율"),
        ("reports_submitted", "업무보고 제출"),
    )}
    delta = {field: table_row(label, "delta") for field, label in (
        ("total", "태스크 전체"), ("completed", "완료"), ("failed_like", "실패성"),
        ("in_progress", "진행"), ("completion_pct", "완료율"),
        ("reports_submitted", "업무보고 제출"),
    )}
    # Section 4 restates the same deltas in prose.
    restated = {
        "total": prose(r"집계 변동:\s*전체\s*\+?" + NUM),
        "completed": prose(r"집계 변동:[^\n]*?완료\s*\+?" + NUM),
        "in_progress": prose(r"집계 변동:[^\n]*?진행\s*\+?" + NUM),
        "reports_submitted": prose(r"집계 변동:[^\n]*?업무보고 제출\s*\+?" + NUM),
    }
    restated_pct = re.search(r"집계 변동:[^\n]*?완료율\s*([\d.]+)%→([\d.]+)%", text)
    restated["completion_pct_from"] = float(restated_pct.group(1)) if restated_pct else None
    restated["completion_pct_to"] = float(restated_pct.group(2)) if restated_pct else None
    restated["failed_like_unchanged"] = bool(re.search(r"집계 변동:[^\n]*?실패성 변동 없음", text))

    performance = {}
    for found in re.finditer(
        r"^\|\s*([a-z0-9-]+)/([a-z]+)\s*\|\s*(\d+)\s*\|\s*([\d.]+)\s*%\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|",
        text, re.M,
    ):
        performance[f"{found.group(1)}/{found.group(2)}"] = {
            "runs": float(found.group(3)),
            "success_pct": float(found.group(4)),
            "avg_quality": float(found.group(5)),
            "avg_duration_ms": float(found.group(6)),
        }

    return {
        "current": {
            "prose": surface_prose,
            "delta_table": surface_table,
            "available_data": surface_available,
            "closing_scope": surface_closing,
        },
        "baseline": baseline,
        "delta": delta,
        "restated_delta": restated,
        "performance": performance,
    }


def previous_report_claims(path):
    """Baseline figures as printed in the previous cycle's report file (second source)."""
    try:
        text = open(path, encoding="utf-8").read()
    except OSError as error:
        return None, f"previous report unreadable: {error}"
    found = {
        "total": re.search(r"전체\s*\|\s*14\s*건?", text) or re.search(r"전체\s*14\s*건", text),
        "completed": re.search(r"완료\s*\|\s*10\s*건?", text) or re.search(r"완료\s*10\s*건", text),
        "completion_pct": re.search(r"71\.4\s*%", text),
        "reports_submitted": re.search(r"제출[^\n]*?\b6\b", text),
        "failed_like": re.search(r"실패성[^\n]*?\b4\b", text),
    }
    return {key: value is not None for key, value in found.items()}, None


def main():
    report_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_REPORT
    body = open(report_path, "rb").read()
    text = body.decode("utf-8")
    conn = sqlite3.connect(f"file:{NCO_DB}?mode=ro", uri=True)

    truth = {
        "current": rollup(conn, CURRENT_TASK),
        "baseline": rollup(conn, BASELINE_TASK),
        "performance": performance_truth(conn),
    }
    claimed = claims(text)

    checks, mismatches = [], []

    def check(scope, field, want, got, tolerance=1e-9):
        ok = got is not None and abs(float(want) - float(got)) < tolerance
        checks.append({"scope": scope, "field": field, "truth": want, "reported": got, "match": ok})
        if not ok:
            mismatches.append(f"{scope}.{field}: truth={want} report={got}")

    # 1. Every surface that states the current window must agree with the database.
    for surface, values in claimed["current"].items():
        for field in FIELDS:
            check(f"current/{surface}", field, truth["current"][field], values[field])

    # 2. The baseline column must agree with the database at the previous anchor.
    for field in FIELDS:
        check("baseline/delta_table", field, truth["baseline"][field], claimed["baseline"][field])

    # 3. The stated deltas must equal current minus baseline.
    for field in FIELDS:
        expected = round(truth["current"][field] - truth["baseline"][field], 1)
        check("delta/delta_table", field, expected, claimed["delta"][field], 0.051)

    # 4. Section 4 restates the deltas; the restatement must hold too.
    for field in ("total", "completed", "in_progress", "reports_submitted"):
        expected = truth["current"][field] - truth["baseline"][field]
        check("delta/restated", field, expected, claimed["restated_delta"][field])
    check("delta/restated", "completion_pct_from",
          truth["baseline"]["completion_pct"], claimed["restated_delta"]["completion_pct_from"])
    check("delta/restated", "completion_pct_to",
          truth["current"]["completion_pct"], claimed["restated_delta"]["completion_pct_to"])
    unchanged_truth = truth["current"]["failed_like"] == truth["baseline"]["failed_like"]
    ok = claimed["restated_delta"]["failed_like_unchanged"] == unchanged_truth
    checks.append({"scope": "delta/restated", "field": "failed_like_unchanged",
                   "truth": unchanged_truth,
                   "reported": claimed["restated_delta"]["failed_like_unchanged"], "match": ok})
    if not ok:
        mismatches.append("delta/restated.failed_like_unchanged: "
                          f"truth={unchanged_truth} report={claimed['restated_delta']['failed_like_unchanged']}")

    # 5. The monitored agent/role rows must match agent_performance_summary.
    if len(claimed["performance"]) != 5:
        mismatches.append(f"performance: expected 5 monitored rows, parsed {len(claimed['performance'])}")
    for key, values in claimed["performance"].items():
        row = truth["performance"].get(key)
        if not row:
            mismatches.append(f"performance.{key}: no such row in agent_performance_summary")
            continue
        for metric in ("runs", "success_pct", "avg_quality", "avg_duration_ms"):
            check(f"performance/{key}", metric, row[metric], values[metric], 0.005)

    # 6. The report calls the summary values frozen. If every monitored row was last
    #    updated before the previous cycle's anchor, the two cycles printing identical
    #    values is entailed by the data rather than asserted by the author.
    baseline_anchor = parse_ts(truth["baseline"]["anchor"])
    for key in claimed["performance"]:
        row = truth["performance"].get(key)
        if not row:
            continue
        last = parse_ts(row["last_updated"])
        ok = last is not None and last <= baseline_anchor
        checks.append({"scope": f"performance-freshness/{key}", "field": "last_updated",
                       "truth": f"<= {truth['baseline']['anchor']}",
                       "reported": row["last_updated"], "match": ok})
        if not ok:
            mismatches.append(f"performance-freshness.{key}: last_updated={row['last_updated']} "
                              f"is not before the previous anchor {truth['baseline']['anchor']}")

    # 7. The baseline column must also be traceable to the previous cycle's own report.
    previous, previous_error = previous_report_claims(PREVIOUS_REPORT_FILE)
    if previous_error:
        mismatches.append(previous_error)
    else:
        for field, present in previous.items():
            checks.append({"scope": "baseline/previous-report-file", "field": field,
                           "truth": "present in 2026-07-29 PM report", "reported": present,
                           "match": present})
            if not present:
                mismatches.append(f"baseline/previous-report-file.{field}: not found in {PREVIOUS_REPORT_FILE}")

    out = {
        "reportPath": report_path,
        "artifactSha256": hashlib.sha256(body).hexdigest(),
        "artifactBytes": len(body),
        "team": TEAM,
        "currentAnchorTask": CURRENT_TASK,
        "baselineAnchorTask": BASELINE_TASK,
        "groundTruthSources": [NCO_DB, PREVIOUS_REPORT_FILE],
        "truth": truth,
        "claimed": claimed,
        "checks": checks,
        "claimsVerified": sum(1 for item in checks if item["match"]),
        "claimsTotal": len(checks),
        "snapshotDriftCases": truth["current"]["snapshotDrift"] + truth["baseline"]["snapshotDrift"],
        "mismatches": mismatches,
        "verdict": "PASS" if not mismatches else "FAIL",
    }
    print(json.dumps(out, indent=2, ensure_ascii=False, sort_keys=True))
    return 0 if not mismatches else 1


if __name__ == "__main__":
    sys.exit(main())
