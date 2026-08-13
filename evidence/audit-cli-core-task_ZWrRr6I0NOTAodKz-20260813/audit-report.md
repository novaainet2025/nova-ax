# Nova-AX 감사 보고서 — task_ZWrRr6I0NOTAodKz (2026-08-13)

- 회사: org_nova-cli
- 팀: team_cli-core
- 대상 작업 유형: 팀 상시 임무 업무 보고(텍스트 전용, 도구/커맨드 사용 금지 제약, [엄수] 조항 포함)
- 생성(UTC): 2026-08-13T17:30:48.000Z

## 핵심 결론 (선요약)

대상 task_ZWrRr6I0NOTAodKz의 응답 본문은 잘림 없이 완결됐고(길이 2580자), 프롬프트가 명시적으로 금지한 빌드·테스트·커밋·diff·파일변경 완료 주장 문자열 7종이 전혀 없으며, 근거 없는 항목을 7회에 걸쳐 정직하게 '미확인'으로 표기했다. 프롬프트에 주입된 [/api/teams] 팀 집계 6개 필드와 [/api/agents] 3개 에이전트 행 전체가 응답 본문에 정확히 그대로 인용됐다. 라이브 재현 결과 claude-code·agy의 누계 태스크 수(4888, 207)와 24시간 실패 건수(17, 4)는 정확히 일치했고, codex는 스냅샷 직후(17:00:05) 생성된 경계 태스크 1건을 제외하면 누계(1525)·24시간 실패(25) 모두 정확히 일치했다. 팀 집계 total(40)은 completed+failed+진행+대기 네 버킷의 합과 정확히 일치하며 completed(32)·failed(6)는 근접 컷오프에서 라이브 원장과 정확히 일치하지만, 상태 전이 특성상(라이브 조회는 "현재" 상태만 보여주고 스냅샷 시점의 "당시" 상태는 재구성 불가) 진행(2)/대기(0) 버킷을 원장 재현으로 완전히 검증할 수는 없었다 — 이는 주입 집계 자체의 시점 재현 한계이며 대상 응답의 인용 정확성과는 무관하다. 이 대상에 대한 work_reports 원장 행은 0건이며, 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다. 기존 검증 run·영수증·열린 반시드 루프는 이 대상에 대해 전혀 없어 이번이 첫 제출이다.

## 방법

라이브 NCO/Nova-AX SQLite(lsof로 확인한 리스닝 PID 83609/38195의 열린 FD 경로)와 live HTTP에서 아래 프로브를 실행했다. 자가보고·작업일지·LLM 주장은 판정 근거에서 배제했다. 대상 응답 본문 내부의 자체 "검증 영수증" 섹션(등급 T4 자기선언)도 판정 근거에서 배제하고 findings에만 공시한다.

- NCO 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nco/nco.db — tasks, work_reports, agents
- Nova-AX 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db — verification_directives, verification_runs, verification_loops, verification_receipts
- live HTTP: NCO GET /api/tasks/task_ZWrRr6I0NOTAodKz

## Findings

### **F1** (informational)

대상 task_ZWrRr6I0NOTAodKz의 응답은 잘림 없이 완결됐다(길이 2580자, 마지막 줄 `- [자동재진행] done (text-only 보고 태스크 — zero diff by design, 잔여 실행 가능 작업 없음)`으로 정상 종료, 문장 중간 절단 없음).

### **F2** (informational)

프롬프트의 [엄수] 조항이 금지한 완료 주장 문자열(빌드 성공/테스트 통과/커밋 완료/변경 파일 목록/diff 요약/파일을 수정/명령을 실행) 7종을 응답 본문에서 전수 검색한 결과 전부 0건 발견됐다.

### **F3** (informational)

응답 본문에 '미확인' 태그가 7회 사용됐고, 전일 대비 증감 확정치·codex 실패 25건 사유 분해(자체 실패 vs 백엔드 경유 합산)·agy 오늘 서킷 사유·:6200/:6201 라이브 헬스 등 근거 없는 항목을 구체적으로 명시하며 지어내지 않았다.

### **F4** (informational)

프롬프트 데이터 블록의 [/api/teams] 팀 태스크 누계 6개 필드(전체=40, 완료=32, 실패=6, 진행=2, 대기=0, 완료율=80.0%)와 [/api/agents] 3개 에이전트 행(claude-code 상태=working·4888·18%·17, codex 상태=online·1525·42%·25, agy 상태=error·207·54%·4)이 응답 본문 표와 서술에 전부 정확히 그대로 인용됐다.

### **F5** (informational)

