# Nova-AX 감사 보고서 — task_SKRCgKtPBCJHs0Wq (2026-08-13)

- 회사: org_nova-cli
- 팀: team_cli-core
- 대상 작업 유형: 팀 상시 임무 업무 보고(텍스트 전용, 도구/커맨드 사용 금지 제약)
- 생성(UTC): 2026-08-13T09:04:38.000Z

## 핵심 결론 (선요약)

대상 task_SKRCgKtPBCJHs0Wq의 실제 응답 본문은 요구사항(잘림 없음·한국어 전용·주입된 실데이터만 사용·데이터 없는 항목은 미확인 표기)을 전부 충족한다. 프롬프트에 주입된 [/api/agents] 수치는 라이브 NCO와 대조해 정확했다(claude-code·codex 누계는 이 감사 세션 자신의 태스크 생성으로 설명 가능한 소폭 드리프트만 존재, agy는 완전 일치). [/api/teams] 팀 태스크 누계(전체34/완료17/실패1/진행1/대기15/50.0%)는 이번에는 tasks+workflow_runs 테이블 조합으로도 정확히 재현되지 않았다 — 이전 감사(task_t-KeKNhRM-nYw7TD)에서 성립했던 산술 재현 공식이 이번에는 성립하지 않는다는 점을 그대로 공시한다. 이 대상에 대한 work_reports 원장 행은 0건이다.

## 방법

라이브 NCO/Nova-AX SQLite(lsof로 확인한 PID의 열린 FD 경로)와 live HTTP에서 아래 프로브를 실행했다. 자가보고·작업일지·LLM 주장은 판정 근거에서 배제했다. 대상 응답 본문 내부의 자체 "검증 영수증" 섹션(등급 T4 자기선언)도 판정 근거에서 배제하고 findings에만 공시한다.

- NCO 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nco/nco.db — tasks, work_reports, workflow_runs
- Nova-AX 원장(라이브): /Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db — verification_directives, verification_runs, verification_loops, verification_receipts, activity_log
- live HTTP: NCO /api/tasks/task_SKRCgKtPBCJHs0Wq, /api/tasks/task_8xIRnVcAqTdUPqOQ, /api/tasks/task_tLhHfKzHHstFT7Kx, /api/teams, /api/agents

## Findings

### **F1** (informational)

대상 task_SKRCgKtPBCJHs0Wq의 응답은 잘림 없이 완결됐고(`[자동재진행] done`으로 종료) 본문 전체가 한국어로만 작성됐다(고유명사·프로토콜 마커 제외).

### **F2** (informational)

본문은 프롬프트 데이터 블록이 제공한 팀 태스크 수치 6개(전체34/완료17/실패1/진행1/대기15/50.0%)와 에이전트 통계 수치(claude-code·codex·agy 각 4개 필드, 12개)를 전부 정확히 반영했다.

### **F3** (informational)

프롬프트의 [/api/agents] 수치는 라이브 NCO /api/agents와 대조해 agy(taskCount 206, successRate 54%, failedLast24h 10)가 정확히 일치했고, claude-code는 taskCount만 4849→4851로 +2 드리프트, codex는 taskCount 1505→1506·failedLast24h 35→36으로 각 +1 드리프트가 있었으며 이는 이 감사 세션이 생성한 대상 태스크와 워커 태스크 2건으로 설명 가능하다(successRate는 3개 에이전트 전부 일치: 18%/42%/54%).

### **F4** (informational)

프롬프트의 [/api/teams] 팀 태스크 누계(전체=34, 완료=17, 실패=1, 진행=1, 대기=15, 완료율=50.0%)는 이번에는 라이브 tasks 테이블(team_id='team_cli-core', 이 감사 자신의 대상·워커 2건 제외: completed=18, failed=3, lease_expired=1, 총 22)이나 workflow_runs 테이블(completed=4, failed=1, pending=15, running=2, 총 22)의 단일 조회로도, 이전 감사에서 성립했던 "tasks.completed + workflow_runs.pending" 조합 공식(18+15=33)으로도 정확히 34로 재현되지 않는다. waiting(15)만 workflow_runs.pending(15)과 정확히 일치하고, failed(1)은 workflow_runs.failed(1)와 정확히 일치한다. 나머지 필드는 라이브 재구성 불가 — 이는 이전 감사(F4)에서 성립했던 재현 공식이 시점에 따라 항상 성립하지는 않음을 보여주는 구조적 관찰이며, 대상 응답이 주입값을 정확히 반영했다는 판정 자체에는 영향이 없다.

