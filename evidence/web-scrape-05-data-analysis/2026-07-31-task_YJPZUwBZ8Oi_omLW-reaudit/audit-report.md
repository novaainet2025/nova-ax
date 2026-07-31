# Nova-AX 정기 감사 보고 — `org_web-scraping` / `team_web-scrape-05-data-analysis`

- 원본 작업: `task_YJPZUwBZ8Oi_omLW`
- 감사 작업: `task_Lrit3YDkHfjaBS-I`
- 감사 actor: `cursor-agent`
- 관측 시각: `2026-07-31T04:15:12.095Z`
- 증거 경로: `/Users/nova-ai/project/nova-ax/evidence/web-scrape-05-data-analysis/2026-07-31-task_YJPZUwBZ8Oi_omLW-reaudit`

## 검증 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_211e2712-a3a8-4aee-820c-1478aaf9a633` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_d4d52448-a622-4cdd-8792-a09cffd6823f` |
| evidenceDigest | `3b1ba722712c8565c83632deaa3ad3c982a79ac216480fac1e38ce16f73e5b5e` |
| NCO 결박 HTTP | 409 |
| NCO 결박 body | `{"error":"task_not_waiting_for_verification","status":"completed"}` |
| AX activity HTTP | 200 |
| receipt 소비 | vuse_d30cebd9-add1-4c67-9fd9-4dd16774d51a |
| 지시 상태 | `completed` |
| 열린 반시드 루프 | 0 |

## 기관별 판정

| 기관 | 판정 | 실패 | receipt/evidence |
|---|---|---|---|
| 검사기관 (`inspection`) | approved/passed | 없음 | 49165c827352068782f6c6a7add605202d60f8c1027221439f0f688027ff386e |
| 검증기관 (`validation`) | approved/passed | 없음 | 49165c827352068782f6c6a7add605202d60f8c1027221439f0f688027ff386e |
| 실측기관 (`measurement`) | approved/passed | 없음 | 7c01c52adc0c313dad174a3c853f755f38f70feb98dca9c1d44e6b73c101cd41 |
| 성능테스트기관 (`performance`) | approved/passed | 없음 | 622acdd30bd9dcebc34652e87f140250627d877fa30b013ade56ff59fd0985c9 |
| 최적화기관 (`optimization`) | approved/passed | 없음 | 6a7d95f0873a378c6363338140ab4509c50eb34af6364d948d8f2ff4d87a2032 |
| 목표달성 체크기관 (`goal`) | approved/passed | 없음 | 49165c827352068782f6c6a7add605202d60f8c1027221439f0f688027ff386e, 7c01c52adc0c313dad174a3c853f755f38f70feb98dca9c1d44e6b73c101cd41 |

## 기계 증거 요약

- NCO tasks 7d: total=25, completed=21, failed=2, inProgress=1, rate=84%
- NCO work_reports 7d: submitted=11, late=1, missed=3, pending=0, total=15
- Vitest: exit=0, durationMs=2236, files=2/2, tests=7/7, outputHash=622acdd30bd9dcebc34652e87f140250627d877fa30b013ade56ff59fd0985c9
- Artifact SHA-256: `49165c827352068782f6c6a7add605202d60f8c1027221439f0f688027ff386e`
- Artifact path: `/Users/nova-ai/project/nova-ax/team_web-scrape-05-data-analysis-2026-07-31-am-reaudit.md`

## 남은 실패 / unverified

- 없음 (6/6 approved + receipt 소비 + open loop 0 + directive closed)

## 증거 파일

- `artifact-observation.json`
- `machine-snapshot.json`
- `vitest-output.txt`
- `submission-payload.json`
- `submission-attempt.json`
- `evidence-manifest.json`
