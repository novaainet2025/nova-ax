# 감사 보고 — org_nco-command / team_gov-command-intake / task_IcFMseruyOUEqNT3
2026-08-08 정기 감사 (자기참조형 제출 — 대상을 겨눈 지시는 이미 cancelled로 터미널이나, NCO 스케줄링 계층이 이 지시와 무관하게 새 워커를 재생성)

## 대상 개요

대상 `task_IcFMseruyOUEqNT3`는 team_gov-command-intake의 "2026-08-08 오전 보고서를
작성하라" 업무보고 작성 태스크로, AX `activity_log`에 2026-08-08T01:10:28Z `task_created` →
같은 시각 `task_started` → 이후 `verification_rejected` 16건(2026-08-08T01:11:11Z →
2026-08-08T03:34:08Z, 약 10분 간격)의 lifecycle이 기록돼 있다. 그러나 라이브 NCO 게이트웨이
원장(`tasks` 테이블)에는 이 id의 행이 존재하지 않는다. 이 대상을 겨눈 감사 지시
`vdir_1fad8e43-a30e-461c-a9bc-27eb987d18b9`는 26회 재시도 끝에 이미 `cancelled`로 터미널이다.
이 감사는 이 태스크가 실제로 정당한 완료(영수증 결박)와 업무보고 의무 수신에 도달했는지를
독립적으로 판정한다.

## 발견 (Findings)

**F1**
대상 작업 `task_IcFMseruyOUEqNT3`는 라이브 NCO 게이트웨이 원장(tasks)에서 0행이며, `GET /api/tasks/task_IcFMseruyOUEqNT3`는 404를 반환한다. `id LIKE '%IcFMseruyOUEqNT3%'` 근사 검색도 0행이다.

**F2**
이 대상을 겨눈 감사 지시 `vdir_1fad8e43-a30e-461c-a9bc-27eb987d18b9`는 status=`cancelled`(attempt_count=26, last_error `retry budget exhausted after 26 attempts: NCO audit task ended as failed`)로 이미 터미널이며, 그 지시가 직접 기록한 워커 task `task_sSQ1ezp2n3En4UYj`도 status=`failed`다. 그런데도 NCO 스케줄링 계층이 이 지시와 무관하게 새 워커 task `task_n0UEw_eI8yLvpVy2`(status=`running`, assigned_to=`claude-code`, prompt가 이 감사 세션 자신의 지시문과 정확히 일치)를 지시 취소 이후(2026-08-08T03:30:59Z)에 재생성했다 — 이 새 워커 task가 바로 이 감사 세션 자신이며, 이미 cancelled인 지시 레코드에는 귀속되지 않는다.

**F3**
완료-브리지 폴러(감사 지시와 독립된 메커니즘)의 `completion_rejected` 이벤트가 이 제출 시점 기준(2026-08-08T03:40:00.000Z 이전 생성) 16건 누적됐다(2026-08-08T01:11:11.686Z → 2026-08-08T03:34:08.377Z, 약 10분 간격) — AX activity_log는 대상에 대해 task_created→task_started→(verification_rejected x16)의 lifecycle을 주장하지만, 라이브 NCO 원장에 대응 행이 없어 이 주장들을 확인할 지상 진실이 존재하지 않는다.

**F4**
팀 `team_gov-command-intake`의 대상이 목표로 한 업무보고 슬롯(2026-08-08 오전, `wr_g_q_FgOK2jRI7jm-`)의 실측 상태를 그대로 옮긴다 — 마감(due_at=2026-08-08T02:30:00.000Z)이 지났고 status=`missed`, 제출되지 않았으며(submitted_at=null), source_task_id는 null이라 이 대상 task와 연결된 적이 없다.

**F5**
팀 스코프에서 이 제출 시점 기준(2026-08-08T03:40:00.000Z 이전 생성)으로 열려 있는 반시드 루프는 0건이다 — 공백이 아니라 '없음' 판정으로 기록한다. 같은 스코프에서 동시에 활성 상태(queued/dispatched)인 다른 감사 지시도 0건이다.

**F6**
이 감사는 팀의 업무보고를 대신 제출하지 않는다 — 조직 스코프 7일 업무보고 수신율(직교 지표, 이 대상의 결과와 독립, 54건 중 31건 수신)만 공시값으로 기록한다.

## 판정 요약

- REQ-1~REQ-6 전 항목의 실측 verdict/근거는 `adjudication.json`을 지상 진실로 삼는다.
- REQ-1: 대상에 대해 AX 원장이 남긴 주장(18건)을 전부 지상 진실과 대조해 판정 — assertions[].verdict 전부 산출.
- REQ-2: 이 감사 산출물의 모든 발견(F1~F6)을 본문에 마커·앵커로 기록 — 위 6건 전부 기록됨.
- REQ-3: 팀 스코프 열린 반시드 루프(F5, 0건)를 산출물에 식별자로 기록 — 공백 루프이므로 자명하게 충족.
- REQ-4: 증거 번들 파일 무결성(해시·바이트) 자기검사 결함 0건 — `bundle-selfcheck.json`이 지상 진실.
- REQ-5: 라이브 NCO 원장 조회 불가(404·0행, F1)를 findings에 명시 — 충족.
- REQ-6: 대상 업무보고 슬롯의 실제 제출 상태(F4)와 completion-bridge 독립 churn 건수(F3)를 findings에 정확히 기록 — 충족.

## 결박 (Binding)

이 대상은 라이브 NCO 원장에 행이 없으므로(F1) `POST /api/tasks/task_IcFMseruyOUEqNT3/verification`
결박은 영구 터미널(404)이 예상된다. 승인된(6/6) 영수증은 `POST :6300/api/activity`
(`action:"task_complete"`)로 직접 소비해 결박한다. F2에 따라 이 directive는 이미 `cancelled`로
터미널이므로, 직접 소비가 성공해도 `verification_directives` 행 자체가 `completed`로 전이되지는
않는다(project_ax_cancelled_directive_stays_cancelled_after_direct_consumption — 소비 SQL은
queued/dispatched 지시만 자동 완료 처리한다). 이 결과는 T1 재조회로 `submit-log.json`과 최종
보고에 정확히 기록한다.

## 미검증 항목

- 대상의 실제 markdown 업무보고 본문 산출 여부(라이브 NCO 원장에 행이 없어 원천적으로 확인 불가 —
  `unverifiable_deliverable_absent`로 판정, "없음"이 아니라 "확인 불가"임에 유의).
- 2026-08-08 오전 슬롯(`wr_g_q_FgOK2jRI7jm-`)의 최종 제출 여부 — 이미 마감을 넘겨 `missed`로
  확정됐으나, 이 팀 명의로 사후 제출을 대신하지 않으므로 그 상태의 향후 변화는 이 감사 범위 밖.
- cancelled 지시(`vdir_1fad8e43...`)가 direct consumption 이후에도 completed로 전이되지 않는다는
  판단은 과거 실측(project_ax_cancelled_directive_stays_cancelled_after_direct_consumption)에
  근거한 예상이며, 이번 제출 이후 T1 재조회로 실측 재확인한다.
