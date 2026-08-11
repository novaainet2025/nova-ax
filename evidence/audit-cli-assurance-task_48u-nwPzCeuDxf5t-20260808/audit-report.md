# Nova-AX 정기 감사 — org_nova-cli / team_cli-assurance-2026

- 감사 대상 원본 작업: `task_48u-nwPzCeuDxf5t`
- 감사 지시(directive): `vdir_56cfd72b-c5fd-42ac-ad67-8ab2bae8856f` (status=`dispatched`, attempt_count=`1`)
- 파견된 감사 워커: `task_6hrdAaeLvmuwPC-K` — 이 감사를 수행 중인 현재 세션 자신
- 이번 감사 세션 시각: 2026-08-08 (UTC 타임스탬프는 `adjudication.json`/`collector-output.log` 참조)
- 이 보고서는 [[project_ax_goal_institution_is_self_referential_not_subject_retrievability]],
  [[project_ax_subject_row_missing_from_nco]], [[project_ax_dispatched_directive_worker_task_can_be_this_audit_session]]
  패턴을 따른다: 대상 원본 작업이 라이브 원장에서 영구 삭제되었으므로 대상 자신의 응답 내용을
  판정할 수 없다. `requirements[]`는 이 감사 산출물 자신의 완결성(대상 상태에 대한 모든 주장의
  전수 판정, 발견의 아티팩트 기록, 팀 스코프 열린 반시드 루프 공개, 번들 자기검사)으로 설계했다 —
  존재하지 않는 대상의 자체 주장이 통과했는지가 아니다.

## 대상 상태 요약 — 자체완료 시도 거부 후 영구 삭제된 대상, 감사 지시는 정상 1차 실행 중

라이브 NCO 게이트웨이(`GET /api/tasks/task_48u-nwPzCeuDxf5t`)는 **404** (`{"error":"Task not found"}`)를
반환하며, 라이브 원장(`~/.nova/nova-suite/data/nco/nco.db`)의 `tasks` 테이블에서
`SELECT COUNT(*) WHERE id='task_48u-nwPzCeuDxf5t'` → **0**이다. Nova-AX `activity_log`에 따르면
이 대상은 2026-08-08T01:04:13.135Z에 생성되어(`ollama`에 배정, "2026-08-08 오전 보고서 작성")
01:05:03.332Z에 자체완료(`task:completed`)를 시도했으나 `companyId`/`teamId`/`receiptId` 누락으로
즉시 거부되었고, 이후 라이브 `tasks` 테이블에서 관측되지 않는다(F1/F2 참조). 이 대상을 가리키는
검증 지시 `vdir_56cfd72b-c5fd-42ac-ad67-8ab2bae8856f`는 재시도 소진이 아니라 `status=dispatched`,
`attempt_count=1`인 **정상 1차 실행** 상태이며, 그 지시가 파견한 워커 작업
(`task_6hrdAaeLvmuwPC-K`)은 라이브 게이트웨이에서 `status=running`·`assigned_to=claude-code`로
확인되고 프롬프트가 이 대상 taskId를 그대로 포함한다 — 즉 그 워커는 바로 이 감사를 수행 중인
현재 세션 자신이다(F3 참조). 지시가 아직 취소되지 않았음에도 Nova-AX 내부의 별도 격리
(quarantine) 재발행 루프는 관측 시점까지도 독립적으로 계속 발화한다(F4 참조).

## 1. 주장 대조 (assertions, `adjudication.json` 참조)

| ID | 주장 | 판정 |
|---|---|---|
| A1 | 라이브 NCO 게이트웨이가 이 대상에 대해 404(task_not_found)를 반환한다 | **upheld_live_gateway_returns_404** |
| A2 | 개발 사본 원장에도 이 대상 taskId 행이 0건이다 | **upheld_zero_rows_in_dev_copy** |
| A3 | 검증 지시 `vdir_56cfd72b`는 status=dispatched, attempt_count=1인 정상 1차 실행이며, 파견된 워커 작업이 바로 이 감사를 수행 중인 현재 세션 자신이다 | **upheld_dispatched_first_attempt_worker_is_this_session** |
| A4 | 지시가 아직 dispatched 상태임에도 Nova-AX activity_log의 격리 재발행 이벤트는 관측 시점까지 독립적으로 계속 발화하며, 별도로 자체완료 시도는 거부되었다 | **upheld_reissue_and_self_report_rejection_observed** |
| A5 | 이 대상 taskId 앞으로 발급된 verification_runs·verification_receipts는 각각 0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다 | **upheld_zero_prior_runs_and_receipts** |
| A6 | 이 대상 taskId 앞으로 열린 verification_loops 행이 0건이므로, 감사 지시의 반시드 루프 완료 조건은 공집합으로 충족된다 | **upheld_zero_loops_vacuously_satisfied** |
| A7 | 라이브 work_reports 테이블에 source_task_id가 이 대상인 행이 0건이다 — 이 대상은 어떤 업무보고 슬롯에도 결박된 적이 없다 | **upheld_zero_work_reports_bound_to_subject** |
| A8 | team_cli-assurance-2026 스코프에 이 대상과 무관한 열린(action_required/resubmitted) 반시드 루프도 0건이다 | **upheld_zero_open_team_scope_loops** |

