#!/usr/bin/env python3
"""Independent live-publication probe for sns-blog-publish-358633405030996903-20260730.

Produced for the Nova-AX Supreme Verification Authority. This probe performs its own
network observation and its own baseline computation. It does not read any team
self-report, work journal, or self-assigned score.

Exit code 0 only when every publish-scope assertion holds against the live surface.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

POST_ID = "358633405030996903"
URL = "https://nova-money-hub.blogspot.com/2026/07/how-to-turn-chatgpt-into-1200month-side.html"
EXPECTED_TITLE = "How to Validate an AI-Assisted Side Hustle Before You Scale It"
BASELINE_SNAPSHOT = Path(
    "/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-29/before-patch/358633405030996903.json"
)
# Post-patch manuscript captured from the same Blogger API surface as the baseline, so
# manuscript KPIs below are like-for-like (same surface, same extractor).
CURRENT_SNAPSHOT = Path(
    "/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-30/before-permalink-migration/358633405030996903.json"
)
OUT_DIR = Path(__file__).resolve().parent
# The permalink slug still carries the retracted earnings claim. Blogger permalinks are
# immutable after publication, so this is tracked as a known unresolved item and is
# deliberately NOT asserted as satisfied here.
RETRACTED_CLAIM_PATTERNS = [r"\$\s*1,200", r"1,200\s*/\s*month", r"1,200/mo"]


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def visible_text(raw: str) -> str:
    """Mirrors Nova-AX DirectArtifactObserver.observe() text extraction."""
    primary = None
    for pattern in (r"<article\b[^>]*>([\s\S]*?)</article>", r"<main\b[^>]*>([\s\S]*?)</main>"):
        m = re.search(pattern, raw, re.I)
        if m:
            primary = m.group(1)
            break
    if primary is None:
        primary = raw
    primary = re.sub(r"<script\b[^>]*>[\s\S]*?</script>", " ", primary, flags=re.I)
    primary = re.sub(r"<style\b[^>]*>[\s\S]*?</style>", " ", primary, flags=re.I)
    primary = re.sub(r"<[^>]+>", " ", primary)
    return re.sub(r"\s+", " ", primary).strip()


def count_retracted_claim(*surfaces: str) -> int:
    joined = " ".join(surfaces)
    return sum(len(re.findall(p, joined, re.I)) for p in RETRACTED_CLAIM_PATTERNS)


def fetch(url: str) -> tuple[bytes, int, str, int]:
    request = urllib.request.Request(url, headers={"User-Agent": "nova-sns-live-publication-probe/1.0"})
    started = time.monotonic()
    with urllib.request.urlopen(request, timeout=30) as response:
        body = response.read()
        status = response.status
        content_type = response.headers.get("Content-Type", "")
    return body, status, content_type, int((time.monotonic() - started) * 1000)


def main() -> int:
    body, status, content_type, elapsed_ms = fetch(URL)
    raw = body.decode("utf-8", errors="replace")
    title_match = re.search(r"<title\b[^>]*>([\s\S]*?)</title>", raw, re.I)
    live_title = (title_match.group(1) if title_match else "").strip()
    visible = visible_text(raw)
    draft_surface = f"{live_title} {visible[:240]}"
    draft_markers = [
        marker
        for marker, pattern in (
            ("draft-marker", r"\b(?:draft|placeholder|lorem ipsum|coming soon)\b"),
            ("korean-draft-marker", r"(?:임시\s*저장|작성\s*중|준비\s*중)"),
        )
        if re.search(pattern, draft_surface, re.I)
    ]
    noindex = bool(
        re.search(r"<meta\b[^>]*name=[\"']robots[\"'][^>]*content=[\"'][^\"']*noindex", raw, re.I)
    )

    baseline_doc = json.loads(BASELINE_SNAPSHOT.read_text(encoding="utf-8"))
    baseline_title = (baseline_doc.get("title") or "").strip()
    baseline_visible = visible_text(baseline_doc.get("content") or "")

    current_doc = json.loads(CURRENT_SNAPSHOT.read_text(encoding="utf-8"))
    current_title = (current_doc.get("title") or "").strip()
    current_manuscript_visible = visible_text(current_doc.get("content") or "")

    live_claims = count_retracted_claim(live_title, visible)
    baseline_claims = count_retracted_claim(baseline_title, baseline_visible)
    current_claims = count_retracted_claim(current_title, current_manuscript_visible)

    kpis = [
        {
            "name": "retracted_earnings_claim_occurrences",
            "unit": "occurrences",
            "surface": "blogger_api_manuscript",
            "direction": "lower_is_better",
            "target": 0,
            "baseline": baseline_claims,
            "current": current_claims,
        },
        {
            "name": "manuscript_visible_characters",
            "unit": "characters",
            "surface": "blogger_api_manuscript",
            "direction": "higher_is_better",
            "target": 1200,
            "baseline": len(baseline_visible),
            "current": len(current_manuscript_visible),
        },
    ]
    for kpi in kpis:
        delta = (
            kpi["current"] - kpi["baseline"]
            if kpi["direction"] == "higher_is_better"
            else kpi["baseline"] - kpi["current"]
        )
        kpi["delta_toward_target"] = delta
        kpi["regressed"] = delta < 0
        kpi["target_met"] = (
            kpi["current"] >= kpi["target"]
            if kpi["direction"] == "higher_is_better"
            else kpi["current"] <= kpi["target"]
        )
    regression_guard_passed = not any(kpi["regressed"] for kpi in kpis) and any(
        kpi["delta_toward_target"] > 0 for kpi in kpis
    )

    assertions = {
        "live_http_200": status == 200,
        "artifact_non_empty": len(body) > 0,
        "title_exact_match": live_title == EXPECTED_TITLE,
        "public_content_substantial": len(visible) >= 1200,
        "no_draft_marker": not draft_markers,
        "no_noindex": not noindex,
        "retracted_earnings_claim_absent_from_public_surface": live_claims == 0,
        "retracted_earnings_claim_reduced_vs_baseline": live_claims < baseline_claims,
        "live_title_matches_current_manuscript": live_title == current_title,
        "no_kpi_regression": regression_guard_passed,
        "all_kpi_targets_met": all(kpi["target_met"] for kpi in kpis),
    }
    passed = all(assertions.values())

    result = {
        "probe": "nova-sns-live-publication-probe",
        "version": "1.0",
        "post_id": POST_ID,
        "url": URL,
        "observed_at": datetime.now(timezone.utc).isoformat(),
        "live": {
            "http_status": status,
            "content_type": content_type,
            "byte_size": len(body),
            "sha256": sha256_bytes(body),
            "title": live_title,
            "visible_characters": len(visible),
            "draft_markers": draft_markers,
            "noindex": noindex,
            "retracted_claim_occurrences": live_claims,
            "request_duration_ms": elapsed_ms,
        },
        "baseline": {
            "source": str(BASELINE_SNAPSHOT),
            "sha256": sha256_bytes(BASELINE_SNAPSHOT.read_bytes()),
            "title": baseline_title,
            "visible_characters": len(baseline_visible),
            "retracted_claim_occurrences": baseline_claims,
        },
        "current_manuscript": {
            "source": str(CURRENT_SNAPSHOT),
            "sha256": sha256_bytes(CURRENT_SNAPSHOT.read_bytes()),
            "title": current_title,
            "visible_characters": len(current_manuscript_visible),
            "retracted_claim_occurrences": current_claims,
        },
        "kpis": kpis,
        "regression_guard_passed": regression_guard_passed,
        "assertions": assertions,
        "passed": passed,
        "known_unresolved": [
            {
                "id": "permalink-slug-retains-retracted-claim",
                "detail": "Public permalink slug still contains '1200month'; Blogger permalinks are "
                "immutable after publication. Not asserted as satisfied by this probe.",
                "url": URL,
            }
        ],
    }

    out_path = OUT_DIR / "live-publication-probe.json"
    out_path.write_text(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
    for name, ok in assertions.items():
        print(f"[{'PASS' if ok else 'FAIL'}] {name}", file=sys.stderr)
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
