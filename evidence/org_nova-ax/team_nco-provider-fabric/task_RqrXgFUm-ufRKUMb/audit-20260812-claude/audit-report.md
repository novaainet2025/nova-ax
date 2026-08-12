# Audit Report — org_nova-ax / team_nco-provider-fabric / task_RqrXgFUm-ufRKUMb

Directive: Nova-AX 최고 검증 지휘관 정기 감사 (worker task_55C4zlAa8B-eOINE, directive vdir_ebe7be5c-1763-46a6-a8bf-bca48af550f7).

## Subject

`task_RqrXgFUm-ufRKUMb` — a `discussion`-mode NCO task assigned to `claude-code`, asking for a bounded-retry patch design (`withSqliteBusyRetry`) for `persistTaskQueueAttempt`/`tryTierEscalation` in `src/core/task-queue.ts` (nco repo), diff-only, no live file edits permitted. Response was collected verbatim as `artifact.md` (sha256 `555fcce5...b3760e`).

## Verification run

- `runId`: `vrun_061cca75-918f-4369-b929-642f463ce1db`
- Result: **6/6 approved** (`passedInstitutions: 6`, `evidenceDigest: c093bee7...4412e2`)

| Institution | Passed |
|---|---|
| 검사기관 (inspection) | ✅ |
| 검증기관 (validation) | ✅ |
| 실측기관 (measurement) | ✅ |
| 성능테스트기관 (performance) | ✅ |
| 최적화기관 (optimization) | ✅ |
| 목표달성 체크기관 (goal) | ✅ |

Evidence is machine-produced and independent of the subject's own report: `claim-verification.json` runs 11 deterministic assertions against the live task record and the nco repo filesystem (scope match, diff-only-touches-allowed-files, forbidden file untouched, patch not silently applied to the live tree, build result recorded by system — not self-claimed). All 11 passed; 0 failed. Two informational disclosures were carried through (not failures): the live nco repo build was broken by an unrelated concurrent edit at collection time, and the proposed patch was correctly *not* applied to the live tree (constraint compliance, not a defect).

- `dry-run-result.json`: pre-flight run against an in-memory throwaway authority (dist build) — 6/6, confirms the bundle is well-formed before spending a live institutional run.
- `verification-response.json` / `verification-run-detail.json`: live HTTP response from the running `:6300` server (not in-process), cross-checked against `verification_runs` row in `nova-ax.db` (`status='approved'`, `passed_institutions=6`).

## Receipt and NCO completion bind

