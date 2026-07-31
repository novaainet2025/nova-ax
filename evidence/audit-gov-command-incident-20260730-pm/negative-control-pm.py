#!/usr/bin/env python3
"""Negative control: proves claim-verifier-pm.py actually rejects wrong claims.

A verifier that returns PASS unconditionally would satisfy every institution while
proving nothing, so each numeric claim in the report is corrupted one at a time in a
throwaway copy and the verifier is re-run against it. A mutation counts as detected
only when the verifier exits non-zero *and* names the field that was corrupted --
failing for some unrelated reason does not count. The final case is an unmutated
copy, which must still pass; that rules out a verifier that rejects everything.

Exit 0 only when every case behaves as required.
"""
import json
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
VERIFIER = os.path.join(HERE, "claim-verifier-pm.py")
REPORT = "/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report-pm.md"

# (label, search pattern, replacement, substring the verifier must name)
MUTATIONS = [
    ("prose-current-total",
     r"(태스크 집계\(실데이터\): 전체 )18(건)", r"\g<1>19\g<2>", "current/prose.total"),
    ("delta-table-current-total",
     r"(\| 태스크 전체 \| 14 \| )18( \| \+4 \|)", r"\g<1>19\g<2>", "current/delta_table.total"),
    ("available-data-completion-pct",
     r"(최근 7일 태스크 집계: 전체 18, 완료 13, 실패성 4, 진행 1, 완료율 )72\.2",
     r"\g<1>73.2", "current/available_data.completion_pct"),
    ("closing-scope-reports",
     r"(work_reports\(제출 )8(\))", r"\g<1>9\g<2>", "current/closing_scope.reports_submitted"),
    ("baseline-total",
     r"(\| 태스크 전체 \| )14( \| 18 \|)", r"\g<1>15\g<2>", "baseline/delta_table.total"),
    ("baseline-completion-pct",
     r"(\| 완료율 \| )71\.4(% \| 72\.2%)", r"\g<1>70.4\g<2>", "baseline/delta_table.completion_pct"),
    ("delta-arithmetic-total",
     r"(\| 태스크 전체 \| 14 \| 18 \| \+)4( \|)", r"\g<1>5\g<2>", "delta/delta_table.total"),
    ("restated-delta-completion-pct",
     r"완료율 71\.4%→72\.2%", "완료율 71.4%→74.2%", "delta/restated.completion_pct_to"),
    ("restated-failed-like-unchanged",
     r"실패성 변동 없음, 진행 \+1", "실패성 +1, 진행 +1", "delta/restated.failed_like_unchanged"),
    ("performance-runs",
     r"(\| cursor-agent/code \| )19( \|)", r"\g<1>20\g<2>", "performance/cursor-agent/code.runs"),
    ("performance-success-rate",
     r"(\| codex/code \| 15 \| )46\.7(% \|)", r"\g<1>56.7\g<2>", "performance/codex/code.success_pct"),
]

original = open(REPORT, encoding="utf-8").read()
cases = []


def run(path):
    finished = subprocess.run(
        [sys.executable, VERIFIER, path], capture_output=True, text=True
    )
    try:
        payload = json.loads(finished.stdout)
    except json.JSONDecodeError:
        payload = {"mismatches": [f"verifier produced no JSON: {finished.stderr.strip()[:200]}"]}
    return finished.returncode, payload


with tempfile.TemporaryDirectory() as workdir:
    for label, pattern, replacement, expected in MUTATIONS:
        mutated, count = re.subn(pattern, replacement, original, count=1)
        if count != 1 or mutated == original:
            cases.append({
                "case": label, "detected": False,
                "note": "mutation did not apply -- the control itself is invalid",
            })
            continue
        path = os.path.join(workdir, f"{label}.md")
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(mutated)
        exit_code, payload = run(path)
        named = [item for item in payload.get("mismatches", []) if item.startswith(expected)]
        cases.append({
            "case": label,
            "expectedField": expected,
            "exitCode": exit_code,
            "namedExpectedField": bool(named),
            "mismatches": payload.get("mismatches", [])[:4],
            "detected": exit_code != 0 and bool(named),
        })

    control = os.path.join(workdir, "control.md")
    with open(control, "w", encoding="utf-8") as handle:
        handle.write(original)
    exit_code, payload = run(control)
    cases.append({
        "case": "unmutated-control",
        "expectedField": None,
        "exitCode": exit_code,
        "mismatches": payload.get("mismatches", []),
        "detected": exit_code == 0 and not payload.get("mismatches"),
    })

passed = sum(1 for case in cases if case["detected"])
out = {
    "verifier": VERIFIER,
    "reportPath": REPORT,
    "mutationCases": len(MUTATIONS),
    "totalCases": len(cases),
    "casesBehavingCorrectly": passed,
    "cases": cases,
    "verdict": "PASS" if passed == len(cases) else "FAIL",
}
print(json.dumps(out, indent=2, ensure_ascii=False, sort_keys=True))
sys.exit(0 if passed == len(cases) else 1)
