# Addendum to audit-report.md — task_tLhHfKzHHstFT7Kx

`audit-report.md` in this directory is the artifact whose hash is embedded
in `verification-response.json`'s `evidenceRefs` and in
`verification_runs.artifact_json` for `vrun_3cd7f349-...`. It must not be
modified post-approval. This addendum is a separate file so that
`audit-report.md` continues to reproduce its submitted hash byte-for-byte.

## Addendum — directive re-dispatch attempt 2 (2026-08-13T08:24:30Z recheck)

지시(`vdir_92d126a7-508e-40f6-83d4-1a1416bd3e63`)가 재발화했다: `attempt_count`가
`1→2`로 진행(`dispatched_at=2026-08-13T08:22:51.243Z`), attempt-1 워커가 완료
상태에 도달한 직후 새 워커 `task_k_gghqMCMMWlFGhs`(이 세션)를 스폰했다 — 상세는
`directive-status-recheck-attempt2.json`. 라이브 `nova-ax.db`(lsof로 :6300
PID 72249의 오픈 파일에서 확인한 실제 경로, repo `db/` 아님 —
`project_ax_live_db_path_differs_from_repo_db`)를 sqlite3로 직접 재조회한 결과,
attempt 1 결박 이후 완전히 무변화:

- 대상 `task_tLhHfKzHHstFT7Kx`: 여전히 `status=completed`, `verificationStatus=approved`,
  동일 `verificationReceiptId`(`vrcpt_84205236-...`)/`verificationApprovedAt`
  (`2026-08-13T08:15:08.420Z`).
- `verification_runs`: 여전히 정확히 **1**건(`vrun_3cd7f349-...`, 6/6, approved).
- `verification_receipt_consumptions`: 여전히 정확히 **1**건.
- `verification_loops`: 여전히 0건.
- `activity_log`: attempt 1 이후 새 행 없음(마지막 행 여전히 `task_complete`@08:15:08).
- `src/core/verification-authority.ts:1698-1716`의 `reconcileDispatchedDirectives`는
  워커 태스크(`row.task_id`)만 조회하고 `row.subject_task_id`는 보지 않음 — 이번 회사/팀
  범위에서 같은 실행 안에 이미 두 번(task_t-KeKNhRM-nYw7TD attempts 2-5,
  task_tLhHfKzHHstFT7Kx attempt 2) 관측된 동일 메커니즘.

**결정:** 재제출하지 않는다. NCO `POST /api/tasks/task_tLhHfKzHHstFT7Kx/verification`도
호출하지 않는다 — 대상은 attempt 1에서 이미 `verificationReceiptId=vrcpt_84205236-...`로
완료 결박되어 있으며, 지금 다시 제출하면 이미 결박된 대상에 대한 중복 완료 replay가 되어
지시를 되살릴 뿐이다(`ax_duplicate_completion_replay_requeues_directive`). 구조적 수정
(`reconcileDispatchedDirectives`가 워커 대신 대상 상태를 확인하도록)은 이 감사 지시의
범위를 벗어난 nova-ax 소스 변경 사항이다.
