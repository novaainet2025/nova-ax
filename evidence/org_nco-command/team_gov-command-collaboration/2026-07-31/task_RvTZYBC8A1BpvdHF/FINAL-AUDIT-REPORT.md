# Nova-AX 정기 감사 보고 — `org_nco-command` / `team_gov-command-collaboration`

- 원본 작업: `task_RvTZYBC8A1BpvdHF`
- 감사 지시: `task_tSTzSl5zvEyT6nIg` / `vdir_d3c2084a-1761-4898-8abe-749b11671a6b`
- 업무보고: `wr_DsXYzTbYKQ7xLS9z` (status=`missed`, body_md=0; 본문 증거는 subject `task.response` 290B)
- actorId: `cursor-agent`
- 결과: **새 실행 6/6 approved + NCO completed 결박 + 지시 completed + open loop 0**
- 증거 경로: `evidence/org_nco-command/team_gov-command-collaboration/2026-07-31/task_RvTZYBC8A1BpvdHF/`

## 검증 실행 (primary)

| 항목 | 값 |
|---|---|
| runId | `vrun_b16a5467-218f-422e-8312-29c4ec7393b0` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_072bdba3-4217-4c90-9fe7-b3bf520c337d` |
| createdAt | `2026-07-31T04:37:09.836Z` |
| dry-run | honest 6/6 |

## 기관별 판정 (primary)

| 기관 | 판정 |
|---|---|
| inspection (검사기관) | passed |
| validation (검증기관) | passed |
| measurement (실측기관) | passed |
| performance (성능테스트기관) | passed |
| optimization (최적화기관) | passed |
| goal (목표달성 체크기관) | passed |

## NCO 결박

```
POST /api/tasks/task_RvTZYBC8A1BpvdHF/verification
body: { receiptId: "vrcpt_072bdba3-4217-4c90-9fe7-b3bf520c337d", actorId: "cursor-agent" }
→ HTTP 200 { ok:true, status:"completed", verificationStatus:"approved", receiptId:"vrcpt_072bdba3-4217-4c90-9fe7-b3bf520c337d" }
```

- completed_at = `2026-07-31 04:37:09`
- verificationStatus = `approved`
- verificationReceiptId = `vrcpt_072bdba3-4217-4c90-9fe7-b3bf520c337d`

## Closeout (지시 종료)

primary receipt는 NCO 결박으로 이미 소비되어 `POST /api/activity`가 `verification receipt has already been consumed`로 거부됨.
fresh closeout 6/6 후 activity로 지시 종료:

| 항목 | 값 |
|---|---|
| closeout runId | `vrun_667d292d-0a9a-47d8-a4a5-f1ce3f8dfa77` |
| closeout status | `approved` 6/6 |
| closeout receiptId | `vrcpt_4caae0e6-f48c-481b-a82b-00b5c023e4df` |
| activity | HTTP 200 · `ok=true` · `status=task_complete` |
| directive | `vdir_d3c2084a-1761-4898-8abe-749b11671a6b` → **completed** |

## 지시·루프·스코프 (최종 oversight T1)

- activeRemediationLoops = `0`
- open loops = `[]`
- queuedDirectives = `0`, dispatchedDirectives = `0`, completedDirectives = `2`
- compliantScopes = `1`, unverifiedScopes = `0`, failedScopes = `0`
- consumedReceipts = `2`

## 관찰된 사실 (정직 기록)

- `work_reports` 행 `wr_DsXYzTbYKQ7xLS9z`는 scheduler `missed` + `body_md` 0바이트.
- 원본 작업 `response`에 한국어 AM 업무보고 본문(290B)이 존재하며 이를 1차 내용 증거로 사용.
- 7일 내 failed 작업 1건(`task_dMSuEP_C3fEsa8Ic`, orphaned poison) — oversight 열린 반시드 루프 없음.

## 증거 파일

- `audit-report.md` / `machine-snapshot.json` / `probes.json`
- `dry-run-decision.json` / `submission-payload.json` / `verification-decision.json`
- `nco-binding-response.json` / `submit-log.json`
- `closeout-audit-report.md` / `closeout-verification-decision.json` / `activity-closeout.json`
- `closeout-log.json` / `final-audit-report-closeout.json`

## 남은 실패

- 없음 (primary 6/6 + NCO completed 결박 + closeout 6/6 + directive completed + open loop 0)

## 검증 영수증

- [변경] `vrun_b16a5467-…` 6/6 approved; NCO bind 200 completed; `vrun_667d292d-…` closeout 6/6; `vdir_d3c2084a-…` completed
- [검증방법] `GET /api/verification/runs/:id` ×2 + `GET /api/verification/oversight` + `GET /api/tasks/task_RvTZYBC8A1BpvdHF` + closeout-log/activity JSON ASSERT_OK
- [등급] T1
- [Gap] 0%
- [미검증항목] 없음 (`verify.sh` PATH 미존재 — 동일 검사를 직접 HTTP/파일로 수행)
