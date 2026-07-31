# Orchestrator and Adaptive Routing — Completion Audit Evidence

- Artifact status: final
- Original task: `task_UcTeoNlvuMZLj8DH`
- Company: `org_nco-command`
- Team: `team_gov-command-routing`
- Observation time: `2026-07-30T15:04:39.304Z`
- Source of record: read-only SQLite observations from NCO and Nova-AX

## Work-report obligation result

For 2026-07-30, NCO records 184 work-report obligations:
182 submitted, 2 waived, and
0 pending/late/missed. All recorded obligations are
therefore in an accepted terminal state.

The previous-day database baseline (2026-07-29) contains
3 pending/late/missed obligations. The current
noncompliant count is 0.

## Target-team result

| Slot | Work-report ID | Status | Submitted at (UTC) | Source task |
|---|---|---|---|---|
| am | `wr_qc7TRxjZbHmabTs3` | submitted | 2026-07-30T00:35:57.000Z | `task_E0TRGzGDbEeUN5ke` |
| pm | `wr_a43fsy6Wf-NJZo-b` | submitted | 2026-07-30T06:11:42.000Z | `task_ZqNE9_CZGd0EboI5` |

Nova-AX records this company/team scope as active=1
with source=`nco`.

## Pre-submission verification state

The original task is `reviewing` with
verificationStatus=`pending`.
Before this audit submission, Nova-AX records 0 verification
runs and 0 receipts for the original task.

Open remediation loops observed in the same company/team scope:

| Loop ID | Task ID | Status | Iteration |
|---|---|---|---|
| `vloop_609edb32-eec5-4e5e-86ba-e9ece1d5b7ad` | `task_audit_6` | action_required | 1/5 |

## Independent machine evidence

- NCO database quick_check: `ok`
- Nova-AX database quick_check: `ok`
- Work-report regression guard: `passed`
- Nova-AX verification suite exit code: `0`
- Nova-AX verification suite duration: `12296 ms`

All counts and states above were read directly from the SQLite source tables.
No self-reported score, work journal, or LLM claim is used as approval evidence.
