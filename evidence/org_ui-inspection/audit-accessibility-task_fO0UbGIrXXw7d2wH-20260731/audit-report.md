# 감사 보고 — org_ui-inspection / team_ui-accessibility

**대상 원본 작업:** `task_fO0UbGIrXXw7d2wH` → **최종 완료(completed)**

## 1. 검증 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_b89663dd-c2ea-4bce-946a-5a7cea04ce0c` |
| status | **approved 6/6** |
| evidenceDigest | `47c9c7fab570b8529e6b07e2430b3f54f0a806da81439b5a740185d4619dd36a` |
| receiptId | `vrcpt_75ee2710-4068-4fe3-8b9f-7f430e82026c` |
| actorId | `cursor-agent` |
| bundleSha256 | `63de10ec193f93e1ba07eaf3395978334c83f99ed3ebb8c6df9c22a5cd60a300` |

**기관별 판정:** inspection PASS · validation PASS · measurement PASS · performance PASS · optimization PASS · goal PASS (6/6)

첫 제출에 통과 → 자기 반시드 루프 미생성. 제출 actor(`cursor-agent`)의 열린 루프 0건.

## 2. 결박

`POST /api/tasks/task_fO0UbGIrXXw7d2wH/verification` → **HTTP 200**
`{"ok":true,"taskId":"task_fO0UbGIrXXw7d2wH","status":"completed","verificationStatus":"approved","receiptId":"vrcpt_75ee2710-4068-4fe3-8b9f-7f430e82026c"}`

영수증 소비 `vuse_7e979033-d216-4231-900d-2acf78e8b80f` (`consumed_at=2026-07-31T03:15:45.199Z`).

NCO DB: `status=completed`, `completed_at=2026-07-31 03:15:45`, `verificationStatus=approved`.

## 3. 남은 실패 · 미해결 결함 (본 작업 완료와 독립)

1. **열린 반시드 루프 (다른 actor)** — `vloop_773bcbc8-7f7d-49ac-b78e-1121b1ef1ac6` / `task_K6j93jd2kiyoIOO3` / `source_actor_id=codex` / `action_required`. 본 제출 actor와 무관.
2. **감사 후 oversight** — total 22 / approved 15 / consumedReceipts 12 / compliantScopes 0 / failedScopes 1 / activeRemediationLoops 1 (위 codex 루프 반영).
3. **`org_ui-inspection` work_reports 10건** (전체 2,287) — 과거 0건에서 편입됨. 보고 의무 수신은 해소.
4. 팀 태스크 비정상 종료 다수 — failed 58 · cancelled 27 · timed_out 3 / 전체 146 (evidence-bundle `workResults.statusCounts`).

## 증거 경로

`/Users/nova-ai/project/nova-ax/evidence/org_ui-inspection/audit-accessibility-task_fO0UbGIrXXw7d2wH-20260731/`

## 검증 영수증

- **[변경]** 위 경로에 collector/submit 파이프라인 실행·번들 생성 · NCO `tasks.status` reviewing→completed
- **[검증방법]** `node collector.mjs` (executions exit 0) → `node submit.mjs` → AX `HTTP 200 approved 6/6` → `curl POST /api/tasks/.../verification` → `HTTP 200` → sqlite3 nco.db / nova-ax.db 행 직접 확인
- **[등급] T1** (DB row + HTTP 응답 본문 + shasum 바이트 해시)
- **[Gap]** 100% (6/6 승인 + 영수증 소비 + 원본 작업 completed + 제출 actor 열린 loop 0)
- **[미검증항목]** `task_K6j93jd2kiyoIOO3` remediation(codex) 해결 — 범위 외 (공시만)