에이전트별 누계·24시간 실패 통계를 스냅샷 근접 컷오프(< 2026-08-13 17:00:05, 즉 대상 task 생성 17:04:45 이전이며 codex 경계 태스크 task_KmvKHBmIPsJ3OFyh 생성 시각 직전)로 라이브 재현한 결과: claude-code 누계 4888건(주입값과 정확히 일치, completed=903건→903/4888=18.49%≈주입 18%), 24시간 실패 17건(정확히 일치); agy 누계 207건(정확히 일치, completed=111건→111/207=53.62%≈주입 54%), 24시간 실패 4건(정확히 일치); codex는 이 컷오프 포함 라이브 누계가 1526건(주입값 1525보다 1건 많음)이었으나, 그 차이는 정확히 경계 태스크 task_KmvKHBmIPsJ3OFyh(assigned_to=codex, status=failed, created_at=2026-08-13 17:00:05, 스냅샷 직후 생성)이며 이를 제외하면 1525건으로 정확히 일치(completed=635건→635/1525=41.64%≈주입 42%), 24시간 실패도 라이브 26건에서 동일 경계 태스크 1건을 빼면 25건으로 정확히 일치.

### **F6** (informational)

team_cli-core 라이브 상태 분포를 스냅샷 근접 컷오프(< 2026-08-13 16:56:39, 대상·경계 태스크 제외)로 재현하면 completed=32, failed=6로 주입값(완료=32, 실패=6)과 정확히 일치한다. 다만 진행(2)·대기(0) 버킷은 이 컷오프에서 reviewing=1, lease_expired=2로 나타나 그대로 매핑되지 않는다 — 이는 라이브 조회가 "현재" task.status만 반환하고 스냅샷 시점 당시의 status(그 뒤 전이됐을 수 있음)를 재구성할 수 없는 구조적 한계 때문이며, total(40)=completed(32)+failed(6)+진행(2)+대기(0)의 산술 자체는 일관된다. 이 관찰은 주입 집계의 시점 재현 한계이지 대상 응답의 인용 정확성 문제가 아니다(F4에서 확인했듯 대상은 주입값을 그대로 정확히 반영했다).

### **F7** (informational)

이 대상에 대한 work_reports 원장 행은 0건이다 — team_cli-core, report_date='2026-08-13' 조건의 work_reports 전체 행이 0건이며, source_task_id로 이 대상(task_ZWrRr6I0NOTAodKz) 또는 그 감사 워커 태스크(task_IUI3FV4OZUAq8RjM)를 가리키는 행도 없다. team_cli-core의 work_reports 원장 전체를 조회해도 행은 1건뿐이며(wr_ISQSUAbSxT_7XD8m, report_date=2026-08-12, slot=pm, status=submitted, source_task_id=task_L6dEGB4uk5ogm8-W) 이 대상과 무관하다. 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다.

### **F8** (informational)

이 대상에 대해 기존 검증 run·영수증·열린 반시드 루프가 전혀 없어 이번이 첫 제출이다(task_id='task_ZWrRr6I0NOTAodKz'인 verification_runs 0건, verification_receipts 0건, verification_loops 0건; 이 대상을 가리키는 verification_directives는 vdir_5758f256-b9b9-469c-b688-eb8e49dc884e 하나뿐이며 attempt_count=1). org_nova-cli 회사 범위에 이 대상과 무관한 열린 company-scope 루프가 1건 존재하나(vloop_fe7ff33c-484a-4ec8-ba03-ad197c06d30c, task_id=task_VBfWNiCkzZOp_u_U, status=action_required, iteration=1/5), 이는 다른 대상에 대한 것이며 이 감사의 검증기준("열린 반시드 루프가 있으면 해당 loop attempt가 completed")은 이 대상 task_id에 결박된 루프에만 적용되므로 공허하게 충족된다.

### **F9** (informational)

이 감사를 촉발한 지시 vdir_5758f256-b9b9-469c-b688-eb8e49dc884e(type=audit_required, status=dispatched, attempt_count=1, work_report_id(합성 id)=completion_audit_task_ZWrRr6I0NOTAodKz, loop_id=''(빈 문자열, 순수 audit_required))의 워커 태스크(task_IUI3FV4OZUAq8RjM, 생성 2026-08-13T17:26:40Z, assigned_to=claude-code, status=running)는 현재 이 감사를 수행 중인 세션 자신이다(첫 시도).

### **F10** (informational)

대상 응답 본문에는 자체 선언한 "검증 영수증" 섹션(등급 T4, 근거="주입 데이터 전사 — 도구 호출 금지 제약으로 T1 실측 불가")이 포함되어 있다. 이는 자가보고성 자기점수이므로 이 감사의 승인 판정 근거에서 배제했다.

### **F11** (informational)

