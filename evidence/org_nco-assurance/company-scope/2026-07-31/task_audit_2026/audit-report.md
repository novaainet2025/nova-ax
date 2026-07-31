# org_nco-assurance 회사 자체 감사 보고

## 결론

- 검증 작업: `task_audit_2026`
- 새 검증 runId: `vrun_e88e1a61-dbd7-4301-80f0-7e9c69bdff19`
- 기관 판정: `approved`, `6/6`
- receiptId: `vrcpt_7db3a85a-5a72-4f66-bed9-9fbce90f9cce`
- 완료 이벤트: `audit-completion-vrun_e88e1a61-dbd7-4301-80f0-7e9c69bdff19`
- 완료 이벤트 판정: `HTTP-injection 200`, `task_complete`
- receipt 소비 DB 행: `vuse_751ced84-010e-4da3-8a64-1b7f73f735f4`
- 반시드 loop: `vloop_245d8719-dc16-467e-a817-b66ec52e906a`
- loop 판정: `completed`, iteration `1`, action `6/6 resolved`
- 증거 등급: `[Evidence Tier 1]` 파일 내용, SHA-256, Fastify route 응답 본문, SQLite 행 직접 검증

## 기관별 판정

| 기관 | 판정 | 실패 | 주요 evidence SHA-256 |
|---|---|---|---|
| 검사기관 (`inspection`) | PASS | 없음 | `03db719f531f29d362294344c7ef49d8ca97b086c7eea0d390d7170125c051a2` |
| 검증기관 (`validation`) | PASS | 없음 | `03db719f531f29d362294344c7ef49d8ca97b086c7eea0d390d7170125c051a2` |
| 실측기관 (`measurement`) | PASS | 없음 | `64bcf9fd7310c0d27cf9b5868d3f7c251f54d737ae913509a094466d18c8865e` |
| 성능테스트기관 (`performance`) | PASS | 없음 | `01fbb600817971f7fb9b8daed54a77859b67f735c500e05fa8505fb078643cd7` |
| 최적화기관 (`optimization`) | PASS | 없음 | `903fb9d2bee32176f4fbbbe712430dbbfceadbdd5e125fa0671c297fdabbedff` |
| 목표달성 체크기관 (`goal`) | PASS | 없음 | 요구사항 묶음 6개 SHA-256 |

## 회사·팀 보고 및 감사 범위

활성 범위 6개 모두 최신 Nova-AX 검증이 `approved 6/6`이며, `audit_required` 지시도 6개 모두 `completed`다.

| 범위 | 최신 runId | 판정 |
|---|---|---|
| `company-scope` | `vrun_e88e1a61-dbd7-4301-80f0-7e9c69bdff19` | approved 6/6 |
| `team_gov-assurance-audit` | `vrun_56b610a8-4d8e-46f7-9257-db64f7d1675e` | approved 6/6 |
| `team_gov-assurance-redteam` | `vrun_ef087680-1e49-4cb7-8aa4-bbf93150995e` | approved 6/6 |
| `team_gov-assurance-resilience` | `vrun_e13835a0-d089-4619-bb48-315e385c4de6` | approved 6/6 |
| `team_gov-assurance-safety` | `vrun_fef7e3ab-7ae2-46a8-8a58-e2dfb241dde9` | approved 6/6 |
| `team_gov-assurance-verification` | `vrun_94a7ef3e-0ac2-4e71-a49d-d633bc8d6277` | approved 6/6 |

기계 표본은 팀 업무보고 5개가 각각 `completed`이면서 응답 바이트가 0보다 크고, 회사 자체 감사 작업 1개도 `completed`이면서 응답 바이트가 0보다 큰 것을 확인했다.

## 실측 및 테스트

- `audit_pass_rate`: baseline `1/6`, current `6/6 = 1.0`, target `1.0`, sampleSize `6`
- 회귀가드: baseline passed institutions `1`, current approved scopes `6`, delta `+5`, PASS
- 실행 명령: `npm run test:verification`
- 실행 결과: exitCode `0`, duration `3295ms`
- 테스트 출력 SHA-256: `01fbb600817971f7fb9b8daed54a77859b67f735c500e05fa8505fb078643cd7`

## 증거 경로

- `audit-artifact.json` — 독립 읽기 전용 DB 사실 묶음
- `machine-measurement.json` — 6개 범위 표본과 감사 통과율
- `test-output.log` — 실제 테스트 명령, 출력, 시간, 종료코드
- `regression-guard.json` — 기준선 대비 개선·무회귀
- `integrity-attestation.json` — 산출물 직접 SHA-256
- `ui-classification.json` — 비-UI 분류 기계 증거
- `requirement-map.json` — 요구사항과 SHA-256 연결
- `verification-response.json` — 새 6/6 기관 판정 응답
- `completion-response.json` — receipt 소비 완료 이벤트 응답
- `verification-run-final.json` — run 재조회 응답
- `loop-final.json` — 반시드 loop 재조회 응답
- `oversight-final.json` — 회사 범위 감독 재조회 응답
- `activity-final.json` — 결박된 완료 이벤트 재조회 응답

모든 경로는 이 보고서와 같은 디렉터리다.

## 남은 실패와 미검증 항목

- 요청된 Nova-AX 감사 범위의 남은 기관 실패: 없음.
- 요청된 반시드 loop의 남은 action: 없음.
- 샌드박스가 로컬 포트 listen을 `EPERM`으로 차단하여 장기 실행 중인 `localhost:6200` NCO와 `localhost:6300` Nova-AX 프로세스의 외부 소켓 상태는 미검증이다. 검증 제출과 완료 결박은 공식 Fastify 핸들러를 `app.inject`로 실행하고, 결과를 SQLite ground truth로 재확인했다.
- NCO 지시 래퍼 task `task_D0-W0C_HOwhZI4gr`는 마지막 읽기 시점에 `running`이었다. 이 감사 보고는 그 NCO 상태 문자열을 성공 근거로 사용하지 않는다.