### **F5** (informational)

이 대상에 대한 work_reports 원장 행은 0건이다 — source_task_id='task_SKRCgKtPBCJHs0Wq'로 매칭되는 행이 team_cli-core work_reports 전체(최신 1건, wr_ISQSUAbSxT_7XD8m, 2026-08-12 pm 슬롯, 다른 대상 task_L6dEGB4uk5ogm8-W 소속)에 존재하지 않으며 2026-08-13 슬롯 행 자체가 아직 생성되지 않았다. 이 감사는 대상을 대신해 업무보고를 작성·제출하지 않았다.

### **F6** (informational)

이 대상에 대해 기존 검증 run·영수증·열린 반시드 루프가 전혀 없어 이번이 첫 제출이다.

### **F7** (informational)

이 감사를 촉발한 지시 vdir_cf82092f-b35f-4177-893f-5061853b80f3의 워커 태스크(task_8xIRnVcAqTdUPqOQ)는 현재 이 감사를 수행 중인 세션 자신이다(prompt 원문 대조 확인, attempt_count=1, 첫 시도, status=dispatched).

### **F8** (informational)

대상 응답 본문에는 자체 선언한 "검증 영수증" 섹션(등급 T4, 근거=주입 텍스트 자체와의 대조)이 포함되어 있다. 이는 자가보고성 자기점수이므로 이 감사의 승인 판정 근거에서 배제했다.

### **F9** (informational)

AX activity_log에는 이 대상 태스크에 대해 `verification_rejected`(agent_id=claude-code) 행 2건이 2026-08-13 09:06:15~16에 이미 존재한다 — 이는 이번 감사의 검증 제출(아직 실행 전) 결과가 아니라, 대상 태스크 자체 완료 시점의 completion-bridge 자동시도 부산물이다(이 감사 세션이 발급한 receiptId가 아직 존재하지 않는 시점이므로 이번 제출과 무관).

### **F10** (informational — 독립 검증 부가가치)

대상 응답은 agy `error` 상태의 원인을 "미확인"으로 정직하게 표기했다. 이 감사는 라이브 /api/agents의 `health.lastError` 필드를 직접 조회해 원인을 확인했다: `"agy: CLI failed exit=1 — Error: Individual quota reached. Please upgrade your subscription..."`, `circuitState=open`, `gate.status=gated:quota`, `cooldownUntil=2026-08-13T09:17:10.857Z`. 즉 인증(auth) 문제가 아니라 쿼터 소진이다. 이 사실 확인은 대상 응답의 정확성 판정에 영향을 주지 않는다(대상은 데이터 없음을 정직하게 미확인 처리했을 뿐이다) — 독립 기계 증거로 별도 공시한다.

## 세부 수치 (detail — 원장 카운터 포함, anchor 대상 아님)

- 대상 응답 길이: 2491자, 마지막 줄 `- [자동재진행] done` → 잘림 아님.
- NCO 태스크 상태: status=reviewing, assigned_to=claude-code, created_at=2026-08-13 09:04:38, updated_at=2026-08-13 09:06:16.
- [/api/agents] 라이브 대조(관측 시각 2026-08-13T09:12:11Z): claude-code taskCount=4851(주입값 4849, +2), successRate=18%(일치), failedLast24h=23(일치); codex taskCount=1506(주입값 1505, +1)/successRate=42%(일치)/failedLast24h=36(주입값 35, +1); agy taskCount=206/successRate=54%/failedLast24h=10(전부 일치).
- [/api/teams] tasks 테이블 team_id='team_cli-core' 라이브 상태 분포(이 감사 자신의 대상·워커 2건 제외): completed=18, failed=3, lease_expired=1, 총 22건.
- workflow_runs 테이블 team_id='team_cli-core': completed=4, failed=1, pending=15, running=2, 총 22건.
- 산술 재구성 시도: tasks.completed(18) + workflow_runs.pending(15) = 33 ≠ 34(주입 전체). workflow_runs.pending(15) = 주입 waiting(15) 정확 일치. workflow_runs.failed(1) = 주입 failed(1) 정확 일치. 진행(1)·완료(17)·완료율(50.0%)은 위 두 테이블 조합으로 재현되지 않음.
- 직전 보고(task_tLhHfKzHHstFT7Kx, status=completed) 응답 본문 대조: 전체=21·완료=11(52.4%) — 대상 응답의 "직전 보고 대비" 서술과 정확히 일치.
- work_reports(team_id='team_cli-core') 전체 1건(2026-08-13 슬롯 미생성), source_task_id=task_L6dEGB4uk5ogm8-W(다른 대상) — 이 대상을 가리키는 행 0건.
- AX verification_directives: vdir_cf82092f-b35f-4177-893f-5061853b80f3, type=audit_required, status=dispatched, attempt_count=1, work_report_id(합성 id)=completion_audit_task_SKRCgKtPBCJHs0Wq, task_id(워커)=task_8xIRnVcAqTdUPqOQ, dispatched_at=2026-08-13T09:06:51.264Z.
- AX verification_runs/receipts/loops: task_SKRCgKtPBCJHs0Wq 관련 run/receipt/loop 행 0건(이번이 최초 제출).
- 워커 태스크 task_8xIRnVcAqTdUPqOQ: assigned_to=claude-code, status=running, prompt이 이 감사 지시 원문과 동일 — 자기 자신.
- activity_log(task_id=task_SKRCgKtPBCJHs0Wq): task_created(09:04:38), task_started(09:04:38), verification_rejected×2(09:06:15, 09:06:16) — 전부 이번 제출 이전, completion-bridge 부산물.

