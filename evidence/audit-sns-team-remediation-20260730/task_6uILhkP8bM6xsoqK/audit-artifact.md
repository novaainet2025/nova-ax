# Nova-AX 반시드 교정 감사 기록 — org_sns-blog / team_sns

- generatedAt: `2026-07-30T20:56:00.105Z` (UTC)
- companyId: `org_sns-blog` / teamId: `team_sns`
- taskId: `task_6uILhkP8bM6xsoqK` / actorId: `antigravity`
- loopId: `vloop_99e5adb6-5d6f-42d6-b4ee-1f8ee4a3a7fb` / iteration `1`
- 감사 대상: 정기 감사 지시 작업의 **완료 주장**과 **직전 반려 실행**의 산출물 선언

이 문서는 산출물(artifact)이자 감사 기록이다. 모든 수치는 `facts.json`
(읽기 전용 원장 조회)에서 파생되며, 자가보고·작업일지·LLM 주장은 증거로 채택하지 않았다.

---

## 1. 직전 반려 실행

| 항목 | 값 |
|---|---|
| runId | `vrun_84b981fd-266f-45d4-8b26-9103c1d8a72e` |
| 선언 taskType | `blog` |
| 판정 | rejected (5/6) |
| createdAt | 2026-07-30T20:15:09.741Z |
| 관측 sha256 | `66dd8c5ce44ea21aaa28dbeadb66a4924501c0ecffaad4a603eeacba961c3f61` |
| 관측 contentType | `application/octet-stream` |
| 관측 byteSize | 2877 |

기관별 실패:

| 기관 | 실패 |
|---|---|
| inspection | published content requires a live HTTP artifact |

## 2. 근본 원인 — F1 산출물 분류 결함

검사기관이 요구한 "live HTTP artifact"는 `CONTENT_TASKS = {blog, social}`에만
적용되는 규칙이다(`src/core/verification-authority.ts:1661-1662`). 직전 실행은 이
작업의 산출물을 `taskType="blog"` 즉 **게시된 웹 콘텐츠**로 선언했다.

그러나 `task_6uILhkP8bM6xsoqK`의 실제 산출물은 블로그 게시물이 아니다. 이 작업의
본문은 Nova-AX 최고 검증 지휘관의 **정기 감사 지시**이며, 인도물은 감사 기록이다.
관측된 산출물도 `application/octet-stream` 로컬 파일(2877 bytes)로,
공개 HTTP로 게시된 적이 없다.

즉 실패의 원인은 게시 누락이 아니라 **감사 기록을 게시 콘텐츠로 잘못 선언한 것**이다.
교정은 산출물 성격에 맞는 선언(`operations`)으로 바로잡는 것이며, 이는 동일 회사의
자매 팀에서 이미 승인된 선례를 따른다(`task_9OPj9FvmKRfqHigN`, `vrun_daec7699`, operations, 6/6).

**부정 확인:** 이 교정은 검사 규칙을 우회하지 않는다. 산출물은 여전히 검사기관이
직접 열어 해시·크기·상태를 관측하며, 본 문서가 그 관측 대상이다.

## 3. 완료 주장 재결(adjudication) — F2

완료 게이트가 격리한 주장 11건 전부를 개별 재결했다.
영수증 없이 접수된 주장은 **완료로 인정하지 않는다**.

| # | activityId | 관측시각(UTC) | 주장자 | action | 게이트 판정 | 감사 재결 |
|---:|---|---|---|---|---|---|
| 1 | `ca77ea09-951b-4829-bb4d-c3d417c2d2ff` | 2026-07-30T19:19:05.954Z | hermes | `task_completed` | verified completion requires companyId, teamId, receiptId | REJECTED — no verification receipt existed; completion never bound |
| 2 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785439152559` | 2026-07-30T19:19:12.559Z | hermes | `task_complete` | verified completion requires receiptId | REJECTED — no verification receipt existed; completion never bound |
| 3 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785439775229` | 2026-07-30T19:29:35.229Z | hermes | `task_complete` | verified completion requires receiptId | REJECTED — no verification receipt existed; completion never bound |
| 4 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785440376405` | 2026-07-30T19:39:36.405Z | hermes | `task_complete` | verified completion requires receiptId | REJECTED — no verification receipt existed; completion never bound |
| 5 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785440977707` | 2026-07-30T19:49:37.707Z | hermes | `task_complete` | verified completion requires receiptId | REJECTED — no verification receipt existed; completion never bound |
| 6 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785441579384` | 2026-07-30T19:59:39.384Z | hermes | `task_complete` | verified completion requires receiptId | REJECTED — no verification receipt existed; completion never bound |
| 7 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785442311877` | 2026-07-30T20:11:51.877Z | hermes | `task_complete` | verification scope registry is not ready | REJECTED — no verification receipt existed; completion never bound |
| 8 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785442921056` | 2026-07-30T20:22:01.056Z | hermes | `task_complete` | verified completion requires receiptId | REJECTED — no verification receipt existed; completion never bound |
| 9 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785443524549` | 2026-07-30T20:32:04.549Z | hermes | `task_complete` | verified completion requires receiptId | REJECTED — no verification receipt existed; completion never bound |
| 10 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785444130787` | 2026-07-30T20:42:10.787Z | hermes | `task_complete` | verified completion requires receiptId | REJECTED — no verification receipt existed; completion never bound |
| 11 | `nco-audit-pending:task_6uILhkP8bM6xsoqK:1785444733447` | 2026-07-30T20:52:13.447Z | hermes | `task_complete` | verified completion requires receiptId | REJECTED — no verification receipt existed; completion never bound |

재결 요약: 총 11건 중 영수증에 결박된 건 0건,
미결박 11건. 게이트가 11건 전부를 차단했으므로
**거짓 완료가 원장에 기록된 사례는 없다**. 게이트는 설계대로 동작했다.

## 4. 교정 조치 대상

| actionId | 기관 | 실패 | 상태(제출 시점) |
|---|---|---|---|
| `vaction_8d45c886c71f462831c17db3dfb303da` | inspection | published content requires a live HTTP artifact | pending |

## 5. 미해결 범위 리스크 — F3 (본 감사로 해결되지 않음)

같은 team_sns 범위에 다른 열린 교정 루프가 있다. 본 감사는 이를 **해결하지 않으며**,
팀 전체가 청정하다고 주장하지 않는다.

| loopId | taskId | actor | 상태 | 반복 |
|---|---|---|---|---|
| `vloop_ac915746-8541-4cf3-b73f-c180cb475c69` | `sns-blog-publish-358633405030996903-20260730` | sns-blog-publisher | action_required | iteration 1 |

해당 루프는 게시물 permalink 슬러그의 불변 수익주장 토큰 문제로, 산출물 본문이 아닌
URL 문자열에 기인한다. 별도 소유자(`sns-blog-publisher`)의 작업이며 본 작업
(`task_6uILhkP8bM6xsoqK`, actor `antigravity`)과 원장상 독립적이다.

## 6. 감사 결론

- F1 산출물 분류 결함: 교정됨 — 본 실행에서 `operations`로 정확히 선언.
- F2 완료 주장 11건: 전부 재결됨, 거짓 완료 0건.
- F3 team_sns 잔여 루프 1건: **미해결**, 본 보고서에 명시적으로 남긴다.

본 문서의 승인 여부는 회사 주장이 아니라 6개 기관의 새 판정이 결정한다.
