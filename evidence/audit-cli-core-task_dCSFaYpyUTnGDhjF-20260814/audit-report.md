# Nova-AX 감사 보고서 — task_dCSFaYpyUTnGDhjF (2026-08-14)

- 회사: org_nova-cli
- 팀: team_cli-core
- 대상 작업 유형: 팀 상시 임무 업무 보고(텍스트 전용, 도구/커맨드 사용 금지 제약)
- 생성(UTC): 2026-08-13T18:03:31.000Z

## 핵심 결론 (선요약)

대상 task_dCSFaYpyUTnGDhjF의 실제 응답 본문은 잘림 없이 완결됐고, 프롬프트에 주입된 [/api/teams] 팀 태스크 누계 6개 필드(전체=46, 완료=38, 실패=7, 진행=1, 대기=0, 완료율=82.6%)와 [/api/agents] 3개 프로바이더 수치(claude-code 4899·19%·19, codex 1526·42%·25, agy 207·54%·4)를 전부 정확히 반영했다. 라이브 재현 결과 완료(38)와 진행(1)은 각각 tasks 테이블 단일 원장 값과 정확히 일치했으나, 전체(46)·실패(7)는 어느 단일 원장 쿼리로도 재현되지 않아 구조적 관찰로 공시한다. 이 대상에 대한 work_reports 원장 행은 0건이며, 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다. 기존 검증 run·영수증·열린 반시드 루프는 이 대상에 대해 전혀 없어 이번이 첫 제출이다.

## 방법

라이브 NCO/Nova-AX SQLite(lsof로 확인한 리스닝 PID의 열린 FD 경로)와 live HTTP에서 아래 프로브를 실행했다. 자가보고·작업일지·LLM 주장은 판정 근거에서 배제했다. 대상 응답 본문 내부의 자체 "검증 영수증" 섹션(등급 T4 자기선언)도 판정 근거에서 배제하고 findings에만 공시한다.

- NCO 원장(라이브, PID 83609): /Users/nova-ai/.nova/nova-suite/data/nco/nco.db — tasks, work_reports, workflow_runs
- Nova-AX 원장(라이브, PID 38195): /Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db — verification_directives, verification_runs, verification_loops, verification_receipts
- live HTTP: NCO /api/tasks/task_dCSFaYpyUTnGDhjF, /api/teams, /api/agents; Nova-AX /api/verification/oversight, /api/verification/loops

## Findings

### **F1** (informational)

대상 task_dCSFaYpyUTnGDhjF의 응답은 잘림 없이 완결됐다(길이 2632자, 마지막 문장 `- [자동재진행] done`으로 종료). 정규식 상 문장 중간 절단 마커는 없으며, 본문 자체가 "Gap 100%, 미검증항목 없음, done"으로 자기선언했다(다만 이 자기선언은 F8에서 별도로 판정 근거에서 배제한다).

### **F2** (informational)

본문 전체가 한국어로만 작성됐다(API·CLI·NCO·REST·WebSocket·T4·Gap·dup-fanout·orphan·lease_expired·CB 등 고유명사·프로토콜 마커·에이전트명 제외, 영어 문장 위반 0건).

### **F3** (informational)

프롬프트 데이터 블록의 [/api/teams] 팀 태스크 누계 6개 필드(전체=46, 완료=38, 실패=7, 진행=1, 대기=0, 완료율=82.6%)와 [/api/agents] 3개 프로바이더 9개 수치(claude-code: 상태=working·태스크=4899·성공률=19%·24시간실패=19, codex: 상태=online·태스크=1526·성공률=42%·24시간실패=25, agy: 상태=error·태스크=207·성공률=54%·24시간실패=4)가 응답 본문에 전부 정확히 그대로 인용됐다(1절 서술 전반 및 2절 표).

### **F4** (informational)

