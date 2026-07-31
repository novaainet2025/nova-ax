# Nova-AX 정기 감사 보고 — `org_research` / `team_research-verification`

- **감사 대상 원본 작업**: `task_7p8j1K56qFPsjc4I`
- **감사 실행 작업**: `task_9pPvN5bzAnh2qX9E`
- **감사자 actorId**: `cursor-agent`
- **증거 경로**: `/Users/nova-ai/project/nova-ax/evidence/org_research/team_research-verification/2026-07-31/task_7p8j1K56qFPsjc4I/`
- **검증 runId**: `vrun_f7887055-4a08-4f91-acd7-392cb9e63eb9` — **approved 6/6**
- **receiptId**: `vrcpt_d3315499-c3f3-49c2-9ca4-91c2c9a71a82` — 소비 `vuse_fcd55384-6b62-4ca6-b4ea-59d1765fa311`
- **evidenceDigest**: `d9fe7f5a40fbf54c8c9054ffc38dd540453934aa96c2fafb07ffdc3bf3fa614b`

## 1. 기관별 판정

| 기관 | 판정 | 실패 |
|---|---|---|
| 검사기관 (inspection) | approved | 없음 |
| 검증기관 (validation) | approved | 없음 |
| 실측기관 (measurement) | approved | 없음 |
| 성능테스트기관 (performance) | approved | 없음 |
| 최적화기관 (optimization) | approved | 없음 |
| 목표달성 체크기관 (goal) | approved | 없음 |

원본: `verification-decision.json`, `run-after.json`, Nova-AX SQLite `verification_runs`.

## 2. 감사 소견

원본 작업 보고문은 DXRPT 대상 run/receipt/결박 식별자를 인용했고, 그 식별자들은 기계적으로 성립한다.

| 주장 | 내용 | 판정 | 기계 확인 |
|---|---|---|---|
| C-run-1 | `vrun_5f59ab0c-…` 존재 | 성립 | `verification_runs` PK |
| C-receipt-1 | `vrcpt_18aab718-…` 존재 | 성립 | `verification_receipts` PK |
| C-bind-1 | `task_DXRPT_EtE8KpHmsK` 결박 | 성립 | approved+receipt+consumption |
| C-status-no-open-loop | 열린 루프 없음 | 성립 | subject open loops = 0 |
| C-run-not-subject-1 | 인용 run이 원본 task 소유 | **불성립** | owner=`task_DXRPT_EtE8KpHmsK` |
| C-self-nco-status-completed | 원본 task `completed` | **불성립** | 감사 직전 status=`reviewing` |
| C-self-approved-run | 원본 자체 approved run | **불성립** | 0건 |
| C-self-receipt-consumed | 원본 자체 receipt 소비 | **불성립** | 0건 |

즉 DXRPT 하위 감사 결과는 실재했으나, **원본 감사 task 자체는 결박되지 않은 채 `reviewing`으로 남아 있었다.** 이번 실행이 그 공백을 6/6 영수증으로 닫았다.

## 3. KPI (실측)

| KPI | baseline | current | target | 방향 |
|---|---|---|---|---|
| `audited_report_claims_machine_adjudicated_pct` | 0 | 100 | 100 | higher |
| `evidence_bundle_binding_defect_classes` | 20 | 0 | 0 | lower |
| `open_remediation_loops_in_scope` | 5 | 0 | 0 | lower |

음성 대조: requirement boolean을 전부 true로 강제해도 binding defect current=1이면 measurement가 거부(5/6) — `dry-run-result.json`.

## 4. 실행된 테스트

| 테스트 | exit | 소요 |
|---|---|---|
| `independent-claim-reverification-harness` | 0 | 1720ms |
| `typescript-noemit-regression-guard` | 0 | 12547ms |

## 5. 결박

`POST http://127.0.0.1:6200/api/tasks/task_7p8j1K56qFPsjc4I/verification`
body `{ receiptId: vrcpt_d3315499-…, actorId: cursor-agent }` → **HTTP 200**

```json
{"ok":true,"taskId":"task_7p8j1K56qFPsjc4I","status":"completed","verificationStatus":"approved","receiptId":"vrcpt_d3315499-c3f3-49c2-9ca4-91c2c9a71a82"}
```

## 6. 남은 실패 / 미해결

- 이번 run 기관 실패: **없음** (6/6)
- 스코프 열린 반시드 루프: **0건**
- 원본 task NCO status: **completed** / progress 100 / verificationStatus approved
