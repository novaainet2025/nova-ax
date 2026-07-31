# Nova-AX gov-assurance-redteam 최종 감사 보고

- taskId: `task_uLZLiAP35WU0oQeI`
- companyId: `org_nco-assurance`
- teamId: `team_gov-assurance-redteam`
- evidence tier: `[Evidence Tier 1] Nova-AX SQLite rows, Fastify HTTP-injection bodies, and file bytes/hashes`

## 최종 판정

- 최신 검증 runId: `vrun_ef087680-1e49-4cb7-8aa4-bbf93150995e`
- 판정: `approved`
- 기관 통과: `6/6`
- receiptId: `vrcpt_078662d7-7394-4b35-896e-9beb46149532`
- evidenceDigest: `cbfb2f79e0e16f3b8ca558db65196aefde2e9be4cc4f70a5896ccf38031a192a`
- 같은 task의 열린 반시드 loop: `0`

| 기관 | 판정 | evidenceRefs |
|---|---|---|
| inspection | passed | `b43f7a746adf1cd16036d3a566034c0a668ddf66b2ad7306ae7011ba8734502e` |
| validation | passed | `b43f7a746adf1cd16036d3a566034c0a668ddf66b2ad7306ae7011ba8734502e` |
| measurement | passed | `a472fb2b7e91dfa56815aa7157f18ab523be1b3194fe25c938f1707489f8ce3b` |
| performance | passed | `ea38a404bc9df730f0d0c08f9cf5ceb577cd9159b7dc1b6115ff7d92b5da131c` |
| optimization | passed | `5755e5bd659e50facf632d2b84d3e2d18d134e5ada7601f3e5c933d52fd32eda` |
| goal | passed | `b43f7a...4502e`, `a472fb...ce3b`, `ea38a4...131c` |

## 반시드 loop

- 요청된 loop `vloop_b5568688-772a-4206-8078-2e0b5bea8693`
  - status: `completed`
  - iteration: `1`
  - approved attempt run: `vrun_d5eb0052-e3c2-4d26-a977-7da8721b8700`
  - receiptId: `vrcpt_b2dfe69b-8121-4c0d-b97f-f33690a8eeaf`
- 요청된 loop 완료 뒤 생성됐던 후속 loop `vloop_f48e128b-7b58-411a-9dc4-2371b8e4dd63`
  - status: `completed`
  - iteration: `1`
  - approved attempt run: `vrun_ef087680-1e49-4cb7-8aa4-bbf93150995e`
  - attemptId: `vattempt_231e4435-9fce-4cdb-8b67-15f327ee9f92`

## 완료 이벤트 결박

- accepted activityId/eventId: `617a105b-1352-4d3f-8648-0155fa646718`
- action: `task_complete`
- consumed receiptId: `vrcpt_b2dfe69b-8121-4c0d-b97f-f33690a8eeaf`
- receipt consumptionId: `vuse_616d318f-8706-4fe8-aa07-92794ecaebd4`
- consumedAt: `2026-07-30T04:21:32.333Z`

최신 재검증 receipt는 후속 loop 판정에 사용됐고, 같은 task를 두 번 완료 계상하지 않기 위해 두 번째 `task_complete` 이벤트를 만들지 않았다.

## 기계 증거

- 직접 관찰 아티팩트: `audit-artifact.json`
  - SHA-256: `b43f7a746adf1cd16036d3a566034c0a668ddf66b2ad7306ae7011ba8734502e`
  - Node, `shasum`, OpenSSL 세 구현의 결과가 일치했다.
- 새 측정: `fresh-measurement.json`
  - SHA-256: `a472fb2b7e91dfa56815aa7157f18ab523be1b3194fe25c938f1707489f8ce3b`
  - `deliverables-cataloged`: baseline `0`, current `3`, target `3`, sampleSize `3`
- 테스트 출력: `verification-suite-remediation.log`
  - SHA-256: `ea38a404bc9df730f0d0c08f9cf5ceb577cd9159b7dc1b6115ff7d92b5da131c`
  - command: `npm run test:verification`
  - exitCode: `0`
  - durationMs: `18179`
- 최적화/회귀 가드 SHA-256: `5755e5bd659e50facf632d2b84d3e2d18d134e5ada7601f3e5c933d52fd32eda`
- 제출 번들: `submission-remediation.json`
  - 파일 SHA-256: `456aa9b86d660f811696e756a43feba2f884e24e0fd9b3027be0b7949b54bc88`
- 기관 응답/loop 결과: `remediation-result.json`
  - 파일 SHA-256: `fec9cdd4921d52a3440a4d65cb19e873a55cccb345ad6463b7e058584ddb6f3d`

## 남은 실패

- 기관 실패: 없음
- 열린 반시드 loop: 없음
- 라이브 TCP `127.0.0.1:6300` 확인: 샌드박스가 `listen EPERM`으로 차단하여 미검증. 동일 Nova-AX Fastify 라우트는 `app.inject()`로 실행했고, 기관 결정과 loop 전이는 운영 SQLite에 기록됐다.
