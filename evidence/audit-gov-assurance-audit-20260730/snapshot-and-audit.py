#!/usr/bin/env python3
"""Evidence Audit and Compliance -- machine audit of Nova-AX verification governance.

Team: team_gov-assurance-audit (org_nco-assurance)
Mission slice executed here: audit the completeness and policy compliance of
changes, decisions, provenance, approvals and verification receipts, and mark
verifications whose independence is broken.

The live database keeps moving while other teams submit runs, so this script first
copies the nine verification_* tables out of a single read transaction into
verification-snapshot.db. Every invariant below is then evaluated against that frozen
snapshot, which is what makes the result independently reproducible: any other
implementation reading the same snapshot must reach the same verdicts.

Output: AUDIT-FINDINGS.json (the team's work product / submitted artifact).
"""

import hashlib
import json
import os
import sqlite3
import sys
from datetime import datetime, timezone

LIVE_DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db"
HERE = os.path.dirname(os.path.abspath(__file__))
SNAPSHOT = os.path.join(HERE, "verification-snapshot.db")
FINDINGS = os.path.join(HERE, "AUDIT-FINDINGS.json")

SCOPE_COMPANY = "org_nco-assurance"
SCOPE_TEAM = "team_gov-assurance-audit"
SCOPE_FRESHNESS_SECONDS = 900
REMEDIATION_DEADLINE = "2026-07-31T23:59:59Z"

TABLES = [
    "verification_runs",
    "verification_receipts",
    "verification_receipt_consumptions",
    "verification_loops",
    "verification_loop_attempts",
    "verification_remediations",
    "verification_directives",
    "verification_scopes",
    "verification_audit",
]


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_ts(value):
    if not value:
        return None
    text = str(value).strip().replace("Z", "+00:00").replace(" ", "T", 1)
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def take_snapshot():
    if os.path.exists(SNAPSHOT):
        os.remove(SNAPSHOT)
    source = sqlite3.connect(f"file:{LIVE_DB}?mode=ro", uri=True)
    source.row_factory = sqlite3.Row
    target = sqlite3.connect(SNAPSHOT)
    try:
        # One read transaction => one consistent point in time for all nine tables.
        source.execute("BEGIN")
        for table in TABLES:
            ddl = source.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (table,)
            ).fetchone()
            if ddl is None or ddl["sql"] is None:
                raise SystemExit(f"missing table in live database: {table}")
            target.execute(ddl["sql"])
            rows = source.execute(f"SELECT * FROM {table}").fetchall()
            if rows:
                columns = rows[0].keys()
                placeholders = ",".join("?" for _ in columns)
                target.executemany(
                    f"INSERT INTO {table} ({','.join(columns)}) VALUES ({placeholders})",
                    [tuple(row[column] for column in columns) for row in rows],
                )
        source.commit()
        target.commit()
    finally:
        source.close()
        target.close()


def load(conn, table):
    conn.row_factory = sqlite3.Row
    return [dict(row) for row in conn.execute(f"SELECT * FROM {table}")]


