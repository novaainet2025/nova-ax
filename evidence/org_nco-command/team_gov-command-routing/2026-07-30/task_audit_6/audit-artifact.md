# Orchestrator and Adaptive Routing — Work-Report Obligation Audit

- Artifact status: final
- Verification task: `task_audit_6`
- Company: `org_nco-command`
- Team: `team_gov-command-routing`
- Reporting date: `2026-07-30`
- Source of record: read-only SQLite observations from the NCO `work_reports` table and the Nova-AX `verification_scopes` table

## Work-report obligation result

The NCO work-report ledger contains 184 obligations for 2026-07-30. The observed status distribution is:

| Status | Count |
|---|---:|
| submitted | 182 |
| waived | 2 |
| pending, late, or missed | 0 |
| total | 184 |

All 184 recorded obligations are therefore in an accepted terminal reporting state (`submitted` or `waived`). This result is a database observation, not a self-reported score.

## Target-scope result

Both daily reporting slots for `team_gov-command-routing` are present and submitted:

| Slot | Work-report ID | Status | Submitted at (UTC) | Source task |
|---|---|---|---|---|
| am | `wr_qc7TRxjZbHmabTs3` | submitted | `2026-07-30T00:35:57.000Z` | `task_E0TRGzGDbEeUN5ke` |
| pm | `wr_a43fsy6Wf-NJZo-b` | submitted | `2026-07-30T06:11:42.000Z` | `task_ZqNE9_CZGd0EboI5` |

Nova-AX also records this company/team scope as active and sourced from NCO.

## Evidence contract

The independent evidence bundle for this artifact contains:

1. A fresh SQLite JSON measurement of the global reporting-status distribution and the two target-scope rows.
2. A repository verification-suite transcript with the executed command, exit status, duration, and SHA-256.
3. An independent non-UI classification for this Markdown artifact. Browser launch failure logs are retained separately and are excluded from passing evidence.
4. A regression guard that checks the declared target of zero `pending`, `late`, or `missed` work reports.
5. A SHA-256 manifest binding the artifact and every machine-produced evidence file.

The Nova-AX institution decision and remediation-loop attempt are recorded separately so that this artifact cannot self-approve.
