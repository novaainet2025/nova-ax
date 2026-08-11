# Nova-AX 정기 감사 — org_ui-inspection / team_ui-ax-design

- 감사 대상 원본 작업: `task__W4r_Rh2up3aseMt` ([업무보고 작성] 2026-08-09 오후 보고서 작성 태스크)
- 감사 지시(directive): `vdir_ff8cfdd6-2534-459f-909a-299337435c53` (status=`dispatched`, attempt_count=`9`)
- 파견된 감사 워커: `task_kUvNXMKOgUq9LCXT` — 이 감사를 수행 중인 현재 세션 자신
- 선행 워커: `task_UbC8gPozHJWRCPgC`(lease_expired), `task_lR4sjkYkS1Z63XR5`(failed)
- 이번 감사 세션 시각: 2026-08-10 (UTC 타임스탬프는 `adjudication.json`/`collector-output.log` 참조)
- 이 보고서는 [[project_ax_auditing_a_work_report_task]], [[project_ax_dispatched_directive_worker_task_can_be_this_audit_session]],
  [[project_ax_work_report_redispatch_orphans_source_task_id]] 패턴을 따른다: 대상은 삭제되지 않았고
  완결된 응답 본문을 이미 작성했다. 감사는 (1) 응답 본문의 잘림·완결성, (2) 실데이터 소비율의 독립
  재검증(substring 매칭 아님), (3) work_reports 원장 결박 여부의 세 축으로 수행했다.

## 대상 상태 요약 — 완결된 보고서를 작성했으나 원장 결박이 안 된 채 자체완료 시도가 거부된 대상

라이브 NCO 게이트웨이(`GET /api/tasks/task__W4r_Rh2up3aseMt`)는 **200**을 반환하며 대상은
`status=reviewing`·`assigned_to=openclaw`로 존재한다(F1). 대상은 729바이트 분량의 완결된 한국어
markdown 업무보고 본문을 작성했으며, 이 본문의 수치(전체=125·완료=45·실패성=78·진행=2·완료율=36.0%,
missed=10·submitted=2)는 프롬프트에 주입된 [실데이터]를 독립적으로 재조회한 라이브 SQL 집계와
정확히 일치한다(F2) — substring 매칭이 아니라 동일한 고정 7일 창(2026-08-02T23:37:40Z ~
2026-08-09T23:37:40Z)에 대해 `tasks`/`work_reports` 테이블을 직접 재집계해 대조했다. 그러나 이
보고가 배정된 업무보고 슬롯(`wr_WrJUAYaX_B_o4O_l`, 2026-08-09/pm)은 여전히 `status=missed`,
`source_task_id=NULL`로 남아 있다(F3) — 완결된 산출물이 원장에 결박되지 않은 상태다. 대상 자신의
자체완료 시도는 companyId/teamId/receiptId 누락으로 거부되었고, 그 직후 격리 재발행이 이 감사
지시를 발행시켰다(F5). 이 대상 앞으로 사전 발급된 Nova-AX 검증 증거는 0건이며(F6), 파견된 최신
워커가 바로 이 감사 세션 자신이다(F4). 팀 스코프에 열린 반시드 루프는 없다(F7).

## 1. 주장 대조 (assertions, `adjudication.json` 참조)

| ID | 주장 | 판정 |
|---|---|---|
| A1 | 라이브 게이트웨이 200, status=reviewing·assigned_to=openclaw로 대상이 존재하며 응답 본문이 작성되어 있다 | **upheld_subject_live_with_response** |
| A2 | 응답 본문은 잘리지 않고 완결되며 실데이터 수치가 독립 SQL 재조회와 정확히 일치하고 한국어로만 작성됐다 | **upheld_response_faithful_to_ground_truth** |
| A3 | 업무보고 슬롯은 응답 작성에도 불구하고 status=missed, source_task_id=NULL로 남아있다 | **upheld_slot_unbound_despite_response_written** |
| A4 | 지시는 dispatched/attempt_count=9, 워커 행 정확히 3건, 최신 워커가 이 감사 세션 자신이다 | **upheld_third_worker_is_this_session** |
| A5 | 자체완료 시도가 거부된 뒤 격리 재발행이 이 감사 지시를 발행시켰다 | **upheld_self_completion_rejected_then_directive_issued** |
| A6 | 이 대상 앞으로 발급된 verification_runs·receipts·loops는 각각 0건이다 | **upheld_zero_prior_evidence_for_subject** |
| A7 | 팀 스코프 verification_loops 전체가 completed이며 열린 루프는 0건이다 | **upheld_zero_open_loops_vacuously_satisfied** |

