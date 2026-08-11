# Nova-AX 정기 감사 — org_documents / team_doc-word

- 감사 스코프: 팀 자체(subjectKind=`team`, subjectId=`team_doc-word`, 지시의 `subject_task_id`는 `null`)
- 감사 지시(directive): `vdir_188bbc06-3c92-4ce2-80d7-6f5a462f25c2` (status=`dispatched`, attempt_count=`3`)
- 파견된 감사 워커(현재 시도): `task_K8bmD_O0Kr-593cF` — 이 감사를 수행 중인 현재 세션 자신
- 선행 시도 1: `task_Ed50JPvQdFRY_tOn` (최종 status=`completed`, assigned_to=`openclaw`, 자체 완료 시도가 `verification_rejected`로 격리됨)
- 선행 시도 2: `task_Dm-7nP1iXiEQEgKp` (최종 status=`lease_expired`, assigned_to=`openclaw`, activity_log는 agent_id=`codex`로 실패를 기록)
- 이번 감사 세션 시각: 2026-08-08~09 (UTC 타임스탬프는 `adjudication.json`/`collector-output.log` 참조)
- 이 보고서는 [[project_ax_goal_institution_is_self_referential_not_subject_retrievability]],
  [[project_ax_dispatched_directive_worker_task_can_be_this_audit_session]],
  [[project_ax_short_history_needs_honest_baseline]],
  [[project_ax_kpi_baseline_needs_nonzero_sample]],
  [[project_ax_verify_agent_completion_claims]] 패턴을 따른다: 이 감사는 특정 선행 작업의
  자체 주장을 대조하는 것이 아니라 **팀/회사 스코프 자체의 상태**를 감사한다. `team_doc-word`는
  2026-08-08T16:41:11Z에 생성된 신생 팀으로, 과업·업무보고·검증 이력이 전무하다(F1~F4). `requirements[]`는
  이 감사 산출물 자신의 완결성(스코프 상태에 대한 모든 주장의 전수 판정, 발견의 아티팩트 기록, 팀
  스코프 열린 반시드 루프 공개, 번들 자기검사)으로 설계했다 — 존재하지 않는 과거 작업 이력이
  통과했는지가 아니다.

## 대상 상태 요약 — 신생 팀, 과업·업무보고·검증 이력 전무, 감사 지시는 3차 시도로 재발행됨

`teams` 테이블에 `team_doc-word`(name="Word 문서팀", organization_id=`org_documents`)이
`is_active=1`·`is_always_on=1`·`created_at=2026-08-08 16:41:11`로 존재하며, 이 감사 지시
(`created_at=2026-08-08T16:44:26.264Z`)는 팀 생성으로부터 약 3분 뒤 발행되었다(F1). 라이브
`tasks` 테이블에 `team_id='team_doc-word'`인 행은 이 감사 디스패치 세 건(`task_K8bmD_O0Kr-593cF`
현재 실행 중, `task_Ed50JPvQdFRY_tOn`·`task_Dm-7nP1iXiEQEgKp` 선행 시도)뿐이며 그 외 실제
산출물 task는 0건이고(F2), `work_reports` 테이블에 `subject_id='team_doc-word'`인 행도 0건이다(F3).
Nova-AX `verification_runs`·`verification_receipts`는 팀 스코프에서 각각 0건이다(F4). 검증 지시
`vdir_188bbc06-3c92-4ce2-80d7-6f5a462f25c2`는 `status=dispatched`, `attempt_count=3`이며
라이브 `tasks` 원장에는 이 팀에 대해 세 행만 존재한다(F5). 선행 시도 1은 자체 완료를 시도했다가
격리되었고, 선행 시도 2의 `activity_log`(agent_id=codex, task_failed 기록)와 그 행 자신의 최종
관측 상태(`lease_expired`, assigned_to=openclaw)가 일치하지 않는다(F6, 원인 미확정이나 이 감사의
결박 대상인 현재 세션 task 행에는 영향 없음). 열린 반시드 루프는 팀 스코프에 0건이며(F7), 회사
전체(`org_documents`, 7개 팀 합산) `verification_runs`는 형제 팀(team_doc-excel, team_doc-hwp)의
이미 승인된 런 2건이 존재하지만 이 팀 자신의 사전 이력은 여전히 0건이다(F8). `org_documents` 산하
8건의 지시 전부가 동일 배치로 발행된 자기참조형 신생 회사 온보딩 스윕의 일부이며, 이 시점까지
2개 팀은 이미 승인 완료, 3개 팀은 재시도 소진으로 취소되었다(F9).

