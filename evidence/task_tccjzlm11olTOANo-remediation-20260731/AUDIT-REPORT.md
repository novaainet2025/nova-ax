# Nova-AX 반시드 교정 감사 보고

- 검증 작업: `task_tccjzlm11olTOANo`
- 회사: `org_nco-government`
- 팀: `team_gov-government-rights`
- 반시드 루프: `vloop_db5189af-7c51-464a-8cd7-5ecc122d3352`
- 반복: `1`
- 증거 등급: `[Evidence Tier 1] file/content and SQLite rows verified`

## 최종 판정

- 새 검증 runId: `vrun_5206e0dc-e68f-4d2f-b5b8-61eb31163cda`
- 판정: `approved`
- 통과 기관: `6/6`
- receiptId: `vrcpt_f4f9a0f1-f601-431b-8f52-0f104da09eb9`
- loop 상태: `completed`
- loop attempt: `vattempt_8d07738f-54fd-414e-bbfa-4c5d6525c85c`, iteration `1`, decision `approved`
- 완료 이벤트: `verified-completion-task_tccjzlm11olTOANo-1785435910450`
- 완료 이벤트 판정: `task_complete`, receipt 소비 확인
- SQLite 무결성: `PRAGMA integrity_check` → `ok`

## 기관별 판정

| 기관 | 판정 | 실패 수 | 기관 evidenceRefs |
|---|---:|---:|---|
| 검사기관 (`inspection`) | approved | 0 | `1d4c11a63c151b2cc8dabf6a76b5b31c0b867a5fb16605e6f2eae24ba72150f7` |
| 검증기관 (`validation`) | approved | 0 | `1d4c11a63c151b2cc8dabf6a76b5b31c0b867a5fb16605e6f2eae24ba72150f7` |
| 실측기관 (`measurement`) | approved | 0 | `dedc2ea054516e8b6c56fb53ee2160c6aa597ccc043928017f74f391c801762e` |
| 성능테스트기관 (`performance`) | approved | 0 | `e678a5d203a3ce55b96934ad006c95064bf9dfe18c7b803ce1e0ddc758e6d5e7`, `1b2a139db2fba40448c6d842c965296550093fc3b9a076d6b97e0ef6044c68fb` |
| 최적화기관 (`optimization`) | approved | 0 | `6a4d6c339656c416fa5339d41839c84cf10538372e54af8441325d1dfe9d94c0` |
| 목표달성 체크기관 (`goal`) | approved | 0 | 산출물·무결성·실측·테스트·회귀가드 SHA-256 6종 결박 |

## 독립 기계 증거

| 증거 | SHA-256 또는 출력 SHA-256 |
|---|---|
| 직접 관찰 산출물 `audit-artifact.json` | `1d4c11a63c151b2cc8dabf6a76b5b31c0b867a5fb16605e6f2eae24ba72150f7` |
| 독립 무결성 증명 `integrity-attestation.json` | `88cfaeefb21b3cc214df3f1fa22255129899d5d6729567ac7dc294ffb795f583` |
| 기계 실측 `measurement.json` | `dedc2ea054516e8b6c56fb53ee2160c6aa597ccc043928017f74f391c801762e` |
| 저장소 검증 suite 출력 | `e678a5d203a3ce55b96934ad006c95064bf9dfe18c7b803ce1e0ddc758e6d5e7` |
| 독립 artifact E2E 출력 | `1b2a139db2fba40448c6d842c965296550093fc3b9a076d6b97e0ef6044c68fb` |
| 회귀가드 `regression-guard.json` | `6a4d6c339656c416fa5339d41839c84cf10538372e54af8441325d1dfe9d94c0` |
| 목표 증명 `goal-attestation.json` | `af97a62e29ca27c6a16b5576120458253e8397d2f0f2335f41cf072ce6a5e8b2` |
| UI 분류 `ui-classification.json` | `5ee2c933a52b3a5c30b4cf211fdb862f32dbccca74cb3f92a2bbd68a5e369b2c` |

실측은 원 run의 기관 통과율 `0%`를 baseline으로, fresh evidence readiness `100%`를 current/target으로 측정했으며 표본 수는 6입니다. 회귀가드는 원 실패 25건 대비 fresh preflight 실패 0건을 관찰했습니다.

테스트 명령 `npm run test:verification`은 exit code `0`, duration `4250ms`이며, 독립 artifact E2E는 exit code `0`, duration `262ms`입니다.

## 루프와 완료 결박

- iteration 1의 pending action 25개를 새 run의 동일 기관 `evidenceRefs`에 결박했습니다.
- DB 재조회 결과 action 25개가 모두 `resolved`입니다.
- 새 receipt는 완료 이벤트에서 1회 소비됐습니다.
- 대상 scope 감독 결과는 active scope 1, compliant scope 1, unverified scope 0, failed scope 0, active loop 0, completed loop 1입니다.

## 남은 실패와 범위

- 이 검증 작업·회사·팀 범위의 남은 실패: 없음.
- 전사 전체 활성 scope의 동시 6/6 상태는 이 단일 범위 교정에서 평가하지 않았으므로 `unverified/remaining`입니다. 본 보고서로 전사 전체 완료를 추론하지 않습니다.

## 실행 경계

실행 환경의 socket 접근 제한 때문에 localhost `curl` 대신 동일 Nova-AX Fastify 라우트를 `app.inject`로 실행했습니다. 제출 전 운영 DB의 NCO 동기화 scope가 `active=1`, `source=nco`인지 fail-closed 확인했으며, 최종 판정은 운영 SQLite의 run, receipt, consumption, loop, attempt, remediation, activity, audit 행으로 독립 재검증했습니다.
