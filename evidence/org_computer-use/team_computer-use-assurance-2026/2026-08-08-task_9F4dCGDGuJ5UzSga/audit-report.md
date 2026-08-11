# Nova-AX 정기 감사 — org_computer-use / team_computer-use-assurance-2026

- 감사 대상 원본 작업: `task_9F4dCGDGuJ5UzSga`
- 감사 지시(directive): `vdir_7362ae32-056b-499d-890d-838d8d51fa79` (status=`dispatched`, attempt_count=`20`,
  work_report_id=`completion_audit_task_9F4dCGDGuJ5UzSga`)
- 파견된 감사 워커: `task_gh6GGXz1-fkizRcQ` (created_at=2026-08-08 07:48:25, assigned_to=claude-code,
  status=running) — 이 감사를 수행 중인 현재 세션 자신
- 이번 감사 세션 시각: 2026-08-08 (UTC 타임스탬프는 `adjudication.json`/`collector-output.log` 참조)
- 이 보고서는 [[project_ax_goal_institution_is_self_referential_not_subject_retrievability]],
  [[project_ax_subject_row_missing_from_nco]], [[project_ax_dispatched_directive_worker_task_can_be_this_audit_session]],
  [[project_ax_self_consume_criterion_is_directive_liveness]] 패턴을 따른다: 대상 원본 작업이
  라이브 원장에서 영구 삭제되었으므로 대상 자신의 응답 내용을 판정할 수 없다. `requirements[]`는
  이 감사 산출물 자신의 완결성(대상 상태에 대한 모든 주장의 전수 판정, 발견의 아티팩트 기록,
  팀 스코프 열린 반시드 루프 공개, 번들 자기검사)으로 설계했다 — 존재하지 않는 대상의 자체 주장이
  통과했는지가 아니다.

## 대상 상태 요약 — 영구 삭제된 대상, 감사 지시는 반복 재시도 끝에 이번 워커(본 세션)가 처리 중

라이브 NCO 게이트웨이(`GET /api/tasks/task_9F4dCGDGuJ5UzSga`)는 **404** (`{"error":"Task not found"}`)를
반환하며, 라이브 원장(`~/.nova/nova-suite/data/nco/nco.db`)의 `tasks` 테이블에서
`SELECT COUNT(*) WHERE id='task_9F4dCGDGuJ5UzSga'` → **0**이다. 개발 사본
(`/Users/nova-ai/project/nco/db/nco.db`)에도 0행이고, `dead_letter_tasks`에도 0행이다. 이 대상을
가리키는 검증 지시 `vdir_7362ae32-056b-499d-890d-838d8d51fa79`는 `attempt_count=20`까지 재시도를
거듭했으며, 직전 워커 작업(`task_lB8YS5XhaaBUnYMr`, assigned_to=openclaw, 2026-08-08 05:42:25 ~
06:02:51 completed)이 **6/6 승인 영수증을 소비하지 못한 채 종료**되어 06:03:25.747Z에
`directive_requeued` 이벤트로 재큐잉되었다(F4 참조). 이번에 파견된 워커
`task_gh6GGXz1-fkizRcQ`(07:48:25 생성, `assigned_to=claude-code`, `status=running`)는 바로 이
감사를 수행 중인 현재 세션 자신이다(F3 참조). 지시가 아직 `dispatched` 상태로 살아 있는 동안에도
Nova-AX 내부의 별도 격리(quarantine) 재발행 폴러는 관측 시점까지 독립적으로 계속 발화한다(F5 참조).

## 1. 주장 대조 (assertions, `adjudication.json` 참조)

| ID | 주장 | 판정 |
|---|---|---|
| A1 | 라이브 NCO 게이트웨이가 이 대상에 대해 404(`Task not found`)를 반환한다 | **upheld_live_gateway_returns_404** |
| A2 | 개발 사본 원장·`dead_letter_tasks` 모두 이 대상 taskId 행이 0건이다 | **upheld_zero_rows_in_dev_copy_and_dead_letter** |
| A3 | 검증 지시 `vdir_7362ae32`는 `status=dispatched`, `attempt_count=20`이며, 파견된 워커 작업 `task_gh6GGXz1-fkizRcQ`가 바로 이 감사를 수행 중인 현재 세션 자신이다 | **upheld_dispatched_directive_worker_is_this_session** |
| A4 | 직전 워커 작업 `task_lB8YS5XhaaBUnYMr`는 6/6 영수증을 소비하지 못한 채 `completed`로 종료되어 지시가 `directive_requeued`로 재큐잉됐다 | **upheld_prior_worker_completed_without_consumed_receipt** |
| A5 | 지시가 `dispatched`로 살아 있는 동안에도 Nova-AX `activity_log`의 격리 재발행 이벤트(`nco-audit-pending:` 라벨)는 관측 시점까지 독립적으로 계속 발화한다 | **upheld_reissue_continues_independent_of_directive_liveness** |
| A6 | 이 대상 taskId 앞으로 발급된 `verification_runs`·`verification_receipts`는 각각 0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다 | **upheld_zero_prior_runs_and_receipts** |
| A7 | 이 대상 taskId 앞으로 열린 `verification_loops` 행이 0건이므로, 감사 지시의 반시드 루프 완료 조건은 공집합으로 충족된다 | **upheld_zero_loops_vacuously_satisfied** |
| A8 | 라이브 `work_reports` 테이블에 `source_task_id`가 이 대상인 행이 0건이다 — 이 대상은 어떤 업무보고 슬롯에도 결박된 적이 없다 | **upheld_zero_work_reports_bound_to_subject** |
| A9 | `team_computer-use-assurance-2026` 스코프에 이 대상과 무관한 열린(`action_required`/`resubmitted`) 반시드 루프가 1건(`vloop_bd1e1868-f099-42e9-9e1f-f8ceebe4baaa`, `task_id=task_suoWqOpYzPm6zA6M`) 존재한다 | **upheld_one_sibling_scope_open_loop_unrelated_to_subject** |