def audit():
    take_snapshot()
    snapshot_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    conn = sqlite3.connect(f"file:{SNAPSHOT}?mode=ro", uri=True)
    try:
        runs = load(conn, "verification_runs")
        receipts = load(conn, "verification_receipts")
        consumptions = load(conn, "verification_receipt_consumptions")
        loops = load(conn, "verification_loops")
        attempts = load(conn, "verification_loop_attempts")
        remediations = load(conn, "verification_remediations")
        directives = load(conn, "verification_directives")
        scopes = load(conn, "verification_scopes")
        audit_rows = load(conn, "verification_audit")
    finally:
        conn.close()

    run_by_id = {row["id"]: row for row in runs}
    receipts_by_run = {}
    for row in receipts:
        receipts_by_run.setdefault(row["run_id"], []).append(row)
    receipt_ids = {row["id"] for row in receipts}
    consumed_receipt_ids = [row["receipt_id"] for row in consumptions]
    audited_run_ids = {row["run_id"] for row in audit_rows if row["run_id"]}
    active_loop_states = {"action_required", "resubmitted"}

    invariants = []

    def record(inv_id, statement, method, tier, checked, violations):
        invariants.append({
            "id": inv_id,
            "statement": statement,
            "method": method,
            "evidenceTier": tier,
            "recordsChecked": checked,
            "violationCount": len(violations),
            "violations": sorted(violations, key=lambda item: item["key"]),
            "passed": len(violations) == 0,
        })

    # INV-01 / INV-02 -- approvals and receipts are one-to-one.
    approved = [row for row in runs if row["status"] == "approved"]
    rejected = [row for row in runs if row["status"] == "rejected"]
    violations = []
    for row in approved:
        issued = receipts_by_run.get(row["id"], [])
        if len(issued) != 1:
            violations.append({"key": row["id"], "detail": f"approved run has {len(issued)} receipts"})
    record("INV-01-approved-run-receipt-issued",
           "Every approved run has exactly one issued completion receipt.",
           "verification_runs LEFT JOIN verification_receipts on run_id, snapshot",
           "T1", len(approved), violations)

    violations = []
    for row in receipts:
        source = run_by_id.get(row["run_id"])
        if source is None:
            violations.append({"key": row["id"], "detail": "receipt references a run absent from the snapshot"})
        elif source["status"] != "approved":
            violations.append({"key": row["id"], "detail": f"receipt issued for {source['status']} run"})
    record("INV-02-receipt-only-for-approved-run",
           "No receipt exists for a run that was not approved 6/6.",
           "verification_receipts JOIN verification_runs on run_id, snapshot",
           "T1", len(receipts), violations)

    # INV-03 / INV-04 -- the 6/6 unanimity rule is actually encoded in stored results.
    violations = []
    for row in approved:
        results = json.loads(row["results_json"])
        failed = [item["institution"] for item in results if not item.get("passed")]
        if row["passed_institutions"] != 6 or len(results) != 6 or failed:
            violations.append({
                "key": row["id"],
                "detail": f"passed_institutions={row['passed_institutions']}, results={len(results)}, failed={failed}",
            })
    record("INV-03-approved-run-unanimous-six",
           "Every approved run stores six institution results with zero failures.",
           "json parse of verification_runs.results_json, snapshot",
           "T1", len(approved), violations)

    violations = []
    for row in rejected:
        results = json.loads(row["results_json"])
        failed = [item["institution"] for item in results if not item.get("passed")]
        if row["passed_institutions"] >= 6 or not failed:
            violations.append({
                "key": row["id"],
                "detail": f"rejected run claims passed_institutions={row['passed_institutions']} with failures={failed}",
            })
    record("INV-04-rejected-run-below-unanimity",
           "Every rejected run stores fewer than six passes and at least one failing institution.",
           "json parse of verification_runs.results_json, snapshot",
           "T1", len(rejected), violations)

    # INV-05 / INV-06 -- receipts are single-use and must end up bound to a completion event.
    violations = []
    seen = {}
    for row in consumptions:
        seen[row["receipt_id"]] = seen.get(row["receipt_id"], 0) + 1
    for receipt_id, count in seen.items():
        if count != 1:
            violations.append({"key": receipt_id, "detail": f"receipt consumed {count} times"})
        if receipt_id not in receipt_ids:
            violations.append({"key": receipt_id, "detail": "consumption references an unknown receipt"})
    record("INV-05-receipt-single-consumption",
           "Each consumed receipt is consumed exactly once and refers to an issued receipt.",
           "verification_receipt_consumptions grouped by receipt_id, snapshot",
           "T1", len(consumptions), violations)

    violations = []
    for row in receipts:
        if row["id"] not in seen:
            violations.append({
                "key": row["id"],
                "detail": (
                    f"receipt for run {row['run_id']} (task {row['task_id']}, "
                    f"{row['company_id']}/{row['team_id']}, actor {row['actor_id']}, "
                    f"issued {row['issued_at']}) was never bound to a completion event"
                ),
            })
    record("INV-06-receipt-bound-to-completion-event",
           "Every issued receipt is bound to exactly one completion event; an unbound receipt means the "
           "approved work was never made authoritative.",
           "verification_receipts LEFT JOIN verification_receipt_consumptions, snapshot",
           "T1", len(receipts), violations)

    # INV-07 -- a rejected run must be traceable into the remediation machinery or superseded.
    attempt_run_ids = {row["run_id"] for row in attempts}
    loop_origin_run_ids = {row["original_run_id"] for row in loops}
    by_key = {}
    for row in runs:
        key = (row["task_id"], row["company_id"], row["team_id"], row["actor_id"])
        by_key.setdefault(key, []).append(row)
    violations = []
    for row in rejected:
        if row["id"] in loop_origin_run_ids or row["id"] in attempt_run_ids:
            continue
        key = (row["task_id"], row["company_id"], row["team_id"], row["actor_id"])
        later = [other for other in by_key[key] if other["created_at"] > row["created_at"]]
        if not later:
            violations.append({
                "key": row["id"],
                "detail": (
                    f"rejected run ({row['company_id']}/{row['team_id']}, task {row['task_id']}, "
                    f"actor {row['actor_id']}, {row['created_at']}) is not a loop origin, not a loop "
                    "attempt, and was never superseded by a later run"
                ),
            })
    record("INV-07-rejected-run-remediation-linkage",
           "Every rejected run is a remediation loop origin, a loop attempt, or superseded by a later run "
           "for the same task/company/team/actor.",
           "set membership across verification_loops, verification_loop_attempts and later runs, snapshot",
           "T1", len(rejected), violations)

    # INV-08 / INV-09 / INV-10 -- loop terminal states must agree with the runs they point at.
    violations = []
    completed_loops = [row for row in loops if row["status"] == "completed"]
    for row in completed_loops:
        latest = run_by_id.get(row["latest_run_id"] or "")
        if latest is None or latest["status"] != "approved" or latest["passed_institutions"] != 6:
            violations.append({
                "key": row["id"],
                "detail": f"completed loop points at latest_run_id={row['latest_run_id']} which is not an approved 6/6 run",
            })
    record("INV-08-completed-loop-latest-run-approved",
           "Every completed remediation loop points at an approved 6/6 run.",
           "verification_loops.latest_run_id resolved against verification_runs, snapshot",
           "T1", len(completed_loops), violations)

    violations = []
    exhausted_loops = [row for row in loops if row["status"] == "exhausted"]
    for row in exhausted_loops:
        if row["current_iteration"] != row["max_iterations"]:
            violations.append({
                "key": row["id"],
                "detail": f"exhausted loop at iteration {row['current_iteration']} of {row['max_iterations']}",
            })
    record("INV-09-exhausted-loop-at-max-iterations",
           "Every exhausted remediation loop reached its configured maximum iteration.",
           "verification_loops iteration columns, snapshot",
           "T1", len(exhausted_loops), violations)

    violations = []
    for row in attempts:
        source = run_by_id.get(row["run_id"])
        if source is None:
            violations.append({"key": row["id"], "detail": "attempt references a run absent from the snapshot"})
        elif source["status"] != row["decision"]:
            violations.append({
                "key": row["id"],
                "detail": f"attempt decision {row['decision']} disagrees with run status {source['status']}",
            })
        elif source["actor_id"] != row["actor_id"]:
            violations.append({
                "key": row["id"],
                "detail": f"attempt actor {row['actor_id']} disagrees with run actor {source['actor_id']}",
            })
    record("INV-10-loop-attempt-matches-run",
           "Every loop attempt's decision and actor match the verification run it submitted.",
           "verification_loop_attempts JOIN verification_runs on run_id, snapshot",
           "T1", len(attempts), violations)

    # INV-11 -- an open loop without a pending action cannot be worked on.
    pending_by_loop_iteration = {}
    for row in remediations:
        if row["status"] == "pending":
            key = (row["loop_id"], row["iteration"])
            pending_by_loop_iteration[key] = pending_by_loop_iteration.get(key, 0) + 1
    active_loops = [row for row in loops if row["status"] in active_loop_states]
    violations = []
    for row in active_loops:
        count = pending_by_loop_iteration.get((row["id"], row["current_iteration"]), 0)
        if count < 1:
            violations.append({
                "key": row["id"],
                "detail": (
                    f"active loop ({row['company_id']}/{row['team_id']}, status {row['status']}, "
                    f"iteration {row['current_iteration']}) has no pending remediation action"
                ),
            })
    record("INV-11-active-loop-has-pending-action",
           "Every open remediation loop has at least one pending action for its current iteration.",
           "verification_remediations filtered to pending, grouped by loop and iteration, snapshot",
           "T1", len(active_loops), violations)

    # INV-12 -- independence: untrusted evidence must never appear inside an approval.
    untrusted_markers = ("self_report", "work_log", "llm_claim", "not independently produced",
                         "not machine-produced", "evidence is stale")
    violations = []
    for row in approved:
        blob = row["results_json"].lower()
        hits = [marker for marker in untrusted_markers if marker in blob]
        summary = json.loads(row["evidence_summary_json"])
        ignored = summary.get("ignoredClaims") or {}
        institutions = json.loads(row["results_json"])
        refs = [ref for item in institutions for ref in item.get("evidenceRefs", [])]
        if hits:
            violations.append({"key": row["id"], "detail": f"approval retains untrusted evidence markers {hits}"})
        elif not refs:
            violations.append({"key": row["id"], "detail": "approval carries no machine evidence reference"})
        elif ignored.get("selfReportedScorePresent") and not summary.get("measurementEvidence"):
            violations.append({"key": row["id"], "detail": "self-reported score present with no independent measurement evidence"})
    record("INV-12-approval-independence-intact",
           "No approved run retains self-report, work-log, LLM-claim, dependent or stale evidence, and every "
           "approval carries machine evidence references.",
           "string and json inspection of verification_runs.results_json and evidence_summary_json, snapshot",
           "T1", len(approved), violations)

    # INV-13 -- decisions are all traceable in the audit trail.
    violations = []
    for row in runs:
        if row["id"] not in audited_run_ids:
            violations.append({"key": row["id"], "detail": "run has no verification_audit entry"})
    record("INV-13-run-has-audit-trail-entry",
           "Every verification run has at least one audit trail entry.",
           "verification_audit.run_id set membership against verification_runs, snapshot",
           "T1", len(runs), violations)

    # INV-14 -- a directive must not be closed while its loop is still open.
    loop_status = {row["id"]: row["status"] for row in loops}
    violations = []
    checked = 0
    for row in directives:
        if not row["loop_id"]:
            continue
        checked += 1
        status = loop_status.get(row["loop_id"])
        if row["status"] == "completed" and status in active_loop_states:
            violations.append({
                "key": row["id"],
                "detail": f"directive completed while loop {row['loop_id']} is still {status}",
            })
    record("INV-14-directive-not-closed-before-loop",
           "No remediation directive is marked completed while its loop is still open.",
           "verification_directives JOIN verification_loops on loop_id, snapshot",
           "T1", checked, violations)

    # INV-15 -- the active company/team denominator must be freshly synchronised.
    anchor = parse_ts(snapshot_at)
    active_scopes = [row for row in scopes if row["active"] == 1]
    violations = []
    for row in active_scopes:
        seen_at = parse_ts(row["last_seen_at"])
        if seen_at is None:
            violations.append({"key": f"{row['company_id']}/{row['team_id']}", "detail": "unparseable last_seen_at"})
            continue
        age = (anchor - seen_at).total_seconds()
        if age > SCOPE_FRESHNESS_SECONDS:
            violations.append({
                "key": f"{row['company_id']}/{row['team_id']}",
                "detail": f"scope last synchronised {int(age)}s before the snapshot",
            })
    record("INV-15-active-scope-registry-fresh",
           f"Every active company/team scope was synchronised within {SCOPE_FRESHNESS_SECONDS}s of the snapshot.",
           "verification_scopes.last_seen_at compared against the recorded snapshot anchor",
           "T1", len(active_scopes), violations)

    counts = {
        "runsTotal": len(runs),
        "runsApproved": len(approved),
        "runsRejected": len(rejected),
        "receiptsIssued": len(receipts),
        "receiptsConsumed": len(consumptions),
        "receiptsUnbound": len(receipts) - len(consumptions),
        "loopsTotal": len(loops),
        "loopsActive": len(active_loops),
        "loopsCompleted": len(completed_loops),
        "loopsExhausted": len(exhausted_loops),
        "loopAttempts": len(attempts),
        "remediationActionsPending": sum(1 for row in remediations if row["status"] == "pending"),
        "directivesTotal": len(directives),
        "activeScopes": len(active_scopes),
        "auditTrailEntries": len(audit_rows),
    }

    scope_runs = [row for row in runs if row["company_id"] == SCOPE_COMPANY and row["team_id"] == SCOPE_TEAM]
    scope_receipts = [row for row in receipts if row["company_id"] == SCOPE_COMPANY and row["team_id"] == SCOPE_TEAM]
    scope_focus = {
        "companyId": SCOPE_COMPANY,
        "teamId": SCOPE_TEAM,
        "runs": len(scope_runs),
        "approved": sum(1 for row in scope_runs if row["status"] == "approved"),
        "rejected": sum(1 for row in scope_runs if row["status"] == "rejected"),
        "receiptsIssued": len(scope_receipts),
        "receiptsUnbound": sum(1 for row in scope_receipts if row["id"] not in seen),
        "openLoops": sum(
            1 for row in loops
            if row["company_id"] == SCOPE_COMPANY and row["team_id"] == SCOPE_TEAM
            and row["status"] in active_loop_states
        ),
    }

    findings = []
    for invariant in invariants:
        if invariant["passed"]:
            continue
        owners = sorted({
            (run_by_id.get(receipt["run_id"], {}).get("actor_id")
             or receipt.get("actor_id") or "unassigned")
            for receipt in receipts
            if invariant["id"].startswith("INV-06") and receipt["id"] in
            {violation["key"] for violation in invariant["violations"]}
        })
        findings.append({
            "id": f"FIND-{invariant['id']}",
            "invariant": invariant["id"],
            "severity": "high" if invariant["id"].startswith(("INV-01", "INV-02", "INV-03", "INV-05", "INV-12")) else "medium",
            "statement": invariant["statement"],
            "violationCount": invariant["violationCount"],
            "violationKeys": [violation["key"] for violation in invariant["violations"]],
            "accountableActors": owners or ["unassigned"],
            "remediationDeadline": REMEDIATION_DEADLINE,
            "evidencePath": os.path.relpath(FINDINGS, "/Users/nova-ai/project/nova-ax"),
        })

    document = {
        "artifactKind": "nova-ax-verification-governance-audit",
        "team": SCOPE_TEAM,
        "companyId": SCOPE_COMPANY,
        "producer": "nova-ax-verification-governance-auditor",
        "producerImplementation": f"python{sys.version_info.major}.{sys.version_info.minor} sqlite3",
        "machineProduced": True,
        "evidenceTier": "T1",
        "sourceDatabase": LIVE_DB,
        "snapshotPath": os.path.relpath(SNAPSHOT, "/Users/nova-ai/project/nova-ax"),
        "snapshotSha256": sha256_file(SNAPSHOT),
        "snapshotAt": snapshot_at,
        "snapshotTables": TABLES,
        "scopeFreshnessSeconds": SCOPE_FRESHNESS_SECONDS,
        "counts": counts,
        "scopeFocus": scope_focus,
        "invariants": invariants,
        "invariantsTotal": len(invariants),
        "invariantsPassed": sum(1 for item in invariants if item["passed"]),
        "invariantsFailed": sum(1 for item in invariants if not item["passed"]),
        "findings": findings,
        "unverifiedItems": [
            "Receipt HMAC signature recomputation -- the signing key is held by the Nova-AX process and is "
            "not readable from the snapshot, so signature bytes are recorded but not re-derived here.",
            "NCO-side task lifecycle state is outside this snapshot; only Nova-AX governance rows are audited.",
        ],
        "verdict": "AUDIT_COMPLETE",
    }
    with open(FINDINGS, "w", encoding="utf-8") as handle:
        json.dump(document, handle, ensure_ascii=False, indent=2, sort_keys=False)
        handle.write("\n")
    print(json.dumps({
        "findings": FINDINGS,
        "snapshotSha256": document["snapshotSha256"],
        "invariantsPassed": document["invariantsPassed"],
        "invariantsFailed": document["invariantsFailed"],
        "counts": counts,
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(audit())
