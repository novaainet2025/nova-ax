# Nova-AX 정기 감사 보고 — `org_nco-assurance` / `team_gov-assurance-audit`

- 감사 대상 원본: `task_a2gMIKPrdiSRdTMm`
- 감사 지시 작업: `task_l3Z3jpbWDkBNwaL3`
- 판정 시각(UTC): 2026-07-31T03:36:11Z
- 결과: **6/6 approved + NCO completed 결박**

## 검증 run

| 항목 | 값 |
| --- | --- |
| runId | `vrun_358471a7-c94d-4e1b-aed5-99f542f1cf65` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_bff22da5-af8f-4874-ab7d-fac70214f7a6` |
| actorId | `cursor-agent` |
| evidenceDigest | `1b5038d52ed6d2d3266a3b91ce1b3402bb0596c87fb4048e0a27682fdff6c7b7` |
| issuedAt | `2026-07-31T03:36:10.601Z` |
| consumption | `vuse_5810e5b9-3032-48f0-bc5d-cec675a1a8bf` @ 2026-07-31T03:36:11.020Z |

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
| workReportId | `wr_EB1sQzuFl2KKeGE9` |
| status | `submitted` (was_missed→수신) |
| body_len | 329 (= tasks.response) |
| lateness_minutes | 64 |
| submitted_at | 2026-07-31T03:33:28.754Z |

## NCO 원본 결박

| 항목 | 값 |
| --- | --- |
| POST | `/api/tasks/task_a2gMIKPrdiSRdTMm/verification` |
| HTTP | 200 |
| task.status | `completed` |
| completed_at | 2026-07-31 03:36:11 |
| verificationStatus | `approved` |
| verificationReceiptId | `vrcpt_bff22da5-af8f-4874-ab7d-fac70214f7a6` |

## 반시드 루프

- 열린 remediation loop: **0**
- 팀 기존 loop (`vloop_ea779e5a…`, subject=`task_WH4nxdKJTjAdqTjb`): `completed`

## 증거 경로

- `evidence/org_nco-assurance/team_gov-assurance-audit/2026-07-31/task_a2gMIKPrdiSRdTMm/`
  - `audit-report.md` — 산출물 아티팩트
  - `adjudication.json` / `probes.json` / `measurements.json`
  - `dry-run-result.json` — in-memory 6/6 + counterfactual reject
  - `verification-response.json` / `submit-log.json`

## 남은 실패

없음 (검증 기준 충족).
