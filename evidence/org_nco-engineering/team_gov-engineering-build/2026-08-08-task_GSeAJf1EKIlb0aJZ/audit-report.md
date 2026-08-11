# 감사 보고 — org_nco-engineering / team_gov-engineering-build / task_GSeAJf1EKIlb0aJZ
2026-08-07/08 정기 감사 (신규, 반시드 루프 아님 — 단 형제 태스크 churn 있음)

## 대상 개요

대상 `task_GSeAJf1EKIlb0aJZ`는 team_gov-engineering-build의 2026-08-07 오후(PM) 업무보고
작성을 위해 자동 생성된 태스크다(`spawned_by_cli="work-report-scheduler"`, 생성
2026-08-07T11:12:21Z). 이 감사는 이 태스크가 실제로 정당한 완료(영수증 결박)와 업무보고
의무 수신에 도달했는지를 독립적으로 판정한다. 이 대상은 같은 업무보고 슬롯을 목표로 한
형제 태스크 `task_g5p3WRvRcU9Ke5cB`(이미 별도 감사에서 6/6 승인·결박됨)의 재파견이며, 이
churn 관계 자체가 F7의 핵심 발견이다.

## 발견 (Findings)

**F1** 대상 작업 `task_GSeAJf1EKIlb0aJZ`는 라이브 NCO 게이트웨이 원장(`nco.db`)에서 조회 가능하다
(`GET /api/tasks/task_GSeAJf1EKIlb0aJZ` → 200, `status="reviewing"`). 이 대상은 라이브 원장에 존재한다.

**F2** 이 대상은 nco-completion-gate에 의해 자기완료 시도가 2026-08-07 16:50:52 UTC 이전 기준
**총 35회 격리(quarantine)**됐다: 최초 시도(action=`task_completed`, 사유=`verified
completion requires companyId, teamId, receiptId`) 이후 `nco-audit-pending` 라벨의
10분 간격 시스템 폴러가 반복 기록(action=`verification_rejected`, 사유=`verified completion
requires receiptId`). 전부 receiptId 없이 스스로를 완료로 선언하려 한 시도이거나 그 시도에 대한
반복 재확인이지 정당한 검증 통과가 아니다.

**F3** 이 대상에 대한 감사 지시는 `vdir_cdbe44d8-7114-445f-95a9-f3666f7bccdd`
착수 시점 관측 기준(type=`audit_required`, status=`dispatched`,
`attempt_count=57`)이다. 이 지시에는 `loop_id`가 없다 — 즉 이 감사는
반시드 루프 교정이 아니라 **신규 정기 감사**다.

**F4** 이 대상이 목표로 하는 `work_reports` 슬롯(`team_gov-engineering-build`,
`report_date=2026-08-07`, `report_slot=pm`, id=`wr_vG1JfSZHaxBzjTV7`)은 조회 시점
(2026-08-07T16:50:52.000Z) 기준 `status=missed`이며 `due_at=2026-08-07T09:00:00.000Z`로 이미
마감이 지났고, `submitted_at`과 `source_task_id`가 모두 비어 있으며 `redispatch_attempts=5`이다.
즉 대상 태스크는 `tasks.response`에 완결된 한국어 보고 본문을 작성했지만, 그 산출물은
`work_reports` 원장으로 연결·제출되지 않았다 — 업무보고 의무는 미수신 상태다. 이 감사는 그
팀 명의로 대신 제출하지 않는다.

**F5** 이 스코프의 최근 마감(due_at≤조회시점) 업무보고 슬롯 현황: 팀
`team_gov-engineering-build` 2026-08-07 AM(`status=missed`)·PM(`status=missed`, F4);
조직 `org_nco-engineering` 2026-08-07 AM(`status=missed`)·PM(`wr_UPacn2McWHs4xK03`,
`status=submitted`, `submitted_at=2026-08-07T07:07:46.000Z`, `source_task_id=task_qGICfA5wr96HFfcI`,
`body_len=2971`). 조직 단위 PM 보고는 수신됐고 팀 단위 PM 보고(F4의 대상)는 미수신이다 —
두 스코프의 상태가 서로 다르므로 뭉뚱그려 보고하지 않는다.

**F6** 이 감사 지시에는 열린 반시드 루프(`loop_id`)가 없다(F3). 팀 스코프 전체를 조회 시점
(2026-08-07T16:50:52.000Z) 기준 `status IN ('action_required','resubmitted')`으로 조사한 결과
열린 반시드 루프는 **0건**이다 — 팀 스코프에 잔여 반시드 루프가 없어 이 조건(검증기준 2문)은
공집합으로 충족된다.

