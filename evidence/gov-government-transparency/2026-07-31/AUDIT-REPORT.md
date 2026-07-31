# Nova-AX 정기 감사 보고 — `org_nco-government` / `team_gov-government-transparency`

- subjectTask: `task_pn2XtLQR-ILOvf0T`
- actorId: `cursor-agent`
- observedAt: `2026-07-31T03:34:37.029Z`
- evidenceDir: `evidence/gov-government-transparency/2026-07-31/`

## 검증 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_465efd08-35ef-4448-8787-a7a7ebd0eaf3` |
| decision | `approved` |
| passedInstitutions | **6/6** |
| receiptId | `vrcpt_d522908d-e970-4f91-ace5-6a2d8a4515b8` |

## 기관별 판정

| 기관 | passed | failures |
|---|---|---|
| inspection (검사기관) | true | [] |
| validation (검증기관) | true | [] |
| measurement (실측기관) | true | [] |
| performance (성능테스트기관) | true | [] |
| optimization (최적화기관) | true | [] |
| goal (목표달성 체크기관) | true | [] |

## NCO 결박

```json
{
  "ok": true,
  "taskId": "task_pn2XtLQR-ILOvf0T",
  "status": "completed",
  "verificationStatus": "approved",
  "receiptId": "vrcpt_d522908d-e970-4f91-ace5-6a2d8a4515b8"
}
```

- NCO task `completed_at`: `2026-07-31 03:34:36`
- metadata.verificationReceiptId: `vrcpt_d522908d-e970-4f91-ace5-6a2d8a4515b8`

## 반시드 루프

- activeRemediationLoops: **0**
- 기존 loop `vloop_0fc908d2-fc79-49f2-aba8-8ca5d53afefa` (task_3U6dw43IfxL6sKiR): `completed`
- 본 subject에 대한 신규 open loop: 없음

## 남은 실패

없음

## 증거 경로

- `evidence/gov-government-transparency/2026-07-31/audit-artifact.json`
- `evidence/gov-government-transparency/2026-07-31/independent-integrity-attestation.json`
- `evidence/gov-government-transparency/2026-07-31/verification-submission.json`
- `evidence/gov-government-transparency/2026-07-31/verification-run-response.json`
- `evidence/gov-government-transparency/2026-07-31/nco-binding-response.json`
- `evidence/gov-government-transparency/2026-07-31/audit-result.json`
- `evidence/gov-government-transparency/2026-07-31/oversight-after.json`
- SQLite: `db/nova-ax.db` row `vrun_465efd08…` / `vrcpt_d522908d…`
