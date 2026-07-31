# Nova-AX 정기 감사 보고 — `org_nco-assurance` / `team_gov-assurance-redteam`

- 감사 대상 원본: `task_2lFq2b1hGxM4xkrV`
- 감사 지시 작업: `task_4GH7ctrrVW8_Uksf`
- 판정 시각(UTC): 2026-07-31T03:21:08Z
- 결과: **6/6 approved + NCO completed 결박**

## 검증 run

| 항목 | 값 |
| --- | --- |
| runId | `vrun_81a9da6e-bc3d-4ed3-9111-0d853d59b813` |
| status | `approved` |
| passedInstitutions | 6/6 |
| receiptId | `vrcpt_ee77ea0e-c799-4e0f-bf81-f8ce01183b31` |
| actorId | `cursor-agent` |
| consumption | `vuse_83040d5e-50f2-486a-ab0a-83e4f342bc03` @ 2026-07-31T03:21:08.587Z |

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
| workReportId | `wr_sNno-HWImzmHM7td` |
| status | `late` (was_missed→수신) |
| body_len | 843 (= tasks.response) |
| lateness_minutes | 48 |
| submitted_at | 2026-07-31T03:17:23.663Z |

## NCO 원본 결박

| 항목 | 값 |
| --- | --- |
| POST | `/api/tasks/task_2lFq2b1hGxM4xkrV/verification` |
| HTTP | 200 |
| task.status | `completed` |
| completed_at | 2026-07-31 03:21:08 |
| verificationStatus | `approved` |
| verificationReceiptId | `vrcpt_ee77ea0e-c799-4e0f-bf81-f8ce01183b31` |

## 반시드 루프

- 열린 remediation loop: **0**
- 팀 기존 loop (`vloop_f48e128b…`, `vloop_b5568688…`): 모두 `completed` (다른 subject)

## 증거 경로

- `evidence/org_nco-assurance/team_gov-assurance-redteam/2026-07-31/task_2lFq2b1hGxM4xkrV/`
  - `audit-report.md` — 산출물 아티팩트
  - `adjudication.json` / `probes.json` / `measurements.json`
  - `dry-run-result.json` — in-memory 6/6 + counterfactual reject
  - `verification-response.json` / `submit-log.json`

## 남은 실패

없음 (검증 기준 충족).

참고(비차단): 감사 지시 `vdir_0212091f-ea10-47f4-ae93-da5be5a3e388` 원장 status가 완료 후 `queued`로 재기록된 흔적이 있다. subject task 완료·영수증 소비와는 독립.
