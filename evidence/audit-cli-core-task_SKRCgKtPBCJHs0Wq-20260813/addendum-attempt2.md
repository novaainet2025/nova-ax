# Addendum to audit-report.md — task_SKRCgKtPBCJHs0Wq

`audit-report.md` in this directory is the artifact whose hash is embedded
in `verification-response.json`'s `evidenceRefs` and in
`verification_runs.artifact_json` for `vrun_4cfa3191-...`. It must not be
modified post-approval. This addendum is a separate file so that
`audit-report.md` continues to reproduce its submitted hash byte-for-byte.

## Addendum — directive re-dispatch attempt 2 (2026-08-13T09:23:00Z recheck)

지시(`vdir_cf82092f-b35f-4177-893f-5061853b80f3`)가 재발화했다: `attempt_count`가
`1→2`로 진행(`dispatched_at=2026-08-13T09:18:51.297Z`), attempt-1 워커
(`task_8xIRnVcAqTdUPqOQ`)가 `2026-08-13 09:17:34`에 완료 상태에 도달한 직후 새 워커
`task_Z7qH_rnCM49jj9MQ`(이 세션)를 스폰했다 — 상세는
`directive-status-recheck-attempt2.json`. 라이브 `nova-ax.db`(lsof로 :6300
PID 오픈 파일에서 확인한 실제 경로, repo `db/` 아님 —
`project_ax_live_db_path_differs_from_repo_db`)를 sqlite3로 직접 재조회한 결과,
attempt 1 결박 이후 완전히 무변화:

- 대상 `task_SKRCgKtPBCJHs0Wq`: 여전히 `status=completed`, `verificationStatus=approved`,
  동일 `verificationReceiptId`(`vrcpt_d3371aa0-...`)/`verificationApprovedAt`
  (`2026-08-13T09:15:46.042Z`).
- `verification_runs`: 여전히 정확히 **1**건(`vrun_4cfa3191-...`, 6/6, approved).
- `verification_receipt_consumptions`: 여전히 정확히 **1**건.
- `verification_loops`: 여전히 0건.
- `activity_log`: attempt 1 이후 새 행 없음(마지막 행 여전히 `task_complete`@09:15:46.038Z,
  이어지는 `verification_rejected`@09:15:46.047Z는 결박과 동시 타임스탬프의
  completion-bridge 중복 replay 부산물 — F9/`project_ax_completion_bridge_churn_distinct_from_audit_run_churn`
  과 동일 메커니즘).
- `src/core/verification-authority.ts`의 `reconcileDispatchedDirectives`는
  워커 태스크(`row.task_id`)만 조회하고 `row.subject_task_id`는 보지 않음 — 같은
  회사/팀 범위에서 이미 여러 차례(task_t-KeKNhRM-nYw7TD attempts 2-5,
  task_tLhHfKzHHstFT7Kx attempts 2-5) 관측된 동일 메커니즘의 반복
  (`project_ax_directive_requeue_checks_worker_task_not_subject`).

**결정:** 재제출하지 않는다. NCO `POST /api/tasks/task_SKRCgKtPBCJHs0Wq/verification`도
호출하지 않는다 — 대상은 attempt 1에서 이미 `verificationReceiptId=vrcpt_d3371aa0-...`로
완료 결박되어 있으며, 지금 다시 제출하면 이미 결박된 대상에 대한 중복 완료 replay가 되어
지시를 되살릴 뿐이다(`project_ax_duplicate_completion_replay_requeues_directive`). 구조적
수정(`reconcileDispatchedDirectives`가 워커 대신 대상 상태를 확인하도록)은 이 감사 지시의
범위를 벗어난 nova-ax 소스 변경 사항이다.
