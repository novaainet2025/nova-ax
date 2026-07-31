# Nova-AX 정기 감사 보고 — `org_nco-assurance` / `team_gov-assurance-resilience`

- 감사 대상 원본: `task_NfzJke1JQnn5WHG2`
- 감사 지시 작업: `task_xQPcPsBuP4JVBMKI`
- 판정 시각(UTC): 2026-07-31T03:54:58Z
- 결과: **6/6 approved + NCO completed 결박**

## 검증 run

| 항목 | 값 |
| --- | --- |
| runId | `vrun_fe6cc34e-c6f9-4088-b040-8bce7ff2f48b` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_7962670b-e427-4792-8076-205cb46fc8d3` |
| actorId | `cursor-agent` |
| consumption | `vuse_0db04326-cdaa-4a00-8b49-d543c03db60d` @ 2026-07-31T03:54:58.873Z |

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
| workReportId | `wr_OtZqCwSlzRfJUGlo` |
| status | `submitted` (was_missed→수신) |
| body_len | 944 (= tasks.response) |
| lateness_minutes | 84 |
| submitted_at | 2026-07-31T03:53:00.871Z |

## NCO 원본 결박

| 항목 | 값 |
| --- | --- |
| POST | `/api/tasks/task_NfzJke1JQnn5WHG2/verification` |
| HTTP | 200 |
| task.status | `completed` |
| completed_at | 2026-07-31 03:54:58 |
| verificationStatus | `approved` |
| verificationReceiptId | `vrcpt_7962670b-e427-4792-8076-205cb46fc8d3` |

## 반시드 루프

- 열린 remediation loop: **0**
- loopsAfter body: `[]`

## 증거 경로

- `evidence/org_nco-assurance/team_gov-assurance-resilience/2026-07-31/task_NfzJke1JQnn5WHG2/`
  - `audit-report.md` — 산출물 아티팩트
  - `adjudication.json` / `probes.json` / `measurements.json`
  - `dry-run-result.json` — in-memory 6/6 + counterfactual reject
  - `verification-response.json` / `submit-log.json`
  - `wr-submit.json` — missed WR 수신 증거

## 남은 실패

없음 (검증 기준 충족).
