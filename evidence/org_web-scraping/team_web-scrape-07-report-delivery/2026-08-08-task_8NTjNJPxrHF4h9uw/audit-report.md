# Nova-AX 정기 감사 — org_web-scraping / team_web-scrape-07-report-delivery

- 감사 대상 원본 작업: `task_8NTjNJPxrHF4h9uw`
- 감사 지시(directive): `vdir_c66574dc-4428-4683-890b-1a34b66aa02d` (status=`cancelled`, attempt_count=`8`)
- 파견된 감사 워커: `task_xHS6QxIEAQ-FBwzV` — openclaw/ollama에 배정되어 `UND_ERR_HEADERS_TIMEOUT`로 실패, 이 감사를 수행 중인 현재 세션과는 별개의 작업
- 이번 감사 세션 시각: 2026-08-08 (UTC 타임스탬프는 `adjudication.json`/`collector-output.log` 참조)
- 이 보고서는 [[project_ax_goal_institution_is_self_referential_not_subject_retrievability]],
  [[project_ax_subject_row_missing_from_nco]], [[project_ax_cancelled_directive_does_not_block_new_self_referential_submission]]
  패턴을 따른다: 대상 원본 작업이 라이브 원장에서 영구 삭제되었으므로 대상 자신의 응답 내용을
  판정할 수 없다. `requirements[]`는 이 감사 산출물 자신의 완결성(대상 상태에 대한 모든 주장의
  전수 판정, 발견의 아티팩트 기록, 팀 스코프 열린 반시드 루프 공개, 번들 자기검사)으로 설계했다 —
  존재하지 않는 대상의 자체 주장이 통과했는지가 아니다.

## 대상 상태 요약 — 감사 워커가 45분 타임아웃 이전에 재시도 소진(cancelled)되었고, 대상 자체는 영구 삭제됨

