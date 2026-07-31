#!/usr/bin/env python3
"""Materialises the audited deliverable from the NCO database, byte for byte.

The team's 2026-07-30 PM work report was submitted through the NCO reporting
pipeline and lives in work_reports.body_md; the verification authority can only
observe artifacts on disk inside its approved roots. This script copies the
stored bytes out verbatim -- no reformatting, no trailing newline -- and records
the row's own hash so the observer's hash can be compared against the database
rather than against a file that this audit produced.
"""
import hashlib
import json
import os
import sqlite3
import sys

NCO_DB = "/Users/nova-ai/project/nco/db/nco.db"
REPORT_ID = "wr_j6HmtOVyqpwM2YA2"
OUT = "/Users/nova-ai/project/nova-ax/evidence/gov-command-incident/2026-07-30/work-report-pm.md"
HERE = os.path.dirname(os.path.abspath(__file__))

conn = sqlite3.connect(f"file:{NCO_DB}?mode=ro", uri=True)
row = conn.execute(
    """
    SELECT id, report_date, report_slot, status, source_task_id, submitted_at,
           team_id, body_md
    FROM work_reports WHERE id=?
    """,
    (REPORT_ID,),
).fetchone()
if not row:
    sys.exit(f"work report row missing: {REPORT_ID}")
(report_id, report_date, report_slot, status, source_task_id, submitted_at, team_id, body) = row

if status != "submitted":
    sys.exit(f"report is not submitted: status={status}")

payload = body.encode("utf-8")
db_hash = hashlib.sha256(payload).hexdigest()

with open(OUT, "wb") as handle:
    handle.write(payload)

with open(OUT, "rb") as handle:
    written = handle.read()
file_hash = hashlib.sha256(written).hexdigest()
if file_hash != db_hash:
    sys.exit("export is not byte-identical to the database row")

task = conn.execute(
    "SELECT status, assigned_to, created_at, completed_at FROM tasks WHERE id=?",
    (source_task_id,),
).fetchone()

out = {
    "workReportId": report_id,
    "reportDate": report_date,
    "reportSlot": report_slot,
    "reportStatus": status,
    "teamId": team_id,
    "submittedAt": submitted_at,
    "sourceTaskId": source_task_id,
    "sourceTask": {
        "status": task[0], "assignedTo": task[1],
        "createdAt": task[2], "completedAt": task[3],
    } if task else None,
    "groundTruthSource": NCO_DB,
    "artifactPath": OUT,
    "dbRowSha256": db_hash,
    "exportedFileSha256": file_hash,
    "byteSize": len(payload),
    "byteIdentical": True,
    "verdict": "PASS",
}
print(json.dumps(out, indent=2, ensure_ascii=False, sort_keys=True))
with open(os.path.join(HERE, "artifact-provenance.json"), "w") as handle:
    json.dump(out, handle, indent=2, ensure_ascii=False, sort_keys=True)
    handle.write("\n")
