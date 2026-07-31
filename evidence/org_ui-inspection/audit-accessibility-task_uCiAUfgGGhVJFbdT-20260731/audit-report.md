# 감사 보고 — org_ui-inspection / team_ui-accessibility

- 대상 원본 작업: `task_uCiAUfgGGhVJFbdT`
- 검증 runId: `vrun_e8afc455-6175-4c17-8194-10d631eee878` (2026-07-30T21:42:15.097Z)
- actorId: `claude-code`
- 판정: **approved 6/6** (첫 제출 통과 — 반시드 루프 미생성)
- receiptId: `vrcpt_84a1c653-ee3d-4dad-9883-d3ec46ba9bf4`
- evidenceDigest: `a1855440348f388bd82c1b52b01dd8a9eb0720b5d2c1a252158e2cbe195f18da`

## 기관별 판정

| 기관 | 판정 | evidenceRef (선두) |
|---|---|---|
| 검사기관 inspection | PASS | `67e5788a…` (bundle) |
| 검증기관 validation | PASS | `67e5788a…` (bundle) |
| 실측기관 measurement | PASS | `bef8f2c8…` (sqlite3 tasks 쿼리) |
| 성능테스트기관 performance | PASS | `e7cfa974…` (실행 테스트) |
| 최적화기관 optimization | PASS | `b4eb5dd4…` (regression-guard) |
| 목표달성 goal | PASS | `67e5788a…` (bundle) |

## 결박 (NCO 최종 완료)

```
POST /api/tasks/task_uCiAUfgGGhVJFbdT/verification  → HTTP 200
{"ok":true,"status":"completed","verificationStatus":"approved",
 "receiptId":"vrcpt_84a1c653-ee3d-4dad-9883-d3ec46ba9bf4"}
```

- NCO DB: `status=completed`, `completed_at=2026-07-30 21:42:21`,
  `metadata.verificationStatus=approved`, `verificationReceiptId=vrcpt_84a1c653…`
- Nova-AX 영수증 소비: `vuse_eff7d4ee-f0e5-4fb0-8248-7dc77e6ebe07`
  (`event_id=nco-audit-approved:task_uCiAUfgGGhVJFbdT:1785447741035`)

> 선행 감사와 달리 이번엔 대상 태스크가 `reviewing` 이었으므로 게이트웨이
> `POST /api/tasks/:id/verification` 경로가 그대로 성공했다 (409 우회 불필요).

## 감사 후 oversight (scope=org_ui-inspection/team_ui-accessibility)

total 14 · approved 8 · rejected 6 · pending 0 · consumedReceipts 6
· compliantScopes 1 · failedScopes 0 · **activeRemediationLoops 0**
(기존 루프 4건 전부 `completed`)

## 수집 증거 (전부 기계 산출, exit 0 · 12/12)

- 번들 `evidence-bundle.json` sha256 `67e5788ad711cd95608195d80ec739939b7881534a23153151fe19a288d23879`
  — node:crypto 와 `/usr/bin/shasum` 독립 해시 **일치**
- 팀 작업 결과 95건(completed 25 · cancelled 24 · failed 29 · reviewing 9 · timed_out 2 · running 5 · assigned 1)
- 산출물 68건 해시, 204,635 bytes
- 독립 소스 4종 probe: NCO HTTP :6200 · Nova-AX HTTP :6300 · sqlite3 nco.db · sqlite3 nova-ax.db
- 대상 태스크 상태 2소스 교차일치 (DB `reviewing` = HTTP `reviewing`, 결박 전 시점)

## 남은 실패 / 미해결 결함 (공시)

1. `org_ui-inspection` 의 `work_reports` 행 **0건** (전체 2,185건 중). 보고 의무
   스케줄러가 이 조직을 편입하지 못한 상태가 지속된다. 이번 감사는 tasks 테이블의
   실제 산출물로 증거를 구성했다.
2. 팀 태스크 95건 중 cancelled 24 + failed 29 + timed_out 2 = **55건(57.9%)** 비정상 종료.
   근본원인 미분석 — 이번 감사 범위 밖.
3. 스코프 누적 rejected 6건은 모두 과거 런(antigravity 3 · gemini 1 · claude-code 1 · hermes 1)이며
   각각 후속 approved 런으로 종결됐다.

증거 경로: `/Users/nova-ai/project/nova-ax/evidence/org_ui-inspection/audit-accessibility-task_uCiAUfgGGhVJFbdT-20260731/`
