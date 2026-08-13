# 검증 제출 및 결박 결과 (attempt 1, 2026-08-13T11:14:19Z)

audit-report.md은 제출 시점 해시로 고정되어 있으며(이 파일은 그 이후 변경되지 않음, sha256=a7031a0b18d40abaf2059ae8dcaae65de5095c91833b8e8329ead2bce11ff52d), 아래 결박 결과는 별도 파일로 부기한다(hash drift 방지).

- `runId`: `vrun_74377f30-150b-4a13-9d7b-c856482ca8f7` — 6/6 institutions approved (inspection·validation·measurement·performance·optimization·goal 전부 `passed:true`, `verification-response.json` 참조).
- `receiptId`: `vrcpt_a4974359-3f77-42fb-ad2a-073d08aabd9f`.
- **결박 증거 (T1, AX `activity_log` 직접 조회, `receipt_id` 매칭):** `action='task_complete'`, `agent_id='claude-code-audit'`, `created_at='2026-08-13 11:14:19'`. 동일 타임스탬프에 `verification_rejected`(agent_id=claude-code) 행도 존재하는데, 이는 completion-bridge 중복 replay로 알려진 부산물이며 별도의 실패 시도가 아니다(`project_ax_completion_bridge_churn_distinct_from_audit_run_churn`).
- **소비 증거 (T1, `verification_receipt_consumptions` 직접 조회):** 정확히 1건 — `id=vuse_f2e3f064-123e-4c00-9998-7bd81abf768d`, `event_id='nco-audit-approved:task_ybQg8PdY50cUCq1k:1786619659722'`, `consumed_at='2026-08-13T11:14:19.726Z'`.
- **NCO 대상 태스크 상태 (T1, live `GET :6200/api/tasks/task_ybQg8PdY50cUCq1k` 및 `tasks.metadata_json` 직접 조회):** `status: "completed"`, `completed_at: "2026-08-13 11:14:19"`, `verificationStatus: "approved"`, `verificationReceiptId: "vrcpt_a4974359-..."`, `verificationApprovedAt: "2026-08-13T11:14:19.729Z"` — AX 측 소비 시각과 밀리초 단위로 일치.

## 검증기준 최종 대조

- "Nova-AX의 새 검증 실행이 6/6 approved" — 충족 (`vrun_74377f30-...`, 6/6).
- "열린 반시드 루프가 있으면 해당 loop attempt가 completed" — `verification_loops`에 이 task_id 행이 결박 이후에도 0건(F8 근거 유지, 닫을 루프 자체가 없음)이므로 공허하게 충족.

## 주의 — directive 재발화 예상 (자동 재진행 아님)

결박 직후 `vdir_f8735468-724a-4802-bcd7-93b070791da8`의 status가 `dispatched`→`queued`로 전환됐다(attempt_count=1 그대로, subject_task_id는 이미 `completed`). 워커 태스크(`task__4r7jvkKnhN-u_h0`, 이 감사 세션 자신)가 여전히 `running`이므로, `reconcileDispatchedDirectives`가 워커 태스크만 검사해(`subject_task_id` 아님) 재발화할 가능성이 높다(`project_ax_directive_requeue_checks_worker_task_not_subject`). 이미 결박된, 변화 없는 대상에 재제출하면 중복 `verification_run`을 날조하고 새 반시드 루프를 열 위험이 있다. MAX_ATTEMPTS=5로 유한하다(`project_ax_requeue_churn_bounded_by_max_attempts`). 후속 attempt가 발화하면: (1) 위 T1 쿼리들을 재실행해 대상 상태·소비 원장이 attempt 1 이후 불변임을 확인 (2) 재제출하지 않고 addendum으로만 기록.
