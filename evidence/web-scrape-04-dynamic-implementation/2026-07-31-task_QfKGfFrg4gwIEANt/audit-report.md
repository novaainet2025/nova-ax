# Nova-AX 정기 감사 보고 — `org_web-scraping` / `team_web-scrape-04-dynamic-implementation`

- 원본 작업: `task_QfKGfFrg4gwIEANt`
- 감사 actor: `cursor-agent`
- 관측 시각: `2026-07-31T03:19:24.948Z`
- 증거 경로: `/Users/nova-ai/project/nova-ax/evidence/web-scrape-04-dynamic-implementation/2026-07-31-task_QfKGfFrg4gwIEANt`

## 검증 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_597920e0-1b44-47bf-9353-56608b83553f` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_5d134ccd-96cf-4250-96f2-e9637b0dc79e` |
| evidenceDigest | `911294cb69cb63309c702ac35ea1c70ea9fed069412d5eb2eaf0f3ac176cbfc4` |
| NCO 결박 | completed |
| receipt 소비 | vuse_d1c0de36-85ff-4b34-ba62-b5cd82bf0c48 |
| 열린 반시드 루프 | 0 |

## 기관별 판정

| 기관 | 판정 | 실패 | receipt/evidence |
|---|---|---|---|
| 검사기관 (`inspection`) | approved/passed | 없음 | e1661fc338a6569717fef4dc6dda56cef9e41e66b7144028989797e1fc806a50 |
| 검증기관 (`validation`) | approved/passed | 없음 | e1661fc338a6569717fef4dc6dda56cef9e41e66b7144028989797e1fc806a50 |
| 실측기관 (`measurement`) | approved/passed | 없음 | f0b313096c790dc564213e35970a765f0c8c954b65f7379a5aa704e584122e31 |
| 성능테스트기관 (`performance`) | approved/passed | 없음 | ad2fcd1cefe6ce957467f00970de9327061c80e13f36f18792a9b1fb586a4e81, d850ff02e270c01dc8e8bce276a158b1a1f6147e7d49230990eed2be51ed86c3 |
| 최적화기관 (`optimization`) | approved/passed | 없음 | 80ea2d73dc42a19c9d04a87f484b4bee9b28cee4309ae82a6dc6a9fc38678d20 |
| 목표달성 체크기관 (`goal`) | approved/passed | 없음 | e1661fc338a6569717fef4dc6dda56cef9e41e66b7144028989797e1fc806a50, f0b313096c790dc564213e35970a765f0c8c954b65f7379a5aa704e584122e31 |

## 기계 증거 요약

- NCO tasks 7d: total=43, completed=19, failed=12, inProgress=5, rate=44.2%
- NCO work_reports 7d: submitted=10, late=1, missed=3, pending=1, total=15
- Vitest: exit=0, durationMs=3868, files=2/2, tests=7/7, outputHash=ad2fcd1cefe6ce957467f00970de9327061c80e13f36f18792a9b1fb586a4e81
- Scrapling: exit=0, durationMs=188, outputHash=d850ff02e270c01dc8e8bce276a158b1a1f6147e7d49230990eed2be51ed86c3
- Artifact SHA-256: `e1661fc338a6569717fef4dc6dda56cef9e41e66b7144028989797e1fc806a50`
- Artifact path: `/Users/nova-ai/project/nova-ax/team_web-scrape-04-dynamic-implementation-2026-07-31-am.md`

## 제출/결박 HTTP

- Nova-AX health: 200
- POST /api/verification/runs: 200
- POST /api/tasks/task_QfKGfFrg4gwIEANt/verification: 200
- binding body: `{"ok":true,"taskId":"task_QfKGfFrg4gwIEANt","status":"completed","verificationStatus":"approved","receiptId":"vrcpt_5d134ccd-96cf-4250-96f2-e9637b0dc79e"}`

## 남은 실패 / unverified

- 검증 기준(6/6 approved · receipt 결박/소비 · NCO completed · open loop 0): 충족
- 부수 잔여: `vdir_4259ed64-7a2a-4e69-a77a-e47cec4e57f0` 가 `queued`로 남아 있음. 원인=동일 시각 `ollama` actor가 이미 `cursor-agent` 앞으로 발급·소비된 receipt를 재사용 시도 → `verification receipt subject mismatch` → directive 재큐. cursor-agent `completion_accepted`/`vuse_d1c0de36-85ff-4b34-ba62-b5cd82bf0c48` 소비는 T1 확인됨.

## 증거 파일

- `artifact-observation.json`
- `machine-snapshot.json`
- `vitest-output.txt`
- `scrapling-policy-output.txt`
- `submission-payload.json`
- `submission-attempt.json`
- `evidence-manifest.json`
