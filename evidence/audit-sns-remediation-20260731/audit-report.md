# Nova-AX 반시드 교정 감사 보고 — org_sns-blog / team_sns

- generatedAt: `2026-07-30T18:30Z` (UTC)
- companyId: `org_sns-blog` / teamId: `team_sns`
- taskId: `sns-blog-publish-358633405030996903-20260730`
- loopId: `vloop_ac915746-8541-4cf3-b73f-c180cb475c69` / iteration `1`
- actorId: `sns-blog-publisher`
- **auditVerdict: `BLOCKED_NOT_COMPLETED`**
- newVerificationRunSubmitted: `false` / newReceiptId: `null`

## 1. 검증 runId

새 검증 실행을 **제출하지 않았다**. 현재 권위 있는 실행은 그대로다.

| runId | status | passed | createdAt |
|---|---|---:|---|
| `vrun_1f51380e-48a3-4f55-a353-71d32583c7ec` | rejected | 5/6 | 2026-07-30T01:02:24Z |
| `vrun_1a506a7c-3192-4f7f-b9c9-6c4cfb01650f` | rejected | 4/6 | 2026-07-30T12:38:14Z |
| `vrun_a44e784e-e07f-46c5-b78e-5fc7d764ff34` | rejected | 4/6 | 2026-07-30T12:38:25Z |

제출하지 않은 이유는 §4의 dry-run 기계 증거에 있다.

## 2. 기관별 판정 (권위 실행 `vrun_1f51380e`)

| 기관 | 판정 | 실패 |
|---|---|---|
| inspection 검사기관 | approved | — |
| validation 검증기관 | approved | — |
| measurement 실측기관 | approved | — |
| performance 성능테스트기관 | approved | — |
| optimization 최적화기관 | approved | — |
| **goal 목표달성 체크기관** | **rejected** | `material-permalink-integrity is not satisfied` |

receiptId: `null` (5/6이므로 미발급)

## 3. 신선한 독립 기계 증거 — 라이브 산출물 재관측

이번 감사에서 두 경로로 각각 새로 관측했다(자기보고·이전 감사 인용 없음).

**(a) 공개 HTTP GET** — `live-358633405030996903.html`

| 항목 | 값 |
|---|---|
| HTTP | `200` |
| bytes | `137443` |
| sha256 | `4b1c007f8794a1845d964888335e1c070b189a3bdb7162e17755befa2b330d08` |
| canonical permalink | `…/2026/07/how-to-turn-chatgpt-into-1200month-side.html` |
| 공개 제목 | `How to Validate an AI-Assisted Side Hustle Before You Scale It` |

**(b) Blogger API GET** `blogs/8428372812494312077/posts/358633405030996903` (읽기 전용)

- `url` = `https://nova-money-hub.blogspot.com/2026/07/how-to-turn-chatgpt-into-1200month-side.html`
- `title` = `How to Validate an AI-Assisted Side Hustle Before You Scale It`
- `updated` = `2026-07-30T00:27:01-07:00`

**기계 판정** (`permalink-integrity-check.mjs` → `permalink-integrity-check.json`,
producer `nova-ax-remediation-auditor` ≠ actor `sns-blog-publisher`):

| 항목 | 값 |
|---|---|
| `satisfied` | **`false`** |
| permalink 내 수익주장 토큰 | **3개 패턴 전부 일치** |
| 가시 본문(태그 제거 후 20,008자) 내 수익주장 토큰 | **`0`** |
| 문서 전체 `1200month` 원시 출현 | `21` |
| 21건이 전부 permalink 에코인가 | **`true`** |

즉 **본문·제목 교정은 실제로 완료**됐고, 실패는 오직 **불변 permalink 슬러그 1개**다.
21건 위치를 개별 확인한 결과 `rel=canonical`·`og:url`·`rel=bookmark`·공유 메타 링크로,
전부 URL 문자열이다.

## 4. 새 실행을 제출하지 않은 근거 — dry-run 기계 증거

라이브 DB를 건드리지 않는 in-memory 권위 인스턴스로 동일 로직을 돌렸다
(`dry-run.mjs` → `dry-run-result.json`).

| 시나리오 | `satisfied` 제출값 | 결과 |
|---|---|---|
| **A. 라이브 산출물에서 도출(정직)** | `false` | **rejected 4/6** — `measurement`(`permalink-claim-tokens: target not met`), `goal` 실패 |
| **B. 손으로 `true` 설정(반사실, 미제출)** | `true` | **rejected 5/6** — `measurement` 여전히 실패 |

**핵심**: 독립 permalink KPI는 라이브 산출물을 직접 읽으므로 제출자가 선언하는 boolean에
영향받지 않는다. 따라서 **라이브 permalink가 수익주장 토큰을 달고 있는 한 어떤 제출도 6/6에
도달하지 못한다.** 허위 보고로도 통과가 불가능하다는 뜻이며, 동시에 지금 정직하게 제출하면
루프 iteration을 `1→2/5`로 소모하고 확정 반려만 남는다. 그래서 제출을 보류했다.

## 5. 성능테스트 증거 (이번 실행)

`npm run test:verification` → **exit 0**, durationMs `5210`

- `verification-authority`: tests 22 / pass 22 / fail 0 (28 assertions)
- `verification-loop`: start/attempt/continue/complete/exhausted/reject 전 시나리오 통과
- `verification-http`: `unverified=409, six-of-six=approved, completion=200, replay=409, UI-missing=409, UI-bundle=200`
- `verification-loop-http`: `attempt=200/completed`, `exhausted=200`, `terminal-reuse=409`
- `verification-readiness-http`: `scopeRegistryReady=false, completion=409`

