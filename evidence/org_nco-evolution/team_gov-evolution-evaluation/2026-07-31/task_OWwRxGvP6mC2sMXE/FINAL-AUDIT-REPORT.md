# Nova-AX 정기 감사 보고 — `org_nco-evolution` / `team_gov-evolution-evaluation`

- 원본 작업: `task_OWwRxGvP6mC2sMXE`
- 감사 지시: `task_-JPspcDItng9OpUV` / `vdir_386c0aa0-43e0-4956-bd29-53c008459f1b`
- 업무보고: `wr_p9A55R08YBfuo70c` (submitted, lateness_minutes=72)
- actorId: `cursor-agent`
- 결과: **새 실행 6/6 approved + 지시 completed + open loop 0**
- 증거 경로: `evidence/org_nco-evolution/team_gov-evolution-evaluation/2026-07-31/task_OWwRxGvP6mC2sMXE/`

## 검증 실행 (이번 재감사)

| 항목 | 값 |
|---|---|
| runId | `vrun_097b6001-4360-4116-8c58-a72531f2b0fa` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_f111a95a-17d3-4e9d-a757-d0ee45eebe8b` |
| dry-run | honest 6/6 · counterfactualForcedSatisfied rejected · counterfactualCorruptedArtifact rejected · `safeToSubmit=true` |

## 기관별 판정

| 기관 | 판정 |
|---|---|
| inspection (검사기관) | passed |
| validation (검증기관) | passed |
| measurement (실측기관) | passed |
| performance (성능테스트기관) | passed |
| optimization (최적화기관) | passed |
| goal (목표달성 체크기관) | passed |

## NCO 결박

원본은 이전 승인으로 이미 `completed`였다.

```
POST /api/tasks/task_OWwRxGvP6mC2sMXE/verification
body: { receiptId: "vrcpt_f111a95a-17d3-4e9d-a757-d0ee45eebe8b", actorId: "cursor-agent" }
→ HTTP 409 { error: "task_not_waiting_for_verification", status: "completed" }
```

기존 결박(T1 SQLite `nco.db` tasks.metadata_json):

- verificationStatus = `approved`
- verificationReceiptId = `vrcpt_aac75995-79af-4400-9880-6f3a6f990225` (prior run `vrun_95f8c7d5-2595-4523-856e-bb2f34bc9f0b`)
- completed_at = `2026-07-31 03:44:46`
- consumption: `vuse_d668a3ec-e416-4681-a999-4dea1e570f84`

## 지시·루프·스코프

- `vdir_386c0aa0-43e0-4956-bd29-53c008459f1b` status = `completed` (updated_at=`2026-07-31T04:11:53.581Z`)
- activeRemediationLoops = `0`
- dispatchedDirectives = `0`
- compliantScopes = `1`, unverifiedScopes = `0`
- team loop `vloop_047582eb-7a6b-4d47-a661-499eee16fb6f` status = `completed` (attempt decision=approved)

## 독립 판정 요약

- upheld=8, contradicted=2, unadjudicated=0
- C01/C05 contradicted = 사전 감사 주장(status=reviewing, runs=0)이 현재 원장(completed + approved run 존재)과 불일치 — 올바른 독립 판정

## 증거 파일

- `audit-report.md` / `adjudication.json` / `probes.json` / `measurements.json`
- `dry-run-result.json` / `submission-payload.json`
- `verification-response.json` / `submit-log.json`

## 남은 실패

- 없음 (새 6/6 approved + 지시 completed + open loop 0 + 원본 NCO completed)
- 참고: 신규 receipt는 NCO 409로 미소비(원본이 이미 대기 상태가 아님). 원본 결박은 기존 consumed receipt로 유지.
