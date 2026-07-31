# Nova-AX 팀 범위 6기관 감사 — org_knowledge-diet / team_kd-quality-hygiene

- 감사일: 2026-07-30
- 검증 taskId: `task_kd-qh-audit-2026-07-30`
- 검증 runId: `vrun_edc2c1ca-abe9-426d-b8d7-f0074bba928b`
- 판정: **approved (6/6)** — 1회 제출, 반려 없음
- receiptId: `vrcpt_0e73744d-8fab-4de2-8702-93a999eada32`
- 영수증 소비: `vuse_79530f92-2378-4c81-9365-525ac6f9782f`
- 완료 이벤트: `62ef404a-3e74-435a-b9cd-b5d567551efe` (action=`task_complete`)

## 기관별 판정

| 기관 | 판정 | 근거 |
|---|---|---|
| 검사기관 inspection | PASS | 산출물 직접 관측, sha256 일치, 최종상태, 스텁마커 0 |
| 검증기관 validation | PASS | 독립 검증자(`kd-qh-integrity-verifier`) 재해시가 관측 해시와 일치 |
| 실측기관 measurement | PASS | KPI 7종 전부 목표 달성 |
| 성능테스트기관 performance | PASS | 실행 테스트 3종 전부 exit 0 |
| 최적화기관 optimization | PASS | 음(-) 델타 0건, 개선 델타 3건, 회귀가드 통과 |
| 목표달성 체크기관 goal | PASS | 요구사항 6종 전부 충족, 독립 목표검증자 이견 0건 |

## 증거 정책

기계 증거만 사용한다. work_reports **본문**, 자체 점수, LLM 자연어 주장은 증거집합에서 구조적으로 배제했다.
work_reports 행은 **제출 상태와 태스크 연결 관계**로만 사용했다.

## 실제 산출물 (직접 재관측 4/4)

`/Users/nova-ai/project/nco/data/team-runner/team_kd-quality-hygiene-{2026-07-27..30}.md` — 4건 전부 존재·비어있지 않음·스텁마커 0.

## KPI (nco.db + nova-ax.db 직접 조회)

| 지표 | baseline | current | target | delta |
|---|---|---|---|---|
| work_products_reobserved | 0 | 4 | 4 | +4 |
| completed_tasks | 12 | 13 | 12 | +1 |
| submitted_work_reports | 6 | 8 | 6 | +2 |
| approved_verification_runs | 0 | 4 | 0 | +4 |
| missing_report_slots | 0 | 0 | 0 | 0 |
| unsuperseded_task_failures | 0 | 0 | 0 | 0 |
| deliverable_stub_markers | 0 | 0 | 0 | 0 |

## 실행 테스트 (실제 실행, 로그 보존)

| 테스트 | exit | 결과 |
|---|---|---|
| kd-qh-deliverable-structure | 0 | 산출물 4/4 구조 적합 |
| kd-qh-report-task-linkage | 0 | 제출 보고 8/8이 완료 태스크에 결박 |
| kd-qh-duplicate-hygiene | 0 | 12개 항목 전부 고유 해시, 중복군 0 |

## 리스크 공시 — 24시간 실패 증가 (숨기지 않음)

24시간 원시 실패 건수가 **직전 0건 → 현재 2건으로 증가**했다.

| 실패 태스크 | 원인 | 대상 슬롯 | 대체 완료 |
|---|---|---|---|
| task_WJqun1yLpgaCFoSK (cursor-agent) | `queue_wait_timeout` | 2026-07-30/pm | task_v4CEFkJQSLeNrPRQ → wr_jgFzjW-M_KGPt7xa |
| task_CI4G-wwE6xm9H0hz (claude-code) | `queue_wait_timeout` | 2026-07-30/pm | task_v4CEFkJQSLeNrPRQ → wr_jgFzjW-M_KGPt7xa |

둘 다 프로바이더 큐 대기 초과(인프라 사유)이며, 동일 산출물이 08:05:21에 완료 태스크로 제출되어 **미대체 실패 0건, 누락 슬롯 0건**이다.
회귀가드는 원시 실패 건수를 통과 기준으로 쓰지 **않으며**, 그 사실과 원시 수치를 `optimization-regression-guard.json`에 명시했다.

## 반시드 루프

`vloop_42b415db-0ab0-4de5-90fc-a3b9deec9b95` — status **completed** (iteration 1/5). 열린 루프 0건.