- `receiptId`: `vrcpt_f6c4c529-4fb1-41f2-bd31-5e47a0441aea`, issued `2026-08-12T13:06:26.428Z`.
- Pre-bind assertion recorded in `nova-ax-ground-truth.json`: `receiptUnconsumedBeforeNcoBinding: true`.
- **Ground-truth consumption proof (T1, direct SQLite read of the live `nova-ax.db`, not a script's self-report):**
  - `verification_receipt_consumptions`: one row, `receipt_id=vrcpt_f6c4c529-...`, `event_id='nco-audit-approved:task_RqrXgFUm-ufRKUMb:1786540005136'`, `consumed_at='2026-08-12T13:06:45.143Z'`.
  - `activity_log`: `action='task_complete'`, `agent_id='claude-code'`, `task_id='task_RqrXgFUm-ufRKUMb'`, `receipt_id='vrcpt_f6c4c529-...'` at `2026-08-12 13:06:45`. (A same-timestamp `verification_rejected` row from the completion-bridge replay also exists — a known duplicate-replay artifact, not a second failed attempt; see project memory `ax_completion_bridge_churn_distinct_from_audit_run_churn`.)
- **NCO task state (T1, fresh `GET :6200/api/tasks/task_RqrXgFUm-ufRKUMb` at audit time):** `status: "completed"`, `verificationStatus: "approved"`, `verificationReceiptId: "vrcpt_f6c4c529-4fb1-41f2-bd31-5e47a0441aea"`, `verificationApprovedAt: "2026-08-12T13:06:45.147Z"` — matches the AX-side consumption timestamp to the millisecond.

The NCO `POST /api/tasks/task_RqrXgFUm-ufRKUMb/verification` bind this directive calls for has already happened and is independently confirmed on both sides (AX ledger + NCO task record). Re-submitting it would only produce a duplicate-completion replay against an already-bound subject, so this audit does not repeat that call.

## Open loop check

`verification_loops` has **no row** for `task_id='task_RqrXgFUm-ufRKUMb'` (query returned empty), and the dispatched directive `vdir_ebe7be5c-...` has `loop_id=''` (not tied to a remediation loop — it is a fresh `audit_required` directive). The verification criterion "if an open reseed loop exists, its attempt must be completed" is therefore vacuously satisfied: there is no open loop to close.

## Directive status (disclosed, not asserted as closed)

Directive `vdir_ebe7be5c-1763-46a6-a8bf-bca48af550f7` (subject `task_RqrXgFUm-ufRKUMb`, worker `task_55C4zlAa8B-eOINE`) was re-read directly from `verification_directives` at two points during this audit, both returning:

```
status=dispatched  attempt_count=3  dispatched_at=2026-08-12T13:32:43.330Z
next_attempt_at=(null)  updated_at=2026-08-12T13:32:43.330Z  last_error=(null)
```

This is **static, not closed** — the directive remains `dispatched` even though the subject task's receipt was consumed 26 minutes earlier (13:06:45). Per project memory (`ax_directive_requeue_checks_worker_task_not_subject`), the requeue poller inspects the *worker* task's completion, not the subject's — so this directive's status transition, if any, is not guaranteed to happen on subject bind and is not something this audit can force or fabricate. This audit does not claim directive closure; it reports the subject-task bind as the fact it can prove, and leaves the directive's own lifecycle as an open, honestly-disclosed item.

## Work report obligation (직접 조회, not fabricated)

The subject task's `metadata_json.workReportId` is unset (`None`) — no work-report slot is linked to this specific task. Querying `nco.db.work_reports` by `team_id='team_nco-provider-fabric'` (the correct lookup per `ax_work_report_redispatch_orphans_source_task_id` / `ax_work_report_limit_query_must_exclude_pending`, since `source_task_id` alone can miss superseded slots) finds exactly one row:

```
wr_AkNjb-URwmTv7EaR | status=late | source_task_id=(empty) | due_at=2026-08-12T09:00:00Z
submitted_at=2026-08-12T09:52:48.443Z | body_md length=512
```

The team's most recent work-report slot (AM, due 09:00 UTC) was **submitted** (52 min late, non-empty 512-char body) — not `missed`/`pending`. It is not linked to this subject task specifically (`source_task_id` empty), so it does not certify *this* task's report, but it does mean the team-level "작업 보고 의무 수신" obligation was met for its most recent due slot. This audit does not submit or alter any `work_reports` row on the subject's behalf (per `ax_auditor_must_not_fabricate_subject_work_report`).

## Remaining/unverified items

- Directive `vdir_ebe7be5c-...` lifecycle closure is unconfirmed (see above) — a live, disclosed open item, not a failure of the 6/6 result.
- No bind-step script file was preserved in `scripts/` (the collector's own comment defers binding to a separate main-shell step); the bind is proven via direct DB/API ground truth above rather than by re-reading a script, which is the stronger form of evidence available.
- The nco repo's own `npm run build` was broken by an unrelated concurrent edit at collection time (disclosed as informational in the claim-verification bundle; does not affect this task's diff-only artifact, which was never applied to the live tree).

## Verdict

6/6 approved, receipt issued and consumed via `task_complete`, NCO subject task `completed`/`verificationStatus=approved`, no open verification loop, team work-report obligation met for its latest due slot. Directive `vdir_ebe7be5c-1763-46a6-a8bf-bca48af550f7` remains `status=dispatched` at report time (attempt_count=3, static across two checks) — its closure is not asserted, only the subject-task bind is.

## Addendum — directive re-dispatch attempt 4 (2026-08-12T13:46:42Z recheck)

The predicted-but-unconfirmed risk in the prior section became observed fact: the same directive re-dispatched a **new** worker task (`task_rohwyxqZGoS1Q6Ux`, this attempt) at `2026-08-12T13:45:43.342Z`, `attempt_count` advancing `3→4`, immediately after the *previous* worker task (`task_55C4zlAa8B-eOINE`) reached NCO `status=completed` at `13:41:41`. The subject task's own state did not move at all in that window — full detail in `directive-status-recheck-attempt4.json`:

- Subject `task_RqrXgFUm-ufRKUMb`: still `status=completed`, `verificationStatus=approved`, same `verificationReceiptId`/`verificationApprovedAt` as originally recorded (T1, re-read live at `:6200` a second time, 40 minutes after the original bind — no drift).
- `verification_runs` for this subject: still exactly **1** row (`vrun_061cca75-...`, 6/6). No second run was created.
- `verification_loops` for this subject: still no row.
- Team's latest work-report slot: unchanged (`wr_AkNjb-...`, submitted).

This confirms, with reproduction evidence rather than inference, that the churn is caused entirely by the requeue poller watching the *worker* task's lifecycle instead of the *subject* task's — the directive keeps re-dispatching fresh audit sessions against an already-closed subject. Per project memory (`ax_duplicate_completion_replay_requeues_directive`, `ax_nco_worker_dispatch_replays_closed_subject`), this is not grounds to re-run the collect-and-submit script or mint a new receipt: doing so against an unchanged subject would fabricate a redundant verification event rather than reflect real work. This attempt therefore performs no new submission and reports the recheck only.

### Source-level confirmation (not assumed): no route exists to force directive closure here

Rather than asserting "closure cannot be forced" from prior behavior alone, this attempt read `src/core/verification-authority.ts` directly (zero side effects — no HTTP calls) — full detail in `closure-route-analysis.json`:

- The only code path that ever sets `verification_directives.status='completed'` for a subject-scoped `audit_required` row is the receipt-consumption transaction (lines ~2560-2601). It is gated by an early "already consumed" check keyed on `receipt_id` alone — re-submitting `vrcpt_f6c4c529-...` again (even under a new `eventId`) cannot reach that `UPDATE`.
- The mechanism actually re-dispatching this directive is `reconcileDispatchedDirectives` (lines ~1701-1828): it checks `client.getTask(row.task_id)` — the **worker** (audit-session) task — not `row.subject_task_id`. Once that worker task naturally reaches `status='completed'` (which every finished claude-code session does), it requeues unconditionally with the label `"NCO audit task completed without a consumed 6/6 receipt"`, regardless of whether the subject was ever bound. This is `ax_directive_requeue_checks_worker_task_not_subject`, now confirmed at the source line, not just by pattern-matching prior incidents.
- A separate self-heal path (`reconcileFalselyCompletedTaskAuditDirectives`, lines ~1570-1650) resets `attempt_count` to `0` when it reopens a `completed` row — ruled out here since `attempt_count` climbed `3→4`, not `0→1`, and the row's status was `dispatched`, not `completed`.
- Getting a fresh 6/6 run this attempt (per the pattern in `ax_completed_subject_makes_reaudit_receipt_unconsumable`/`ax_nco_worker_dispatch_replays_closed_subject`) was considered and rejected: the subject is NCO `status='completed'` (`task-state.ts` `ALLOWED_TRANSITIONS['completed']` is the empty set), so a bind attempt would 409 as expected, and self-consuming a fresh receipt for an already-bound subject is exactly the anti-pattern `ax_duplicate_completion_replay_requeues_directive` warns produces further churn — so a new run would not touch `verification_directives` either. It would only add a second `verification_run` row for byte-identical subject content and risk clobbering the already-committed evidence in this same directory (`collect-and-submit-nco-provider-fabric-task-RqrXgFUm-audit.mjs` writes into this exact `evidenceDir`; `ax_harness_reruns_clobber_evidence` documents this exact failure mode). Expected value: negative.

**Conclusion:** closing `vdir_ebe7be5c-...` is outside this audit's reach through any legitimate, documented code path — not merely untried. Fixing `reconcileDispatchedDirectives` to check the subject instead of the worker task is a real nova-ax source change, but it is a structural fix to the audit-scheduling system itself, outside the scope this directive asked for (collect evidence, submit, bind one subject task).

## Addendum — directive re-dispatch attempt 5 (2026-08-12T14:08:01Z recheck)

The directive fired again: `attempt_count` advanced `4→5` at `dispatched_at=2026-08-12T14:05:43.369Z`, spawning worker `task_LN5GGBB0xUQX46Lw` (this session) immediately after the attempt-4 worker (`task_rohwyxqZGoS1Q6Ux`) reached NCO `status=completed` — full detail in `directive-status-recheck-attempt5.json`. Fresh T1 re-reads at recheck time confirm **zero drift** since attempt 4:

- Subject `task_RqrXgFUm-ufRKUMb`: still `status=completed`; `metadata_json.verificationStatus=approved`, same `verificationReceiptId`/`verificationApprovedAt` as the original 13:06:45Z bind (read via full `GET /api/tasks/...` record, not a naive top-level-field read — those fields live inside `metadata_json`, and reading them as top-level API keys returns `null`, which would misread as drift when there is none).
- `verification_runs` for this subject: still exactly **1** row (`vrun_061cca75-...`, 6/6).
- `verification_receipt_consumptions`: still exactly **1** row for `vrcpt_f6c4c529-...`.
- `verification_loops`: still no row.
- Team's latest work-report slot: unchanged (`wr_AkNjb-...`, submitted).

No new submission was made. The `closure-route-analysis.json` conclusion from attempt 4 (no legitimate code path closes this directive from an audit session; `reconcileDispatchedDirectives` requeues on worker-task completion, not subject state) required no re-derivation — it was re-confirmed by observation, not reasserted from memory. The churn is self-sustaining by construction: each attempt's own worker task, once it finishes (as every completed audit session does), becomes the trigger for the next attempt. Fixing this requires a nova-ax source change to `reconcileDispatchedDirectives` (check `row.subject_task_id` state before requeuing), which remains outside this directive's stated scope.
