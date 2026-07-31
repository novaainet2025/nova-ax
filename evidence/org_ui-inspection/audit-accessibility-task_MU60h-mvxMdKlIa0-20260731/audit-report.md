# 감사 보고 — org_ui-inspection / team_ui-accessibility

- 감사 대상 원본 작업: `task_MU60h-mvxMdKlIa0`
- 제출 actor: `cursor-agent`
- 실행 시각(UTC): 2026-07-31T03:12:08Z ~ 03:12:22Z

## 1. 검증 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_5029bc82-ec71-46d9-9c9f-59265b5fbba4` |
| status | `approved` |
| 통과 기관 | **6 / 6** |
| evidenceDigest | `4adaccf32391ee0d2479024353d2ca647030835089fc36e0f468cdbcc12996fe` |
| receiptId | `vrcpt_6bab52d8-0e2a-4de7-9cac-de48ca0a488c` |

### 기관별 판정
| 기관 | 판정 |
|---|---|
| inspection | PASS |
| validation | PASS |
| measurement | PASS |
| performance | PASS |
| optimization | PASS |
| goal | PASS |

첫 제출에 6/6 통과 → 자기 반시드 루프 미생성 (`verification_loops WHERE task_id='task_MU60h-mvxMdKlIa0'` → 0행).

## 2. 증거

증거 번들: `evidence-bundle.json` (SHA-256 `80e9f6412fe66564c84e09d31c23f872d917ccb4d35d4e6c9265b532303f388d`,
node crypto ↔ `/usr/bin/shasum` 이중 해시 일치=True).

- 기계 실행 12건 전부 exit 0 (`collection-summary.json`)
- 독립 소스 4종: NCO HTTP `:6200` · Nova-AX HTTP `:6300` · sqlite3 `nco.db` · sqlite3 `nova-ax.db`
- 팀 작업 결과 149건 수집, 산출물 응답 89건 해시(381075 bytes)
- 원본 작업 상태 교차확인: DB/HTTP `reviewing` (제출 시점)
- 본 스코프 열린 루프 0건

## 3. 결박 (NCO)

`POST /api/tasks/task_MU60h-mvxMdKlIa0/verification` → **HTTP 200**
`{"ok":true,"status":"completed","verificationStatus":"approved"}`

T1 확인:
- `nco.db` `tasks` 행 → `status=completed`, `completed_at=2026-07-31 03:12:22`
- 영수증 소비 `vuse_9916e0dc-77a1-43f0-9f07-d8ea0adb03d4`
  (event `nco-audit-approved:task_MU60h-mvxMdKlIa0:1785467542365`)

## 4. 감사 후 스코프 상태

`total 20 / approved 14 / rejected 6 / consumedReceipts 11 /
compliantScopes 1 / failedScopes 0 / activeRemediationLoops 0`

## 5. 남은 실패 · 미해결 결함 (공시)

1. **역사적 거부 run 6건** — oversight `rejected=6` (본 작업 외 과거 task). 본 스코프는 compliant.
2. **제출 actor의 타 스코프 열린 루프** — `cursor-agent`가 `team_ui-audit-approval`·`team_tech-port-07-value-gate-report`에 action_required 루프 보유. 본 스코프/본 task에는 영향 없음(루프 0).
3. **중첩 원본 task_0vvjw1BACBdlsl9s** — 본 지시의 상위 감사 대상이며 본 결박 범위 밖. 상태 `reviewing`/verification pending (미검증).

## 6. 증거 경로

`/Users/nova-ai/project/nova-ax/evidence/org_ui-inspection/audit-accessibility-task_MU60h-mvxMdKlIa0-20260731/`
