#!/usr/bin/env python3
"""Independent Playwright browser/visual inspection of the published artifact for
sns-blog-publish-358633405030996903-20260730.

Renders the live permalink in headless Chromium and asserts the *rendered* surface —
not the HTML source — carries the corrected manuscript. Exit code 0 only when every
rendered-surface assertion holds.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT_DIR = Path(__file__).resolve().parent
URL_UNDER_TEST = "https://nova-money-hub.blogspot.com/2026/07/how-to-turn-chatgpt-into-1200month-side.html"
EXPECTED_TITLE = "How to Validate an AI-Assisted Side Hustle Before You Scale It"
RETRACTED_CLAIM = re.compile(r"\$\s*1,200|1,200\s*/\s*month", re.I)
VIEWPORT = {"width": 1280, "height": 900}
# The post title lives in Blogger's post-title element; `h1` alone resolves to the blog
# banner ("Nova Money Hub"), which is not the artifact under inspection.
POST_TITLE_SELECTOR = ".post-title, .entry-title, h1.post-title, h3.post-title"
# Chromium denies the Storage Access API to third-party Blogger/Google widgets in a
# headless context with no user gesture. It is an environment permission notice, not a
# page defect; it is recorded verbatim below and excluded from the failure assertion.
BENIGN_CONSOLE_ERRORS = (re.compile(r"requestStorageAccess: Permission denied\.?", re.I),)
# Archived pre-patch manuscript, rendered in the same browser so the rendered-surface KPIs
# below compare like for like instead of comparing a render against raw HTML.
BASELINE_SNAPSHOT = Path(
    "/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-29/before-patch/358633405030996903.json"
)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def main() -> int:
    console_errors: list[str] = []
    started = time.monotonic()

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport=VIEWPORT)
        page = context.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)

        response = page.goto(URL_UNDER_TEST, wait_until="networkidle", timeout=60_000)
        http_status = response.status if response else 0
        document_title = page.title()
        rendered_text = (page.evaluate("() => document.body.innerText") or "").strip()
        try:
            heading_text = page.locator(POST_TITLE_SELECTOR).first.inner_text().strip()
        except Exception:
            heading_text = ""
        screenshot = page.screenshot(full_page=False)
        document_height = page.evaluate("() => document.documentElement.scrollHeight")

        # Render the archived pre-patch manuscript in the same engine for a like-for-like
        # rendered-surface baseline.
        baseline_doc = json.loads(BASELINE_SNAPSHOT.read_text(encoding="utf-8"))
        baseline_html = (
            "<!doctype html><html><head><meta charset='utf-8'>"
            f"<title>{baseline_doc.get('title', '')}</title></head><body>"
            f"<h1>{baseline_doc.get('title', '')}</h1>{baseline_doc.get('content', '')}"
            "</body></html>"
        )
        baseline_path = OUT_DIR / "baseline-manuscript-render.html"
        baseline_path.write_text(baseline_html, encoding="utf-8")
        baseline_page = context.new_page()
        baseline_page.goto(baseline_path.as_uri(), wait_until="load", timeout=60_000)
        baseline_title = baseline_page.title()
        baseline_text = (baseline_page.evaluate("() => document.body.innerText") or "").strip()
        baseline_page.close()

        context.close()
        browser.close()

    duration_ms = int((time.monotonic() - started) * 1000)
    page_console_errors = [
        message
        for message in console_errors
        if not any(pattern.search(message) for pattern in BENIGN_CONSOLE_ERRORS)
    ]
    screenshot_path = OUT_DIR / "browser-visual-inspection.png"
    screenshot_path.write_bytes(screenshot)

    assertions = {
        "rendered_http_200": http_status == 200,
        "rendered_document_title_exact": document_title == EXPECTED_TITLE,
        "rendered_heading_matches_title": heading_text == EXPECTED_TITLE,
        "rendered_body_text_substantial": len(rendered_text) >= 1200,
        "rendered_body_free_of_retracted_claim": not RETRACTED_CLAIM.search(rendered_text),
        "rendered_title_free_of_retracted_claim": not RETRACTED_CLAIM.search(document_title),
        "rendered_page_taller_than_viewport": document_height > VIEWPORT["height"],
        "no_page_console_errors": not page_console_errors,
    }
    baseline_claims = len(RETRACTED_CLAIM.findall(f"{baseline_title} {baseline_text}"))
    live_claims = len(RETRACTED_CLAIM.findall(f"{document_title} {rendered_text}"))
    kpis = [
        {
            "name": "rendered_retracted_claim_occurrences",
            "unit": "occurrences",
            "surface": "chromium_rendered_text",
            "direction": "lower_is_better",
            "target": 0,
            "baseline": baseline_claims,
            "current": live_claims,
        },
        {
            "name": "rendered_body_text_characters",
            "unit": "characters",
            "surface": "chromium_rendered_text",
            "direction": "higher_is_better",
            "target": 1200,
            "baseline": len(baseline_text),
            "current": len(rendered_text),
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
    assertions["no_rendered_kpi_regression"] = not any(kpi["regressed"] for kpi in kpis)
    assertions["all_rendered_kpi_targets_met"] = all(kpi["target_met"] for kpi in kpis)
    passed = all(assertions.values())

    result = {
        "assertions": assertions,
        "baseline_render": {
            "source": str(BASELINE_SNAPSHOT),
            "source_sha256": sha256_bytes(BASELINE_SNAPSHOT.read_bytes()),
            "rendered_html_sha256": sha256_bytes(baseline_html.encode("utf-8")),
            "document_title": baseline_title,
            "body_text_characters": len(baseline_text),
            "retracted_claim_occurrences": baseline_claims,
        },
        "kpis": kpis,
        "engine": "chromium (playwright headless)",
        "inspection": "nova-ax-playwright-visual-inspection",
        "observed_at": datetime.now(timezone.utc).isoformat(),
        "passed": passed,
        "rendered": {
            "body_text_characters": len(rendered_text),
            "body_text_sha256": sha256_bytes(rendered_text.encode("utf-8")),
            "console_errors_all": console_errors,
            "console_errors_excluded_as_environment": [
                message for message in console_errors if message not in page_console_errors
            ],
            "console_errors_page_originated": page_console_errors,
            "document_height": document_height,
            "document_title": document_title,
            "duration_ms": duration_ms,
            "heading_text": heading_text,
            "http_status": http_status,
        },
        "screenshot": {
            "byte_size": len(screenshot),
            "path": str(screenshot_path),
            "sha256": sha256_bytes(screenshot),
        },
        "url": URL_UNDER_TEST,
        "version": "1.0",
        "viewport": VIEWPORT,
    }

    (OUT_DIR / "browser-visual-inspection.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
    for name, ok in assertions.items():
        print(f"[{'PASS' if ok else 'FAIL'}] {name}", file=sys.stderr)
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