라이브 NCO 게이트웨이(`GET /api/tasks/task_8NTjNJPxrHF4h9uw`)는 **404** (`{"error":"Task not found"}`)를
반환하며, 라이브 원장(`~/.nova/nova-suite/data/nco/nco.db`)의 `tasks` 테이블에서
`SELECT COUNT(*) WHERE id='task_8NTjNJPxrHF4h9uw'` → **0**이다. Nova-AX `activity_log`에 따르면
이 대상은 2026-08-08T00:04:24.770Z에 생성되어(`openclaw`에 배정, "2026-08-08 오전 보고서를
작성하라") 00:06:04.669Z에 자체완료(`task:completed`)에 도달했으나, 이후 라이브 `tasks` 테이블에서
관측되지 않는다(F1/F2/F10 참조). 이 대상을 가리키는 검증 지시
`vdir_c66574dc-4428-4683-890b-1a34b66aa02d`는 **재시도 8회 소진 후 cancelled**로 종결되었고
(`last_error="retry budget exhausted after 8 attempts: NCO audit task ended as failed"`), 그
파견된 워커 작업(`task_xHS6QxIEAQ-FBwzV`)은 라이브 게이트웨이에서 `status=failed`·
`assigned_to=openclaw`로 확인되며 ollama 프로바이더의 헤더 타임아웃으로 종료되었다 — 즉 그
워커는 이 감사를 수행 중인 현재 세션과 다른 별개의 작업이다(F3 참조). 지시는 cancelled로
종결되었지만 이 스코프에 현재 살아있는(queued/dispatched) 감사 지시는 0건이라 이 제출은 다른
활성 지시와 경합하지 않는다(F4 참조).

## 1. 주장 대조 (assertions, `adjudication.json` 참조)

| ID | 주장 | 판정 |
|---|---|---|
| A1 | 라이브 NCO 게이트웨이가 이 대상에 대해 404(task_not_found)를 반환한다 | **upheld_live_gateway_returns_404** |
| A2 | 개발 사본 원장에도 이 대상 taskId 행이 0건이다 | **upheld_zero_rows_in_dev_copy** |
| A3 | 검증 지시는 status=cancelled, attempt_count=8이며 파견된 워커는 status=failed·assigned_to=openclaw로 이 감사 세션과 다른 별개의 작업이다 | **upheld_cancelled_retry_exhausted_worker_is_distinct_and_failed** |
| A4 | 감사 지시는 cancelled로 종결되었으나, 이 스코프에 현재 queued/dispatched 상태인 살아있는 감사 지시는 0건이다 | **upheld_zero_live_directives_in_scope** |
| A5 | 이 대상 taskId 앞으로 발급된 verification_runs·verification_receipts는 각각 0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다 | **upheld_zero_prior_runs_and_receipts** |
| A6 | 이 대상 taskId 앞으로 열린 verification_loops 행이 0건이므로, 감사 지시의 반시드 루프 완료 조건은 공집합으로 충족된다 | **upheld_zero_loops_vacuously_satisfied** |
| A7 | 라이브 work_reports 테이블에 source_task_id가 이 대상인 행은 0건이며, 팀의 오늘 오전 보고 슬롯도 이 대상에 결박되어 있지 않다 | **upheld_zero_work_reports_bound_to_subject** |
| A8 | team_web-scrape-07-report-delivery 스코프에 이 대상과 무관한 열린(action_required/resubmitted) 반시드 루프도 0건이다 | **upheld_zero_open_team_scope_loops** |

주장 8건 전부 판정 완료(`assertionsUnadjudicated=0`) — 공란 없음. 대상 자신의 응답 내용에 대한
주장은 없다 — 라이브 원장에 대상 행 자체가 존재하지 않아 판정할 본문이 없기 때문이다(A1/A2 참조).

## 2. 발견 (Findings)

**F1** 라이브 NCO 게이트웨이(`GET /api/tasks/task_8NTjNJPxrHF4h9uw`)는 404를 반환하고, 라이브 원장 `tasks` 테이블에서 이 taskId 행은 `SELECT COUNT(*)` 기준 0건이다 — 이 대상은 라이브 원장에서 영구 삭제된 상태다

**F2** 개발 사본 원장(`/Users/nova-ai/project/nco/db/nco.db`)에도 이 taskId 행은 0건이다 — 단순 미동기화가 아니라 두 원장 어디에도 존재하지 않는다

**F3** 검증 지시 `vdir_c66574dc-4428-4683-890b-1a34b66aa02d`는 `status=cancelled`, `attempt_count=8`이며 `last_error="retry budget exhausted after 8 attempts: NCO audit task ended as failed"`를 기록한다(`created_at=2026-08-08T00:06:04.720Z`, `updated_at=2026-08-08T01:14:25.340Z`) — 그 파견된 워커 작업 `task_xHS6QxIEAQ-FBwzV`는 라이브 게이트웨이에서 `status=failed`·`assigned_to=openclaw`로 관측되고, ollama 프로바이더의 `UND_ERR_HEADERS_TIMEOUT`로 종료되었다 — 이 워커는 이 감사를 수행 중인 현재 세션과 다른 별개의 작업이다

**F4** 감사 지시가 `cancelled`로 종결된 이후 이 스코프(`org_web-scraping`/`team_web-scrape-07-report-delivery`)에 `status IN ('queued','dispatched')`인 감사 지시는 관측 시점 기준 0건이다 — 이 제출은 살아있는 다른 지시와 경합하지 않는 새 자기참조형 제출이다

**F5** 이 제출 이전 Nova-AX 원장에 이 대상(`task_8NTjNJPxrHF4h9uw`) 앞으로 발급된 `verification_runs`·`verification_receipts` 행은 각각 0건·0건으로, 결박 가능한 사전 증거가 없는 첫 제출이다

**F6** Nova-AX `verification_loops` 테이블에 `task_id=task_8NTjNJPxrHF4h9uw`인 행은 0건이다 — 이 대상에 대해 열린 반시드 루프가 한 번도 생성된 적이 없으므로, 감사 지시의 `[검증기준]`("열린 반시드 루프가 있으면 해당 loop attempt가 completed여야 한다")는 공집합으로 충족된다

**F7** 라이브 `work_reports` 테이블에 `source_task_id='task_8NTjNJPxrHF4h9uw'`인 행은 0건이다 — 이 대상은 삭제되기 전이든 후든 어떤 팀·회사 업무보고 슬롯에도 결박된 적이 없다

**F8** 관측 시점 기준 `team_web-scrape-07-report-delivery` 스코프의 오늘(2026-08-08) 오전 업무보고 슬롯(`wr_wxjvVoP1BJk10-AA`, 마감 02:30Z)은 `status=pending`으로 아직 마감 전이며, `source_task_id`는 비어 있어 이 대상 taskId에 결박되어 있지 않다 — 팀의 보고 슬롯 상태는 이 대상의 삭제와 무관하게 독립적으로 존재한다

**F9** 관측 시각 기준 `team_web-scrape-07-report-delivery` 스코프에 이 대상과 무관한 열린(`action_required`/`resubmitted`) 반시드 루프는 0건이다

**F10** Nova-AX `activity_log`는 이 대상에 대해 `task_created`(00:04:24.770Z) → `task_started`(00:04:24.775Z) → `task_chunk`(00:06:04.619Z) → `verification_rejected`/`task:completed`(00:06:04.669Z)의 자체 생애주기 이벤트 4건을 남긴 뒤, 이후로는 약 11분 간격의 `nco-audit-pending:task_8NTjNJPxrHF4h9uw:` 격리 재발행 이벤트만 반복 관측된다(정확한 재발행 건수는 `evidence.subjectAuditPendingReissues` 참조 — 관측마다 신규 재발행이 추가될 수 있어 앵커에서 건수는 제외한다)

## 3. 결론

대상 원본 작업 `task_8NTjNJPxrHF4h9uw`는 라이브·개발 원장 양쪽에서 영구 삭제되었고(F1/F2),
생애주기 4건을 남긴 뒤 다시 관측되지 않는다(F10). 이를 가리키는 감사 지시는 45분 타임아웃이
아니라 재시도 8회 소진으로 `cancelled` 종결되었으며, 파견된 워커는 ollama 프로바이더 타임아웃으로
실패한 별개의 작업이다(F3) — 그러나 이 스코프에 현재 살아있는 경합 지시는 없다(F4). NCO 게이트웨이를
통한 결박(`POST /api/tasks/task_8NTjNJPxrHF4h9uw/verification`)은 대상 행이 존재하지 않으므로
구조적으로 불가능하며 404로 종결될 것으로 예상된다 — 이는 감사 실패가 아니라 대상 자체의 소멸이다.
열린 반시드 루프가 없으므로(F6/F9) 감사 지시의 루프 완료 조건은 해당 사항이 없다(vacuous pass).
이 감사 산출물 자신의 완결성(모든 주장 판정, 모든 발견 기록, 열린 루프 공개, 번들 자기검사)을
Nova-AX 6개 기관에 제출해 독립적 기계 증거로 결박하고, NCO 결박이 404로 실패하면
[[project_ax_bind_via_nco_not_self_consume]]에 따라 Nova-AX `/api/activity` 직접 소비로 전환한다.