## 1. 주장 대조 (assertions, `adjudication.json` 참조)

| ID | 주장 | 판정 |
|---|---|---|
| A1 | 팀 레지스트리에 team_doc-word가 organization_id=org_documents로 존재하며 is_active=1, is_always_on=1이다 | **upheld_team_registered_active** |
| A2 | 이 팀은 신생 팀이며, 라이브 tasks 테이블에 team_id=team_doc-word인 행은 이 감사 디스패치 세 건 외에는 0건이다 | **upheld_zero_non_audit_tasks_for_team** |
| A3 | 라이브 work_reports 테이블에 subject_id=team_doc-word인 행이 0건이다 — 업무보고 슬롯이 한 번도 발급된 적 없다 | **upheld_zero_work_report_slots_ever_issued** |
| A4 | Nova-AX verification_runs·verification_receipts 테이블에 이 팀 스코프 행이 각각 0건이다 — 결박 가능한 사전 증거가 없는 첫 제출이다 | **upheld_zero_prior_team_runs_and_receipts** |
| A5 | Nova-AX verification_runs 테이블에서 이 팀 자신의 행은 0건이지만, 회사 전체로는 형제 팀 소유의 런이 존재한다 | **upheld_zero_own_team_runs_prior_company_runs_belong_to_siblings** |
| A6 | 검증 지시는 status=dispatched, attempt_count=3이며 task 행은 3건뿐이고, 재발행된 워커는 바로 이 감사를 수행 중인 현재 세션 자신이다. 선행 시도 1은 자체완료 격리, 선행 시도 2는 로그된 실패 주체와 최종 상태가 불일치한다 | **upheld_third_attempt_worker_is_this_session_prior_rows_diverge_from_logs** |
| A7 | team_doc-word 스코프에 열린(action_required/resubmitted) 반시드 루프가 0건이며, verification_loops 행 자체가 0건이므로 루프 완료 조건은 공집합으로 충족된다 | **upheld_zero_loops_vacuously_satisfied** |
| A8 | org_documents 산하 8건의 검증 지시 전부가 subject_task_id=null인 자기참조형이며 동일 배치로 함께 발행된 신생 회사 온보딩 감사 스윕의 일부다. 이 감사 시점까지 형제 팀 중 team_doc-excel, team_doc-hwp은 이미 completed(승인)로, team_doc-mcp-skills, team_doc-ppt, team_doc-standards은 cancelled(재시도 소진)로 종결되었다 | **upheld_company_wide_self_referential_onboarding_sweep** |

주장 8건 전부 판정 완료(`assertionsUnadjudicated=0`) — 공란 없음. 이 팀의 과거 산출물에 대한
주장은 없다 — 산출물 자체가 존재하지 않기 때문이다(A2/A3 참조).

## 2. 발견 (Findings)

**F1** 팀 레지스트리(`teams` 테이블)에 `team_doc-word`(name="Word 문서팀", organization_id=`org_documents`)가 `is_active=1`·`is_always_on=1`·`created_at=2026-08-08 16:41:11`로 존재하며, 이 감사 지시(`created_at=2026-08-08T16:44:26.264Z`)는 팀 생성으로부터 약 3분 뒤 발행되었다

**F2** 라이브 `tasks` 테이블에 `team_id='team_doc-word'`인 행은 이 감사 디스패치 세 건(`task_K8bmD_O0Kr-593cF` 현재 실행 중, `task_Ed50JPvQdFRY_tOn`·`task_Dm-7nP1iXiEQEgKp` 선행 시도)뿐이며, 그 외 팀의 실제 산출물 task는 0건이다 — 이 팀은 아직 실제 문서 작업을 수행한 이력이 없다

**F3** 라이브 `work_reports` 테이블에 `subject_id='team_doc-word'`인 행은 0건이다 — 이 팀에 발급된 업무보고 슬롯이 한 번도 없다

**F4** Nova-AX `verification_runs`·`verification_receipts` 테이블에 `company_id='org_documents' AND team_id='team_doc-word'`인 행은 각각 0건이다 — 이 팀의 첫 감사 제출이며 결박 가능한 사전 증거가 없다

**F5** 검증 지시 `vdir_188bbc06-3c92-4ce2-80d7-6f5a462f25c2`는 `status=dispatched`, `attempt_count=3`이며, 라이브 `tasks` 원장에는 이 팀에 대해 세 행(`task_Ed50JPvQdFRY_tOn`·`task_Dm-7nP1iXiEQEgKp` 선행, `task_K8bmD_O0Kr-593cF` 현재)만 존재한다. 재발행된 워커(`task_K8bmD_O0Kr-593cF`)는 라이브 게이트웨이에서 `status=running`·`assigned_to=claude-code`로 관측되며 프롬프트가 이 지시의 회사/팀 스코프(`org_documents`, `team_doc-word`)를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다

