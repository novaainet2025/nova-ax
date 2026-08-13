# Addendum to audit-report.md — task_tLhHfKzHHstFT7Kx (attempt 3)

`audit-report.md` in this directory remains the artifact whose hash is
embedded in `verification-response.json`'s `evidenceRefs` and in
`verification_runs.artifact_json` for `vrun_3cd7f349-...`. It is not
touched here; this is a separate addendum file.

## Addendum — directive re-dispatch attempt 3 (2026-08-13T08:31Z recheck)

The directive (`vdir_92d126a7-508e-40f6-83d4-1a1416bd3e63`) fired a third
time: `attempt_count` is now `3` (`dispatched_at=2026-08-13T08:30:51.225Z`),
spawning a new worker task `task_UWPgameZvGznNI24` — which is this very
audit session (`status=running` at time of check). This is the identical
mechanism already documented for attempt 2 in `addendum-attempt2.md`:
`reconcileDispatchedDirectives` (`src/core/verification-authority.ts:1698-1716`)
polls the worker task's status, not `subject_task_id`; once the attempt-2
worker reached a terminal status, the poller requeued the directive.

Re-querying the live `nova-ax.db` (path confirmed via `lsof` on the :6300
listener, PID 72249 — `project_ax_live_db_path_differs_from_repo_db`)
directly with sqlite3, everything is unchanged since attempt 1's bind:

- Subject `task_tLhHfKzHHstFT7Kx`: still `status=completed`,
  `verificationStatus=approved`, same `verificationReceiptId`
  (`vrcpt_84205236-c446-4e5a-99b8-796d8eee48ea`) and `verificationApprovedAt`
  (`2026-08-13T08:15:08.420Z`).
- `verification_runs`: still exactly **1** row (`vrun_3cd7f349-...`, 6/6,
  approved, `created_at=2026-08-13T08:15:08.376Z`).
- `verification_receipt_consumptions`: still exactly **1** row
  (`vuse_f1877847-...`, `consumed_at=2026-08-13T08:15:08.417Z`).
- `verification_loops` for this task: still 0 rows.
- `activity_log`: the most recent `task_complete` for this subject is still
  the single `nco-audit-approved:task_tLhHfKzHHstFT7Kx:1786608908411` row
  at `2026-08-13T08:15:08`; no new completion event since.

Full snapshot: `directive-status-recheck-attempt3.json`.

**Decision:** do not resubmit. Do not call NCO
`POST /api/tasks/task_tLhHfKzHHstFT7Kx/verification` — the subject is
already completion-bound from attempt 1 with `verificationReceiptId=
vrcpt_84205236-...`; resubmitting now would be a duplicate-completion
replay against an already-bound subject, which only requeues the directive
again (`project_ax_duplicate_completion_replay_requeues_directive`). The
structural fix (making `reconcileDispatchedDirectives` check subject status
instead of worker status) is outside this audit directive's scope — it is
a nova-ax source change, not an audit action.
