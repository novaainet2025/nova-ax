#!/usr/bin/env bash
# Re-derives both rollup windows in pure SQL through the sqlite3 CLI.
#
# The Python verifier reconstructs each task's status as of the snapshot instant.
# That reconstruction is the one place where this audit adjusts raw data, so it is
# re-done here by a different engine, in a different language, reading the same rows:
# if the SQL numbers and the Python numbers disagree, the adjustment is wrong.
# The rows that needed adjusting are dumped verbatim so the reason is inspectable.
set -euo pipefail

DB="/Users/nova-ai/project/nco/db/nco.db"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$HERE/drift-attestation.json"
TEAM="team_gov-command-incident"
CURRENT_ANCHOR="$(sqlite3 "file:$DB?mode=ro" "SELECT created_at FROM tasks WHERE id='task_9Vpfaea4Zv8Kfu3s';")"
BASELINE_ANCHOR="$(sqlite3 "file:$DB?mode=ro" "SELECT created_at FROM tasks WHERE id='task_A6BeYSdomZDdG9nQ';")"

rollup() {
  local anchor="$1" exclude="$2"
  sqlite3 -json "file:$DB?mode=ro" "
    WITH win AS (
      SELECT id, status,
             CASE WHEN status='completed' OR status IN ('failed','timed_out','cancelled','lease_expired')
                  THEN COALESCE(completed_at, updated_at) END AS settled_at
      FROM tasks
      WHERE team_id='$TEAM'
        AND created_at >= datetime('$anchor','-7 days')
        AND created_at <= '$anchor'
        AND id <> '$exclude'
    ),
    asof AS (
      SELECT id,
             CASE
               WHEN settled_at IS NOT NULL AND settled_at > '$anchor' THEN 'in_progress'
               WHEN status='completed' THEN 'completed'
               WHEN status IN ('failed','timed_out','cancelled','lease_expired') THEN 'failed_like'
               ELSE 'in_progress'
             END AS bucket
      FROM win
    )
    SELECT (SELECT COUNT(*) FROM asof) AS total,
           (SELECT COUNT(*) FROM asof WHERE bucket='completed') AS completed,
           (SELECT COUNT(*) FROM asof WHERE bucket='failed_like') AS failed_like,
           (SELECT COUNT(*) FROM asof WHERE bucket='in_progress') AS in_progress,
           (SELECT ROUND(100.0*(SELECT COUNT(*) FROM asof WHERE bucket='completed')/(SELECT COUNT(*) FROM asof),1)) AS completion_pct,
           (SELECT COUNT(*) FROM work_reports
             WHERE team_id='$TEAM' AND status='submitted'
               AND datetime(replace(replace(submitted_at,'T',' '),'Z','')) <= '$anchor'
               AND datetime(replace(replace(submitted_at,'T',' '),'Z','')) >= datetime('$anchor','-7 days')) AS reports_submitted;
  "
}

drift_rows() {
  local anchor="$1" exclude="$2"
  sqlite3 -json "file:$DB?mode=ro" "
    SELECT id, status, created_at, updated_at, completed_at,
           COALESCE(completed_at, updated_at) AS settled_at
    FROM tasks
    WHERE team_id='$TEAM'
      AND created_at >= datetime('$anchor','-7 days')
      AND created_at <= '$anchor'
      AND id <> '$exclude'
      AND (status='completed' OR status IN ('failed','timed_out','cancelled','lease_expired'))
      AND COALESCE(completed_at, updated_at) > '$anchor';
  "
}

CURRENT="$(rollup "$CURRENT_ANCHOR" task_9Vpfaea4Zv8Kfu3s)"
BASELINE="$(rollup "$BASELINE_ANCHOR" task_A6BeYSdomZDdG9nQ)"
CURRENT_DRIFT="$(drift_rows "$CURRENT_ANCHOR" task_9Vpfaea4Zv8Kfu3s)"
BASELINE_DRIFT="$(drift_rows "$BASELINE_ANCHOR" task_A6BeYSdomZDdG9nQ)"
OBSERVED="$(python3 -c 'import datetime;print(datetime.datetime.utcnow().isoformat()+"Z")')"

python3 - "$OUT" "$OBSERVED" "$CURRENT_ANCHOR" "$BASELINE_ANCHOR" <<PY
import json, sys
out_path, observed, current_anchor, baseline_anchor = sys.argv[1:5]
current = json.loads('''$CURRENT''')[0]
baseline = json.loads('''$BASELINE''')[0]
current_drift = json.loads('''$CURRENT_DRIFT''' or "[]")
baseline_drift = json.loads('''$BASELINE_DRIFT''' or "[]")

python_truth = json.load(open("$HERE/claim-verification.json"))["truth"]
fields = ("total", "completed", "failed_like", "in_progress", "completion_pct", "reports_submitted")
disagreements = []
for window, sql_row in (("current", current), ("baseline", baseline)):
    for field in fields:
        sql_value = float(sql_row[field])
        py_value = float(python_truth[window][field])
        if abs(sql_value - py_value) > 1e-9:
            disagreements.append(f"{window}.{field}: sql={sql_value} python={py_value}")

payload = {
    "producer": "sqlite3-cli-asof-reconstruction",
    "observedAt": observed,
    "groundTruthSource": "$DB",
    "anchors": {"current": current_anchor, "baseline": baseline_anchor},
    "sqlRollups": {"current": current, "baseline": baseline},
    "pythonRollups": {
        window: {field: python_truth[window][field] for field in fields}
        for window in ("current", "baseline")
    },
    "driftRows": {"current": current_drift, "baseline": baseline_drift},
    "driftRowCount": len(current_drift) + len(baseline_drift),
    "crossImplementationChecks": len(fields) * 2,
    "disagreements": disagreements,
    "verdict": "PASS" if not disagreements else "FAIL",
}
with open(out_path, "w") as handle:
    json.dump(payload, handle, indent=2, ensure_ascii=False, sort_keys=True)
    handle.write("\n")
print(json.dumps(payload, indent=2, ensure_ascii=False, sort_keys=True))
sys.exit(0 if not disagreements else 1)
PY