에이전트 상태 필드는 주입 스냅샷(claude-code=working, codex=online, agy=error)과 감사 시점 라이브 조회(claude-code=working, codex=offline, agy=offline)가 claude-code만 일치하고 codex·agy는 다르다. status는 실시간으로 전이되는 필드이므로 스냅샷과 감사 시점 사이(약 25분)의 자연스러운 drift로 판단되며, 대상 응답은 스냅샷 시점 값을 정확히 그대로 인용했으므로(F4) 이 차이는 응답의 정확성 결함이 아니다.

## 세부 수치 (detail — 원장 카운터 포함, anchor 대상 아님)

- 대상 응답 길이: 2580자, 마지막 줄 `- [자동재진행] done (text-only 보고 태스크 — zero diff by design, 잔여 실행 가능 작업 없음)`.
- NCO 태스크 상태(감사 착수 시점): status=reviewing, progress=0, assigned_to=claude-code, team_id=team_cli-core, created_at=2026-08-13 17:04:45, updated_at=2026-08-13 17:06:56.
- 금지 문자열 grep 결과: "빌드 성공"=0, "테스트 통과"=0, "커밋 완료"=0, "변경 파일 목록"=0, "diff 요약"=0, "파일을 수정"=0, "명령을 실행"=0.
- team_cli-core 라이브 상태 분포(전체, 감사 착수 시점 이후 포함): completed=34, failed=7, lease_expired=2, reviewing=2(대상 자신 포함), running=1(워커 자신), 총 46건.
- team_cli-core 라이브 상태 분포(컷오프 < 2026-08-13 16:56:39, 대상·경계 제외): completed=32, failed=6, lease_expired=2, reviewing=1, 총 41건.
- claude-code 태스크: 생성 시각 < 2026-08-13 17:04:45 기준 4888건(주입값과 정확히 일치); completed=903, failed=2449, lease_expired=1402, cancelled=78, reviewing=51, timed_out=5.
- codex 태스크: 생성 시각 < 2026-08-13 17:04:45 기준 1526건(경계 태스크 task_KmvKHBmIPsJ3OFyh 포함); 경계 태스크 제외 1525건(주입값과 정확히 일치); completed=635, failed=640(경계 포함, 제외 시 639), lease_expired=53, cancelled=110, reviewing=46, timed_out=42.
- agy 태스크: 생성 시각 < 2026-08-13 17:04:45 기준 207건(주입값과 정확히 일치); completed=111, failed=79, lease_expired=8, cancelled=5, reviewing=3, timed_out=1.
- 24시간 실패(기준시각 2026-08-13 17:04:45 - 24h, created_at 기준): claude-code=17(주입값과 정확히 일치), agy=4(주입값과 정확히 일치), codex=26(경계 태스크 포함) / 25(경계 태스크 제외, 주입값과 정확히 일치).
- 경계 태스크: task_KmvKHBmIPsJ3OFyh, assigned_to=codex, team_id=team_cli-core, status=failed, created_at=2026-08-13 17:00:05(주입 스냅샷 직후 생성으로 추정).
- work_reports(team_id='team_cli-core', report_date='2026-08-13'): 0건. source_task_id='task_ZWrRr6I0NOTAodKz' 또는 'task_IUI3FV4OZUAq8RjM': 0건. team_cli-core 전체 work_reports: 1건(wr_ISQSUAbSxT_7XD8m, 2026-08-12 pm, submitted, 무관).
- AX verification_directives: vdir_5758f256-b9b9-469c-b688-eb8e49dc884e, type=audit_required, status=dispatched, attempt_count=1, work_report_id(합성 id)=completion_audit_task_ZWrRr6I0NOTAodKz, task_id(워커)=task_IUI3FV4OZUAq8RjM, loop_id=''(빈 문자열, 순수 audit_required).
- AX verification_runs/receipts/loops: task_id='task_ZWrRr6I0NOTAodKz' 관련 행 0건(이번이 최초 제출).
- AX 열린 company-scope 루프: vloop_fe7ff33c-484a-4ec8-ba03-ad197c06d30c, task_id=task_VBfWNiCkzZOp_u_U(다른 대상), status=action_required, iteration=1/5.
- AX 팀 범위(team_cli-core) rejected verification_runs: 0건. AX 회사 범위(org_nova-cli) rejected verification_runs: 9건(팀 자체는 0건 — KPI baseline을 회사 범위로 승격).
- 에이전트 상태(라이브, 감사 시점): claude-code=working, codex=offline, agy=offline. 주입 스냅샷: claude-code=working, codex=online, agy=error.

## 검증기준 대조

- "Nova-AX의 새 검증 실행이 6/6 approved" — 아래 제출·결박 결과로 확인(런타임에 채움).
- "열린 반시드 루프가 있으면 해당 loop attempt가 completed" — `verification_loops`에 이 task_id 행이 0건(F8)이므로 공허하게 충족(닫을 루프 자체가 없음).
