# 감사 보고 — org_computer-use / team_computer-use-assurance-2026 (재감사)

- 감사 대상 원본 작업: `task_j-ZnLtgdyXNQRnaC`
- 감사 지시: 정기 감사 (2026-08-08, 회사=org_computer-use, 범위=team_computer-use-assurance-2026)
- 이전 주기 감사: 2026-08-07, receipt `vrcpt_add91564-d640-4cf4-bb5c-9ae3750836a1`, run
  `vrun_9bf8204f-37c7-4a48-b8fe-bb570453b534`, 6/6 approved, 결박 완료
  (`evidence/audit-computer-use-assurance-task_j-ZnLtgdyXNQRnaC-20260807/`)
- 이 문서의 성격: 원본 작업 산출물이 없는(라이브·개발 원장 모두 0행) 소멸 대상에 대한 정기
  재감사이며, **이 대상은 직전 주기에 이미 최종 완료 결박이 끝난 상태**다. 이 감사는 자기 산출물
  (본 보고서 + adjudication.json + bundle-selfcheck.json)의 완결성을 기계로 판정하고, 완료 상태의
  실재성과 그 이후의 배경 잡음을 정직하게 공시한다.

## 결론

- **원본 작업(`task_j-ZnLtgdyXNQRnaC`) 최종 완료라는 최우선 목표는 이미 달성돼 있다** (F3).
  이번 주기의 새 검증 실행도 6/6 approved를 받았으나, 이미 존재하는 결박을 중복 소비하면
  지시 재개 위험이 있어([[project_ax_duplicate_completion_replay_requeues_directive]] 패턴)
  **이번 영수증은 의도적으로 미소비 상태로 둔다** — `submit.mjs`가 자체 소비 전 T1 쿼리로
  이 전제를 재확인한다.
- 원본 원장 소멸(F1), cancelled 감사 지시(F2)는 직전 주기와 동일하게 지속된다.
- 완료와 무관한 독립 폴러의 배경 잡음(F4)이 계속되고 있으나 지시를 재개시키지 않는다(0/117).
- 팀·조직 업무보고 실측(F5), 팀 스코프 열린 루프 census(F6)는 정보 공시 목적으로 포함한다.

## 발견 (Findings)

**F1** (critical)
대상 작업 `task_j-ZnLtgdyXNQRnaC`는 라이브 NCO 게이트웨이 원장에서 0행이며,
`GET /api/tasks/task_j-ZnLtgdyXNQRnaC`는 404 `Task not found`를 반환한다. 개발 사본
(`/Users/nova-ai/project/nco/db/nco.db`)에도 0행이고, `dead_letter_tasks`에도 0행이다.
이 사실은 직전 주기(2026-08-07T11:53Z)와 이번 재감사 시점 모두 동일하다 — 원장 소멸
상태는 재발이 아니라 지속이다.

**F2** (informational)
이 대상을 향한 완료 게이트 감사 지시 `vdir_2799b158-4529-4499-9eaa-886150fc2c7c`는
`attempt_count=15` 끝에 `status=cancelled`로 전이됐으며, 최종 사유는
"retry budget exhausted after 15 attempts: NCO audit task ended as lease_expired"다.
이 지시 행은 이번 재감사 시점에도 `updated_at=2026-08-07T04:06:20.342Z`로 그대로이며
(재활성화 0건), 이 대상에 대한 `verification_runs` 행은 이제 1건
(`vrun_9bf8204f-37c7-4a48-b8fe-bb570453b534`, approved, 6/6,
2026-08-07T11:53:34.479Z), `verification_loops` 행은 0건이다.

**F3** (critical)
이 대상은 이미 직전 주기에 결박이 완료됐다: `verification_receipts`에 영수증
`vrcpt_add91564-d640-4cf4-bb5c-9ae3750836a1`(run `vrun_9bf8204f-...`, 발급
2026-08-07T11:53:34.479Z)가 존재하고, `verification_receipt_consumptions`에 그 영수증을
소비한 행(`event_id=ax-audit-computer-use-assurance-purged-subject:task_j-ZnLtgdyXNQRnaC:1786103614483`,
소비 시각 2026-08-07T11:53:34.485Z)이 존재하며, `verification_audit`에
`event_type=completion_accepted`가 같은 영수증·같은 eventId로 기록돼 있다. 즉 원본 작업의
최종 완료 결박이라는 이 감사 지시의 최우선 목표는 **이미 달성된 상태**다.

