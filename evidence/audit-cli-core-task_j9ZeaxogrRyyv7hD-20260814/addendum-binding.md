# 결박 addendum — task_j9ZeaxogrRyyv7hD (attempt 1, 2026-08-13T20:09:57Z)

`audit-report.md`는 제출 전 확정본이라 수정하지 않는다(해시 동결). 이 문서는 제출·결박 결과와 T1 재확인만 별도로 기록한다.

## 검증 제출

- `runId`: `vrun_52c508db-c428-47a4-8c00-63fa6c5f2cef` — 6/6 institutions approved (inspection·validation·measurement·performance·optimization·goal 전부 `passed:true`, `verification-response.json` 참조).
- `receiptId`: `vrcpt_f1e694b5-ce73-44a5-8da3-bf348945e312`.
- dry-run(`dry-run-result.json`)에서 honest 제출은 6/6 approved, 두 counterfactual(강제만족/해시조작)은 각각 4/6·5/6 rejected로 정상 판별됨을 라이브 제출 전에 확인했다.

## 결박 T1 재확인 (3종, 전부 직접 조회)

1. **소비 원장** (`verification_receipt_consumptions`, 직접 조회): 정확히 1건 — `id=vuse_41f50e7c-e39d-4cdd-a0ff-013a8c15de7d`, `event_id='nco-audit-approved:task_j9ZeaxogrRyyv7hD:1786651797264'`, `consumed_at='2026-08-13T20:09:57.268Z'`.
2. **활동 로그** (`activity_log`, AX db 직접 조회): `action='task_complete'`, `agent_id='claude-code-audit'`, `task_id='task_j9ZeaxogrRyyv7hD'`, `receipt_id='vrcpt_f1e694b5-ce73-44a5-8da3-bf348945e312'`, `created_at='2026-08-13 20:09:57'`.
3. **NCO 대상 태스크 상태** (live `GET :6200/api/tasks/task_j9ZeaxogrRyyv7hD` + `tasks.metadata_json` 직접 조회): `status="completed"`, `completed_at="2026-08-13 20:09:57"`, `verificationStatus="approved"`, `verificationReceiptId="vrcpt_f1e694b5-ce73-44a5-8da3-bf348945e312"`, `verificationApprovedAt="2026-08-13T20:09:57.302Z"` — AX 소비 시각(`.268Z`)과 34ms 이내로 일치.

`ncoBinding.httpStatus=200`(`submit-log.json`)은 그 자체로는 T3 상태 코드일 뿐이며, 위 3건의 원장 직접 조회가 실제 결박의 T1 근거다. 세 조회 모두 일치하므로 이 대상은 완료로 확정한다.

## directive 재발화 관측 (예측대로 즉시 발생, 자동재진행 아님)

결박 직후(같은 turn 내) `vdir_49d6fd58-0f71-4394-a0b1-6c6d8dca47d7`가 `status="queued"`, `last_error="verification receipt subject mismatch"`로 재발화된 것을 오버사이트/직접 조회로 확인했다(`task_id=null`, `dispatched_at=null`, `attempt_count=1` — 워커가 아직 재스폰되지 않음). `activity_log`에도 결박 직후 같은 초(`20:09:57`)에 `verification_rejected` 행이 남아 있어, `reconcileDispatchedDirectives`가 워커 태스크(`task_7pLPTpEiIHNELj5l`, 이 세션 자신)만 검사해 지시를 재발화했고 completion-bridge가 이미 소비된 완료 이벤트를 assignee로 재전송해 "subject mismatch"로 반려된, 익히 알려진 중복 replay임을 확인했다(`project_ax_bridge_replays_completion_as_assignee`, `project_ax_duplicate_completion_replay_requeues_directive`, `project_ax_dispatched_directive_becomes_queued_not_completed_after_bind`).

재발화 이후 T1 재확인(같은 turn): `verification_receipt_consumptions`가 이 이벤트 접두사(`nco-audit-approved:task_j9ZeaxogrRyyv7hD:%`)로 여전히 정확히 1건(신규 소비 없음), NCO 대상 태스크는 여전히 `status="completed"`, `completed_at="2026-08-13 20:09:57"`(불변). 즉 재발화는 원장 상태를 전혀 바꾸지 않았다 — **재제출하지 않는다**(`project_ax_never_rerun_submit_for_exit_code`, `project_ax_completed_subject_makes_reaudit_receipt_unconsumable`). attempt_count=1로 MAX_ATTEMPTS(5)와는 거리가 멀어 즉각적인 조치가 필요한 churn이 아니다. 후속 세션에서 이 지시가 다시 dispatched로 관측되면 위 3건 T1 쿼리만 재실행해 불변을 재확인하고 종료한다.

## 팀 스코프 준수 스냅샷 (제출 후)

`GET /api/verification/oversight` 재조회: org_nova-cli/team_cli-core는 이번 제출을 포함해 total=9, approved=9, rejected=0 — 전량 승인 유지.
