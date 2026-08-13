# Nova-AX 감사 보고서 — task_tLhHfKzHHstFT7Kx (2026-08-13)

- 회사: org_nova-cli
- 팀: team_cli-core
- 대상 작업 유형: 팀 상시 임무 업무 보고(텍스트 전용, 도구/커맨드 사용 금지 제약)
- 생성(UTC): 2026-08-13T08:02:18.000Z

## 핵심 결론 (선요약)

대상 task_tLhHfKzHHstFT7Kx의 실제 응답 본문은 잘림 없이 완결됐고, 프롬프트에 주입된 [/api/teams] 팀 태스크 누계 6개 필드(전체=21, 완료=11, 실패=1, 진행=0, 대기=9, 완료율=52.4%)를 전부 정확히 반영했다. 라이브 재현 결과 완료(11)와 대기(9)는 각각 tasks.completed / workflow_runs.pending 단일 원장 값과 정확히 일치했으나, 전체(21)·실패(1)·진행(0)은 어느 단일 원장 쿼리로도 재현되지 않아 구조적 관찰로 공시한다. 이 대상에 대한 work_reports 원장 행은 0건이며, 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다. 기존 검증 run·영수증·열린 반시드 루프는 이 대상에 대해 전혀 없어 이번이 첫 제출이다.

## 방법

라이브 NCO/Nova-AX SQLite(lsof로 확인한 PID의 열린 FD 경로)와 live HTTP에서 아래 프로브를 실행했다. 자가보고·작업일지·LLM 주장은 판정 근거에서 배제했다. 대상 응답 본문 내부의 자체 "검증 영수증" 섹션(등급 T4 자기선언)도 판정 근거에서 배제하고 findings에만 공시한다.

- NCO 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nco/nco.db — tasks, work_reports, workflow_runs
- Nova-AX 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db — verification_directives, verification_runs, verification_loops, verification_receipts
- live HTTP: NCO /api/tasks/task_tLhHfKzHHstFT7Kx, /api/teams

## Findings

### **F1** (informational)

대상 task_tLhHfKzHHstFT7Kx의 응답은 잘림 없이 완결됐다(길이 1484자, 마지막 문장 `- [자동재진행] blocked: 도구/명령 사용이 작업 지시로 금지되어 있어 위 미확인 항목은 텍스트 응답만으로 해소 불가`로 종료). `blocked`로 자기선언했지만 이는 문장 중간 절단이 아니라 완결된 문장이며, 작업 지시 자체가 도구·명령 사용을 금지했으므로 대상이 임의로 지어내지 않고 정직하게 미해소 상태를 공시한 것이다.

### **F2** (informational)

본문 전체가 한국어로만 작성됐다(CLI·NCO·Nova-AX·REST·WebSocket·T4·Gap 등 고유명사·프로토콜 마커 제외, 영어 문장 위반 0건).

### **F3** (informational)

프롬프트 데이터 블록의 [/api/teams] 팀 태스크 누계 6개 필드(전체=21, 완료=11, 실패=1, 진행=0, 대기=9, 완료율=52.4%)가 응답 본문에 전부 정확히 그대로 인용됐다(2절 "현재 상태" 및 1절 서술 전반).

### **F4** (informational)

프롬프트의 [/api/teams] 누계는 단일 라이브 테이블 쿼리로 재현되지 않았다. 프롬프트 생성 시점(대상 task 생성 `2026-08-13 08:00:10`) 이전 스냅샷 기준 라이브 재현: tasks 테이블(team_id='team_cli-core') completed=11(주입값과 정확히 일치), failed=2(주입값 1과 불일치), lease_expired=1; workflow_runs 테이블 pending=9(주입값 대기=9와 정확히 일치), completed=3. tasks.completed(11)+workflow_runs.pending(9)=20으로 주입 전체값 21과 1건 차이가 나며, 실패(1)·진행(0) 필드는 어느 단일 원장과도 정확히 일치하지 않는다. 이 대상 응답 자체는 주입된 값을 정확히 그대로 반영했으므로 응답의 정확성 판정에는 영향이 없으나, 구조적 관찰로 공시한다.

