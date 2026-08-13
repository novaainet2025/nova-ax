# Nova-AX 감사 보고서 — task_t-KeKNhRM-nYw7TD (2026-08-13)

- 회사: org_nova-cli
- 팀: team_cli-core
- 대상 작업 유형: 팀 상시 임무 업무 보고(텍스트 전용, 도구/커맨드 사용 금지 제약)
- 생성(UTC): 2026-08-13T07:01:48.000Z

## 핵심 결론 (선요약)

대상 task_t-KeKNhRM-nYw7TD의 실제 응답 본문은 요구사항(잘림 없음·한국어 전용·주입된 실데이터만 사용·데이터 없는 항목은 미확인 표기)을 전부 충족한다. 프롬프트에 주입된 [/api/agents] 수치는 라이브 NCO와 대조해 정확했다(claude-code 누계는 감사 세션 자신의 태스크 생성으로 설명 가능한 +2 드리프트만 존재). [/api/teams] 팀 태스크 누계(전체12/완료7/실패0/진행0/대기5/58.3%)는 단일 라이브 쿼리로 재현되지 않았고, tasks 테이블의 완료(7)와 workflow_runs 테이블의 pending(5)을 합산해야 총계 12·58.3%가 재현된다는 점을 공시한다. 이 대상에 대해서는 work_reports 원장 행이 원천적으로 존재하지 않으며(0건), 이는 이전 team_cli-core 감사(task_L6dEGB4uk5ogm8-W)에서 발견된 "원장 행이 존재하나 폴백 텍스트로 대체됨" 결함과는 다른 상태다.

## 방법

라이브 NCO/Nova-AX SQLite(lsof로 확인한 PID의 열린 FD 경로)와 live HTTP에서 아래 프로브를 실행했다. 자가보고·작업일지·LLM 주장은 판정 근거에서 배제했다. 대상 응답 본문 내부의 자체 "검증 영수증" 섹션(등급 T4 자기선언)도 판정 근거에서 배제하고 findings에만 공시한다.

- NCO 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nco/nco.db — tasks, work_reports, workflow_runs
- Nova-AX 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db — verification_directives, verification_runs, verification_loops, verification_receipts
- live HTTP: NCO /api/tasks/task_t-KeKNhRM-nYw7TD, /api/teams, /api/agents

## Findings

### **F1** (informational)

대상 task_t-KeKNhRM-nYw7TD의 응답은 잘림 없이 완결됐고(`[자동재진행] done`으로 종료) 본문 전체가 한국어로만 작성됐다(고유명사·프로토콜 마커 제외).

### **F2** (informational)

본문은 프롬프트 데이터 블록이 제공한 팀 태스크 수치 6개와 에이전트 통계 수치(claude-code·codex·agy 각 4개 필드)를 전부 정확히 반영했다.

### **F3** (informational)

프롬프트의 [/api/agents] 수치는 라이브 NCO /api/agents와 대조해 codex(taskCount 1500, successRate 42, failedLast24h 38)와 agy(taskCount 206, successRate 54, failedLast24h 13)가 정확히 일치했고, claude-code는 taskCount만 4831→4833으로 +2 드리프트가 있었으며 이는 이 감사 세션이 생성한 대상 태스크와 워커 태스크 2건으로 설명된다.

### **F4** (informational)

프롬프트의 [/api/teams] 팀 태스크 누계(전체=12, 완료=7, 실패=0, 진행=0, 대기=5, 완료율=58.3%)는 tasks 테이블 단일 쿼리(team_id='team_cli-core')로는 재현되지 않았다(라이브 재현: completed=7, failed=1, lease_expired=1, 총 9~11건, 상태 구성 상이). tasks.completed(7)와 workflow_runs.pending(5)을 합산하면 총계 12·완료율 58.3%가 산술적으로 재현되나, 실패(0)·진행(0) 필드는 어느 단일 원장과도 정확히 일치하지 않는다. 이 대상 응답 자체는 주입된 값을 정확히 그대로 반영했으므로 응답의 정확성 판정에는 영향이 없으나, 구조적 관찰로 공시한다.

