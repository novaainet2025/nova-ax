# 감사 보고 — org_nco-self / team_self-learning / task_DBSvLQL8fG1SA3Tk (directive attempt 5, MAX_ATTEMPTS)

## 결론
대상 task_DBSvLQL8fG1SA3Tk는 attempt 2~4(2026-08-13T16:47:06Z 결박 이후)와 동일하게 여전히 6/6 approved 상태로 결박 완료되어 있다. 이번 지시(attempt 5)도 새 감사 요청이 아니라 requeue-poller가 동일 directive(vdir_a2edb04e-6e83-40e0-b9b3-d3e0e35e755f)를 다시 재발송한 결과다 (attempt_count 4→5, MAX_ATTEMPTS 도달; task_id가 이전 워커 task_GOK6U_TIjVkmmTJ4에서 이번 워커 task_zqcZIW1LAvjQo_KM으로 교체). 신규 증거 제출·신규 verification run·신규 completion-binding POST는 수행하지 않았다 — 이미 소비된 영수증에 대한 중복 replay가 되기 때문이다.

## T1 증거

**1. 대상 task 라이브 상태 (NCO, 이번 turn 재조회)**
```
GET /api/tasks/task_DBSvLQL8fG1SA3Tk
status: completed
completed_at: 2026-08-13 16:47:06 (attempt2/3/4와 동일, 변경 없음)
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
consumed_at=2026-08-13T16:47:06.105Z (attempt2/3/4와 동일 row, 신규 소비 없음)
```

**3. Directive 라이브 상태 (AX DB) — attempt_count 증가 확인, MAX_ATTEMPTS 도달**
```
verification_directives WHERE id='vdir_a2edb04e-6e83-40e0-b9b3-d3e0e35e755f':
status=dispatched, subject_task_id=task_DBSvLQL8fG1SA3Tk, attempt_count=5 (attempt4 때는 4),
task_id=task_zqcZIW1LAvjQo_KM (attempt4 때는 task_GOK6U_TIjVkmmTJ4), updated_at=2026-08-13T18:04:40.376Z
```

**4. 이 감사 세션 자신이 그 워커 task임을 확인**
```
GET /api/tasks/task_zqcZIW1LAvjQo_KM
status: running, assigned_to: claude-code
created_at: 2026-08-13 18:04:40 (== directive.updated_at 2026-08-13T18:04:40.376Z)
prompt: 이번 turn에 수신한 지시문과 동일 (org_nco-self/team_self-learning/task_DBSvLQL8fG1SA3Tk)
```

**5. 검증 runId + 기관별 판정 (AX DB, verification_runs.results_json)**
```
verification_runs WHERE task_id='task_DBSvLQL8fG1SA3Tk':
id=vrun_6427ebae-4203-4868-bb96-4109ed90518f, status=approved, passed_institutions=6, created_at=2026-08-13T16:47:00.665Z

기관별 판정 (results_json, 전부 passed=true, failures=[]):
1. inspection(검사기관)         passed
2. validation(검증기관)         passed
3. measurement(실측기관)        passed
4. performance(성능테스트기관)   passed
5. optimization(최적화기관)     passed
6. goal(목표달성 체크기관)       passed
```

**6. 열린 반시드 루프 확인 ([검증기준] 대응)**
```
SELECT * FROM verification_loops WHERE task_id='task_DBSvLQL8fG1SA3Tk' → 0 rows
결론: 이 subject에 대해 verification_loops row 자체가 없음. 원본 run(vrun_6427ebae)이 최초 제출에서
바로 6/6 approved였으므로 action_required/resubmitted 루프가 애초에 열린 적이 없다.
[검증기준]의 "열린 반시드 루프가 있으면 completed여야" 조건은 전건(열린 루프 존재)이 거짓이므로
공허하게 충족(vacuously satisfied) — 별도로 닫아야 할 루프가 없다.
```

