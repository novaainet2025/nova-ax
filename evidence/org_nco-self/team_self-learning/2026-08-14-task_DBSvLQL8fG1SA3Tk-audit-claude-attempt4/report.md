# 감사 보고 — org_nco-self / team_self-learning / task_DBSvLQL8fG1SA3Tk (directive attempt 4)

## 결론
대상 task_DBSvLQL8fG1SA3Tk는 attempt 2(2026-08-13T17:07Z)·attempt 3(2026-08-13T17:22:40Z) 때와 동일하게 여전히 6/6 approved 상태로 결박 완료되어 있다. 이번 지시(attempt 4)도 새 감사 요청이 아니라 requeue-poller가 동일 directive(vdir_a2edb04e-6e83-40e0-b9b3-d3e0e35e755f)를 다시 재발송한 결과다 (attempt_count 3→4, task_id가 이전 워커 task_ArPc4fzLvhNOEOQ-에서 이번 워커 task_GOK6U_TIjVkmmTJ4로 교체). 신규 증거 제출·신규 verification run·신규 completion-binding POST는 수행하지 않았다 — 이미 소비된 영수증에 대한 중복 replay가 되기 때문이다.

## T1 증거

**1. 대상 task 라이브 상태 (NCO, 이번 turn 재조회)**
```
GET /api/tasks/task_DBSvLQL8fG1SA3Tk
status: completed
completed_at: 2026-08-13 16:47:06 (attempt2/3와 동일, 변경 없음)
metadata.verificationStatus: approved
metadata.verificationReceiptId: vrcpt_ac2241a1-289f-4b82-a252-2fb1472b8759
metadata.verificationApprovedAt: 2026-08-13T16:47:06.107Z
```

**2. 영수증 소비 원장 (AX DB, 라이브 파일 직접 조회 — lsof로 PID 38195 열린 파일 확인 후 /Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db)**
```
verification_receipt_consumptions:
id=vuse_1835ca80-2338-4ccc-a53d-a54b8e77bca7
receipt_id=vrcpt_ac2241a1-289f-4b82-a252-2fb1472b8759
event_id=nco-audit-approved:task_DBSvLQL8fG1SA3Tk:1786639626094
consumed_at=2026-08-13T16:47:06.105Z (attempt2/3와 동일 row, 신규 소비 없음)
```

**3. Directive 라이브 상태 (AX DB) — attempt_count 증가 확인**
```
verification_directives WHERE id='vdir_a2edb04e-6e83-40e0-b9b3-d3e0e35e755f':
status=dispatched, subject_task_id=task_DBSvLQL8fG1SA3Tk, attempt_count=4 (attempt3 때는 3),
task_id=task_GOK6U_TIjVkmmTJ4 (attempt3 때는 task_ArPc4fzLvhNOEOQ-), updated_at=2026-08-13T17:44:40.117Z
```

**4. 이 감사 세션 자신이 그 워커 task임을 확인**
```
GET /api/tasks/task_GOK6U_TIjVkmmTJ4
status: running, assigned_to: claude-code
created_at: 2026-08-13 17:44:40 (== directive.updated_at 2026-08-13T17:44:40.117Z)
prompt: 이번 turn에 수신한 지시문과 동일 (org_nco-self/team_self-learning/task_DBSvLQL8fG1SA3Tk)
```

## 판단 근거
- `project_ax_dispatched_directive_worker_task_can_be_this_audit_session`: dispatched 상태 + 워커 running = 자기 자신일 수 있음. 이번 세션이 정확히 그 사례 (attempt 2/3와 동일 패턴 재확인).
- `project_ax_directive_requeue_checks_worker_task_not_subject`: requeue 폴러는 이전 워커 task(task_ArPc4fzLvhNOEOQ-)의 종결 상태만 보고 재발송하며, subject의 결박 상태는 확인하지 않는다. subject가 이미 completed/approved여도 directive는 계속 재발송된다 — 이번 attempt 4가 그 증거.
- `project_ax_duplicate_completion_replay_requeues_directive`: 결박 성공 후 남은 dispatched 지시는 재감사 사유가 아니다.
- `project_ax_requeue_churn_bounded_by_max_attempts`: MAX_ATTEMPTS=5로 유한. 현재 attempt_count=4/5 — 다음 재발송(attempt 5)이 상한 도달이며, 그 이후 exhaustDirective가 cancelled로 자동 종결할 것으로 예상된다. 이번 attempt까지는 여전히 하한 미도달이므로 정상적인 재확인 절차를 따랐다.

## 검증 영수증
- [변경] `evidence/org_nco-self/team_self-learning/2026-08-14-task_DBSvLQL8fG1SA3Tk-audit-claude-attempt4/{directive-requeue-recheck.json,report.md}` — 신규 증거 파일만 추가, 코드 변경 없음, 신규 제출 없음
- [검증방법] `curl GET :6200/api/tasks/task_DBSvLQL8fG1SA3Tk` (subject status/metadata 재조회) + `lsof -p 38195` (라이브 AX db 경로 확인) + `sqlite3 nova-ax.db` (verification_directives, verification_receipt_consumptions 직접 조회, attempt_count 3→4 변화 확인) + `curl GET :6200/api/tasks/task_GOK6U_TIjVkmmTJ4` (워커=자기자신 확인)
- [등급] T1 (파일시스템 SQLite 원장 직접 조회 + HTTP 응답 본문 직접 확인)
- [Gap] 100% — 이번 지시 범위(subject 상태 재확인, 중복 결박 방지)는 완전히 검증됨
- [미검증항목] 없음 — 신규 결박이 필요하지 않음을 확인하는 것이 이번 attempt의 전체 범위
- [자동재진행] done