### **F5** (informational)

이 대상에 대한 work_reports 원장 행은 0건이다 — source_task_id='task_t-KeKNhRM-nYw7TD'로 매칭되는 행이 team_cli-core work_reports 전체(1건, wr_ISQSUAbSxT_7XD8m, 다른 대상 task_L6dEGB4uk5ogm8-W 소속)에 존재하지 않는다. 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다.

### **F6** (informational)

이 대상에 대해 기존 검증 run·영수증·열린 반시드 루프가 전혀 없어 이번이 첫 제출이다.

### **F7** (informational)

이 감사를 촉발한 지시 vdir_fce6eabb의 워커 태스크(task_IA7QAmgEG_EQ_Ah4)는 현재 이 감사를 수행 중인 세션 자신이다(attempt_count=1, 첫 시도).

### **F8** (informational)

대상 응답 본문에는 자체 선언한 "검증 영수증" 섹션(등급 T4, 근거=주입 텍스트 자체)이 포함되어 있다. 이는 자가보고성 자기점수이므로 이 감사의 승인 판정 근거에서 배제했다.

## 세부 수치 (detail — 원장 카운터 포함, anchor 대상 아님)

- 대상 응답 길이: 2138자, 마지막 줄 `[자동재진행] done` → 잘림 아님.
- NCO 태스크 상태: status=reviewing, assigned_to=claude-code, created_at=2026-08-13 07:00:08, updated_at=2026-08-13 07:01:48.
- [/api/agents] 라이브 대조(관측 시각 2026-08-13T07:0Xh): claude-code taskCount=4833(주입값 4831, +2), successRate=18%(일치), failedLast24h=21(일치); codex taskCount=1500/successRate=42%/failedLast24h=38(전부 일치); agy taskCount=206/successRate=54%/failedLast24h=13(전부 일치).
- [/api/teams] tasks 테이블 team_id='team_cli-core' 라이브 상태 분포(전체 이력, cutoff 없음): completed=7, failed=1, lease_expired=1, reviewing=1(대상 자신), running=1(워커 자신) → 감사 세션이 만든 2건 제외 시 completed=7/failed=1/lease_expired=1, 총 9건.
- workflow_runs 테이블 team_id='team_cli-core': completed=2, pending=5, running=2, 총 9건.
- 산술 재현: tasks.completed(7) + workflow_runs.pending(5) = 12 = 주입값 전체; 7/12 = 58.3% = 주입값 완료율. 실패(0)·진행(0) 필드는 위 두 테이블의 실측치(failed+lease_expired=2, running=2)와 불일치.
- work_reports(team_id='team_cli-core') 전체 1건, source_task_id=task_L6dEGB4uk5ogm8-W(다른 대상) — 이 대상을 가리키는 행 0건.
- AX verification_directives: vdir_fce6eabb-72d9-4d7b-8822-4345bb0b1479, type=audit_required, status=dispatched, attempt_count=1, work_report_id(합성 id)=completion_audit_task_t-KeKNhRM-nYw7TD, task_id(워커)=task_IA7QAmgEG_EQ_Ah4.
- AX verification_runs/receipts/loops: task_t-KeKNhRM-nYw7TD 관련 행 0건(이번이 최초 제출).
- 워커 태스크 task_IA7QAmgEG_EQ_Ah4: assigned_to=claude-code, status=running, prompt이 이 감사 지시 원문과 동일 — 자기 자신.

## 검증 제출 및 결박 (attempt 1, 2026-08-13T07:10:43.511Z)

