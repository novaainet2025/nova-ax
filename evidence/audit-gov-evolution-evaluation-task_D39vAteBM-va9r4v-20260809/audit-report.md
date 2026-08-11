# Nova-AX 정기 감사 보고 — org_nco-evolution / team_gov-evolution-evaluation

- 감사 대상: `task_D39vAteBM-va9r4v` ("[업무보고 작성] 2026-08-08 오후 보고서를 작성하라", `spawned_by_cli=work-report-scheduler`)
- 검증 지시: `vdir_e93de645-91a2-4518-974b-f989e619b3d2` (status=dispatched, attempt_count=4)
- 감사 세션: `task_gPN2xNLTQWuQYanV` (이 감사를 수행 중인 현재 세션 자신)
- 생성 시각: 2026-08-09 (UTC ISO 타임스탬프는 각 증거 파일 참조)

## 요약

이 감사는 대상 작업의 자가보고를 신뢰하지 않고, NCO/Nova-AX 라이브 SQLite 원장과 라이브 HTTP 게이트웨이 응답만으로 판정한다. 대상은 완결된 435자 한국어 업무보고 본문을 생성했고 실데이터 블록을 전부 반영했지만, **그 산출물은 업무보고 원장(work_reports)에 결박되지 않았다** — 원장 기준으로는 여전히 의무 미수신(`status=missed`) 상태다. 이 부정적 사실은 은폐하지 않고 F3으로 그대로 공시한다. 이 감사 산출물 자체의 완결성(주장 판정·소견 기록·번들 무결성)은 아래 발견에 모두 기록되어 있다.

## 발견 (Findings)

**F1** 라이브 NCO 게이트웨이(`GET /api/tasks/task_D39vAteBM-va9r4v`)는 200을 반환하고 대상은 `status=reviewing`으로 존재한다 — 이 대상은 삭제되지 않았고 진행 중인 검토 대기 상태다

**F2** 대상의 `tasks.response`는 435자 분량의 완결된 한국어 업무보고 본문이며 마지막 줄(`- 다음 수집 일정: 8월 9일 오전까지 보고서 보완 완료 및 재제출 수행`)이 내용 없는 불릿 마커가 아니므로 잘림 지문이 없다

**F3** 업무보고 원장(work_reports) 행 `wr_jL3iBkzBVw-bEJk2`(2026-08-08 pm 슬롯, 마감 `2026-08-08T09:00:00.000Z`)는 대상 taskId가 완결된 응답을 생성했음에도 `status=missed`, `body_len=0`, `source_task_id=NULL`, `redispatch_attempts=4`로 남아 있다 — 업무보고 의무는 원장 기준으로 미수신 상태이며, 이 감사는 이 부정적 사실을 은폐하지 않고 그대로 공시한다

**F4** 검증 지시 `vdir_e93de645-91a2-4518-974b-f989e619b3d2`는 `status=dispatched`, `attempt_count=4`이며, 파견된 워커 작업 `task_gPN2xNLTQWuQYanV`는 라이브 게이트웨이에서 `status=running`·`assigned_to=claude-code`로 관측되고 그 프롬프트가 이 대상 taskId `task_D39vAteBM-va9r4v`를 그대로 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이므로 "감사 워커 실패" 서술은 적용되지 않는다

**F5** 이 대상의 자체완료 시도(`action=verification_rejected`, `description=task:completed`, `2026-08-08T17:24:33.524Z`)는 `"verified completion requires companyId, teamId, receiptId"`로 거부되었고, 이후 `nco-audit-pending:task_D39vAteBM-va9r4v:` 라벨의 격리 재발행 이벤트가 약 10분 간격으로 관측 시점까지 독립적으로 계속 발화한다(정확한 재발행 건수는 `evidence.subjectAuditPendingReissues` 참조 — 관측마다 신규 재발행이 추가될 수 있어 앵커에서 건수는 제외한다) — 자가보고만으로는 완료가 결박되지 않는다

**F6** 이 제출 이전 Nova-AX 원장에 이 대상(`task_D39vAteBM-va9r4v`) 앞으로 발급된 `verification_runs`·`verification_receipts`·`verification_loops` 행은 각각 0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다

**F7** 관측 시점 기준 `team_gov-evolution-evaluation` 스코프에 열린(`action_required`/`resubmitted`) 반시드 루프는 0건이며, 이 팀의 유일한 과거 루프 `vloop_8f7c56e8-236b-4608-875c-a4d11db3062a`(대상 `task_Cmr_aD1t-XCmcqAU`)는 이미 `status=completed`다 — 감사 지시의 `[검증기준]`("열린 반시드 루프가 있으면 completed여야 한다")는 공집합으로 충족된다

**F8** 본문의 수량 주장 값 집합(`{144, 45, 31.3, 97, 2, 4, 6, 31.3, 6}`)을 값 소유권 기준으로 `[실데이터]` 블록과 대조하면 `[tasks]`·`[work_reports]` 2개 블록 모두 고유값이 본문에 반영되어 있다 — 이 감사 대상 응답은 선행 사례들과 달리 부분 반영이 아닌 전체 블록 반영이다

## 요구사항 판정 (Requirements)

| ID | 내용 | 판정 근거 |
|---|---|---|
| REQ-1 | 원장의 모든 자체 주장을 지상 진실과 대조해 판정 | assertions[] 8건 전수 판정 |
| REQ-2 | 모든 발견을 본문에 마커·앵커로 기록 | findings[] 8건 전수 F1~F8로 기록 |
| REQ-3 | 팀 스코프 열린 반시드 루프를 전부 산출물에 기록 | 0건 — 공집합으로 충족 |
| REQ-4 | 증거 번들 파일 무결성 자기검사 결함 0건 | bundle-selfcheck.json 참조 |
| REQ-5 | 업무보고 의무 이행 여부를 work_reports 원장으로 판정하고 부정적 결과를 은폐하지 않음 | F3에 그대로 공시 |

## 남은 실패 / 미해결 사항

- work_reports 행 `wr_jL3iBkzBVw-bEJk2`는 여전히 `status=missed`다. 이 감사는 결박 엔드포인트를 통해 대상 작업(task_D39vAteBM-va9r4v)의 완료 이벤트에 검증 영수증을 결박하지만, 이는 [[project_ax_verification_bind_never_touches_work_reports]]에 따라 work_reports 원장 자체를 수정하지 않는다. 팀의 업무보고 재배포 절차(redispatch)가 별도로 처리해야 할 항목이다.
- 이 감사는 대상의 업무보고를 대신 제출하지 않는다([[project_ax_auditor_must_not_fabricate_subject_work_report]]).

## 증거 경로

`evidence/audit-gov-evolution-evaluation-task_D39vAteBM-va9r4v-20260809/` — `collector.mjs`, `adjudication.json`, `bundle-selfcheck.json`, `measurements.json`, `submission-payload.json`, `dry-run-result.json`, `verification-response.json`, `submit-log.json`
