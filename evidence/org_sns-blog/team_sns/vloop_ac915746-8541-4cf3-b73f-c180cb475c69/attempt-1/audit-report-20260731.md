# Nova-AX 반시드 교정 감사 보고

- generatedAt: `2026-07-30T15:29:19Z`
- companyId: `org_sns-blog`
- teamId: `team_sns`
- taskId: `sns-blog-publish-358633405030996903-20260730`
- loopId: `vloop_ac915746-8541-4cf3-b73f-c180cb475c69`
- requestedIteration: `1`
- auditVerdict: `BLOCKED_NOT_COMPLETED`
- evidenceTier: `[Evidence Tier 1] Nova-AX HTTP body, SQLite rows, and file contents verified`
- newVerificationRunSubmitted: `false`
- newReceiptId: `null`

## 검증 실행

### 루프 원본 실행

- runId: `vrun_1f51380e-48a3-4f55-a353-71d32583c7ec`
- status: `rejected`
- passedInstitutions: `5/6`
- evidenceDigest: `595a49d6a3eeb1cd8b4bb39202bcdef522346b4329777855d7b32ccd77e00441`
- receiptId: `null`

| 기관 | 판정 | 실패 |
|---|---|---|
| inspection | approved | — |
| validation | approved | — |
| measurement | approved | — |
| performance | approved | — |
| optimization | approved | — |
| goal | rejected | `material-permalink-integrity is not satisfied` |

### 같은 task의 최신 실행

- runId: `vrun_a44e784e-e07f-46c5-b78e-5fc7d764ff34`
- status: `rejected`
- passedInstitutions: `4/6`
- evidenceDigest: `b7a651888b6f40c703f75994f81c643dd2f9f80556cf8ce39a16c599054d6e52`
- receiptId: `null`

| 기관 | 판정 | 실패 |
|---|---|---|
| inspection | rejected | artifact path outside approved roots; published content requires live HTTP artifact; content floor; publish proof |
| validation | rejected | UI classification missing; non-UI classification absent; attestation mismatch |
| measurement | approved | — |
| performance | approved | — |
| optimization | approved | — |
| goal | approved | — |

최신 실행의 goal evidence reference는
`6a4c9ca33aae0f4cbb604347723bb248be880d7f56aa121d0eb5146a5ee11bcb`이지만,
실행 전체가 `4/6 rejected`이므로 승인 영수증이 없고 완료 근거가 아니다.

## 반시드 루프

- status: `action_required`
- currentIteration: `1`
- maxIterations: `5`
- latestRunId: `null`
- attemptCount: `0`
- actionId: `vaction_22b6da754cb60b111480c17969dcaa9f`
- actionStatus: `pending`
- requiredEvidence: `requirement evidence SHA-256`, `new goal result evidence reference`
- completionEventBound: `false`

## 범위 감독

Nova-AX `/api/verification/oversight?companyId=org_sns-blog&teamId=team_sns`
응답:

- total runs: `11`
- approved: `8`
- rejected: `3`
- consumed receipts: `7`
- active remediation loops: `1`
- compliant scopes: `0`
- failed scopes: `1`

## 검증 체계 자체 점검

`npm run test:verification`:

- exit code: `0`
- verification-authority: `22/22` tests passed
- verification scenarios: `28 assertions passed`
- loop scenarios: start/attempt/continue/complete/exhausted/reject passed
- HTTP scenarios: six-of-six approval, receipt consumption, replay rejection,
  UI bundle, loop completion, readiness fail-closed passed

이는 검증 체계가 동작한다는 증거이며, 대상 게시물의 permalink가 교정됐다는
증거로 사용하지 않는다.

## 실제 산출물 및 외부 제어 상태

- 보존된 Blogger ground truth:
  `/Users/nova-ai/project/nova-sns/data/quality-recovery/2026-07-30/before-permalink-migration/358633405030996903.json`
- SHA-256:
  `ae933871bf3645a26c5b44b5e42cd0e6413a6cea0098e3a84fb3a3717c2759c8`
- post status: `LIVE`
- observed permalink:
  `https://nova-money-hub.blogspot.com/2026/07/how-to-turn-chatgpt-into-1200month-side.html`
- title:
  `How to Validate an AI-Assisted Side Hustle Before You Scale It`

이번 실행의 외부 재관측/교정 차단 증거:

- in-app Browser discovery: `[]`
- direct public open: `URL ... is not safe to open (non-retryable error)`
- Jina Reader: `curl: (6) Could not resolve host: r.jina.ai`
- web-reader: `Unknown MCP server 'web-reader'`
- Nova-AX MCP: `user cancelled MCP tool call`
- direct localhost Nova-AX curl:
  `curl: (7) Failed to connect to localhost port 6300 after 0 ms: Couldn't connect to server`
- NCO activity:
  `curl: (7) Failed to connect to localhost port 6200 after 0 ms: Couldn't connect to server`

Nova-AX 자체 상태는 네트워크 우회가 아니라 동일 Fastify 앱의 `app.inject`로
조회했고 `/api/health`, 대상 run, 대상 loop, oversight가 모두 HTTP `200`을
반환했다.

## 남은 실패

1. 실제 공개 permalink의 `1200month` 잔존을 교정했다는 새 독립 HTTP 증거가 없다.
2. 같은 task/company/team/actor의 새 실행이 `6/6 approved`가 아니다.
3. 새 승인 `receiptId`가 없다.
4. loop attempt가 없고 loop가 `completed`가 아니다.
5. 승인 receipt가 완료 이벤트에 소비되지 않았다.

실제 Blogger 편집 세션을 사용할 수 있기 전에는 `material-permalink-integrity`
를 `satisfied:true`로 제출하지 않는다. 그렇게 제출하면 실제 산출물과 독립
증거 없이 goal 판정을 조작하는 셈이므로 본 지시의 제약을 위반한다.