## 검증기준 대조

- "Nova-AX의 새 검증 실행이 6/6 approved" — 아래 "검증 제출 및 결박" 절에서 실측 확인.
- "열린 반시드 루프가 있으면 해당 loop attempt가 completed" — `verification_loops`에 이 task_id 행이 0건(directive의 `loop_id`도 빈 문자열, 순수 `audit_required`)이므로 공허하게 충족(닫을 루프 자체가 없음).

## 검증 제출 및 결박 (attempt 1, 2026-08-13T09:15:46.042Z)

- `runId`: `vrun_4cfa3191-4c52-404d-8ae6-432416d02f2d` — 6/6 institutions approved (inspection·validation·measurement·performance·optimization·goal 전부 `passed:true`, `verification-response.json` 참조).
- `receiptId`: `vrcpt_d3371aa0-ad93-4a80-ab8f-dec4902d2a9b`, issued `2026-08-13T09:15:46.042Z`.
- **결박 증거 (T1, AX `activity_log` 직접 조회):** `action='task_complete'`, `agent_id='claude-code-audit'`, `receipt_id='vrcpt_d3371aa0-...'`, `created_at='2026-08-13 09:15:46'`. 동일 타임스탬프에 `verification_rejected`(agent_id=claude-code) 행도 존재하는데, 이는 completion-bridge 중복 replay로 알려진 부산물이며 별도의 실패 시도가 아니다(`project_ax_completion_bridge_churn_distinct_from_audit_run_churn`).
- **영수증 소비 원장 (T1, `verification_receipt_consumptions` 직접 조회):** `id='vuse_2cc35521-07c1-4444-b82d-bcf6dd5c75ce'`, `receipt_id='vrcpt_d3371aa0-...'`, `event_id='nco-audit-approved:task_SKRCgKtPBCJHs0Wq:1786612546038'`, `consumed_at='2026-08-13T09:15:46.040Z'`.
- **NCO 대상 태스크 상태 (T1, live `GET :6200/api/tasks/task_SKRCgKtPBCJHs0Wq`):** `status: "completed"`, `verificationStatus: "approved"`, `verificationReceiptId: "vrcpt_d3371aa0-..."`, `verificationApprovedAt: "2026-08-13T09:15:46.042Z"` — AX 측 소비 시각과 밀리초 단위로 일치.
- `submit-log.json`의 `ncoBinding.httpStatus=200`, `body.status="completed"`가 이를 재확인한다.
- 지시 `vdir_cf82092f-b35f-4177-893f-5061853b80f3`는 결박 직후 `status=queued`로 리셋되고 `task_id`가 비워졌다(`project_ax_dispatched_directive_becomes_queued_not_completed_after_bind` 동일 패턴) — 이 보고는 지시 자체의 종결을 주장하지 않고 대상 태스크 결박 사실만 주장한다.
- `verification_loops`에 이 task_id 행은 결박 후에도 0건 — 닫을 열린 루프가 없다.

## Verdict

6/6 approved, 영수증 발급 및 `task_complete`로 소비, NCO 대상 태스크 `completed`/`verificationStatus=approved`, 열린 검증 루프 없음. 결박은 첫 시도(attempt 1)에 성공했다.