**F7** 이 대상은 같은 `work_reports` 슬롯(`wr_vG1JfSZHaxBzjTV7`)을 목표로 한 형제 태스크
`task_g5p3WRvRcU9Ke5cB`의 재파견이다. 그 형제 태스크는 이전 감사에서 이미 6/6 승인·결박됐다
(`receiptId=vrcpt_14271f55-17c8-4e00-8fdc-35fe77ea3275`, `completed_at=2026-08-07 10:47:22`,
지시 `vdir_3dafab18...`는 현재 `status=cancelled`). 그러나 그 결박은
`work_reports` 원장을 갱신하지 못했고([[project_ax_verification_bind_never_touches_work_reports]]),
결박 약 25분 뒤(`2026-08-07T11:12:21Z`) work-report-scheduler가 여전히 미수신인 같은 슬롯에
대해 이 신규 대상 `task_GSeAJf1EKIlb0aJZ`를 다시 파견했다. 이는
[[project_ax_completion_bridge_churn_distinct_from_audit_run_churn]]이 기록한 패턴의 실측
재확인이며, 이 신규 대상은 이전 감사의 중복이 아니라 그 결박으로도 해소되지 않은 잔여
업무보고 의무에서 파생된 독립적으로 새 행이다.

## 감사기준 판정

- "Nova-AX의 새 검증 실행이 6/6 approved" — 본 제출로 신규 실행 목표.
- "열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다" — F6에 따라 팀 스코프에
  열린 반시드 루프가 0건이므로 이 조건은 공집합으로 충족(N/A).

## 원본 작업 최종 완료 바인딩

`POST /api/tasks/task_GSeAJf1EKIlb0aJZ/verification`을 receiptId 발급 직후 시도한다. F1에
따라 대상 행이 라이브 NCO 원장에 존재하므로(status="reviewing") 이 경로가 정상 결박될 것으로
기대한다. 실패 시 대체 경로(`POST :6300/api/activity` `action=task_complete` + receiptId)로
직접 소비해 결박한다(`submit-log.json`에 실측 기록).

## 미해결 실패 (OPEN FAILURES) — 대상 업무 그 자체의 실패, 이 감사가 대신 고치지 않음

- F4/F7: 팀 `team_gov-engineering-build`의 2026-08-07 PM 업무보고(`wr_vG1JfSZHaxBzjTV7`)는
  형제 태스크의 완결된 6/6 결박(F7)에도 불구하고 여전히 `missed` 상태로 남아 있다. 검증 결박
  성공이 업무보고 원장을 갱신하지 않으며, 대상 태스크의 응답 본문이 존재한다는 사실도 업무보고
  의무 수신을 의미하지 않는다. 이 감사는 대상 팀 명의로 `POST /api/work-reports/:id/submit`을
  호출하지 않았으며 앞으로도 호출하지 않는다 — 실제 제출은 오직 NCO 디스패처
  (work-report-scheduler)의 정당 경로를 통해서만 발생해야 한다.
- 이 실패는 `requirements[]`에 `satisfied:true`로 올리지 않았다 — 이 감사 스스로 통제 가능한
  항목(REQ-1~REQ-7, 전부 이 감사 프로세스 자신의 완결성에 관한 것)만 requirements에 올렸다.

## 증거 경로

`/Users/nova-ai/project/nova-ax/evidence/org_nco-engineering/team_gov-engineering-build/2026-08-08-task_GSeAJf1EKIlb0aJZ/`

## 결박 결과 (실측, 2026-08-07T16:55:22Z)

- 검증 실행 `vrun_eeacad5a-d456-4165-bc40-7fd714a6dc77` → `approved`, 6/6 기관 통과
  (`verification-response.json`).
- `receiptId=vrcpt_ee669566-da46-4f89-9dd6-17693be7d864`.
- `POST :6200/api/tasks/task_GSeAJf1EKIlb0aJZ/verification` → `200
  {"ok":true,"status":"completed","verificationStatus":"approved"}` — F1과 일치, 대상 행이
  라이브 원장에 있었으므로 정상 결박됐다(대체 경로 불필요).
- 결박 직후 재조회(T1): `GET /api/tasks/task_GSeAJf1EKIlb0aJZ` → `status="completed"`,
  `completed_at="2026-08-07 16:55:22"`, `metadata_json.verificationStatus="approved"`.
- 영수증 소비 확인(T1): `verification_receipt_consumptions.id=vuse_ead1dd43-1915-4f6a-aa04-38c589dd1dc6`,
  `consumed_at=2026-08-07T16:55:22.859Z`, `event_id=nco-audit-approved:task_GSeAJf1EKIlb0aJZ:1786121722858`.
- `work_reports` 재조회(`post-bind-work-report-requery.json`): 결박 **전후 완전히 동일**
  (`status="missed"`, `submitted_at=NULL`, `source_task_id=NULL`, `body_len=0`) — task 결박
  성공이 업무보고 원장을 갱신하지 않았음을 실측으로 재확인(F4/F7의 실패는 결박으로 해소되지
  않음, [[project_ax_verification_bind_never_touches_work_reports]]와 일치 — 이는 F7이 예측한
  churn 패턴의 근본 원인이 이번 결박으로도 제거되지 않았다는 뜻이며, 슬롯이 여전히 missed인 한
  work-report-scheduler가 또 다른 형제 태스크를 파견할 수 있음을 시사한다).
- 감사 지시 `vdir_cdbe44d8-7114-445f-95a9-f3666f7bccdd` → 결박 직후 재조회 시 `status="cancelled"`
  (`attempt_count=57`, `updated_at=2026-08-07T16:55:23.260Z`) — 지시가 정상 종결됐다.
