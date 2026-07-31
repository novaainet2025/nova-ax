# 감사 보고 — org_ui-inspection / team_ui-accessibility

## 1. 신규 검증 실행 (본 지시 task_FuQqJPYVpmnzirHm)

| 항목 | 값 |
|---|---|
| runId | `vrun_3554cffd-a5c0-47e2-86db-8aef3257c5f6` |
| status | approved 6/6 |
| receiptId | `vrcpt_ea4faa59-4814-43f9-a130-5d7eec24986f` |
| actorId | cursor-agent |
| issuedAt | 2026-07-31T04:24:32.397Z |

기관별 판정: inspection PASS · validation PASS · measurement PASS · performance PASS · optimization PASS · goal PASS

## 2. 열린 반시드 루프 해소

| 항목 | 값 |
|---|---|
| loopId | `vloop_773bcbc8-7f7d-49ac-b78e-1121b1ef1ac6` |
| 원본 실패 | mandatory-work-report-received (4/6) |
| remediation runId | `vrun_0eb80f34-1fd0-417c-bfb0-4933546e6fc9` |
| remediation receiptId | `vrcpt_e2f6c6f4-9ca8-414f-9ad8-e8884b8daaed` |
| loop status | completed |
| latestRunId | `vrun_0eb80f34-1fd0-417c-bfb0-4933546e6fc9` |

## 3. 업무보고 의무

| 항목 | 값 |
|---|---|
| reportId | `wr_2iYppPPAH5DnmN2W` |
| status | late |
| submittedAt | 2026-07-31T04:22:37.569Z |
| body_md bytes | 583 |

## 4. Oversight (제출 후)

- activeRemediationLoops: 0
- completedRemediationLoops: 5
- compliantScopes: 1
- failedScopes: 0
- unverifiedScopes: 0

## 5. NCO 결박

`POST /api/tasks/task_FuQqJPYVpmnzirHm/verification` → HTTP 409 `task_does_not_require_organization_audit`
(감사 지시 태스크 `auditControlPlane=true` / `scoreEligible=false` — organization-audit 결박 대상 아님)

Directive `vdir_fea345fd-5ed8-4052-bb90-eb5931957b9d` status=completed (T1: verification_directives row).

## 증거 경로

- 본 감사: `/Users/nova-ai/project/nova-ax/evidence/org_ui-inspection/team_ui-accessibility/task_FuQqJPYVpmnzirHm-20260731/`
- 루프 remediation: `/Users/nova-ai/project/nova-ax/evidence/org_ui-inspection/team_ui-accessibility/task_K6j93jd2kiyoIOO3-remediation-20260731/`