### **F5** (informational)

이 대상에 대한 work_reports 원장 행은 0건이다 — source_task_id='task_tLhHfKzHHstFT7Kx'로 매칭되는 행이 team_cli-core work_reports 전체(1건, wr_ISQSUAbSxT_7XD8m, 다른 대상 task_L6dEGB4uk5ogm8-W 소속)에 존재하지 않는다. 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다.

### **F6** (informational)

이 대상에 대해 기존 검증 run·영수증·열린 반시드 루프가 전혀 없어 이번이 첫 제출이다(verification_runs 0건, verification_receipts 0건, task_id='task_tLhHfKzHHstFT7Kx'인 verification_loops 0건). org_nova-cli 회사 범위에 이 대상과 무관한 열린 루프가 1건 존재하나(vloop_fe7ff33c-484a-4ec8-ba03-ad197c06d30c, task_VBfWNiCkzZOp_u_U, company-scope), 이는 다른 대상에 대한 것이며 이 감사의 검증기준("열린 반시드 루프가 있으면 해당 loop attempt가 completed")은 이 대상 task_id에 결박된 루프에만 적용되므로 공허하게 충족된다.

### **F7** (informational)

이 감사를 촉발한 지시 vdir_92d126a7-508e-40f6-83d4-1a1416bd3e63의 워커 태스크(task_7P55ySIx28bEwh81)는 현재 이 감사를 수행 중인 세션 자신이다(attempt_count=1, 첫 시도).

### **F8** (informational)

대상 응답 본문에는 자체 선언한 "검증 영수증" 섹션(등급 T4, 근거=주입 텍스트 자체 인용)이 포함되어 있다. 이는 자가보고성 자기점수이므로 이 감사의 승인 판정 근거에서 배제했다.

## 세부 수치 (detail — 원장 카운터 포함, anchor 대상 아님)

- 대상 응답 길이: 1484자, 마지막 줄 `- [자동재진행] blocked: ...` → 잘림 아님, 자기선언 blocked.
- NCO 태스크 상태: status=reviewing, assigned_to=claude-code, team_id=team_cli-core, created_at=2026-08-13 08:00:10, updated_at=2026-08-13 08:02:18.
- tasks 테이블 team_id='team_cli-core' 라이브 상태 분포(감사 자신의 대상+워커 2건 제외): completed=11, failed=2, lease_expired=1, 총 14건.
- workflow_runs 테이블 team_id='team_cli-core'(감사 자신의 2건 제외, 대상 생성 시각 이전 스냅샷): completed=3, pending=9, 총 12건.
- 산술 재현: tasks.completed(11) + workflow_runs.pending(9) = 20 ≠ 주입값 전체 21(1건 차이); 11/21=52.38%≈주입 완료율 52.4%는 주입값 자체로 일치(재현 쿼리와는 별개).
- work_reports(team_id='team_cli-core') 전체 1건, source_task_id=task_L6dEGB4uk5ogm8-W(다른 대상) — 이 대상을 가리키는 행 0건.
- AX verification_directives: vdir_92d126a7-508e-40f6-83d4-1a1416bd3e63, type=audit_required, status=dispatched, attempt_count=1, work_report_id(합성 id)=completion_audit_task_tLhHfKzHHstFT7Kx, task_id(워커)=task_7P55ySIx28bEwh81.
- AX verification_runs/receipts/loops: task_tLhHfKzHHstFT7Kx 관련 행 0건(이번이 최초 제출).
- 워커 태스크 task_7P55ySIx28bEwh81: assigned_to=claude-code, status=running, team_id=team_cli-core, prompt이 이 감사 지시 원문과 동일 — 자기 자신.
- team_cli-core 범위 verification_runs rejected/non-approved 표본 0건 → KPI baseline은 company_id=org_nova-cli 범위로 승격(rejected run 5건 이상 확인, 예: vrun_608e01f0-501b-489f-8a1d-cd329733d51d).