주장 8건 전부 판정 완료(`assertionsUnadjudicated=0`) — 공란 없음. 대상 자신의 응답 내용에 대한
주장은 없다 — 라이브 원장에 대상 행 자체가 존재하지 않아 판정할 본문이 없기 때문이다(A1/A2 참조).

## 2. 발견 (Findings)

**F1** 라이브 NCO 게이트웨이(`GET /api/tasks/task_48u-nwPzCeuDxf5t`)는 404를 반환하고, 라이브 원장 `tasks` 테이블에서 이 taskId 행은 `SELECT COUNT(*)` 기준 0건이다 — 이 대상은 라이브 원장에서 영구 삭제된 상태다

**F2** 개발 사본 원장(`/Users/nova-ai/project/nco/db/nco.db`)에도 이 taskId 행은 0건이다 — 단순 미동기화가 아니라 두 원장 어디에도 존재하지 않는다

**F3** 검증 지시 `vdir_56cfd72b-c5fd-42ac-ad67-8ab2bae8856f`는 `status=dispatched`, `attempt_count=1`인 정상 1차 실행이며(`created_at=2026-08-08T01:05:03.393Z`), 파견된 워커 작업 `task_6hrdAaeLvmuwPC-K`는 라이브 게이트웨이에서 `status=running`·`assigned_to=claude-code`로 관측되고 그 프롬프트가 이 대상 taskId `task_48u-nwPzCeuDxf5t`를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이므로 "감사 워커 실패" 서술은 적용되지 않는다

**F4** 지시가 아직 취소되지 않고 `dispatched` 상태임에도 Nova-AX `activity_log`에는 `nco-audit-pending:task_48u-nwPzCeuDxf5t:` 라벨의 격리 재발행 이벤트가 약 10분 간격(01:05:03Z, 01:15:08Z, 01:26:07Z)으로 관측 시점까지 독립적으로 발화하며, 매 건 `result="verified completion requires receiptId"`를 기록한다 — 별도로 이 대상의 자체완료 시도(`action=verification_rejected`, `description="task:completed"`, 01:05:03.332Z)는 `"verified completion requires companyId, teamId, receiptId"`로 거부되었다(정확한 재발행 건수는 `evidence.subjectAuditPendingReissues` 참조 — 관측마다 신규 재발행이 추가될 수 있어 앵커에서 건수는 제외한다)

**F5** 이 제출 이전 Nova-AX 원장에 이 대상(`task_48u-nwPzCeuDxf5t`) 앞으로 발급된 `verification_runs`·`verification_receipts` 행은 각각 0건·0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다

**F6** Nova-AX `verification_loops` 테이블에 `task_id=task_48u-nwPzCeuDxf5t`인 행은 0건이다 — 이 대상에 대해 열린 반시드 루프가 한 번도 생성된 적이 없으므로, 감사 지시의 `[검증기준]`("열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다")는 공집합으로 충족된다

**F7** 라이브 `work_reports` 테이블에 `source_task_id='task_48u-nwPzCeuDxf5t'`인 행은 0건이다 — 이 대상은 삭제되기 전이든 후든 어떤 팀·회사 업무보고 슬롯에도 결박된 적이 없다

**F8** 관측 시점 기준 `team_cli-assurance-2026` 스코프의 오늘(2026-08-08) 오전 업무보고 슬롯(`wr_giC5eagremfTkq-4`, 마감 02:30Z)은 `status=pending`으로 아직 마감 전이며, `source_task_id`는 비어 있어 이 대상 taskId에 결박되어 있지 않다 — 팀의 보고 슬롯 상태는 이 대상의 삭제와 무관하게 독립적으로 존재한다

**F9** 관측 시각 기준 `team_cli-assurance-2026` 스코프에 이 대상과 무관한 열린(`action_required`/`resubmitted`) 반시드 루프는 0건이다

## 3. 결론

대상 원본 작업 `task_48u-nwPzCeuDxf5t`는 라이브·개발 원장 양쪽에서 영구 삭제되었고(F1/F2),
생성 직후 자체완료 시도가 거부된 뒤 다시 관측되지 않았다(F4). 이를 가리키는 감사 지시는
재시도 소진이 아니라 정상 1차 실행(`dispatched`, `attempt_count=1`) 상태이며, 파견된 워커가
바로 이 감사 세션 자신이다(F3) — 따라서 "감사 워커 실패" 프레이밍은 이 사례에 해당하지 않는다.
NCO 게이트웨이를 통한 결박(`POST /api/tasks/task_48u-nwPzCeuDxf5t/verification`)은 대상 행이
존재하지 않으므로 구조적으로 불가능하며 404로 종결될 것으로 예상된다 — 이는 감사 실패가 아니라
대상 자체의 소멸이다. 열린 반시드 루프가 없으므로(F6/F9) 감사 지시의 루프 완료 조건은 해당
사항이 없다(vacuous pass). 이 감사 산출물 자신의 완결성(모든 주장 판정, 모든 발견 기록, 열린
루프 공개, 번들 자기검사)을 Nova-AX 6개 기관에 제출해 독립적 기계 증거로 결박하고, NCO 결박이
404로 실패하면 [[project_ax_bind_via_nco_not_self_consume]]에 따라 Nova-AX `/api/activity`
직접 소비로 전환한다.
