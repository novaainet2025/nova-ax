# Orchestrator and Adaptive Routing — Fresh Completion Audit Evidence

- Artifact status: final
- Original task: `task_UcTeoNlvuMZLj8DH`
- Company: `org_nco-command`
- Team: `team_gov-command-routing`
- Observation time: `2026-07-30T15:39:26.838Z`
- Source of record: read-only SQLite observations from NCO and Nova-AX

## Company and team work-report obligations

For 2026-07-30, NCO stores 184 obligations. Machine queries observed
182 submitted, 0 late-but-received, 2
waived, and 0 pending or missed. The accepted terminal count is
184/184.

The 2026-07-29 baseline had 2 pending or missed obligations.
The current unreceived count is 0, so the measured change is
2 fewer unreceived obligations.

## Target team

| Slot | Work-report ID | Status | Submitted at (UTC) | Source task |
|---|---|---|---|---|
| am | `wr_qc7TRxjZbHmabTs3` | submitted | 2026-07-30T00:35:57.000Z | `task_E0TRGzGDbEeUN5ke` |
| pm | `wr_a43fsy6Wf-NJZo-b` | submitted | 2026-07-30T06:11:42.000Z | `task_ZqNE9_CZGd0EboI5` |

Nova-AX records the requested company/team verification scope as
active=1 and source=`nco`.

## Verification and anti-seed state before the new run

The original task is `reviewing`, with
verificationStatus=`pending`.
Nova-AX already has 1 prior run(s) and 1 prior
receipt(s) for this task; they are disclosed and are not treated as the requested
fresh run.

| Loop ID | Loop task | Status | Iteration | Latest run |
|---|---|---|---|---|
| `vloop_609edb32-eec5-4e5e-86ba-e9ece1d5b7ad` | `task_audit_6` | completed | 1/5 | `vrun_d3c624e7-3c71-413f-ab3f-07d7d4ea21c0` |

Open loops: 0. Completed loops have a matching approved terminal
attempt: true.

## Independent machine evidence

- NCO database quick_check: `ok`
- Nova-AX database quick_check: `ok`
- Fresh verification suite exit code: `0`
- Fresh verification suite duration: `12268 ms`
- Regression guard: `passed`

The submission uses file hashes, database rows, and executable test output. It
does not use a self-reported score, work journal, or LLM assertion as approval
evidence.