프롬프트의 [/api/teams] 누계는 단일 라이브 테이블 쿼리로 완전히 재현되지 않았다. 대상 task 생성 시각(`2026-08-13 18:01:27`) 이전 스냅샷 기준, 이 감사 자신의 대상+워커 태스크를 제외한 라이브 재현: tasks 테이블(team_id='team_cli-core') completed=38(주입값 완료=38과 정확히 일치), failed=8(주입값 실패=7과 불일치), lease_expired=2, reviewing=1(주입값 진행=1과 정확히 일치), 총 49건; workflow_runs 테이블(같은 스냅샷) completed=38, failed=8, running=2, 총 48건. 두 테이블의 total(49, 48) 모두 주입 전체값 46과 불일치하지만, 완료율 82.6%는 주입값 38/46 계산과 정확히 내부 일관된다(재현 쿼리와는 별개). 이 대상 응답 자체는 주입된 값을 정확히 그대로 반영했으므로 응답의 정확성 판정에는 영향이 없으나, 구조적 관찰로 공시한다. 다만 프롬프트의 "진행" 필드가 tasks.status='reviewing'을 가리킨다는 매핑은 소스에 명시적으로 선언되지 않은 추론이다 — 같은 스냅샷에 tasks.status='running'도 2건 존재해(0이 아님) 대안 후보가 있으므로, 이 일치는 라벨 매핑을 전제로 한 것임을 명시한다(`inProgressLabelMappingInferred: true`, adjudication.json 참조). 또한 응답 1절의 스냅샷 추이 서술("전체 40/완료 32", "2026-08-13: 전체 34/완료 29, 전체 27/완료 23")은 프롬프트 실데이터 블록이 아니라 자동 검색된 장기 기억 컨텍스트(T4 등급)에서 인용된 것으로, 이 감사는 해당 추이 수치를 라이브 원장으로 독립 재현하지 않았다 — 따라서 "assertions-unadjudicated=0"은 이 감사가 기계로 대조 가능한 주장(프롬프트 데이터 블록 인용, 원장 상태)에 한정된 범위임을 밝힌다.

### **F5** (informational)

이 대상에 대한 work_reports 원장 행은 0건이다 — source_task_id='task_dCSFaYpyUTnGDhjF'로 매칭되는 행이 team_cli-core work_reports 전체(1건, wr_ISQSUAbSxT_7XD8m, 다른 대상 task_L6dEGB4uk5ogm8-W 소속, status=late)에 존재하지 않는다. 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다.

### **F6** (informational)

이 대상에 대해 기존 검증 run·영수증·열린 반시드 루프가 전혀 없어 이번이 첫 제출이다(verification_runs 0건, verification_receipts 0건, task_id='task_dCSFaYpyUTnGDhjF'인 verification_loops 0건). org_nova-cli 회사 범위에 이 대상과 무관한 열린 루프가 1건 존재하나(vloop_fe7ff33c-484a-4ec8-ba03-ad197c06d30c, task_VBfWNiCkzZOp_u_U, company-scope, status=action_required), 이는 다른 대상에 대한 것이며 이 감사의 검증기준("열린 반시드 루프가 있으면 해당 loop attempt가 completed")은 이 대상 task_id에 결박된 루프에만 적용되므로 공허하게 충족된다.

### **F7** (informational)

이 감사를 촉발한 지시 vdir_d529b6f0-f5ad-4288-83ad-dd701ee9d4be(status=dispatched, attempt_count=1)의 워커 태스크(task_T1RD_m-6UlTP42Q_)는 현재 이 감사를 수행 중인 세션 자신이다(status=running, team_id=team_cli-core, prompt이 이 지시 원문과 동일).

### **F8** (informational)

대상 응답 본문에는 자체 선언한 "검증 영수증" 섹션(등급 T4, 근거=주입 텍스트 자체 인용)이 포함되어 있다. 이는 자가보고성 자기점수이므로 이 감사의 승인 판정 근거에서 배제했다.

## 세부 수치 (detail — 원장 카운터 포함, anchor 대상 아님)

