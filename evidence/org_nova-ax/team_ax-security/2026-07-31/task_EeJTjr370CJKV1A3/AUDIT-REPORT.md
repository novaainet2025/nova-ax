# Nova-AX 정기 감사 보고 — `org_nova-ax` / `team_ax-security`

**판정: 6/6 approved + 완료 영수증 소비 확인 (T1)**

## 검증 실행 결과

- **runId**: `vrun_8546a12a-1c13-4f1f-a5a9-21713bfda8b9`
- **판정**: `approved` — **6/6**
- **receiptId**: `vrcpt_05909d86-01e6-452a-903a-8546094196aa`
- **evidenceDigest**: `03844f821e3cac765e78dccf14aea2c1604d9d7132db9364958200e984ad977b`
- **열린 반시드 루프**: 0건
- **oversight**: compliantScopes=1, unverifiedScopes=0, consumedReceipts=1, completedDirectives=2

| 기관 | 판정 | 실패 |
|---|---|---|
| 검사기관 (inspection) | PASS | — |
| 검증기관 (validation) | PASS | — |
| 실측기관 (measurement) | PASS | — |
| 성능테스트기관 (performance) | PASS | — |
| 최적화기관 (optimization) | PASS | — |
| 목표달성 체크기관 (goal) | PASS | — |

## 완료 이벤트 결박

- NCO `POST /api/tasks/.../verification` → HTTP 409 `task_does_not_require_organization_audit` (조직 감사 게이트 경로 비해당)
- Nova-AX `POST /api/activity` task_complete → HTTP 200 `{ ok:true, status:"task_complete" }`
- eventId: `ax-audit-periodic-20260731:task_EeJTjr370CJKV1A3:1785469597870`

## 남은 실패

- 없음 (기관 실패 0, 열린 remediation loop 0)

## 증거 경로

`/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_ax-security/2026-07-31/task_EeJTjr370CJKV1A3`
