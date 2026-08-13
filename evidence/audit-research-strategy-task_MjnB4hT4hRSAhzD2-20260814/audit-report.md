# 감사 보고 — org_research / team_research-strategy-2026 / task_MjnB4hT4hRSAhzD2

정기 감사 지시(회사=`org_research`, 범위=`team_research-strategy-2026`, 감사 대상 원본
작업=`task_MjnB4hT4hRSAhzD2`)에 대한 독립 증거 수집 결과다. 이 문서는 SQLite 원장
(`nco.db`, `nova-ax.db`)과 라이브 HTTP 게이트웨이 응답만을 읽어 작성했으며, 대상 팀의
업무보고를 대신 작성하거나 제출하지 않는다.

## 요약

대상 작업 `task_MjnB4hT4hRSAhzD2`는 라이브 NCO 원장에서 완전히 소실된 상태(0행, 404)다.
이 작업에 걸린 감사 지시(`vdir_b7030a7c-08d0-4bc8-9f4d-b0646931c847`)는 조회 시점 기준
`status=cancelled`, `attempt_count=10`이며, 그 워커였던 작업은 `lease_expired`로 이 감사
세션과는 무관하다. 대상은 2026-08-07T00:08:19Z에 스스로 완료를 선언하려다 격리되었고, 이후
별도의 completion-bridge 폴러가 2026-08-07T00:08:19Z~2026-08-08T23:26:24Z 사이 약 10분
간격으로 274회 추가 격리를 반복했으나 그 이후로는 신규 이벤트가 없어 현재는 정지 상태다.
이 팀의 2026-08-07 `am` 업무보고 슬롯은 이 감사 대상 작업이 채우도록 디스패치되었던 것으로
보이나 원장에는 여전히 `missed`로 남아 있다.

## 발견

**F1** (critical)
대상 작업 `task_MjnB4hT4hRSAhzD2`는 라이브 NCO 게이트웨이 원장(`nco.db`)에서 0행이며, `dead_letter_tasks`에도 0행이다. `GET /api/tasks/task_MjnB4hT4hRSAhzD2`는 404 `Task not found`를 반환한다.

**F2** (major)
이 대상은 자체 `activity_log`에 `task_created`(2026-08-07T00:04:31Z, codex)→`task_started`(codex)→`task_failed`(2026-08-07T00:04:37Z, codex)→`task_started`(opencode)→`task_chunk`/`task_progress` 3회(2026-08-07T00:05:22Z~00:08:00Z)→자기완료 시도 격리(2026-08-07T00:08:19Z, 사유=`verified completion requires companyId, teamId, receiptId`, `nco-audit-pending:` 라벨 없음) 순으로 기록되어 있으며, 이후 completion-bridge 폴러(`nco-audit-pending:` 라벨)가 2026-08-07T00:08:19Z~2026-08-08T23:26:24Z 사이 약 10분 간격으로 총 274회 추가 격리를 반복했고(사유별: `verified completion requires receiptId` 273회, `verification scope registry is not ready` 1회) 그 이후로는 신규 이벤트가 없다. 대상 자신의 초기 시도 1건과 폴러의 274건을 합쳐 총 275건의 격리 이벤트가 있으며, 전부 receiptId 없이 스스로를 완료로 선언하려 한 시도이지 정당한 검증 통과가 아니다.

**F3** (major)
이 대상에 대한 감사 지시는 `vdir_b7030a7c-08d0-4bc8-9f4d-b0646931c847`(type=`audit_required`)이며, 조회 시점 기준 **status=`cancelled`**, `attempt_count=10`, `created_at=2026-08-07T00:08:19.354Z`, `updated_at=2026-08-07T01:49:20.173Z`이다(취소 원인은 원장에 별도 필드로 기록되어 있지 않아 단정하지 않는다 — 동일 팀 스코프의 다른 취소된 지시들은 attempt_count가 6, 8, 11, 23, 27 등으로 고정 상한 가설과 맞지 않는다). 이 지시가 파견했던 워커 `task_u9jXeoRk9LylSDYU`는 NCO 원장에서 `status=lease_expired`, `assigned_to=openclaw`로 조회되며, 이는 이 감사 세션과 무관한 종료된 이전 시도다.

**F4** (major)
completion-bridge 격리 폴러(`nco-audit-pending:` 라벨, 274건, 2026-08-07T00:08:19Z~2026-08-08T23:26:24Z, 약 10분 간격)는 감사 지시(F3, 현재 `status=cancelled`)의 재디스패치 생명주기와는 별개의 독립 프로세스였으며, 2026-08-08T23:26:24Z 이후로는 신규 격리 이벤트가 없어 현재는 정지 상태다.

**F5** (informational)
팀 `team_research-strategy-2026`의 2026-08-07 `am` 업무보고 슬롯(`wr_aAO-in5966p0aWl3`)은 `status=missed`로 제출 기록이 없으며 `source_task_id`가 `NULL`이다. 이 감사 대상(`task_MjnB4hT4hRSAhzD2`)이 그 `am` 슬롯을 채우도록 디스패치된 작업이었음이 완료 격리 이벤트 본문의 프롬프트 텍스트(`2026-08-07 오전 보고서를 작성하라`)로 확인되며, 원장의 `source_task_id` 역참조 누락과는 별개의 사실이다. 이 감사관은 대상 명의로 업무보고를 대신 제출하지 않는다.

**F6** (informational)
팀 스코프에는 **다른 대상**(`task_MTrxZk2VBLRvdm4o`)에 연결된 열린 반시드 루프 1건이 조회 시점 기준 존재한다: `vloop_2f313a8e-9915-4dd1-a849-32abb770289c`(actor=`claude-code-audit`, iteration 1/5, created_at=2026-08-06T02:02:46.514Z). 이 감사 대상(`task_MjnB4hT4hRSAhzD2`)에는 연결된 루프가 없다(F3 대응 조회, `loopsForTask` 0행). 이 루프는 본 감사 지시의 대상이 아니므로 이번 제출로 닫지 않는다 — 공개하되 결박하지 않는다.

## 결론 및 결박 방식

대상 작업이 라이브 원장에 존재하지 않으므로(F1), `POST /api/tasks/task_MjnB4hT4hRSAhzD2/verification`은
터미널 실패(404 `task_not_found`)가 예상된다. 이 경우 이 감사는 결박을 위해 Nova-AX 직접 활동
소비(`POST /api/activity`, action=`task_complete`)로 폴백하며, 그 사실을 submit-log.json에
기록한다. 자기참조형 목표(이 감사 산출물 자신의 완결성)로 6개 기관 제출을 시도하고, 승인 시
receiptId를 이 문서에 기록한다. 감사 지시가 이미 `cancelled`(F3)이므로 이번 결박이 그 지시의
상태를 되살리지는 않으며, 그 사실은 submit-log.json에서 사후 확인한다.
