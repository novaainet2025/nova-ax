# Nova-AX 정기 감사 보고 — org_nco-command / team_gov-command-routing

- 감사 대상 원본 작업: `task_UcTeoNlvuMZLj8DH`
- 증거 등급: `[Evidence Tier 1]` 파일 내용, SQLite 원본 행, Fastify HTTP 응답 본문
- 최종 상태: **엄격 기준 미완료 — 새 6/6 run과 원본 작업 완료는 확인됐으나 새 receipt가 완료 이벤트에 결박되지 않았고 감사 directive가 다시 열림**
- 최소 수용 기준: `true`
- 요청된 새 receipt 결박 기준: `false`
- 깨끗한 최종 상태: `false`

## 새 Nova-AX 검증 실행

- runId: `vrun_d2a4f2b0-1e27-42e2-a849-477382f2e870`
- 판정: `approved`
- 통과: `6/6`
- evidenceDigest: `74c15ac04cdfd630eb17fc2016f5a98ea8d7c6a1d05508627841e1cc1f8b9a9a`
- receiptId: `vrcpt_206ec69d-a0c9-4d8c-a507-52c85646bbd4`
- receipt 서명 검증: `true`

| 기관 | 판정 | 실패 | 증거 SHA-256 |
|---|---|---|---|
| 검사기관 (`inspection`) | approved | 없음 | `e82a340df0db3edbbbbf8e58904faba73e7752b1701f7dfef204a827e29e9805` |
| 검증기관 (`validation`) | approved | 없음 | `e82a340df0db3edbbbbf8e58904faba73e7752b1701f7dfef204a827e29e9805` |
| 실측기관 (`measurement`) | approved | 없음 | `e17dfb91eb9b93ff0526f619e051d64076a338b6fd67f65f75e9c9b9fda12936` |
| 성능테스트기관 (`performance`) | approved | 없음 | `7fe49236810e29f060d7e51f494134a128483352bd204e835615e3ce845dfa68`, `8a75d0dd0cb388e3b96a9f2cf4423f3953886444d68dbc2d9527e7d498862da3` |
| 최적화기관 (`optimization`) | approved | 없음 | `8a75d0dd0cb388e3b96a9f2cf4423f3953886444d68dbc2d9527e7d498862da3` |
| 목표달성 체크기관 (`goal`) | approved | 없음 | `e17dfb91eb9b93ff0526f619e051d64076a338b6fd67f65f75e9c9b9fda12936`, `8a75d0dd0cb388e3b96a9f2cf4423f3953886444d68dbc2d9527e7d498862da3`, `7fe49236810e29f060d7e51f494134a128483352bd204e835615e3ce845dfa68`, `e4927d8231a53a8b482c6a85ae73e92275bdcbc50d991657f92568c8db1f9cb0` |

## 작업 보고 및 반시드 루프

- 2026-07-30 전사 의무: `184`
- 수신/면제: submitted `182`, late `0`, waived `2`
- 미수신: pending/missed `0`
- 대상 팀 AM/PM 보고: `2/2 submitted`
- 열린 루프: `0`
- 기존 loop: `vloop_609edb32-eec5-4e5e-86ba-e9ece1d5b7ad`
- loop 상태: `completed`
- terminal attempt: `vattempt_52066c67-0d12-4e3f-9237-f447d07d31d4`, `decision=approved`

## NCO 완료 이벤트

샌드박스에서 새 receipt를 제출한 직접 호출은 다음 오류로 실패했다.

요청한 NCO 호출:

`POST /api/tasks/task_UcTeoNlvuMZLj8DH/verification`

요청 본문:

```json
{
  "receiptId": "vrcpt_206ec69d-a0c9-4d8c-a507-52c85646bbd4",
  "actorId": "codex"
}
```

실패:

```text
TypeError: fetch failed
connect EPERM 127.0.0.1:6200 - Local (0.0.0.0:0)
```

그 뒤 외부 동시 실행이 이전 승인 receipt를 사용해 원본 작업을 완료했다.

- NCO 원본 작업 상태: `completed`
- completedAt: `2026-07-30 15:42:38`
- NCO verificationStatus: `approved`
- 실제 결박 receiptId: `vrcpt_6f04e0f2-f226-4214-94ed-a8acd4722e51`
- 실제 결박 runId: `vrun_255516c1-070a-47ff-b03b-13ee231830c0`
- 실제 결박 run 판정: `approved`, `6/6`
- receipt 소비 행: `vuse_b7dd72fe-881b-4e6d-a6e2-6290d4b17bf5`
- completion accepted 시각: `2026-07-30T15:42:38.481Z`

## 남은 실패

1. 새 run의 receipt `vrcpt_206ec69d-a0c9-4d8c-a507-52c85646bbd4`는 소비되지 않았다. 완료 이벤트는 이전 승인 receipt에 결박됐다.
2. 승인 직후 `agy` actor의 별도 완료 이벤트가 `verification receipt subject mismatch`로 반려됐다.
3. 그 반려로 directive `vdir_0e94f6bf-2a28-4342-8517-6ccf39e0b2a1`가 `dispatched` 상태로 다시 열렸다. 현재 directive 작업은 `task_Oa-I7Mw306242UQa`다.

## 증거 경로

- `audit-artifact.md` — 직접 검사한 최종 감사 산출물
- `measurement.json` — NCO/Nova-AX SQLite 실측 행
- `regression-guard.json` — 보고 의무·범위·루프 회귀 게이트
- `verification-suite.output.txt` — 새 `npm run test:verification` 실행 출력
- `integrity-manifest.json` — 증거 파일 SHA-256 매니페스트
- `submission.json` — 6개 기관 제출 본문
- `nova-submit-result.json` — POST/GET 응답 본문 및 DB 영수증 검증
- `nco-bind-result.json` — 샌드박스 NCO POST 실패 당시 상태
- `final-state.json` — 동시 완료 이후 새/결박 receipt, audit event, directive의 기계 판정

## unverified/remaining

- 새 receipt와 완료 이벤트의 동일 receipt 결박
- post-approval `completion_rejected` 원인 해소
- 재개방된 감사 directive의 terminal 상태 확인