주장 9건 전부 판정 완료(`assertionsUnadjudicated=0`) — 공란 없음. 대상 자신의 응답 내용에 대한
주장은 없다 — 라이브 원장에 대상 행 자체가 존재하지 않아 판정할 본문이 없기 때문이다(A1/A2 참조).

## 2. 발견 (Findings)

**F1** 라이브 NCO 게이트웨이(`GET /api/tasks/task_9F4dCGDGuJ5UzSga`)는 404 `Task not found`를 반환하고, 라이브 원장 `tasks` 테이블에서 이 taskId 행은 `SELECT COUNT(*)` 기준 0건이다 — 이 대상은 라이브 원장에서 영구 삭제된 상태다

**F2** 개발 사본 원장(`/Users/nova-ai/project/nco/db/nco.db`)에도 이 taskId 행은 0건이고, `dead_letter_tasks`에도 0건이다 — 단순 미동기화가 아니라 두 원장·데드레터 어디에도 존재하지 않는다

**F3** 검증 지시 `vdir_7362ae32-056b-499d-890d-838d8d51fa79`는 `status=dispatched`, `attempt_count=20`, `work_report_id=completion_audit_task_9F4dCGDGuJ5UzSga`이며(`created_at=2026-08-08T05:39:13.539Z`, `dispatched_at=2026-08-08T07:48:25.899Z`), 파견된 워커 작업 `task_gh6GGXz1-fkizRcQ`는 라이브 게이트웨이에서 `status=running`·`assigned_to=claude-code`로 관측되고 그 프롬프트가 이 대상 taskId `task_9F4dCGDGuJ5UzSga`를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다

**F4** 직전 파견 워커 `task_lB8YS5XhaaBUnYMr`(`assigned_to=openclaw`, `created_at=2026-08-08 05:42:25`, `updated_at=2026-08-08 06:02:51`, `status=completed`)는 `verification_runs`/`verification_receipts`를 이 대상 앞으로 하나도 남기지 못한 채 종료됐고, Nova-AX는 06:03:25.747Z에 `event_type=directive_requeued`(`details_json.reason="NCO audit task completed without a consumed 6/6 receipt"`, `priorNcoTaskId=task_lB8YS5XhaaBUnYMr`, `retryAt=2026-08-08T06:05:25.747Z`)로 지시를 재큐잉했다 — `attempt_count=20`은 재시도 소진이 아니라 이런 미완주 워커 사이클의 누적이다

**F5** 지시가 `dispatched`로 살아 있는 동안에도 Nova-AX `activity_log`에는 `nco-audit-pending:task_9F4dCGDGuJ5UzSga:` 라벨의 격리 재발행 이벤트가 약 11분 간격(05:49:25.050Z부터 관측 시점 08:00:24.147Z까지)으로 독립적으로 계속 발화하며, 매 건 `event_type=completion_rejected`·`reason="verified completion requires receiptId"`·`directiveQueued=false`를 기록한다(정확한 재발행 건수는 `evidence.subjectAuditPendingReissues` 참조 — 관측마다 신규 재발행이 추가될 수 있어 앵커에서 건수는 제외한다) — 이 감사 지시의 `dispatched` 생존 여부와는 무관한 배경 잡음이다

**F6** 이 제출 이전 Nova-AX 원장에 이 대상(`task_9F4dCGDGuJ5UzSga`) 앞으로 발급된 `verification_runs`·`verification_receipts` 행은 각각 0건·0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다

**F7** Nova-AX `verification_loops` 테이블에 `task_id=task_9F4dCGDGuJ5UzSga`인 행은 0건이다 — 이 대상에 대해 열린 반시드 루프가 한 번도 생성된 적이 없으므로, 감사 지시의 `[검증기준]`("열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다")는 공집합으로 충족된다