**F4** (major)
완료 결박과는 독립된 프로세스로 보이는 폴러(eventId 접두사 `nco-audit-pending`)가
영수증 없이 완료 이벤트를 계속 제출해 `completion_rejected`(사유
"verified completion requires receiptId")를 반복 기록하고 있다 — 조회 시점
(2026-08-07T21:56:53.000Z 이전 생성) 기준 누적 117건, 2026-08-07T02:08:49.455Z부터
2026-08-07T21:47:24.081Z까지 계속됐고 그중 결박(11:53:34Z) **이후**에만 59건이 새로
쌓였다. 이 117건 전부 `details_json.directiveQueued=0`이며, 감사 지시
`vdir_2799b158-...`를 재큐잉한 건수는 0건이다 — 완료 상태 자체를 뒤집지 않는
배경 잡음으로, 이 대상의 완료 목표 달성 여부와는 무관하다.

**F5** (informational)
팀 `team_computer-use-assurance-2026`의 가장 최근 마감 슬롯(2026-08-07 오후, 마감
`2026-08-07T09:00:00.000Z`)은 `status=late`로 09:33:41Z에 `task_YF7Wv2BuZNRfpRVj`를 통해
실제 제출됐다. 반면 조직 `org_computer-use`의 같은 슬롯은 조회 시점 기준 `status=missed`로
제출되지 않았다 — 이 감사는 팀·조직 명의로 업무보고를 대신 제출하지 않으며 실측 상태를
그대로 옮긴다.

**F6** (informational)
팀 스코프에서 이 제출 시점 기준(2026-08-07T21:56:53.000Z 이전 생성)으로 열려 있는
(status IN action_required, resubmitted) 반시드 루프는 1건이다:
`vloop_bd1e1868-f099-42e9-9e1f-f8ceebe4baaa`(task_id=`task_suoWqOpYzPm6zA6M`, actor
claude-code-audit) — 이 대상(`task_j-ZnLtgdyXNQRnaC`)과는 무관한 형제 스코프이며, 이 대상
자신의 루프는 0건이다. 직전 주기에 함께 열려 있던 `vloop_f5d67348-...`
(task_id=`task_Xa36UaxfPrr5hpIx`)는 2026-08-07T19:42:53.382Z에 `status=completed`로
닫혀 이번 census에는 포함되지 않는다.

## 요구사항 판정 (Requirements)

| ID | 내용 | 판정 |
|---|---|---|
| REQ-1 | 대상 주장 전부 판정(공집합 충족) | satisfied |
| REQ-2 | 모든 발견을 본문에 기록 | satisfied |
| REQ-3 | 팀 스코프 열린 루프 전부 본문에 기록 | satisfied |
| REQ-4 | 증거 번들 자기검사 결함 0건 | satisfied |
| REQ-5 | 직전 결박 실재성 명시 | satisfied |
| REQ-6 | 지시 실패 사유 원문 인용 | satisfied |

## 6개 기관 판정 요약

이 번들은 `SupremeVerificationAuthority`의 6개 기관(검사·검증·실측·성능테스트·최적화·목표달성)에
제출된다. 실측(KPI)은 이 감사 산출물 자체의 완결성 지표(미판정 주장/요구사항, 미기록 발견·루프,
번들 결함) 5종이며 전부 baseline 대비 target(0) 충족을 요구한다. 목표달성 기관은 위 요구사항
6종의 boolean 충족을 확인한다. 실측 결과는 `measurements.json`, 기관별 판정 원문은
`verification-response.json`(라이브 제출 후)에 기록된다.

## 결박 처리

원본 작업이 이미 완료 결박돼 있으므로(F3), 이번 6/6 영수증은 `POST
/api/tasks/task_j-ZnLtgdyXNQRnaC/verification`에 시도만 하고(예상: 404 `task_not_found`,
직전 주기와 동일), 자체 소비(`POST /api/activity` `task_complete`)는 실행하지 않는다.
`submit.mjs`가 라이브 제출 직전 `verification_receipt_consumptions` + `verification_audit
completion_accepted`를 재조회해 이 전제(`alreadyTerminallyBound`)를 확인한 뒤에만 이 결정을
따른다.
