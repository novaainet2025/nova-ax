# Post-submission addendum — audit-induced artifact

This file is **not** part of the bundle bound to `vrun_891bb42d-df71-4691-909d-eafa57022d93`.
The bound artifact `audit-report.md` (sha256 `19ff971f…`) is left byte-identical to what the six
institutions observed. Everything below happened *after* that run was approved and is recorded
here rather than by editing the sealed artifact.

## What happened

Binding sequence, all timestamps UTC from `verification_audit`:

| time | event | meaning |
|---|---|---|
| 23:25:50.719 | `verification_approved` | run `vrun_891bb42d`, 6/6 |
| 23:26:26.987 | `completion_accepted` | receipt `vrcpt_4bc3b757` consumed as `vuse_e174b3ea` — **the binding** |
| 23:26:50.706 | `completion_rejected` | reuse probe, `"verification receipt has already been consumed"` |
| 23:26:50.706 | `completion_audit_queued` | **side effect of the probe** |

To verify the consumption at T1 rather than trusting the `200 OK`, the same receipt was replayed
once and correctly returned `409 already been consumed`. That is the intended proof — but the
rejected replay is itself logged as a `completion_rejected` event carrying `directiveQueued: true`,
which re-queued directive `vdir_458d2d17` (`attempt_count` 3 → 4) and stamped its `last_error`
with `verification receipt has already been consumed`.

## Assessment

- **The binding is unaffected.** `verification_receipt_consumptions` holds exactly one row for this
  receipt (`vuse_e174b3ea`, event `ax-audit-techport04-assertions:task_lhKDGqrtaro54WZk:1785453986974`),
  and `completion_accepted` precedes the probe by 24 seconds.
- **`vdir_458d2d17` was already queued before this audit began** (created 23:58:05.974 the prior
  hour, `attempt_count` 3, subject `task_lhKDGqrtaro54WZk`). The probe did not create it; it
  incremented one attempt and overwrote `last_error`.
- **No remediation loop was opened**: `verification_loops` has 0 rows for `task_lhKDGqrtaro54WZk`
  and 0 open rows for the team, so receipt consumption was never at risk of being blocked.
- The ledger is append-only; nothing was deleted to tidy this up.

## Lesson

The T1 reuse probe is a real verification step, but on this authority a rejected completion event
is not inert — it re-queues the subject's completion-audit directive. A future audit that wants the
same proof without the side effect should read `verification_receipt_consumptions` for the
UNIQUE-constrained `receipt_id` row directly instead of replaying the event.