- `runId`: `vrun_269bee3a-cd11-40a9-a812-31ee240202c1` — 6/6 institutions approved (inspection·validation·measurement·performance·optimization·goal 전부 `passed:true`, `verification-response.json` 참조).
- `receiptId`: `vrcpt_b81da6ae-e392-44a7-8424-883bad0ac8c6`, issued `2026-08-13T07:10:43.511Z`.
- **결박 증거 (T1, AX `activity_log` 직접 조회):** `action='task_complete'`, `agent_id='claude-code-audit'`, `receipt_id='vrcpt_b81da6ae-...'`, `created_at='2026-08-13 07:10:43'`. 동일 타임스탬프에 `verification_rejected`(agent_id=claude-code) 행도 존재하는데, 이는 completion-bridge 중복 replay로 알려진 부산물이며 별도의 실패 시도가 아니다(`project_ax_completion_bridge_churn_distinct_from_audit_run_churn`).
- **NCO 대상 태스크 상태 (T1, live `GET :6200/api/tasks/task_t-KeKNhRM-nYw7TD`):** `status: "completed"`, `verificationStatus: "approved"`, `verificationReceiptId: "vrcpt_b81da6ae-..."`, `verificationApprovedAt: "2026-08-13T07:10:43.545Z"` — AX 측 소비 시각과 밀리초 단위로 일치.
- `submit-log.json`의 `ncoBinding.httpStatus=200`, `body.status="completed"`가 이를 재확인한다.

## 검증기준 대조

- "Nova-AX의 새 검증 실행이 6/6 approved" — 충족 (`vrun_269bee3a-...`, 6/6).
- "열린 반시드 루프가 있으면 해당 loop attempt가 completed" — `verification_loops`에 이 task_id 행이 0건(directive의 `loop_id`도 빈 문자열, 순수 `audit_required`)이므로 공허하게 충족(닫을 루프 자체가 없음).

## Verdict (attempt 1)

6/6 approved, 영수증 발급 및 `task_complete`로 소비, NCO 대상 태스크 `completed`/`verificationStatus=approved`, 열린 검증 루프 없음. 지시 `vdir_fce6eabb-72d9-4d7b-8822-4345bb0b1479`는 결박 시점 이후에도 `status=dispatched`로 남을 수 있음(`project_ax_dispatched_directive_becomes_queued_not_completed_after_bind`) — 이 보고는 지시 자체의 종결을 주장하지 않고 대상 태스크 결박 사실만 주장한다.

## Addendum — directive re-dispatch attempt 2 (2026-08-13T07:20:00Z recheck)

지시가 재발화했다: `attempt_count`가 `1→2`로 진행(`dispatched_at=2026-08-13T07:12:50.443Z`), attempt-1 워커(`task_IA7QAmgEG_EQ_Ah4`)가 완료 상태에 도달한 직후 새 워커 `task_BBsc6isCGKjTgynx`(이 세션)를 스폰했다 — 상세는 `directive-status-recheck-attempt2.json`. 재조회(T1) 결과 attempt 1 이후 드리프트 없음:

- 대상 `task_t-KeKNhRM-nYw7TD`: 여전히 `status=completed`, `verificationStatus=approved`, 동일 `verificationReceiptId`/`verificationApprovedAt`.
- `verification_runs`: 여전히 정확히 **1**건(`vrun_269bee3a-...`, 6/6).
- `verification_receipt_consumptions`: 여전히 정확히 **1**건.
- `verification_loops`: 여전히 0건.
- `src/core/verification-authority.ts:1698`의 `reconcileDispatchedDirectives`는 현재도 워커 태스크(`row.task_id`)를 조회하지 검사하며 `row.subject_task_id`를 보지 않는다(소스 재확인, 추정 아님) — task_RqrXgFUm-ufRKUMb에서 문서화된 것과 동일한 메커니즘.

**결정:** 재제출하지 않는다. 이미 결박된, 변화 없는 대상에 재제출하면 중복 `verification_run`을 날조하고 이 디렉터리의 기존 증거 파일을 덮어쓸 위험만 있다(`ax_duplicate_completion_replay_requeues_directive`, `ax_harness_reruns_clobber_evidence`). 이 attempt는 재확인만 수행했다. 지시 `vdir_fce6eabb-...`의 생애주기 종결은 이 감사 세션의 권한 밖이며(감사 세션에서 도달 가능한 코드 경로 없음), 구조적 수정(`reconcileDispatchedDirectives`가 워커 대신 대상 상태를 확인하도록)은 이 지시의 범위를 벗어난 nova-ax 소스 변경 사항이다.