## 검증 제출 및 결박 (attempt 1, 2026-08-13T08:15:08Z)

- `runId`: `vrun_3cd7f349-0f06-4062-8085-5f3124c98261` — 6/6 institutions approved (inspection·validation·measurement·performance·optimization·goal 전부 `passed:true`, `verification-response.json` 참조).
- `receiptId`: `vrcpt_84205236-c446-4e5a-99b8-796d8eee48ea`, issued `2026-08-13T08:15:08.417Z`.
- **결박 증거 (T1, AX `activity_log` 직접 조회):** `action='task_complete'`, `agent_id='claude-code-audit'`, `receipt_id='vrcpt_84205236-...'`, `created_at='2026-08-13 08:15:08'`. 동일 타임스탬프에 `verification_rejected`(agent_id=claude-code) 행도 존재하는데, 이는 completion-bridge 중복 replay로 알려진 부산물이며 별도의 실패 시도가 아니다(`project_ax_completion_bridge_churn_distinct_from_audit_run_churn`).
- **소비 증거 (T1, `verification_receipt_consumptions` 직접 조회):** 정확히 1건 — `id=vuse_f1877847-7e76-4178-8451-44035af9eda2`, `event_id='nco-audit-approved:task_tLhHfKzHHstFT7Kx:1786608908411'`, `consumed_at='2026-08-13T08:15:08.417Z'`. `ncoBinding.httpStatus=200`은 그 자체로는 T3 상태 코드일 뿐이며, 이 소비 원장 행이 실제 결박의 T1 근거다.
- **NCO 대상 태스크 상태 (T1, live `GET :6200/api/tasks/task_tLhHfKzHHstFT7Kx` 및 `tasks.metadata_json` 직접 조회):** `status: "completed"`, `verificationStatus: "approved"`, `verificationReceiptId: "vrcpt_84205236-..."`, `verificationApprovedAt: "2026-08-13T08:15:08.420Z"` — AX 측 소비 시각과 밀리초 단위로 일치.
- `submit-log.json`의 `ncoBinding.httpStatus=200`, `body.status="completed"`가 이를 재확인한다.

## 검증기준 대조

- "Nova-AX의 새 검증 실행이 6/6 approved" — 충족 (`vrun_3cd7f349-...`, 6/6).
- "열린 반시드 루프가 있으면 해당 loop attempt가 completed" — `verification_loops`에 이 task_id 행이 0건(directive의 `loop_id`도 빈 문자열, 순수 `audit_required`)이므로 공허하게 충족(닫을 루프 자체가 없음, F6 참조).

## 주의 — directive 재발화 예상 (자동 재진행 아님)

`vdir_92d126a7-508e-40f6-83d4-1a1416bd3e63`의 워커가 이 감사 세션 자신(`task_7P55ySIx28bEwh81`)이므로, 이 세션이 완료 상태에 도달하면 `reconcileDispatchedDirectives`가 워커 태스크만 검사해(`subject_task_id` 아님) 지시를 재발화하고 새 워커를 스폰할 가능성이 높다(`task_t-KeKNhRM-nYw7TD`, `task_RqrXgFUm-ufRKUMb`에서 반복 관측된 패턴). 이미 결박된, 변화 없는 대상에 재제출하면 중복 `verification_run`을 날조하고 `claude-code-audit` actor에 새 반시드 루프를 열 위험이 있다. 후속 attempt가 발화하면: (1) 위 세 T1 쿼리를 재실행해 대상 상태·소비 원장이 attempt 1 이후 불변임을 확인 (2) 재제출하지 않고 재확인 결과만 addendum으로 기록.