주장 7건 전부 판정 완료(`assertionsUnadjudicated=0`) — 공란 없음.

## 2. 발견 (Findings)

**F1** 라이브 NCO 게이트웨이(`GET /api/tasks/task__W4r_Rh2up3aseMt`)는 200을 반환하며 대상은 `status=reviewing`·`assigned_to=openclaw`·`team_id=team_ui-ax-design`로 존재한다 — 이 대상은 삭제되지 않았고 응답 본문이 이미 작성된 상태다

**F2** 대상의 응답 본문(729바이트, 완결된 한국어 markdown)은 프롬프트에 주입된 [실데이터](tasks 최근 7일 전체=125·완료=45·실패성=78·진행=2·완료율=36.0%, work_reports 최근 7일 missed=10·submitted=2)를 독립적으로 재조회한 라이브 SQL 집계와 정확히 일치하며 지어낸 수치나 사건이 없다

**F3** 업무보고 슬롯(`wr_WrJUAYaX_B_o4O_l`, report_date=2026-08-09, slot=pm, 마감 09:00Z)은 대상이 완결된 본문을 작성했음에도 `status=missed`·`source_task_id=NULL`로 남아 있다 — 실제 산출물이 원장에 결박되지 않은 상태다

**F4** 검증 지시 `vdir_ff8cfdd6-2534-459f-909a-299337435c53`는 `status=dispatched`, `attempt_count=9`이며, 라이브 `tasks` 원장에는 이 대상에 대해 파견된 워커 행이 정확히 3건(`task_UbC8gPozHJWRCPgC` lease_expired, `task_lR4sjkYkS1Z63XR5` failed, `task_kUvNXMKOgUq9LCXT` 현재 실행 중) 존재한다. 최신 워커는 라이브 게이트웨이에서 `status=running`·`assigned_to=claude-code`로 관측되며 프롬프트가 이 대상 taskId와 팀을 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다

**F5** 대상 자신의 자체완료 시도(`agent_id=openclaw`, `action=verification_rejected`, `description="task:completed"`, `timestamp=2026-08-09T23:39:41.107Z`)는 `"verified completion requires companyId, teamId, receiptId"`로 거부되었고, 그 4초 뒤(`23:39:45.567Z`) Nova-AX 격리 재발행 이벤트가 `"verified completion requires receiptId"`로 기록되며 이 감사 지시(`created_at=2026-08-09T23:39:45.580Z`)를 발행시켰다

**F6** 이 제출 이전 Nova-AX 원장에 이 대상(`task__W4r_Rh2up3aseMt`) 앞으로 발급된 `verification_runs`·`verification_receipts`·`verification_loops` 행은 각각 0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다

**F7** `team_ui-ax-design` 스코프의 `verification_loops` 전체 2건(`vloop_3e3c61db-bb63-4c31-9154-627f6cd57b62`, `vloop_dcd79ac1-4c51-4800-ac5c-cc72b09557a6`)은 모두 `status=completed`이며 열린(`action_required`/`resubmitted`) 루프는 0건이다 — 감사 지시의 `[검증기준]`("열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다")는 공집합으로 충족된다

**F8** 대상 task_id 자체는 `status=reviewing`으로 아직 NCO 자체 워크플로우상 `completed`로 전환되지 않았다 — 이 감사의 결박 대상은 대상의 자체 상태 전환이 아니라 Nova-AX 6/6 승인 영수증을 `POST /api/tasks/task__W4r_Rh2up3aseMt/verification`에 제출하는 것이다

## 3. 결론

대상 원본 작업 `task__W4r_Rh2up3aseMt`는 삭제되지 않았고 완결된 한국어 업무보고 본문을 작성했으며,
그 수치는 독립 재조회를 통해 실데이터와 정확히 일치함이 확인됐다(F1/F2). 그러나 배정된 업무보고
슬롯은 여전히 미결박 상태이고(F3), 대상 자신의 자체완료 시도는 규격 미달로 거부되어 이 감사 지시가
발행되었다(F5). 이 대상 앞으로 사전 발급된 검증 증거가 없는 첫 제출이며(F6), 파견된 최신 워커가
바로 이 감사 세션 자신이다(F4). 팀 스코프에 열린 반시드 루프가 없으므로(F7) 감사 지시의 루프
완료 조건은 공집합으로 충족된다. 이 감사 산출물 자신의 완결성(모든 주장 판정, 모든 발견 기록, 열린
루프 공개, 번들 자기검사)을 Nova-AX 6개 기관에 제출해 독립적 기계 증거로 결박하고, 승인되면
`POST /api/tasks/task__W4r_Rh2up3aseMt/verification`으로 NCO 결박을 시도한다.
