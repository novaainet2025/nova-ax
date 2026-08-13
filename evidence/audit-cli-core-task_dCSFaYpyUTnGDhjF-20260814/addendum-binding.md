# 결박 addendum — task_dCSFaYpyUTnGDhjF (attempt 1, 2026-08-13T18:26:06Z)

`audit-report.md`는 제출 전 확정본이라 수정하지 않는다(해시 동결). 이 문서는 제출·결박 결과와 T1 재확인만 별도로 기록한다.

## 검증 제출

- `runId`: `vrun_123be32d-1b1b-4750-8ed6-1ab15592cf75` — 6/6 institutions approved (inspection·validation·measurement·performance·optimization·goal 전부 `passed:true`, `verification-response.json` 참조).
- `receiptId`: `vrcpt_5f9f4644-44eb-4263-bdcf-18d2653d2f76`, issued `2026-08-13T18:26:06.887Z`.

## 결박 T1 재확인 (3종, 전부 직접 조회)

1. **소비 원장** (`verification_receipt_consumptions`, 직접 조회): 정확히 1건 — `id=vuse_08ff1bb7-f9f8-4553-8bbe-ab791885dd72`, `event_id='nco-audit-approved:task_dCSFaYpyUTnGDhjF:1786645566885'`, `consumed_at='2026-08-13T18:26:06.887Z'`.
2. **활동 로그** (`activity_log`, 직접 조회): `action='task_complete'`, `agent_id='claude-code-audit'`, `task_id='task_dCSFaYpyUTnGDhjF'`, `receipt_id='vrcpt_5f9f4644-44eb-4263-bdcf-18d2653d2f76'`, `created_at='2026-08-13 18:26:06'`.
3. **NCO 대상 태스크 상태** (live `GET :6200/api/tasks/task_dCSFaYpyUTnGDhjF` + `tasks.metadata_json` 직접 조회): `status="completed"`, `completed_at="2026-08-13 18:26:06"`, `verificationStatus="approved"`, `verificationReceiptId="vrcpt_5f9f4644-44eb-4263-bdcf-18d2653d2f76"`, `verificationApprovedAt="2026-08-13T18:26:06.889Z"` — AX 소비 시각(`.887Z`)과 밀리초 단위로 일치.

`ncoBinding.httpStatus=200`(`submit-log.json`)은 그 자체로는 T3 상태 코드일 뿐이며, 위 3건의 원장 직접 조회가 실제 결박의 T1 근거다. 세 조회 모두 일치하므로 이 대상은 완료로 확정한다.

## directive 재발화 관측 (예측대로 즉시 발생, 자동재진행 아님)

결박 직후(같은 turn 내) `vdir_d529b6f0-f5ad-4288-83ad-dd701ee9d4be`가 `status="queued"`, `lastError="verification receipt subject mismatch"`로 재발화된 것을 오버사이트 조회로 확인했다(`taskId=null`, `dispatchedAt=null`, `attemptCount=1` — 워커가 아직 재스폰되지 않음). 예상대로 `reconcileDispatchedDirectives`가 워커 태스크(`task_T1RD_m-6UlTP42Q_`, 이 세션 자신)만 검사해 지시를 재발화한 것이며, `lastError`의 "subject mismatch"는 completion-bridge가 이미 소비된 완료 이벤트를 assignee로 재전송한 데 따른 중복 replay다(`project_ax_bridge_replays_completion_as_assignee`, `project_ax_duplicate_completion_replay_requeues_directive`).

재발화 이후 T1 재확인(같은 turn): `verification_receipt_consumptions` 이 이벤트 접두사(`nco-audit-approved:task_dCSFaYpyUTnGDhjF:%`) 매칭 행수 = 여전히 정확히 1건(신규 소비 없음), NCO 대상 태스크 = 여전히 `status="completed"`, `completed_at="2026-08-13 18:26:06"`(불변). 즉 재발화는 원장 상태를 전혀 바꾸지 않았다 — **재제출하지 않는다**(`project_ax_never_rerun_submit_for_exit_code`, `project_ax_completed_subject_makes_reaudit_receipt_unconsumable`). 후속 세션에서 이 지시가 다시 dispatched로 관측되면 위 3건 T1 쿼리만 재실행해 불변을 재확인하고 종료한다.

별도로, 같은 팀 범위의 `task_ZWrRr6I0NOTAodKz` 지시(status=queued, attempt_count=3)는 이번 감사 지시(`subjectTaskId=task_dCSFaYpyUTnGDhjF`)와 무관한 다른 대상이며, 최근 2건의 커밋에서 이미 "bounded worker-task churn, no resubmission"으로 판정됐다. 이 감사 범위 밖이므로 손대지 않는다.