로그: `verification-suite.log` (`16039aaa…848b222e`)

## 6. 반시드 루프 상태

| 항목 | 값 |
|---|---|
| status | `action_required` |
| currentIteration | `1` / max `5` |
| latestRunId | *(빈 값)* |
| attempts | **0** |
| remediation action | `goal` / `pending` |
| completionEventBound | `false` |

형제 루프 확인: 같은 task_id에 열린 루프는 **이 1건뿐**이다
(`select … from verification_loops where task_id=…` → 1행). 단, 동일 게시물의 **다른 task**
`pub_358633405030996903`(team_content-quality, actor `sys_auto`)는 별개 루프
`vloop_a246b6cc`로 이미 `completed`(run `vrun_eba2700b` 6/6, receipt `vrcpt_2e5e76da`).
**이 승인은 본 감사 대상 루프와 무관하다** — 이를 근거로 통과를 주장하면 안 된다.

## 7. 부수 발견 (지시 범위 밖, 조치 필요)

1. **교정 지시 디스패치가 10회 연속 실패 중**
   `vdir_d9ed731b` status `queued`, `attempt_count=10`,
   `last_error="NCO audit task remained assigned beyond 45 minutes"`.
   루프가 자력으로 진행되지 못하는 구조적 원인이다.
2. **미소비 영수증 1건** — `vrcpt_4b9ec055-7593-46c5-8e42-196eb72d8eeb`
   (task `task_audit_sns`, 발급 `2026-07-30T13:06:06Z`). 완료 이벤트 미결박 상태.
3. 인프라는 이전 감사와 달리 **정상**: NCO `:6200` healthy, AX `:6300/api/health` `healthy:true`.
   즉 남은 차단 요인은 인프라가 아니라 permalink 단 하나다.

## 8. 남은 실패와 차단 해제 조건 — 사용자 승인 필요

교정 경로가 **전부 되돌리기 어려운 공개 변경**이라 단독 실행하지 않았다.
Blogger API에서 `url`은 최초 발행 시 서버가 확정하며, 발행된 글의 슬러그 변경은
`revert`(초안 전환) → 커스텀 permalink 설정 → 재발행 경로뿐이다. 이 경로는 실행 중
공개 URL이 사라지고, 완료 후 구 URL은 영구 404가 된다.

**필요한 결정 3가지**

1. 라이브 permalink 이관을 진행할 것인가 (구 URL 404 + 색인/유입 손실 감수)
2. 새 슬러그를 무엇으로 할 것인가 (제안: `how-to-validate-an-ai-assisted-side-hustle.html`)
3. 구 URL → 신 URL 301 리다이렉트를 설정할 것인가

승인되면 §4 dry-run이 그대로 통과 번들로 전환되고, 6/6 → receipt 발급 → loop attempt
`completed` → 완료 이벤트 결박까지 자동 연쇄가 가능하다.

## 9. 증거 경로와 SHA-256

디렉터리: `evidence/audit-sns-remediation-20260731/`

| 파일 | SHA-256 |
|---|---|
| `live-358633405030996903.html` | `4b1c007f8794a1845d964888335e1c070b189a3bdb7162e17755befa2b330d08` |
| `permalink-integrity-check.mjs` | `bc32f6aff2795c1c6cd92fc187983f663ab2682d083a485fc40131752057705a` |
| `permalink-integrity-check.json` | `fc438bc050a65f72229a4179f90b5a0be8a5f8cdbee1a0abcf8609d66b9a64b8` |
| `dry-run.mjs` | `03130f135bde31571ae20f4056c2efdf25154de3abc1168359ed9d058c99c877` |
| `dry-run-result.json` | `68294eb7b9704a24835aae14812ba19c70758cba6d9e17cc0010d16a08a5690c` |
| `verification-suite.log` | `16039aaa9849ba4b00cabd32523f2d261c225c9e1766a5d298317a38848b222e` |
| `loop-detail.json` | `e0870e4facf6c80e1e9733d9ee48a2868f3dd166c7d38d245736a2ae0b96e887` |
| `directive-detail.json` | `aba3b2252f7c72f7b54efa5449f0f7de8efd61047aa108c17cc4f5919761f988` |
| `ax-health.json` | `4267b90c20e5d3b8dc7af20b539e777470ce1bf39dd182b7fc3e6ba63f3d1583` |

권위 DB row: `db/nova-ax.db` — `verification_runs`, `verification_loops`,
`verification_remediations`, `verification_loop_attempts`, `verification_directives`

## 10. 완료 조건 대비 현황

| # | 조건 | 상태 |
|---|---|---|
| 1 | 수익주장 없는 새 공개 permalink가 HTTP 200으로 관측 | ❌ (사용자 승인 대기) |
| 2 | 같은 task/company/team/actor의 새 실행이 `6/6 approved` | ❌ (미제출 — §4 근거) |
| 3 | 새 `goal` evidenceRefs가 requirement SHA-256 포함 | ❌ |
| 4 | loop attempt `completed` + 새 receipt 1회 소비 | ❌ (attempts 0) |

**1~4 모두 미충족. 완료 아님.** 조건 1이 사용자 승인에 종속되며, 1이 해제되면 2~4는 연쇄 가능하다.
