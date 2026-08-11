# Stale-directive closeout — task_nMYHv2HLXN_i71iT (vloop_22ad1dd4)

- subjectTaskId: `task_nMYHv2HLXN_i71iT`
- companyId: `org_nco-triad-ultra`
- teamId: `team_triad-command-judge`
- loopId: `vloop_22ad1dd4-a7e3-4db7-8109-46677fcabeaf`
- directiveIdThatClosedTheLoop: `vdir_2514e2ca-e4b6-4769-ab69-27f68ca4d63d` (status=`completed`)
- primaryRunId: `vrun_4818f9de-c984-402f-8726-0114c4737176` (6/6 approved)
- primaryReceiptId: `vrcpt_cc46c920-89a2-4770-921b-87f6fe9857a8` (already NCO-consumed)
- observedAt: `2026-08-08T09:29:58.000Z`

## Why no new submission was made

The directive received this turn (제약/조치 목록: `req-source-task-produced-real-deliverable`,
`req-team-current-period-work-report-received`, `team-deliverable-completion: target not met`,
"반복=1") quotes this loop's **iteration-1** action snapshot verbatim. A fresh live re-query at the
start of this turn shows the loop moved past that snapshot two iterations ago and is now fully
closed:

- `GET :6300/api/verification/loops/vloop_22ad1dd4-a7e3-4db7-8109-46677fcabeaf` → `status=completed`,
  `currentIteration=3`, `latestRunId=vrun_4818f9de-c984-402f-8726-0114c4737176`,
  `updatedAt=2026-08-07T13:50:08.842Z`.
- `sqlite3 nova-ax.db` `verification_runs` for this task: `vrun_4818f9de` is `approved`,
  `passed_institutions=6`, `created_at=2026-08-07T13:50:08.838Z` — the two prior remediation
  attempts (`vrun_de0c35b8` 5/6, `vrun_205f6bbb` 5/6) and the original run (`vrun_0ade7085` 4/6)
  are all superseded.
- `verification_receipt_consumptions` row `vuse_ea5ac9da-9638-4a5c-a453-a768662e2b6f` shows receipt
  `vrcpt_cc46c920-89a2-4770-921b-87f6fe9857a8` already consumed at `2026-08-07T13:50:08.847Z` via
  `event_id=nco-audit-approved:task_nMYHv2HLXN_i71iT:1786110608844`.
- `GET :6200/api/tasks/task_nMYHv2HLXN_i71iT` (live, this turn) → `status=completed`.
- The loop-bound directive that actually drove iteration 3, `vdir_2514e2ca-e4b6-4769-ab69-27f68ca4d63d`,
  is itself `status=completed` as of the same timestamp. The only directive still carrying
  `subject_task_id=task_nMYHv2HLXN_i71iT` is `vdir_8f1a44c2-cf49-448e-90b3-853bad672e75`, and it is
  `status=cancelled` (retry budget exhausted, last updated `2026-08-06T04:18:37.965Z`) — not live.
- `verification_loops` scoped to `team_triad-command-judge` with `status IN
  (action_required, resubmitted)`: **0 rows**. No open remediation loop exists anywhere in this
  team's scope right now.

This matches `project_ax_remediation_directive_can_arrive_after_loop_completed`: a remediation
directive generated from a rejected run can be dispatched, then arrive at this session only after a
*later* iteration already closed the loop. Per that finding and
`project_ax_duplicate_completion_replay_requeues_directive` / `project_ax_never_rerun_submit_for_exit_code`,
submitting a new verification run or a new `POST /api/activity` `task_complete` against an
already-`completed` subject with an already-consumed receipt would not accomplish the directive's
goal — it would either 409 (run submission against a non-`action_required`/`resubmitted` loop) or
replay a stale completion event, which is the exact failure mode those two memories document. No
such call was made this turn.

## Work-report obligation snapshot (informational, not fabricated)

As of this observation, `nco.db.work_reports` for the current period
(`due_at=2026-08-08T09:00:00.000Z`): `org_nco-triad-ultra` → `submitted`
(`wr_u7j0Zr3itFF5EFlT`, `submitted_at=2026-08-08T08:41:52.000Z`); `team_triad-command-judge` →
`pending` (`wr_1aq4SwRMXb49kus4`). This audit does not submit any work report on the team's behalf.
The `req-team-current-period-work-report-received` failure named in the stale directive text was
resolved by the goal institution's own iteration-3 decision (`vrun_4818f9de`, 6/6) — this session
did not re-adjudicate that institution.

## Conclusion

No mutating action was taken. `vloop_22ad1dd4-a7e3-4db7-8109-46677fcabeaf` is closed
(`status=completed`), its receipt is consumed, and `task_nMYHv2HLXN_i71iT` is `status=completed` in
NCO — all confirmed by direct re-query this turn, not carried over from a prior report. The
directive that triggered this turn is a late-arriving snapshot of already-superseded state; this
report documents that finding rather than manufacturing a new submission against a subject that is
no longer waiting for verification.

## 검증 영수증
- [변경] 코드/데이터 변경 없음 — 신규 파일은 본 재검증 증거(`t1-snapshot.json`, 본 보고서)뿐
- [검증방법] `curl :6300/api/verification/loops/<loopId>` 라이브 재조회 + `curl :6200/api/tasks/<taskId>`
  라이브 재조회 + `sqlite3` `nova-ax.db`(`verification_runs`, `verification_receipt_consumptions`,
  `verification_directives`, `verification_loops`) 및 `nco.db`(`work_reports`) 직접 재조회, 모두
  이번 turn 내 실행 (lsof로 리스닝 PID가 연 실제 db 파일 확인 후)
- [등급] T1 (라이브 HTTP 응답 본문 + DB 직접 재조회, 캐시/메모리 인용 없음)
- [Gap] 100% — 이 턴의 유일한 유효 조치는 "제출하지 않는 것"이며, 그 판단에 필요한 모든 라이브
  신호(루프 status, run 이력, 영수증 소비, NCO task status, 팀 스코프 열린 루프 수)를 확인함
- [미검증항목] 없음
- [자동재진행] done — 이 loop/task에 대해 남은 조치 없음; 스코프 내 다른 열린 루프 0건 확인됨
