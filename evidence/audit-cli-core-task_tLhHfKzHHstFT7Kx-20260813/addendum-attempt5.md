# Addendum to audit-report.md — task_tLhHfKzHHstFT7Kx

`audit-report.md` in this directory is the artifact whose hash is embedded
in `verification-response.json`'s `evidenceRefs` and in
`verification_runs.artifact_json` for `vrun_3cd7f349-...`. It must not be
modified post-approval. This addendum is a separate file so that
`audit-report.md` continues to reproduce its submitted hash byte-for-byte.

## Addendum — directive re-dispatch attempt 5 (2026-08-13T08:53:20Z recheck)

지시(`vdir_92d126a7-508e-40f6-83d4-1a1416bd3e63`)가 네 번째로 재발화했다:
`attempt_count`가 `4→5`로 진행(`dispatched_at=2026-08-13T08:52:51.292Z`),
attempt-4 워커(`task_AJrFDtfsCJX0Tvos`, 그 attempt의 감사 세션 자신)가 종료
상태에 도달한 직후 새 워커 `task_pxAqTP8Ry838c-VT`(이 세션)를 스폰했다 —
상세는 `directive-status-recheck-attempt5.json`. 라이브 `nova-ax.db`를
sqlite3로 직접 재조회한 결과, attempt 1 결박 이후 완전히 무변화:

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
  조회하고 `row.subject_task_id`는 보지 않음 — attempt 2, 3, 4에 이어 네
  번째 동일 메커니즘 관측.

**결정:** 재제출하지 않는다. NCO
`POST /api/tasks/task_tLhHfKzHHstFT7Kx/verification`도 호출하지 않는다 —
대상은 attempt 1에서 이미 `verificationReceiptId=vrcpt_84205236-...`로
완료 결박되어 있으며, 지금 다시 제출하면 이미 결박된 대상에 대한 중복
완료 replay가 되어 지시를 되살릴 뿐이다
(`ax_duplicate_completion_replay_requeues_directive`). self-consume도
구조적으로 불가능하다 — `verification_receipt_consumptions.receipt_id`는
UNIQUE 제약이고 `vrcpt_84205236-...`는 이미 소비 행
(`vuse_f1877847-...`)을 가지고 있어 소비할 미소비 영수증 자체가 없다.
구조적 수정(`reconcileDispatchedDirectives`가 워커 대신 대상 상태를
확인하도록)은 이 감사 지시의 범위를 벗어난 nova-ax 소스 변경 사항이다.

**이번 attempt에서 새로 확인한 사실 — 이 루프는 여기서 끝난다.**
`VERIFICATION_DIRECTIVE_MAX_ATTEMPTS`는 기본값 **5**
(`verification-authority.ts:37-38`, `AX_VERIFICATION_DIRECTIVE_MAX_ATTEMPTS`
환경변수 오버라이드 없음 — 라이브 PM2 프로세스(`nova-ax`, pid 72249)의
`ps eww`/`pm2 env` 둘 다 grep 결과 0건으로 확인). 현재
`vdir_92d126a7-...`의 `attempt_count=5`로 이미 상한에 도달했다.
`reconcileDispatchedDirectives`(라인 1747-1791)는
`attemptCount >= VERIFICATION_DIRECTIVE_MAX_ATTEMPTS`이면 재발화 대신
`exhaustDirective`를 호출해 `status='cancelled'`로 전환한다(라인
1676-1681) — reconcile 루프 자신의 `WHERE status='dispatched'` 조건에
더는 걸리지 않는 터미널 상태다. 즉 이 attempt-5 워커
(`task_pxAqTP8Ry838c-VT`, 이 세션)가 종료 상태에 도달하면 다음 reconcile
패스는 attempt 6을 재발화하지 않고 지시를 cancel/exhaust한다. attempt
2~4의 addendum은 이 상한 존재 여부를 확인하지 않았다 — 이번 attempt가
기여하는 유일한 새 사실이다.
