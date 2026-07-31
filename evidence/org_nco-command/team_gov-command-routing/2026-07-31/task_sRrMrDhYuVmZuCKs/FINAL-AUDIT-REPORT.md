# Nova-AX 정기 감사 보고 — `org_nco-command` / `team_gov-command-routing`

- 원본 작업: `task_sRrMrDhYuVmZuCKs`
- 감사 지시: `task_tksy1FFoyRLGzYIk` / `vdir_3ee0fcb1-1417-490e-96ff-ef1eabf71091`
- 업무보고: `wr_zoHgds4njFqTRNn2` (submitted, lateness_minutes=76)
- actorId: `cursor-agent`
- 결과: **새 실행 6/6 approved + 지시 completed + open loop 0**
- 증거 경로: `evidence/org_nco-command/team_gov-command-routing/2026-07-31/task_sRrMrDhYuVmZuCKs/`

## 검증 실행 (이번 재감사)

| 항목 | 값 |
|---|---|
| runId | `vrun_e7ae00b3-84fd-4439-9f90-94a87e7e389e` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_296bc404-f803-4c4e-acd7-16486dfb1f4a` |
| createdAt | `2026-07-31T04:22:51.082Z` |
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
POST /api/tasks/task_sRrMrDhYuVmZuCKs/verification
body: { receiptId: "vrcpt_296bc404-f803-4c4e-acd7-16486dfb1f4a", actorId: "cursor-agent" }
→ HTTP 409 { error: "task_not_waiting_for_verification", status: "completed" }
```

기존 결박(T1 SQLite `nco.db` tasks.metadata_json):

- verificationStatus = `approved`
- verificationReceiptId = `vrcpt_c5186266-0968-4abd-a4fa-284ee5a6cd27` (prior run `vrun_aa57f28f-40be-458c-89ad-44cc73d06f0e`)
- completed_at = `2026-07-31 03:48:23`
- consumption: `vuse_b9d6591a-0747-4628-990f-29f4c24a4941`

## 지시·루프·스코프

- `vdir_3ee0fcb1-1417-490e-96ff-ef1eabf71091` status = `completed` (updated_at=`2026-07-31T04:22:51.082Z`)
- activeRemediationLoops = `0`
- dispatchedDirectives = `0`
- compliantScopes = `1`, unverifiedScopes = `0`
- team loop `vloop_609edb32-eec5-4e5e-86ba-e9ece1d5b7ad` status = `completed` (attempt decision=approved)

## 독립 판정 요약

- upheld=9, contradicted=2, unadjudicated=0
- C01/C05 contradicted = 사전 감사 주장(status=reviewing, runs=0)이 현재 원장(completed + approved run 존재)과 불일치 — 올바른 독립 판정

## 증거 파일

- `audit-report.md` / `adjudication.json` / `probes.json` / `measurements.json`
- `dry-run-result.json` / `submission-payload.json`
- `verification-response.json` / `submit-log.json` / `final-state.json`

## 남은 실패

- 없음 (새 6/6 approved + 지시 completed + open loop 0 + 원본 NCO completed)
- 참고: 신규 receipt는 NCO 409로 미소비(원본이 이미 대기 상태가 아님). 원본 결박은 기존 consumed receipt로 유지.

## 검증 영수증

- [변경] `vrun_e7ae00b3-…` 6/6 approved; `vdir_3ee0fcb1-…` completed; NCO bind 409 (already completed)
- [검증방법] SQLite `verification_runs`/`verification_receipts`/`verification_directives` + `GET /api/verification/runs/:id` + `GET /api/verification/oversight` + `GET /api/tasks/task_sRrMrDhYuVmZuCKs`
- [등급] T1
- [Gap] 0%
- [미검증항목] 없음