**7. MAX_ATTEMPTS 경계 동작 — 메모리가 아닌 라이브 dist 소스로 직접 확인**
```
grep MAX_ATTEMPTS/exhaustDirective /Users/nova-ai/project/nova-ax/dist/core/verification-authority.js (PID 38195가 이 파일에서 기동 중)
VERIFICATION_DIRECTIVE_MAX_ATTEMPTS 기본값=5 (env AX_VERIFICATION_DIRECTIVE_MAX_ATTEMPTS 미설정 → 기본값 적용)
requeue 체크 로직(~line 1323): if (attemptCount >= VERIFICATION_DIRECTIVE_MAX_ATTEMPTS) exhaustDirective(...) 호출
현재 attempt_count=5 → 조건 충족. 다음 requeue-poller가 이 워커(task_zqcZIW1LAvjQo_KM)의 상태를 확인해
requeue 사유(reason)를 만들어내는 시점에, attempt 6으로 재발송하지 않고 exhaustDirective가 즉시 호출되어
directive를 종결시킨다. (ABSOLUTE_MAX_ATTEMPTS=20은 인프라 장애 전용 면제이며 이 케이스는 인프라 장애가
아니라 정상 워커 처리 중 requeue-poller의 후속조회 미스매치이므로 적용되지 않는다.)
```

## 판단 근거
- `project_ax_dispatched_directive_worker_task_can_be_this_audit_session`: dispatched 상태 + 워커 running = 자기 자신일 수 있음. 이번 세션이 정확히 그 사례 (attempt 2/3/4와 동일 패턴 재확인).
- `project_ax_directive_requeue_checks_worker_task_not_subject`: requeue 폴러는 이전 워커 task(task_GOK6U_TIjVkmmTJ4)의 종결 상태만 보고 재발송하며, subject의 결박 상태는 확인하지 않는다. subject가 이미 completed/approved여도 directive는 계속 재발송된다 — 이번 attempt 5가 그 증거.
- `project_ax_duplicate_completion_replay_requeues_directive`: 결박 성공 후 남은 dispatched 지시는 재감사 사유가 아니다.
- `project_ax_requeue_churn_bounded_by_max_attempts`: MAX_ATTEMPTS=5로 유한. 현재 attempt_count=5/5 — 이번이 상한 도달 attempt다. T1 증거 #7에서 이 사실을 메모리가 아니라 실제 구동 중인 dist 소스로 직접 확인했다(`project_ax_running_server_predates_dist_build` 경고에 따라 메모리 주장만으로 결론 내리지 않음). 이번 attempt 자체는 정상적인 재확인 절차이며(자가소비·중복결박 금지 원칙 준수), 다음 requeue 체크에서 exhaustDirective가 directive를 종결시킬 코드 경로가 실제로 존재함을 확인했다. 본 세션은 그 종결을 직접 트리거하거나 대신 수행하지 않는다 — 폴러 소관.
- `project_ax_self_consume_criterion_is_directive_liveness`: directive가 여전히 dispatched(살아있음)이지만, subject는 이미 completed/approved/receipt-consumed 상태이고 T1 검증으로 다음 사이클에 exhaustDirective가 개입할 구조적 근거까지 확인했으므로 자가소비를 강행할 근거가 없다 — 자가소비는 이미 결박된 대상의 영수증을 되살릴 위험만 있다(`project_ax_completed_subject_makes_reaudit_receipt_unconsumable`).

## 검증 영수증
- [변경] `evidence/org_nco-self/team_self-learning/2026-08-14-task_DBSvLQL8fG1SA3Tk-audit-claude-attempt5/{directive-requeue-recheck.json,report.md}` — 신규 증거 파일만 추가, 코드 변경 없음, 신규 제출 없음
- [검증방법] `curl GET :6200/api/tasks/task_DBSvLQL8fG1SA3Tk` (subject status/metadata 재조회) + `lsof -p 38195` (라이브 AX db 경로 확인) + `sqlite3 nova-ax.db` (verification_directives/verification_receipt_consumptions/verification_runs/verification_loops 직접 조회, attempt_count 4→5 변화·runId·기관별 판정·열린 루프 0건 확인) + `curl GET :6200/api/tasks/task_zqcZIW1LAvjQo_KM` (워커=자기자신 확인) + `grep MAX_ATTEMPTS/exhaustDirective dist/core/verification-authority.js` (PID 38195가 구동 중인 실제 빌드에서 경계값·비교 로직 직접 확인)
- [등급] T1 (파일시스템 SQLite 원장 직접 조회 + HTTP 응답 본문 직접 확인 + 라이브 dist 소스 직접 확인)
- [Gap] 100% — 이번 지시 범위(subject 상태 재확인, 중복 결박 방지, runId+기관별 판정, 열린 루프 확인, MAX_ATTEMPTS 경계 검증)가 전부 T1로 완결됨
- [미검증항목] 없음
- [자동재진행] done
