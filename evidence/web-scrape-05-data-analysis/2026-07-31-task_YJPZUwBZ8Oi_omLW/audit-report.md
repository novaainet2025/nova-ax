# Nova-AX 정기 감사 보고 — `org_web-scraping` / `team_web-scrape-05-data-analysis`

- 원본 작업: `task_YJPZUwBZ8Oi_omLW`
- 감사 작업: `task_Lrit3YDkHfjaBS-I`
- 감사 actor: `cursor-agent`
- 관측 시각: `2026-07-31T03:36:54.943Z`
- 증거 경로: `/Users/nova-ai/project/nova-ax/evidence/web-scrape-05-data-analysis/2026-07-31-task_YJPZUwBZ8Oi_omLW`

## 검증 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_0ed5778d-b907-48cf-b854-19d468e09c93` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_a072e089-88a3-42f9-bad5-8dde9c50291c` |
| evidenceDigest | `fbf3e7bfc24b8ecd510ba055110d343ea611648b29c411ceb4c85cf9fd952bc0` |
| NCO 결박 | completed |
| receipt 소비 | vuse_4c1bf5c2-c996-490f-8000-2f71d2c3ed4b |
| 열린 반시드 루프 | 0 |

## 기관별 판정

| 기관 | 판정 | 실패 | receipt/evidence |
|---|---|---|---|
| 검사기관 (`inspection`) | approved/passed | 없음 | 7b872d932edab2a4355ec17852c930d09b40c711a30698d729350f04c4d628ba |
| 검증기관 (`validation`) | approved/passed | 없음 | 7b872d932edab2a4355ec17852c930d09b40c711a30698d729350f04c4d628ba |
| 실측기관 (`measurement`) | approved/passed | 없음 | 1b68531617ca97486330dddd2062805244c738b4c303d663e26cf4ee9d4cd440 |
| 성능테스트기관 (`performance`) | approved/passed | 없음 | ef7b71f000dcd4f4a52d0033f0f7e4e86794dd75640cb16441d1bd687ee9682c |
| 최적화기관 (`optimization`) | approved/passed | 없음 | e8b60ffeb9b865613ee1f24344999f0fe4a6f5720d5f1ab9054b726ed30a8ecd |
| 목표달성 체크기관 (`goal`) | approved/passed | 없음 | 7b872d932edab2a4355ec17852c930d09b40c711a30698d729350f04c4d628ba, 1b68531617ca97486330dddd2062805244c738b4c303d663e26cf4ee9d4cd440 |

## 기계 증거 요약

- NCO tasks 7d: total=25, completed=20, failed=2, inProgress=2, rate=80%
- NCO work_reports 7d: submitted=11, late=0, missed=4, pending=0, total=15
- Vitest: exit=0, durationMs=5443, files=2/2, tests=7/7, outputHash=ef7b71f000dcd4f4a52d0033f0f7e4e86794dd75640cb16441d1bd687ee9682c
- Artifact SHA-256: `7b872d932edab2a4355ec17852c930d09b40c711a30698d729350f04c4d628ba`
- Artifact path: `/Users/nova-ai/project/nova-ax/team_web-scrape-05-data-analysis-2026-07-31-am.md`

## 제출/결박 HTTP

- Nova-AX health: 200
- POST /api/verification/runs: 200
- POST /api/tasks/task_YJPZUwBZ8Oi_omLW/verification: 200
- binding body: `{"ok":true,"taskId":"task_YJPZUwBZ8Oi_omLW","status":"completed","verificationStatus":"approved","receiptId":"vrcpt_a072e089-88a3-42f9-bad5-8dde9c50291c"}`

## 남은 실패 / unverified

- 없음 (6/6 approved + receipt 소비 + NCO completed + open loop 0)

## 증거 파일

- `artifact-observation.json`
- `machine-snapshot.json`
- `vitest-output.txt`
- `submission-payload.json`
- `submission-attempt.json`
- `evidence-manifest.json`
