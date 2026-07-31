# Nova-AX 정기 감사 보고 — `org_nco-government` / `team_gov-government-treasury`

- 원본 작업: `task_-bi52CeNx8JXBqox`
- 감사 지시: `task_551jWPpiaIk-ibmA` / `vdir_bfba73ba-4ec5-4661-89c9-d633bdd842c7`
- 업무보고: `wr_ZmRDfcDK80SqV25Y` (missed→submitted, lateness_minutes=119, was_missed=1)
- actorId: `cursor-agent`
- 결과: **새 실행 6/6 approved + NCO completed 결박 + 지시 completed + open loop 0**
- 증거 경로: `evidence/org_nco-government/team_gov-government-treasury/2026-07-31-task_-bi52CeNx8JXBqox/`

## 검증 실행 (원본 결박)

| 항목 | 값 |
|---|---|
| runId | `vrun_8a4b6648-6ed0-4169-a137-1fd7b54ef6f9` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_4516e629-52bc-49b8-ad5a-a7679e50b601` |
| dry-run | honest 6/6 |

## 기관별 판정 (원본 결박 run)

| 기관 | passed | failures |
|---|---|---|
| inspection (검사기관) | true | [] |
| validation (검증기관) | true | [] |
| measurement (실측기관) | true | [] |
| performance (성능테스트기관) | true | [] |
| optimization (최적화기관) | true | [] |
| goal (목표달성 체크기관) | true | [] |

## NCO 결박

```
POST /api/tasks/task_-bi52CeNx8JXBqox/verification
body: { receiptId: "vrcpt_4516e629-52bc-49b8-ad5a-a7679e50b601", actorId: "cursor-agent" }
→ HTTP 200 { ok: true, status: "completed", verificationStatus: "approved" }
```

T1 원장 (`nco.db` tasks):

- status = `completed`
- completed_at = `2026-07-31 04:30:04`
- verificationStatus = `approved`
- verificationReceiptId = `vrcpt_4516e629-52bc-49b8-ad5a-a7679e50b601`

## 지시 closeout (재오픈 해소)

원본 결박 직후 completion 경로에서 `verification receipt subject mismatch`로 지시가 queued 재오픈됨.
완료 상태 기준 독립 증거로 신규 6/6를 제출하고 AX activity로 새 영수증을 소비해 지시를 닫았다.

| 항목 | 값 |
|---|---|
| closeout runId | `vrun_66588353-5ba1-48f9-bc08-1bdc7109db4e` |
| closeout receiptId | `vrcpt_96b9e029-9402-4e45-b3c0-c4caad0044bf` |
| activity eventId | `nco-audit-closeout-approved:task_-bi52CeNx8JXBqox:1785472369218` |
| activity | HTTP 200 · `ok=true` · `status=task_complete` |
| directive | `vdir_bfba73ba-4ec5-4661-89c9-d633bdd842c7` → **completed** |

## 지시·루프·스코프 (oversight T1)

- activeRemediationLoops = `0`
- failureQueue = `[]`

## 수행 조치 (T1)

1. `POST /api/work-reports/wr_ZmRDfcDK80SqV25Y/submit` — tasks.response를 bodyMd로 원장 반영 (status=submitted, lateness=119)
2. dry-run 6/6 → `POST /api/verification/runs` → 6/6 approved + receipt
3. `POST /api/tasks/task_-bi52CeNx8JXBqox/verification` → receipt 결박 → NCO completed
4. closeout 6/6 + `POST /api/activity` task_complete → directive completed

## unverified/remaining

없음 (원본 작업 completed/approved + 지시 completed + open loop 0)
