# Nova-AX 정기 감사 보고 — org_nco-government / team_gov-government-hr

- 감사 대상: `task_vJMraDrNQoII7YAR` ([업무보고 작성] 2026-08-08 오후, HR Capability and Lifecycle)
- 감사 지시: `vdir_e9222c5b-356a-48d7-a278-83f1019cf5d1`
- 생성 시각: 2026-08-08 (UTC 타임스탬프는 본문 각 항목에 개별 명시)
- 산출물 성격: NCO/AX SQLite 원장 행 + 라이브 HTTP 게이트웨이 응답. 대상은 대화형 업무보고 텍스트이며 public UI 표면이 없다.

## 1. 대상 요약

`task_vJMraDrNQoII7YAR`는 팀 `team_gov-government-hr`의 2026-08-08 오후 정기 업무보고 작성 작업이다. 대상은 완전한 한국어 markdown 응답을 생성했고 스스로 완료를 시도했으나, Nova-AX 조직 감사(`organizationAuditRequired=true`)를 통과하지 못해 `status=reviewing` 상태로 정지되어 있다. 이 감사는 독립적인 기계 증거를 수집해 6개 기관에 제출하고, 승인 시 수령한 receiptId로 이 작업의 완료 이벤트를 결박한다.

## 2. 주장 대조 (assertions)

| ID | 주장 | 판정 |
|---|---|---|
| A1 | 대상은 라이브 NCO 원장에서 조회 가능하며 status=reviewing이다 | 아래 F1 참조 |
| A2 | 응답 본문은 잘림 없음 + 한국어 전용 요구 충족 | 아래 F2 참조 |
| A3 | 응답이 인용한 실데이터 수치가 프롬프트 원 수치와 일치 | 아래 F2 참조 |
| A4 | [묵시] 응답이 이미 work_reports 행으로 제출완료됨 | 아래 F4 참조 — 반증됨 |
| A5 | [묵시] 대상이 외부 감사 없이 자체 완료될 수 있었음 | 아래 F3 참조 — 반증됨 |
| A6 | [묵시] 조직 현재 슬롯이 충족 상태 | 아래 F6 참조 |
| A7 | [묵시] 이 지시의 워커 작업은 이 감사 세션과 별개 | 아래 F8 참조 — 반증됨 |
| A8 | 이 작업 앞으로 이미 발급된 verification_runs/receipts 존재 | 아래 F7 참조 — 반증됨(최초 제출) |

## 3. 발견 사항 (findings)

**F1** 라이브 NCO 게이트웨이 원장에 `task_vJMraDrNQoII7YAR` 행이 존재하며 `GET /api/tasks/task_vJMraDrNQoII7YAR` 는 200과 함께 `status=reviewing`(조직 감사 대기)을 반환한다

**F2** 이 작업의 응답 본문(길이 1811자)은 잘림 지문이 없고 한국어 전용 요구사항을 충족하며, 프롬프트에 주입된 `[tasks]`/`[work_reports]` 수치(전체=73/완료=32/실패성=40/진행=1, late=1/missed=7/submitted=1)를 본문이 정확히 그대로 인용한다

**F3** `activity_log`는 이 작업의 자체 완료 시도가 `2026-08-08T08:59:42.714Z`에 격리되어 `verification_rejected`로 기록되었음을 보여준다(사유: `verified completion requires companyId, teamId, receiptId`) — 이후 `nco-audit-pending:` 자동 재시도 대기 마커가 약 10분 간격으로 계속 누적 기록되어, 이 작업은 외부 감사가 발급한 receiptId 없이는 스스로 완료 상태로 전환될 수 없다

**F4** 팀 `team_gov-government-hr`의 현재(가장 최근 마감, 2026-08-08 오후, 마감 `2026-08-08T09:00:00.000Z`) 업무보고 슬롯 `wr_3UT5lzEf_e4PAkv-`는 `source_task_id=task_vJMraDrNQoII7YAR`로 이 작업에 정확히 연결되어 있으나 `status=missed`, `submitted_at=NULL`, `body_md` 길이 0으로 남아 있다 — NCO의 자동 수집(`ingestCompletedReportTasks`)은 `tasks.status='completed'`일 때만 이 슬롯을 `submitted`/`late`로 승격하며, 이 작업은 아직 `reviewing`이라 승격되지 않았다

**F5** 팀의 가장 최근 마감 슬롯 8개 중 7개(`2026-08-05 오후`, `2026-08-06 오전`, `2026-08-06 오후`, `2026-08-07 오전`, `2026-08-07 오후`, `2026-08-08 오전`, `2026-08-08 오후`)가 `status=missed`로 남아 있고, `2026-08-05 오전` 1건만 `submitted`(제출시각 `2026-08-05T10:34:24.853Z`)로 충족되어 있다

**F6** 조직 `org_nco-government`의 가장 최근 마감 슬롯(`2026-08-08 오후`, 마감 `2026-08-08T09:00:00.000Z`)은 `status=submitted`(제출시각 `2026-08-08T07:16:19.000Z`)로 충족되어 있다

**F7** Nova-AX 원장에 이 작업 앞으로 발급된 `verification_runs`·`verification_receipts` 행이 0건이라 이번 제출 이전에는 결박 가능한 증거가 전혀 없었다

**F8** 이 작업을 subject로 하는 감사 지시 `vdir_e9222c5b-356a-48d7-a278-83f1019cf5d1`(status=dispatched, attempt_count=9)가 배정한 워커 작업 `task_It1cUxRk9SDoevT3`는 `status=running`, `assigned_to=claude-code`로 이 감사를 수행 중인 세션 자신이다

**F9** 팀 스코프에 열린(`action_required`/`resubmitted`) 반시드 루프는 0건이다(census cutoff `2026-08-08T11:00:00.000Z`)

**F10** 이 작업 자신의 프롬프트에 냉동된 `[tasks]` 최근 7일 집계(전체=73, 완료=32)는 생성 시각(`2026-08-08T08:57:55Z`) 스냅샷이며, 이 감사 실행 시점(그 이후 경과)에 팀 `tasks` 원장을 독립 재집계하면 원 스냅샷과 다른 값으로 자연 변동한다(재집계 상세는 evidence 참조) — 원 프롬프트가 `source_tier=T1(SQLite 재조회)`로 시점 스냅샷임을 스스로 명시했으므로 이 차이는 결함이 아니라 원장의 자연 경과다

## 4. 팀 스코프 열린 반시드 루프

0건 (census cutoff `2026-08-08T11:00:00.000Z`) — F9 참조.

## 5. 결론

대상 응답 자체는 요구된 4개 섹션·한국어 전용·실데이터 정확 인용을 모두 충족하는 양호한 산출물이다(F2). 그러나 조직 감사 없이는 완료 상태로 전환될 수 없도록 격리되어 있고(F3), 그 결과 팀의 현재 업무보고 슬롯이 소스가 정확히 연결되어 있음에도 `missed`로 남아 있다(F4). 이 감사가 6/6 승인을 받아 receiptId를 NCO에 결박하면, 대상 작업이 `completed`로 전환되고 다음 스케줄러 틱에서 `ingestCompletedReportTasks`가 연결된 work_reports 슬롯을 자동으로 `submitted`/`late`로 승격할 것으로 예상된다(코드 경로 `work-report-scheduler.ts:1810-1869`에 근거) — 이 승격 자체는 결박 이후에만 관측 가능하므로 본 감사의 [미검증항목]으로 별도 명시한다.
