.mode json
.headers on
SELECT
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS observedAt,
  'nco.db/work_reports' AS source,
  COUNT(*) AS total,
  SUM(status = 'submitted') AS submitted,
  SUM(status = 'waived') AS waived,
  SUM(status IN ('pending', 'late', 'missed')) AS noncompliant
FROM work_reports
WHERE report_date = '2026-07-30';

SELECT
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AS observedAt,
  id,
  report_slot,
  status,
  submitted_at,
  source_task_id
FROM work_reports
WHERE report_date = '2026-07-30'
  AND subject_id = 'team_gov-command-routing'
ORDER BY report_slot;