**F6** 선행 시도 1(`task_Ed50JPvQdFRY_tOn`)의 `activity_log`는 `verification_rejected`를 기록한다 — 이 시도는 외부 감사 없이 스스로 완료를 시도했다가 격리되었다. 선행 시도 2(`task_Dm-7nP1iXiEQEgKp`)의 `activity_log`는 `agent_id=codex`로 `task_created`/`task_started`/`task_failed`를 기록했으나, 그 행 자신의 최종 관측 상태는 `status=lease_expired`·`assigned_to=openclaw`이다 — 로그된 실패 주체와 행의 최종 배정 주체가 일치하지 않는다(원인 미확정, 이 감사의 결박 대상에는 영향 없음: 결박 대상은 현재 세션 자신의 task 행 `task_K8bmD_O0Kr-593cF`이다)

**F7** Nova-AX `verification_loops` 테이블에 `company_id='org_documents' AND team_id='team_doc-word'`인 행은 0건이다 — 이 팀 스코프에 열린 반시드 루프가 한 번도 생성된 적이 없으므로, 감사 지시의 `[검증기준]`("열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다")는 공집합으로 충족된다

**F8** Nova-AX `verification_runs` 테이블에서 `company_id='org_documents'`(7개 팀 합산)인 행은 `2`건 존재하며, 그 전부(`2`건)가 이 팀이 아닌 형제 팀(team_doc-excel, team_doc-hwp)에 속한다 — `team_doc-word` 자신의 사전 검증 이력은 0건이지만, 회사 전체가 최초 제출인 상태는 아니다

**F9** `org_documents` 산하 8건(팀 7개 + company-scope 1개)의 검증 지시 전부가 `subject_task_id=null`인 자기참조형이며 동일 배치(`created_at=2026-08-08T16:44:26.264Z`)로 함께 발행되었다 — 이 감사 시점까지 형제 팀 중 `team_doc-excel`·`team_doc-hwp`는 이미 `completed`(승인)로, `team_doc-mcp-skills`·`team_doc-ppt`·`team_doc-standards`는 `cancelled`(재시도 소진)로 종결되었다 — 이 팀만의 결함이 아니라 신생 회사 전체를 대상으로 한 온보딩 감사 스윕의 일부다

## 3. 팀 스코프 열린 반시드 루프

0건 — `verification_loops` 테이블에 `company_id='org_documents' AND team_id='team_doc-word'`인 행 자체가 존재하지 않는다(F7). 감사 지시의 `[검증기준]`("열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다")은 공집합으로 충족된다.

## 4. 결론

`team_doc-word`는 2026-08-08T16:41:11Z에 생성된 신생 팀으로, 감사 시점까지 실제 문서 작업
산출물이 전무하다(F2). 업무보고 의무 수신 이력도 없다(F3) — 아직 한 번도 보고 슬롯이 발급된 적이
없기 때문이며, 이는 팀이 보고 의무를 위반해서가 아니라 슬롯 발급 자체가 없었다는 사실이다.
Nova-AX 검증 원장에도 이 팀 스코프의 사전 이력이 전혀 없다(F4) — 다만 형제 팀 team_doc-excel·
team_doc-hwp가 이미 같은 온보딩 스윕에서 승인을 받아 회사 전체 원장은 더 이상 완전히 비어 있지
않다(F8). 검증 지시는 재시도 소진이 아니라 3차 시도(`dispatched`, `attempt_count=3`)이며, 선행
시도 1은 자체 완료 시도가 격리되었고 선행 시도 2는 activity_log와 task 행의 최종 상태가
불일치한다(F6, 정보성 발견이며 이 감사의 결박 대상에는 영향 없음). 열린 반시드 루프가 없으므로(F7)
감사 지시의 루프 완료 조건은 해당 사항이 없다(vacuous pass). 이 감사 산출물 자신의 완결성(모든
주장 판정, 모든 발견 기록, 열린 루프 공개, 번들 자기검사)을 Nova-AX 6개 기관에 제출해 독립적
기계 증거로 결박하고, NCO 게이트웨이를 통한 결박을 우선 시도한 뒤 그것이 종결 상태(예: 워커
task가 검증 대기 상태가 아님)로 실패하면 [[project_ax_bind_via_nco_not_self_consume]]에 따라
Nova-AX `/api/activity` 직접 소비로 전환한다.