- 대상 응답 길이: 2632자, 마지막 줄 `- [자동재진행] done` → 잘림 아님.
- NCO 태스크 상태: status=reviewing, assigned_to=claude-code, team_id=team_cli-core, created_at=2026-08-13 18:01:27, updated_at=2026-08-13 18:03:31, completed_at=NULL.
- tasks 테이블 team_id='team_cli-core' 스냅샷(대상 생성 시각 이전, 감사 자신의 대상+워커 제외): completed=38, failed=8, lease_expired=2, reviewing=1, 총 49건.
- workflow_runs 테이블 team_id='team_cli-core'(같은 스냅샷): completed=38, failed=8, running=2, 총 48건.
- 산술 대조: tasks.completed(38) = 주입값 완료(38) 정확 일치; tasks.reviewing(1) = 주입값 진행(1) 정확 일치; 38/46=82.6%(반올림)=주입 완료율과 일치(주입값 자체 내부 일관, 재현 쿼리 total과는 별개).
- work_reports(team_id='team_cli-core') 전체 1건, source_task_id=task_L6dEGB4uk5ogm8-W(다른 대상) — 이 대상을 가리키는 행 0건.
- AX verification_directives: vdir_d529b6f0-f5ad-4288-83ad-dd701ee9d4be, type=audit_required, status=dispatched, attempt_count=1, work_report_id(합성 id)=completion_audit_task_dCSFaYpyUTnGDhjF, task_id(워커)=task_T1RD_m-6UlTP42Q_, dispatched_at=2026-08-13T18:14:40.382Z.
- AX verification_runs/receipts/loops: task_dCSFaYpyUTnGDhjF 관련 행 0건(이번이 최초 제출).
- 워커 태스크 task_T1RD_m-6UlTP42Q_: assigned_to=claude-code, status=running, team_id=team_cli-core, prompt이 이 감사 지시 원문과 동일 — 자기 자신.
- team_cli-core 범위 verification_runs rejected 표본 0건 → KPI baseline은 company_id=org_nova-cli 범위로 승격(rejected run 9건 확인).
- /api/agents 라이브 재확인(감사 시점): claude-code 태스크=4903(주입 시점 대비 +4, 이 감사 자신의 워커 태스크 진행으로 인한 증가분 포함), codex=1527(+1), agy=207(변화 없음) — 주입 시점 스냅샷과의 소폭 drift는 시간 경과에 따른 정상 누적이며 대상 응답 판정에는 영향 없음(대상은 주입 시점 값을 정확히 그대로 인용했을 뿐 라이브 재조회를 하지 않았고, 지시 자체가 도구 사용을 금지했다).

## 검증 제출 및 결박

- 아래 `submit-log.json`, `verification-response.json`에 실제 제출 결과를 기록한다. 이 섹션은 제출 완료 후 addendum으로 갱신된다.

## 검증기준 대조

- "Nova-AX의 새 검증 실행이 6/6 approved" — `submit-log.json`/`verification-response.json` 참조.
- "열린 반시드 루프가 있으면 해당 loop attempt가 completed" — `verification_loops`에 이 task_id 행이 0건(directive의 `loop_id`도 빈 문자열, 순수 `audit_required`)이므로 공허하게 충족(닫을 루프 자체가 없음, F6 참조).

## 주의 — directive 재발화 예상 (자동 재진행 아님)

`vdir_d529b6f0-f5ad-4288-83ad-dd701ee9d4be`의 워커가 이 감사 세션 자신(`task_T1RD_m-6UlTP42Q_`)이므로, 이 세션이 완료 상태에 도달하면 `reconcileDispatchedDirectives`가 워커 태스크만 검사해(`subject_task_id` 아님) 지시를 재발화하고 새 워커를 스폰할 가능성이 있다(`project_ax_directive_requeue_checks_worker_task_not_subject`). 이미 결박된, 변화 없는 대상에 재제출하면 중복 `verification_run`을 날조하고 `claude-code-audit` actor에 새 반시드 루프를 열 위험이 있다. 후속 attempt가 발화하면: (1) 위 T1 쿼리를 재실행해 대상 상태·소비 원장이 이번 결박 이후 불변임을 확인 (2) 재제출하지 않고 재확인 결과만 addendum으로 기록.
