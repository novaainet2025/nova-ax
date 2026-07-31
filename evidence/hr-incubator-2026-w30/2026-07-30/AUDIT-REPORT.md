# Nova-AX 정기 감사 보고 — `org_knowledge-diet` / `team_hr-incubator-2026-w30`

- **지시:** directive `vdir_7eefa7f0-1867-41ec-8db4-2b98548dccae` / NCO task `task_eB0SWZEFEh51C6pp`
- **감사 taskId:** `task_2SB46aWf3hqPfl01`
- **최종 runId:** `vrun_f908ad53-f00b-4e63-b91e-8645abd2d969` — **approved 6/6**
- **receiptId:** `vrcpt_df6e3306-998d-4058-b814-215ab41e1cc3` — **소비 완료** (activity `a206a56b-13a4-4395-a301-43e2ddb36155`)
- **actorId:** `cursor-agent`

## 기관별 판정 (최종 실행)

| 기관 | 판정 | evidenceRefs (sha256 prefix) | 실패 |
|---|---|---|---|
| 검사기관 (inspection) | PASS | `581adbce…` | 없음 |
| 검증기관 (validation) | PASS | `581adbce…` | 없음 |
| 실측기관 (measurement) | PASS | `38b0c30f…` | 없음 |
| 성능테스트기관 (performance) | PASS | `cd3dc4d8…` | 없음 |
| 최적화기관 (optimization) | PASS | `f3c3522e…` | 없음 |
| 목표달성 체크기관 (goal) | PASS | 3 hashes | 없음 |

## 반시드(remediation) 루프

- **loopId:** `vloop_bb73bdd9-f6e4-4c8c-8eab-8e59dabb62ea`
- **원인 run:** `vrun_0dd69f48-07bc-4cf7-8f5c-46c7ec1313fd` (5/6 — validation: `mandatory UI inspection classification is missing`)
- **attempt:** `vattempt_6cb0ca33-8b77-4c73-b4c0-1708eba5e584` — **completed** (iteration 1, run `vrun_f908ad53-f00b-4e63-b91e-8645abd2d969`)

## 제출된 기계 증거

- **artifact:** `audit-artifact.json` — sha256 `581adbce41dd2bb334423922c97782c7a392e2716657f2fffefbba67626abb7d`
- **uiInspection:** `required: false` (JSON/마크다운 산출물, HTML UI 없음)
- **performance:** `npm run test:verification` — exit 0
- **NCO 산출물 (artifact 내 catalog):** cycle2 evidence, dup-error audit JSON, improvement note, live scores capture (T1 재관찰 경로 명시)

## 남은 실패 / 미검증

- **없음** — oversight `unverifiedScopeQueue` 비움, `consumedReceipts` 1, remediation loop `completed`.

## 증거 경로

`/Users/nova-ai/project/nova-ax/evidence/hr-incubator-2026-w30/2026-07-30/`
