# Nova-AX 정기 감사 보고 — `org_technology-porting` / `team_tech-port-07-value-gate-report`

**판정: 완료 기준 충족** (새 실행 6/6 approved + 열린 반시드 루프 0 + NCO receipt 결박 성공)

- 원본 작업: `task_yCZINENW98SXZytg`
- 워커 작업: `task_6lp7vvxJtsX9pKXE`
- actor: `cursor-agent`
- 지시: `vdir_3af5c3dd-fb42-439d-acb4-f6249c43d08c`
- 관측 시각(UTC): `2026-07-31T03:52:46.595Z`

## 검증 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_2384b51d-4a14-4373-bef3-a8f9fe3695ab` |
| status | `approved` |
| passedInstitutions | **6/6** |
| receiptId | `vrcpt_d9c63827-3167-4c9a-a593-90deebce60c3` |

### 기관별 판정

| 기관 | 판정 | 실패 |
|---|---|---|
| inspection | PASS | — |
| validation | PASS | — |
| measurement | PASS | — |
| performance | PASS | — |
| optimization | PASS | — |
| goal | PASS | — |

## 반시드 루프

| loopId | taskId | status |
|---|---|---|
| `vloop_d2e5b144-c065-4934-9f92-481fb0b43169` | `task_t8BnF0kFKYO6O07v` | completed |
| `vloop_4c2e82d4-6d1b-42d9-a1ec-4b69d295e26a` | `task_pximRcfB6RefFcJF` | completed |

`activeRemediationLoops=0` (oversight T1).

## NCO 결박

- `POST /api/tasks/task_yCZINENW98SXZytg/verification` → **200**
- body: `{"ok": true, "taskId": "task_yCZINENW98SXZytg", "status": "completed", "verificationStatus": "approved", "receiptId": "vrcpt_d9c63827-3167-4c9a-a593-90deebce60c3"}`

## 남은 실패 (공시, 미해소)

1. **OF-1** 빈 `taskId=''` 실패 그룹 (`vrun_8b939586-…`) → `unresolvedFailures=1` → `compliantScopes=0` 고정
2. **OF-2** 스코프 지시 subject NULL 교착
3. **OF-3** 전기간 수신률 < 100% (과거 missed 소급 불가)

## 증거 경로

`evidence/org_technology-porting/team_tech-port-07-value-gate-report/audit-task_yCZINENW98SXZytg-20260731-cursor/`
