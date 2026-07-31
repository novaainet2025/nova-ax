# Nova-AX 정기 감사 보고 — `org_technology-porting` / `team_tech-port-07-value-gate-report`

**판정: 완료 기준 충족 (새 실행 6/6 approved + 열린 반시드 루프 attempt completed + receipt 소비)**

- 원본 작업: `task_WrFbtRRACN6ZX9jZ`
- actor: `cursor-agent`
- 관측 시각(UTC): 2026-07-31T03:49:40.190Z

## 검증 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_02d47599-083e-4f39-ba79-48c6fd91bb6e` |
| status | `approved` |
| passedInstitutions | **6/6** |
| receiptId | `vrcpt_ddf18016-912d-4e2c-8bcd-b51cdccb9809` |
| evidenceDigest | `641c1611f76c21c54fb94a1996237b7ed2514b1962e5a1b0e3b79ea5b6293e7b` |
| consumption | `vuse_9f7939a6-3a2f-43fc-a05c-eb443d75079a` @ event `ax-periodic-audit-tech-port-07-cursor:task_WrFbtRRACN6ZX9jZ:1785469781242` |

### 기관별 판정

| 기관 | 판정 | 실패 |
|---|---|---|
| inspection | PASS | — |
| validation | PASS | — |
| measurement | PASS | — |
| performance | PASS | — |
| optimization | PASS | — |
| goal | PASS | — |

## 반시드 루프

| loopId | taskId | status | attempt |
|---|---|---|---|
| `vloop_d2e5b144-c065-4934-9f92-481fb0b43169` | `task_t8BnF0kFKYO6O07v` | **completed** | `vattempt_e636c950-f2f1-48dd-94f6-5b7840f1f300` approved (`vrun_7d514bd9-…`) |
| `vloop_4c2e82d4-6d1b-42d9-a1ec-4b69d295e26a` | `task_pximRcfB6RefFcJF` | completed | (기존) |

`activeRemediationLoops=0` (oversight T1).

## NCO 결박

- `POST /api/tasks/task_WrFbtRRACN6ZX9jZ/verification` → **409** `task_not_waiting_for_verification` (task 이미 `completed`)
- 게이트웨이 종료 후 AX `POST /api/activity` direct consumption → **200** `task_complete`
- 지시 `vdir_0c320f7a-…` (subject=`task_WrFbtRRACN6ZX9jZ`) → **completed**

## 수신 공백 해소

- `wr__3Mf8rjt0JZ_IUUf` (2026-07-31 am) missed → submitted, first line `PORT_DECISION: REJECT`, lateness=80m
- 현재 윈도 KPI: charter 100% / reception 100% / protocol residue 0%

## 남은 실패 (공시, 미해소)

1. **OF-1** 빈 `taskId=''` 실패 그룹 → `unresolvedFailures=1` → `compliantScopes=0` 고정
2. **OF-2** 스코프 지시 `vdir_b8905d39` subject NULL 교착
3. **OF-3** 전기간 수신률 < 100% (과거 missed 2건 소급 불가)

## 증거 경로

`evidence/org_technology-porting/team_tech-port-07-value-gate-report/audit-task_WrFbtRRACN6ZX9jZ-20260731-cursor/`
