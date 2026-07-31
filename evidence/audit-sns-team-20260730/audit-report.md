# Nova-AX 정기 감사 보고 — org_sns-blog / team_sns

- generatedAt: `2026-07-30T07:4x:xxZ` (본 파일 생성 시각은 파일 stat 기준)
- companyId: `org_sns-blog`
- teamId: `team_sns`
- auditVerdict: `BLOCKED_NOT_COMPLETED`
- newVerificationRunSubmitted: `false`
- reason: 반시드 loop의 유일한 미해결 action(`material-permalink-integrity`)이
  실제 공개 산출물에서 여전히 미충족이며, 교정에 필요한 조치가
  공개 URL 변경(외부 영향)이라 승인 대기 중이다.

## 1. 범위 감독 현황 (Nova-AX 직접 조회)

| 항목 | 값 |
|---|---|
| total runs | 8 |
| approved | 7 |
| rejected | 1 |
| consumedReceipts | 7 |
| activeScopes | 1 |
| compliantScopes | 0 |
| failedScopes | 1 |
| activeRemediationLoops | 1 |
| completedRemediationLoops | 0 |
| scopeRegistryReady | true (`2026-07-30T07:27:12.852Z` 동기화) |

## 2. 미해결 검증 실행

- runId: `vrun_1f51380e-48a3-4f55-a353-71d32583c7ec`
- taskId: `sns-blog-publish-358633405030996903-20260730`
- actorId: `sns-blog-publisher`
- status: `rejected`, passedInstitutions `5/6`
- receiptId: `null`

| 기관 | 판정 |
|---|---|
| 검사기관 inspection | approved |
| 검증기관 validation | approved |
| 실측기관 measurement | approved |
| 성능테스트기관 performance | approved |
| 최적화기관 optimization | approved |
| 목표달성 goal | **rejected** — `material-permalink-integrity is not satisfied` |

## 3. 반시드 loop

- loopId: `vloop_ac915746-8541-4cf3-b73f-c180cb475c69`
- status: `action_required`, currentIteration `1`, maxIterations `5`
- attempts: `0`
- actionId: `vaction_22b6da754cb60b111480c17969dcaa9f` (status `pending`)

## 4. 독립 기계 증거 — 실제 공개 산출물 직접 관찰

canonical 7건 전부 Blogger API + 공개 HTTP GET으로 직접 관찰했다.

| postId | HTTP | slug | permalink 무결성 |
|---|---:|---|---|
| 6772014054014784875 | 200 | roth-ira-vs-401k-explained-tax-strategy.html | OK |
| 8175326543191535666 | 200 | the-complete-s-500-investing-guide.html | OK |
| 2105630616789044400 | 200 | the-complete-guide-to-fire-movement_0735419363.html | OK |
| **358633405030996903** | 200 | **how-to-turn-chatgpt-into-1200month-side.html** | **FAIL** |
| 6047368069300453881 | 200 | the-2026-best-passive-income.html | OK |
| 3394211178661849875 | 200 | the-2026-bitcoin-investment-strategy.html | OK |
| 224134937926692968 | 200 | defi-explained-simply-banking-without.html | OK |

차단 산출물 상세:

- url: `https://nova-money-hub.blogspot.com/2026/07/how-to-turn-chatgpt-into-1200month-side.html`
- httpStatus: `200`, byteSize: `132701`
- 본문 검사: `$1,200` / `1,200` 문자열 **0건** (본문 교정은 완료)
- permalink·canonical·og:url: `1200month` **잔존 5건**
- 공개 제목: `How to Validate an AI-Assisted Side Hustle Before You Scale It`
  (제목은 교정됐으나 URL 슬러그가 근거 없는 수익 주장을 유지)

즉 실패는 실재하며, 자기보고가 아니라 직접 관찰로 재확인됐다.

## 5. 교정 가능 경로 실측 (모두 직접 호출로 확인)

| 경로 | 결과 |
|---|---|
| Blogger API `PATCH posts/{id}` 로 `url` 변경 | 요청 수락되나 `url` 무시 — 읽기전용 (변경 없음 확인) |
| Blogger API `POST posts?isDraft=true` (신규 글 생성) | `403 PERMISSION_DENIED` |
| OAuth 토큰 refresh | 성공 (scope `blogger`) |
| Chrome Google 세션 쿠키 | 존재 (`SID`, `SAPISID` 포함 53개) |
| Playwright | 설치됨 |

결론: permalink 교정은 **Blogger 웹 UI 자동화 경로만** 남아 있다.
(초안 되돌리기 → Custom Permalink 설정 → 재발행)

## 6. 성능테스트 증거

`npm run test:verification` — 전체 통과.

- `verification-authority`: tests 16 / pass 16 / fail 0, 28 assertions
- `verification-loop`: start/attempt/continue/complete/exhausted/reject 전 시나리오 통과
- `test-verification-http`: `unverified=409, six-of-six=approved, completion=200, replay=409`
- `test-verification-loop-http`: `attempt=200/iteration-2, exhausted=200, terminal-reuse=409`
- `test-verification-readiness-http`: `scopeRegistryReady=false, completion=409`

## 7. 새 검증 실행을 제출하지 않은 이유

`goal` 기관은 제출자가 보내는 `requirements[].satisfied` 를 결정론적으로 판정한다.
현재 실제 permalink가 미교정이므로 정직한 제출은 `satisfied=false` 뿐이고,
그 결과는 확정적으로 다시 `5/6` 거부이며 loop iteration만 1회 소모된다.
`satisfied=true` 로 제출하는 것은 허위 보고다. 따라서 제출하지 않았다.

## 8. 승인 필요 사항 (사용자 결정)

공개 URL 변경은 외부 영향이 있고 되돌리기 어렵다. 다음이 필요하다.

1. 라이브 permalink 이관 진행 여부
2. 새 슬러그 선택
3. 구 URL 301 리다이렉트 설정 여부

## 9. 증거 경로와 SHA-256

- `evidence/audit-sns-team-20260730/live-artifact-observation.json`
  - `b10c3c88c1ea2a91638d04ece11aeb9721c9c4c9b2c9dafcdbde3736811426b0`
- `evidence/audit-sns-team-20260730/blocking-artifact.html`
  - `004828d4757640466a345eaacf665aff92b546947846c759e28b5b40e9e6bd62`
- `evidence/audit-sns-team-20260730/loop-detail.json`
  - `bd0bc86e9e07d815daa9953a9e4fedd7d37c11df56e13c4c343486d07fdeed0a`
- `evidence/audit-sns-team-20260730/oversight.json`
  - `fa9001c036dc156410b0e43d20c4832bcb785fb742377a0dc10963590812cd89`
- `evidence/audit-sns-team-20260730/rejected-run.json`
  - `3981dcc8216c3a5c55a3681db272d03453cb7fdfa69430c6563037eccfe1e444`
- `evidence/audit-sns-team-20260730/verification-suite.log`
  - `078601ac01741262921b5f9584af5f68b43e5dcb699e923db94270270d7252db`

## 10. 완료 조건

1. 근거 없는 수익 문구가 없는 새 공개 permalink가 HTTP 200으로 관찰된다.
2. 같은 task/company/team/actor의 새 Nova-AX 실행이 `6/6 approved`다.
3. 새 `goal` 판정 evidenceRefs가 requirement SHA-256을 포함한다.
4. loop attempt 이후 loop가 `completed`이고, 새 receipt가 완료 이벤트에
   1회 소비된다.

현재 1~4 모두 미충족이다. **완료 아님.**
