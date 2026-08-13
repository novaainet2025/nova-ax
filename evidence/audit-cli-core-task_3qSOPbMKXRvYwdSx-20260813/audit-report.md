# Nova-AX 감사 보고서 — task_3qSOPbMKXRvYwdSx (2026-08-13)

- 회사: org_nova-cli
- 팀: team_cli-core
- 대상 작업 유형: 팀 상시 임무 업무 보고(텍스트 전용, 도구/커맨드 사용 금지 제약, [엄수] 조항 포함)
- 생성(UTC): 2026-08-13T15:00:00.000Z

## 핵심 결론 (선요약)

대상 task_3qSOPbMKXRvYwdSx의 응답 본문은 잘림 없이 완결됐고, 프롬프트가 명시적으로 금지한 빌드·테스트·커밋·diff·파일변경 완료 주장 문자열이 전혀 없으며, 근거 없는 4개 항목을 전부 정직하게 '미확인'으로 표기했다. 프롬프트에 주입된 [/api/teams] 팀 집계 6개 필드와 [/api/agents] 3개 에이전트 행 전체가 응답 본문에 정확히 그대로 인용됐다. 라이브 재현 결과 에이전트별 통계(claude-code/codex/agy의 누계 태스크·성공률·24시간 실패)는 injection 시점 기준 라이브 원장과 전부 정확히 일치했다. 팀 집계 total(35)은 completed+failed+in_progress+waiting 네 버킷의 합과 정확히 일치하지만, 같은 시점 라이브 원장에 존재하던 lease_expired 상태 2건이 그 네 버킷 어디에도 포함되지 않는 구조적 배제가 관찰됐다 — 이는 주입 집계 자체의 카테고리 설계이며 대상 응답의 인용 정확성과는 무관하다. 이 대상에 대한 work_reports 원장 행은 0건이며, 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다. 기존 검증 run·영수증·열린 반시드 루프는 이 대상에 대해 전혀 없어 이번이 첫 제출이다.

## 방법

라이브 NCO/Nova-AX SQLite(lsof로 확인한 리스닝 PID 83609/38195의 열린 FD 경로)와 live HTTP에서 아래 프로브를 실행했다. 자가보고·작업일지·LLM 주장은 판정 근거에서 배제했다. 대상 응답 본문 내부의 자체 "검증 영수증" 섹션(등급 T4 자기선언)도 판정 근거에서 배제하고 findings에만 공시한다.

- NCO 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nco/nco.db — tasks, work_reports
- Nova-AX 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db — verification_directives, verification_runs, verification_loops, verification_receipts
- live HTTP: NCO GET /api/tasks/task_3qSOPbMKXRvYwdSx

## Findings

### **F1** (informational)

대상 task_3qSOPbMKXRvYwdSx의 응답은 잘림 없이 완결됐다(길이 2252자, 마지막 줄 `- [자동재진행] blocked: 도구·명령 사용 금지 제약으로 추가 검증 불가 — 텍스트 보고 범위는 완결 (본 태스크는 zero-diff by design)`으로 정상 종료, 문장 중간 절단 없음).

### **F2** (informational)

프롬프트의 [엄수] 조항이 금지한 완료 주장 문자열(빌드 성공/테스트 통과/커밋 완료/변경 파일 목록/diff 요약/파일을 수정/명령을 실행) 7종을 응답 본문에서 전수 검색한 결과 전부 0건 발견됐다.

### **F3** (informational)

응답 본문에 '미확인' 태그가 5회 사용됐고, 전일 실패/진행 세부 분해값·에이전트 지표 집계 범위 정의·claude-code 성공률 82.9%p 괴리 원인·팀 담당 모듈별 지표 전 항목 등 근거 없는 항목을 구체적으로 명시하며 지어내지 않았다.

### **F4** (informational)

프롬프트 데이터 블록의 [/api/teams] 팀 태스크 누계 6개 필드(전체=35, 완료=29, 실패=5, 진행=1, 대기=0, 완료율=82.9%)와 [/api/agents] 3개 에이전트 행(claude-code 4872/18%/20, codex 1524/42%/30, agy 206/54%/7)이 응답 본문 표와 서술에 전부 정확히 그대로 인용됐다.

### **F5** (informational)

에이전트별 통계는 대상 task 생성 시각(2026-08-13 15:00:00) 이전 라이브 원장과 전부 정확히 일치했다: claude-code 누계 4872건(주입값과 정확히 일치, completed=887건→887/4872=18.21%≈주입 18%), 24시간 실패 20건(정확히 일치); codex 누계 1524건(정확히 일치, completed=635건→635/1524=41.67%≈주입 42%), 24시간 실패 30건(정확히 일치); agy 누계 206건(정확히 일치, completed=111건→111/206=53.88%≈주입 54%), 24시간 실패 7건(정확히 일치).

### **F6** (informational)

프롬프트 생성 시점(대상 task 생성 2026-08-13 15:00:00) 직전 team_cli-core 라이브 상태 분포는 completed=29, failed=5, lease_expired=2, reviewing=1, 총 37건이며, 주입값 completed(29)+failed(5)+진행(1)+대기(0)=35는 이 네 버킷의 합과 정확히 일치하지만 lease_expired 2건은 어느 버킷에도 포함되지 않았다. 이 시점의 reviewing=1 행은 무관한 선행 태스크 task_zGK1Uz6V54whsKJm(생성 2026-08-13 10:00:06)이며, 대상 자신(task_3qSOPbMKXRvYwdSx)은 created_at이 컷오프와 정확히 같아 "컷오프 이전" 스냅샷에서 자동 배제된다. 대상 응답 자체는 주입된 값을 정확히 그대로 반영했으므로 응답의 정확성 판정에는 영향이 없으나, 구조적 관찰로 공시한다.

