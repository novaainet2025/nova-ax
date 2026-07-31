# Nova-AX 정기 감사 보고 — `org_nco-assurance` / `team_gov-assurance-safety`

- 감사 대상 원본: `task_37FNI1ZSoOtStJgC`
- 감사 지시 작업: `task_3YXFsuEokrPVNqsw`
- 판정 시각(UTC): 2026-07-31T03:47:21Z
- 결과: **6/6 approved + NCO completed 결박**

## 검증 run

| 항목 | 값 |
| --- | --- |
| runId | `vrun_8dbd7091-14c1-48c0-a566-31577d394e26` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_ea7e05e3-0739-4f33-a63c-73268362373b` |
| actorId | `cursor-agent` |
| consumption | `vuse_f171a8b7-9107-4daf-9846-4b5e2a690f55` @ 2026-07-31T03:47:21.966Z |

## 기관별 판정

| 기관 | 판정 |
| --- | --- |
| inspection | PASS |
| validation | PASS |
| measurement | PASS |
| performance | PASS |
| optimization | PASS |
| goal | PASS |

## 업무보고 의무

| 항목 | 값 |
| --- | --- |
| workReportId | `wr_u0B82W-ZO9vYuksQ` |
| status | `submitted` (was_missed→수신) |
| body_len | 1481 (= tasks.response) |
| lateness_minutes | 75 |
| submitted_at | 2026-07-31T03:44:14.348Z |

## NCO 원본 결박

| 항목 | 값 |
| --- | --- |
| POST | `/api/tasks/task_37FNI1ZSoOtStJgC/verification` |
| HTTP | 200 |
| task.status | `completed` |
| completed_at | 2026-07-31 03:47:21 |
| verificationStatus | `approved` |
| verificationReceiptId | `vrcpt_ea7e05e3-0739-4f33-a63c-73268362373b` |

## 반시드 루프

- 열린 remediation loop: **0**
- loopsAfter body: `[]`

## 증거 경로

- `evidence/org_nco-assurance/team_gov-assurance-safety/2026-07-31/task_37FNI1ZSoOtStJgC/`
  - `audit-report.md` — 산출물 아티팩트
  - `adjudication.json` / `probes.json` / `measurements.json`
  - `dry-run-result.json` — in-memory 6/6 + counterfactual reject
  - `verification-response.json` / `submit-log.json`
  - `wr-submit.json` — missed WR 수신 증거

## 남은 실패

없음 (검증 기준 충족).
