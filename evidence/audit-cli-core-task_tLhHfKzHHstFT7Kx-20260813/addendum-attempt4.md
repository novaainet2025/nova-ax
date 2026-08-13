# Addendum to audit-report.md — task_tLhHfKzHHstFT7Kx

`audit-report.md` in this directory is the artifact whose hash is embedded
in `verification-response.json`'s `evidenceRefs` and in
`verification_runs.artifact_json` for `vrun_3cd7f349-...`. It must not be
modified post-approval. This addendum is a separate file so that
`audit-report.md` continues to reproduce its submitted hash byte-for-byte.

## Addendum — directive re-dispatch attempt 4 (2026-08-13T08:47:00Z recheck)

지시(`vdir_92d126a7-508e-40f6-83d4-1a1416bd3e63`)가 세 번째로 재발화했다:
`attempt_count`가 `3→4`로 진행(`dispatched_at=2026-08-13T08:41:51.234Z`),
attempt-3 워커(`task_UWPgameZvGznNI24`)가 종료 상태에 도달한 직후 새 워커
`task_AJrFDtfsCJX0Tvos`(이 세션)를 스폰했다 — 상세는
`directive-status-recheck-attempt4.json`. 라이브 `nova-ax.db`를 sqlite3로
직접 재조회한 결과, attempt 1 결박 이후 완전히 무변화:

- 대상 `task_tLhHfKzHHstFT7Kx`: 여전히 `status=completed`,
  `verificationStatus=approved`, 동일 `verificationReceiptId`
  (`vrcpt_84205236-...`)/`verificationApprovedAt`(`2026-08-13T08:15:08.420Z`).
- `verification_runs`: 여전히 정확히 **1**건(`vrun_3cd7f349-...`, 6/6, approved).
- `verification_receipt_consumptions`: 여전히 정확히 **1**건.
- `verification_loops`: 여전히 0건.
- `activity_log`: attempt 1 이후 새 행 없음(마지막 행 여전히
  `task_complete`@08:15:08).
- `src/core/verification-authority.ts:1698-1716`의
  `reconcileDispatchedDirectives`는 여전히 워커 태스크(`row.task_id`)만
  조회하고 `row.subject_task_id`는 보지 않음 — attempt 2, 3에 이어 세 번째
  동일 메커니즘 관측.

**결정:** 재제출하지 않는다. NCO
`POST /api/tasks/task_tLhHfKzHHstFT7Kx/verification`도 호출하지 않는다 —
대상은 attempt 1에서 이미 `verificationReceiptId=vrcpt_84205236-...`로
완료 결박되어 있으며, 지금 다시 제출하면 이미 결박된 대상에 대한 중복
완료 replay가 되어 지시를 되살릴 뿐이다
(`ax_duplicate_completion_replay_requeues_directive`). 구조적 수정
(`reconcileDispatchedDirectives`가 워커 대신 대상 상태를 확인하도록)은
이 감사 지시의 범위를 벗어난 nova-ax 소스 변경 사항이다.