**F8** 라이브 `work_reports` 테이블에 `source_task_id='task_9F4dCGDGuJ5UzSga'`인 행은 0건이다 — 이 대상은 삭제되기 전이든 후든 어떤 팀·회사 업무보고 슬롯에도 결박된 적이 없다

**F9** 관측 시각 기준 `team_computer-use-assurance-2026` 스코프에 이 대상과 무관한 열린(`action_required`/`resubmitted`) 반시드 루프는 1건이다: `vloop_bd1e1868-f099-42e9-9e1f-f8ceebe4baaa`(`task_id=task_suoWqOpYzPm6zA6M`, actor `claude-code-audit`, `created_at=2026-08-05T23:36:17.335Z`) — 이 대상 자신의 루프는 0건이다(F7 참조)

**F10** 관측 시점 기준 팀 `team_computer-use-assurance-2026`의 오늘(2026-08-08) 오후 업무보고 슬롯(`wr_J4E9Ndyhlk6Xh_4l`, 마감 `2026-08-08T09:00:00.000Z`)은 `status=pending`으로 아직 마감 전이며 `source_task_id=task_zztoKNsUzVDkqH4C`에 결박돼 있다 — 이 대상(`task_9F4dCGDGuJ5UzSga`)과 무관한 별도 슬롯이며, 이 감사는 팀 명의로 업무보고를 대신 제출하지 않는다

## 3. 결론

대상 원본 작업 `task_9F4dCGDGuJ5UzSga`는 라이브·개발 원장·데드레터 전부에서 영구 삭제되었다(F1/F2).
이를 가리키는 감사 지시는 `attempt_count=20`까지 재시도했으나 이는 재시도 소진이 아니라
직전 워커가 6/6 영수증을 소비하지 못하고 종료된 뒤 재큐잉된 결과이며(F4), 이번에 파견된 워커가
바로 이 감사 세션 자신이다(F3). NCO 게이트웨이를 통한 결박(`POST
/api/tasks/task_9F4dCGDGuJ5UzSga/verification`)은 대상 행이 존재하지 않으므로 구조적으로
불가능하며 404로 종결될 것으로 예상된다 — 이는 감사 실패가 아니라 대상 자체의 소멸이다. 열린
반시드 루프는 이 대상 자신에게는 0건이고(F7), 형제 스코프 루프 1건은 정보 공시로 기록했다(F9).
이 감사 산출물 자신의 완결성(모든 주장 판정, 모든 발견 기록, 열린 루프 공개, 번들 자기검사)을
Nova-AX 6개 기관에 제출해 독립적 기계 증거로 결박하고, NCO 결박이 404로 실패하면
[[project_ax_bind_via_nco_not_self_consume]] · [[project_ax_self_consume_criterion_is_directive_liveness]]에
따라(지시가 `dispatched`로 살아 있어 자체 소비가 이 churn을 멈추는 유효한 조치이므로) Nova-AX
`/api/activity` 직접 소비로 전환한다.

## 4. 요구사항 판정 (Requirements)

| ID | 내용 | 판정 |
|---|---|---|
| REQ-1 | 대상 주장 전부 판정 | satisfied |
| REQ-2 | 모든 발견을 본문에 기록 | satisfied |
| REQ-3 | 팀 스코프 열린 루프 전부 본문에 기록 | satisfied |
| REQ-4 | 증거 번들 자기검사 결함 0건 | satisfied |

## 5. 6개 기관 판정 요약

이 번들은 `SupremeVerificationAuthority`의 6개 기관(검사·검증·실측·성능테스트·최적화·목표달성)에
제출된다. 실측(KPI)은 이 감사 산출물 자체의 완결성 지표(미판정 주장/요구사항, 미기록 발견·루프,
번들 결함) 5종이며 전부 baseline 대비 target(0) 충족을 요구한다. 목표달성 기관은 위 요구사항
4종의 boolean 충족을 확인한다. 실측 결과는 `measurements.json`, 기관별 판정 원문은
`verification-response.json`(라이브 제출 후)에 기록된다.

## 6. 결박 처리

원본 작업이 라이브 원장에서 소멸했으므로(F1/F2), 이번 6/6 영수증은 `POST
/api/tasks/task_9F4dCGDGuJ5UzSga/verification`에 시도만 하고(예상: 404 `task_not_found`),
그 시도가 터미널 상태(404 `task_not_found`)로 확인되면 [[project_ax_bind_via_nco_not_self_consume]]에
따라 Nova-AX `/api/activity` `task_complete` 직접 소비로 전환한다. 지시가 `dispatched`로 살아
있는 상태(F3/F4)이므로 자체 소비는 이 churn을 멈추는 유효한 조치다(사전에 이 대상 앞으로 발급된
receipt·consumption 행이 0건임을 F6에서 확인했으므로 중복 결박 위험은 없다).