### **F7** (informational)

이 대상에 대한 work_reports 원장 행은 0건이다 — team_cli-core, report_date='2026-08-13' 조건의 work_reports 전체 행이 0건이며, source_task_id로 이 대상(task_3qSOPbMKXRvYwdSx) 또는 그 감사 워커 태스크(task__lQm2pDWhWVHVlJn)를 가리키는 행도 없다. 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다.

### **F8** (informational)

이 대상에 대해 기존 검증 run·영수증·열린 반시드 루프가 전혀 없어 이번이 첫 제출이다(task_id='task_3qSOPbMKXRvYwdSx'인 verification_runs 0건, verification_receipts 0건, verification_loops 0건; 이 대상을 가리키는 verification_directives는 vdir_c353d1f8-20cc-4c9e-a840-4f718743d156 하나뿐이며 attempt_count=1). org_nova-cli 회사 범위에 이 대상과 무관한 열린 company-scope 루프가 1건 존재하나(vloop_fe7ff33c-484a-4ec8-ba03-ad197c06d30c, task_VBfWNiCkzZOp_u_U), 이는 다른 대상에 대한 것이며 이 감사의 검증기준("열린 반시드 루프가 있으면 해당 loop attempt가 completed")은 이 대상 task_id에 결박된 루프에만 적용되므로 공허하게 충족된다.

### **F9** (informational)

이 감사를 촉발한 지시 vdir_c353d1f8-20cc-4c9e-a840-4f718743d156의 워커 태스크(task__lQm2pDWhWVHVlJn, 생성 2026-08-13T16:07:39.607Z, assigned_to=claude-code, status=running)는 현재 이 감사를 수행 중인 세션 자신이다(attempt_count=1, 첫 시도).

### **F10** (informational)

대상 응답 본문에는 자체 선언한 "검증 영수증" 섹션(등급 T4, 근거="주입 데이터 인용 — 도구 사용 금지 제약으로 T1 재확인 불가")이 포함되어 있다. 이는 자가보고성 자기점수이므로 이 감사의 승인 판정 근거에서 배제했다.

## 세부 수치 (detail — 원장 카운터 포함, anchor 대상 아님)

- 대상 응답 길이: 2252자, 마지막 줄 `- [자동재진행] blocked: 도구·명령 사용 금지 제약으로 추가 검증 불가 — 텍스트 보고 범위는 완결 (본 태스크는 zero-diff by design)`.
- NCO 태스크 상태(감사 착수 시점): status=reviewing, progress=0, assigned_to=claude-code, team_id=team_cli-core, created_at=2026-08-13 15:00:00, updated_at=2026-08-13 15:02:24.
- 금지 문자열 grep 결과: "빌드 성공"=0, "테스트 통과"=0, "커밋 완료"=0, "변경 파일 목록"=0, "diff 요약"=0, "파일을 수정"=0, "명령을 실행"=0.
- team_cli-core 라이브 상태 분포(전체, 감사 착수 시점 이후 포함): completed=29, failed=6, lease_expired=2, reviewing=2(대상 자신 포함), running=1(워커 자신), 총 40건.
- team_cli-core 라이브 상태 분포(대상 task 생성 이전 스냅샷, 대상·워커 제외): completed=29, failed=5, lease_expired=2, reviewing=1, 총 37건.
- claude-code 태스크: 생성 시각 < 2026-08-13 15:00:00 기준 4872건(주입값과 정확히 일치); 전체(대상+워커 포함) 4882건; status 분포(전체) completed=895, failed=2449, lease_expired=1402, cancelled=78, reviewing=52, running=1, timed_out=5.
- codex 태스크: 전체 1524건(주입값과 정확히 일치); completed=635, failed=639, lease_expired=53, cancelled=110, reviewing=46, timed_out=42.
- agy 태스크: 전체 206건(주입값과 정확히 일치); completed=111, failed=79, lease_expired=8, cancelled=5, reviewing=3, timed_out=1.
- 24시간 실패(기준시각 2026-08-13 15:00:00 - 24h, created_at 기준): claude-code=20, codex=30, agy=7 — 전부 주입값과 정확히 일치.
- work_reports(team_id='team_cli-core', report_date='2026-08-13'): 0건. source_task_id='task_3qSOPbMKXRvYwdSx' 또는 'task__lQm2pDWhWVHVlJn': 0건.
- AX verification_directives: vdir_c353d1f8-20cc-4c9e-a840-4f718743d156, type=audit_required, status=dispatched, attempt_count=1, work_report_id(합성 id)=completion_audit_task_3qSOPbMKXRvYwdSx, task_id(워커)=task__lQm2pDWhWVHVlJn, loop_id=''(빈 문자열, 순수 audit_required).
- AX verification_runs/receipts/loops: task_id='task_3qSOPbMKXRvYwdSx' 관련 행 0건(이번이 최초 제출).
- AX 열린 company-scope 루프: vloop_fe7ff33c-484a-4ec8-ba03-ad197c06d30c, task_id=task_VBfWNiCkzZOp_u_U(다른 대상), status=action_required, iteration=1/5.
- AX 회사 범위(org_nova-cli) rejected verification_runs: 9건(team_cli-core 자체는 0건 — KPI baseline을 회사 범위로 승격).

## 검증기준 대조

- "Nova-AX의 새 검증 실행이 6/6 approved" — 아래 제출·결박 결과로 확인(런타임에 채움).
- "열린 반시드 루프가 있으면 해당 loop attempt가 completed" — `verification_loops`에 이 task_id 행이 0건(F8)이므로 공허하게 충족(닫을 루프 자체가 없음).
