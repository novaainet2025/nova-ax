#!/usr/bin/env python3
"""Negative control for claim-verifier.py.

A verifier that always passes proves nothing. This harness mutates one numeric claim
in the work report at a time, runs the verifier against the corrupted copy, and
asserts the verifier rejects it (exit 1 and a mismatch naming the mutated field).
Exits 0 only when every mutation was caught, so the performance institution sees a
real executed test whose success means "the gate has teeth".
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
VERIFIER = HERE / "claim-verifier.py"
REPORT = Path("/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report.md")

# (label, original line fragment, corrupted fragment, field the verifier must flag)
MUTATIONS = [
    ("current.total", "| 전체 | 16건 |", "| 전체 | 99건 |", "current.total"),
    ("current.completed", "| 완료 | 12건 |", "| 완료 | 15건 |", "current.completed"),
    ("current.failed_like", "| 실패성 | 4건 |", "| 실패성 | 0건 |", "current.failed_like"),
    ("current.reports_submitted", "제출: **7건**", "제출: **99건**", "current.reports_submitted"),
    ("baseline.completion_pct",
     "| 완료율 | 69.2% | 75.0% | +5.8%p |",
     "| 완료율 | 42.0% | 75.0% | +33.0%p |",
     "baseline.completion_pct"),
    ("baseline.total",
     "| 태스크 전체 | 13 | 16 | +3 |",
     "| 태스크 전체 | 88 | 16 | +3 |",
     "baseline.total"),
]


def run_verifier(path):
    proc = subprocess.run(
        [sys.executable, str(VERIFIER), str(path)],
        capture_output=True, text=True,
    )
    try:
        payload = json.loads(proc.stdout)
    except json.JSONDecodeError:
        payload = {"verdict": "UNPARSEABLE", "mismatches": [], "stderr": proc.stderr}
    return proc.returncode, payload


def main():
    original = REPORT.read_text(encoding="utf-8")

    # Control arm: the unmodified report must pass.
    baseline_code, baseline_payload = run_verifier(REPORT)
    results = [{
        "case": "unmodified-report",
        "kind": "positive-control",
        "expected": "exit 0 / PASS",
        "exitCode": baseline_code,
        "verdict": baseline_payload.get("verdict"),
        "ok": baseline_code == 0 and baseline_payload.get("verdict") == "PASS",
    }]

    # Mutation arms: each corrupted claim must be caught and named.
    for label, needle, replacement, expected_field in MUTATIONS:
        if needle not in original:
            results.append({
                "case": label, "kind": "mutation", "ok": False,
                "error": f"mutation anchor not found in report: {needle!r}",
            })
            continue
        corrupted = original.replace(needle, replacement, 1)
        with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False, encoding="utf-8") as handle:
            handle.write(corrupted)
            temp_path = Path(handle.name)
        try:
            code, payload = run_verifier(temp_path)
        finally:
            temp_path.unlink(missing_ok=True)
        flagged = [m for m in payload.get("mismatches", []) if m.startswith(expected_field + ":")]
        results.append({
            "case": label,
            "kind": "mutation",
            "expected": f"exit 1 / mismatch on {expected_field}",
            "exitCode": code,
            "verdict": payload.get("verdict"),
            "flagged": flagged,
            "ok": code == 1 and payload.get("verdict") == "FAIL" and len(flagged) > 0,
        })

    passed = sum(1 for r in results if r["ok"])
    out = {
        "verifier": str(VERIFIER),
        "report": str(REPORT),
        "reportUnmodifiedAfterRun": REPORT.read_text(encoding="utf-8") == original,
        "cases": results,
        "casesPassed": passed,
        "casesTotal": len(results),
        "verdict": "PASS" if passed == len(results) else "FAIL",
    }
    print(json.dumps(out, indent=2, ensure_ascii=False, sort_keys=True))
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
