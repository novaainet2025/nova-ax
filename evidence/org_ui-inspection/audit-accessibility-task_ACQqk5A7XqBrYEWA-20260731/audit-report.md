# 감사 보고 — org_ui-inspection / team_ui-accessibility

- 감사 대상 원본 작업: `task_ACQqk5A7XqBrYEWA`
- 제출 actor: `claude-code`
- 실행 시각(UTC): 2026-07-30T22:50:32Z ~ 22:50:41Z

## 1. 검증 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_626689ba-f4c1-413d-9788-b4f79666ea9e` |
| status | `approved` |
| 통과 기관 | **6 / 6** |
| evidenceDigest | `c190595d11d9b8833b19062dfe26e05442dfc34d230868f93590112bc873fee8` |
| receiptId | `vrcpt_bb04b459-a973-4ca1-8f28-d0ba092cd190` |

### 기관별 판정
| 기관 | 판정 |
|---|---|
| inspection (검사기관) | PASS |
| validation (검증기관) | PASS |
| measurement (실측기관) | PASS |
| performance (성능테스트기관) | PASS |
| optimization (최적화기관) | PASS |
| goal (목표달성 체크기관) | PASS |

첫 제출에 6/6 통과 → 자기 반시드 루프 미생성 (`verification_loops WHERE task_id='task_ACQqk5A7XqBrYEWA'` → 0행).

## 2. 증거

증거 번들: `evidence-bundle.json` (SHA-256 `c19c986c3cb917c0f62de9db22d8f0552c6402a9467808ca2feb5b24aff3311f`,
node crypto ↔ `/usr/bin/shasum` 이중 해시 일치).

- 기계 실행 12건 전부 exit 0 (`collection-summary.json`)
- 독립 소스 4종: NCO HTTP `:6200` · Nova-AX HTTP `:6300` · sqlite3 `nco.db` · sqlite3 `nova-ax.db`
- 팀 작업 결과 106건 수집, 산출물 응답 75건 해시(219,517 bytes)
- 원본 작업 상태 교차확인: DB `reviewing` = HTTP `reviewing` (제출 시점)
- 무회귀 가드 4지표 전부 목표 달성 (`regression-guard.json`)
- 제출 actor 의 본 스코프 열린 루프 0건

## 3. 결박 (NCO)

`POST /api/tasks/task_ACQqk5A7XqBrYEWA/verification` → **HTTP 200**
`{"ok":true,"status":"completed","verificationStatus":"approved"}`

T1 확인:
- `nco.db` `tasks` 행 → `status=completed`, `completed_at=2026-07-30 22:50:41`
- 영수증 소비 `vuse_84154f5d-e8a5-46f6-9b42-d553f90440a6`
  (event `nco-audit-approved:task_ACQqk5A7XqBrYEWA:1785451841040`)

## 4. 감사 후 스코프 상태

`total 16 / approved 10 / rejected 6 / consumedReceipts 8 /
compliantScopes 1 / failedScopes 0 / activeRemediationLoops 0`

## 5. 남은 실패 · 미해결 결함 (공시)

1. **directive 재큐잉 defect(재확인)** — `vdir_8f993d6f-ba71-4f90-8924-bc5326bb74bc`
   (subject=`task_ACQqk5A7XqBrYEWA`) 가 결박 성공 직후 `updated_at=22:50:41.337Z` 로
   `dispatched → queued` 로 되돌아갔다. 완료 이벤트가 directive 를 completed 로
   닫지 않고 재큐잉한다 → 같은 감사 지시가 무한 재발행된다. 미수정.
2. **work_reports 0건** — `organization_id='org_ui-inspection'` 행이 여전히 0
   (전체 2,185). 보고 의무 스케줄러가 이 조직을 편입하지 못함. 4회 연속 동일 관측.
3. **팀 태스크 비정상 종료율** — 106건 중 failed 33 · cancelled 24 · timed_out 3
   = 60건(56.6%). 근본원인 미분석.
4. **범위 외 열린 루프** — `vloop_f034328f-836b-4723-a9e6-cbd8241277bc`
   (actor=`claude-code`, org_sns-blog/team_content-quality, action_required).
   본 감사 범위 밖이며 본 스코프 제출 가드에는 영향 없음.

## 6. 증거 경로

`/Users/nova-ai/project/nova-ax/evidence/org_ui-inspection/audit-accessibility-task_ACQqk5A7XqBrYEWA-20260731/`
— `collector.mjs` `submit.mjs` `evidence-bundle.json` `collection-summary.json`
`integrity-attestation.json` `submission-payload.json` `verification-decision.json`
`regression-guard.json` `ui-classification.json` `oversight-after.json`
`nco-binding-response.txt`
