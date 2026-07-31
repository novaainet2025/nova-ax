# Nova-AX 반시드 교정 감사 보고 (2회차) — `org_sns-blog` / `team_sns`

- generatedAt: `2026-07-30T21:13Z` (UTC)
- companyId: `org_sns-blog` / teamId: `team_sns`
- taskId: `sns-blog-publish-358633405030996903-20260730`
- loopId: `vloop_ac915746-8541-4cf3-b73f-c180cb475c69` / iteration `1` (max 5)
- actorId (loop `source_actor_id`): `sns-blog-publisher`
- **auditVerdict: `BLOCKED_NOT_COMPLETED`**
- newVerificationRunSubmitted: `false` / newReceiptId: `null`

---

## 1. 검증 runId

**새 검증 실행을 제출하지 않았다.** 사유는 §4·§5.

`verification_runs` (task 전체, `task-runs.json`):

| runId | status | passed | createdAt |
|---|---|---:|---|
| `vrun_1f51380e-48a3-4f55-a353-71d32583c7ec` | rejected | 5/6 | 2026-07-30T01:02:24Z |
| `vrun_1a506a7c-3192-4f7f-b9c9-6c4cfb01650f` | rejected | 4/6 | 2026-07-30T12:38:14Z |
| `vrun_a44e784e-e07f-46c5-b78e-5fc7d764ff34` | rejected | 4/6 | 2026-07-30T12:38:25Z |

권위 실행은 여전히 `vrun_1f51380e` (원본 `original_run_id`).

## 2. 기관별 판정 — 권위 실행 `vrun_1f51380e` (`results_json` 원문)

| 기관 | 판정 | 실패 |
|---|---|---|
| inspection 검사기관 | `approved` | — |
| validation 검증기관 | `approved` | — |
| measurement 실측기관 | `approved` | — |
| performance 성능테스트기관 | `approved` | — |
| optimization 최적화기관 | `approved` | — |
| **goal 목표달성 체크기관** | **`rejected`** | `material-permalink-integrity is not satisfied` |

- **receiptId: `null`** — 5/6이므로 영수증 미발급. `verification_receipts`에 이 task 행 없음.
- 완료 이벤트 결박: **불가** (결박할 영수증이 존재하지 않음).

## 3. 이번 감사의 신선한 독립 기계 증거

이전 감사 결론을 인용하지 않고 전부 새로 관측했다.

### (a) 공개 HTTP 재관측 — `live-358633405030996903.html`

| 항목 | 값 |
|---|---|
| HTTP | `200` |
| effectiveUrl | `https://nova-money-hub.blogspot.com/2026/07/how-to-turn-chatgpt-into-1200month-side.html` |
| bytes | `137443` |
| sha256 | `040b371aa4b534c8faab5e5de3eaadd2368dfcdb947f3eb1380db8622f4dc2b8` |

### (b) 팀 자체 기계 검증기 재실행 (읽기 전용)

`nova-sns/automation/verify_recovery_state.py` — Blogger API GET + 공개 HTTP GET만 수행.
산출물 `publication-verification.json` (`generated_at 2026-07-30T21:10:47Z`), **exit code `2`**.

```
canonical_checked: 7 / canonical_live_http_200: 7 / canonical_quality_passed: 7
canonical_clean_release_passed: 6
canonical_failed: ["358633405030996903"]
duplicates_verified_deleted: 13 / duplicate_failures: []
overall_verdict: "FAIL"
```

대상 게시물 체크 9개 중 **8개 통과, 1개 실패**:

| check | 값 |
|---|---|
| `api_status_live` / `title_exact` / `quality_gate_passed` | `true` |
| `public_http_200` / `public_content_substantial` / `public_title_present` | `true` |
| `no_noindex` / `no_draft_marker` | `true` |
| **`material_permalink_integrity`** | **`false`** |

- `quality_gate_score` = `100`, `visible_characters` = `19786`
- `title` = `How to Validate an AI-Assisted Side Hustle Before You Scale It` (수익 주장 없음)
- `remediation_reasons` = `["현재 원고에서 제거한 '$1,200/month' 수익 주장이 공개 permalink에 남아 있음"]`

즉 **본문·제목 교정은 실제로 완료**되어 있고, 남은 실패는 **불변 permalink 슬러그 1개**뿐이다.
판정 주체는 actor(`sns-blog-publisher`)가 아니라 팀 검증기이며, 자기보고·작업일지·자체 점수는
판정 근거에서 제외된다(스크립트 docstring 및 구현 확인).

## 4. 교정이 실행 불가인 이유 — 새 기계 증거

이전 감사는 "슬러그 변경은 UI 경로뿐"을 **가정**으로 두었다. 이번에 Google 공식
discovery document를 직접 받아 확인했다 (`blogger-api-permalink-writability.json`).

`GET https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest` → `200`

| 항목 | 결과 |
|---|---|
| `Post.url` 스키마 | `{"type":"string","description":"The URL where this Post is displayed."}` — 표시용 출력 필드 |
| `posts.insert` 파라미터 | `blogId, fetchBody, fetchImages, isDraft` |
| `posts.update` 파라미터 | `blogId, fetchBody, fetchImages, maxComments, postId, publish, revert` |
| `posts.patch` 파라미터 | 동일 |
| 커스텀 permalink 파라미터 | **없음** |

**결론: Blogger API v3에는 permalink(슬러그)를 지정하는 요청 필드·파라미터가 존재하지 않는다.**
`revert`(초안 전환)·`publish`(재발행)는 있으나 그 사이에 슬러그를 지정할 API 표면이 없다.
커스텀 permalink는 Blogger 웹 UI의 로그인 세션에서만 설정 가능하며, 팀 근본원인 보고서
(`nova-sns/data/quality-recovery/2026-07-30/root-cause-and-prevention-report.md`)가 기록한
"사용 가능한 로그인 브라우저 세션 없음" 상태는 그대로다.

### 인증 상태에 대한 정정

팀 보고서는 실패 원인으로 "Blogger API 신규 글 생성 HTTP 403"을 들었으나,
`config/blogger_token.json`의 `scope`는 `https://www.googleapis.com/auth/blogger`
(**읽기전용이 아닌 쓰기 스코프**)이고 refresh token도 유효하다(이번 검증기 실행에서
토큰 갱신 성공). 따라서 **차단 원인은 스코프 부족이 아니다.** 403의 실제 원인은
이번 감사에서 재현하지 않았다 — 재현하려면 공개 게시물을 생성해야 하므로 §5의
발행 freeze를 위반한다. `[미검증항목]`으로 남긴다.

## 5. 새 실행을 제출하지 않은 근거

### (a) 요구사항이 실제로 미충족이다

`material-permalink-integrity`의 술어는 "공개 material의 canonical permalink에 근거 없는
수익 주장이 포함되어서는 안 된다"이고, §3의 두 독립 관측 모두 permalink에 `1200month`가
남아 있음을 확인했다. `satisfied: true`로 제출하는 것은 **허위 보고**다.

### (b) 이전 감사의 "허위 보고로도 통과 불가" 서술은 정확하지 않다 — 정정

권위 코드를 직접 읽은 결과(`src/core/verification-authority.ts`):

- goal 기관(L1775): `if (!requirement.satisfied) goalFailures.push(...)` — **제출자가 선언한 boolean을 그대로 신뢰**한다.
- measurement 기관(L1712–1727): KPI의 `baseline/current/target/direction/sampleSize`가 **전부 제출자 공급값**이다. authority는 라이브 permalink를 스스로 조회하지 않는다.

이전 감사가 관측한 "5/6, measurement 실패"는 그 감사가 **자기 번들에 독립 permalink KPI를
자발적으로 포함했기 때문**이지, 시스템이 거짓말을 탐지했기 때문이 아니다. 해당 KPI를 빼고
`satisfied:true`로 제출하면 **기계적으로는 6/6이 나온다.**

따라서 현재의 차단은 **기계적 불가능이 아니라 무결성 차단**이다. 지시의 [제약]
("자가보고·자체 점수만으로 통과를 주장하지 않는다")과 운영 규칙에 따라 그 경로를 취하지
않는다. 이 사실을 명시하는 이유는, "시스템이 막아준다"는 잘못된 안전감에 기대면 안 되기
때문이다 — 이 요구사항의 진실성은 전적으로 제출자 규율에 달려 있다.

### (c) 정직한 제출은 손실만 낳는다

`satisfied:false`로 제출하면 goal 기관이 확정 반려하고, 루프 iteration이 `1 → 2/5`로
소모되며 원장에 rejected run이 하나 더 쌓인다. 교정 수단이 없는 상태에서 반복하면
5회 소진 후 루프가 `exhausted`가 된다. 실익이 없어 보류했다.

### (d) 교정 자체가 되돌릴 수 없는 공개 변경이고, 현재 freeze 대상이다

슬러그 이관은 구 URL을 **영구 404**로 만든다. 또한 팀 근본원인 보고서는
"OS/자격증명 분리가 완료되기 전까지 콘텐츠 생성·자동 발행 freeze 유지"를 명시했고,
`nova-duplicate-absence-guard`가 PM2에서 `online`으로 가동 중이다(2분 주기 재검증).
승인 없이 단독 실행하지 않았다.

## 6. 성능테스트 증거 (이번 실행)

`npm run test:verification` → **exit `0`**, durationMs `2411`

- `verification-authority`: 28 assertions passed (claim-only, stale draft, thin content, 5/6, 6/6, subject binding, single-use, tamper detection, direct file hash, active-scope denominator)
- `verification-loop`: start/attempt/continue/complete/exhausted/reject 전 시나리오 통과
- `verification-http`: `unverified=409, six-of-six=approved, completion=200, replay=409, UI-missing=409, UI-bundle=200`
- `verification-loop-http`: `attempt=200/iteration-2, exhausted=200, terminal-reuse=409`
- `verification-readiness-http`: `scopeRegistryReady=false, completion=409`

로그: `verification-suite.log` (sha256 `62a980ef…2f83301b`)

## 7. 반시드 루프 상태

| 항목 | 값 |
|---|---|
| status | `action_required` |
| currentIteration | `1` / max `5` |
| latestRunId | *(빈 값)* |
| attempts | **0** (`verification_loop_attempts` 0행) |
| remediation action | `vaction_22b6da754cb60b111480c17969dcaa9f` / institution `goal` / status `pending` |
| completionEventBound | `false` |

**형제 루프**: 같은 task_id에 열린 루프는 **이 1건뿐**(쿼리 1행). 루프는
`(task, company, team, source_actor_id)` 단위이므로 제출 시 `actorId`는
`sns-blog-publisher`로 고정해야 한다.

**혼동 주의**: 동일 게시물의 *다른* task `pub_358633405030996903`
(team_content-quality, actor `sys_auto`)은 별개 루프 `vloop_a246b6cc`로 이미
`completed`(6/6). **이는 본 감사 대상 루프와 무관하며 통과 근거가 될 수 없다.**

## 8. 교정 지시 디스패치 상태

`vdir_d9ed731b-b4ea-4086-9227-1e8b1b7d9d64` — status `dispatched`, `attempt_count` **12**,
`last_error` 없음, updated `2026-07-30T20:36:29Z`. 이전 감사 시점(attempt 10, `queued`,
`last_error="NCO audit task remained assigned beyond 45 minutes"`) 대비 디스패치 자체는
회복됐다. 그러나 12회 반복 디스패치는 **동일 지시가 실행 불가 조건에 부딪혀 재발행되고
있다**는 신호다 — 승인 결정 없이는 13회차도 같은 결과가 된다.

## 9. 남은 실패와 차단 해제 조건 (사용자 결정 필요)

| # | 미해결 | 상태 |
|---|---|---|
| 1 | `material-permalink-integrity` — 공개 permalink에 `1200month` 잔존 | **차단** |

해제하려면 아래 3가지 결정이 필요하다. 이전 감사에서 동일하게 요청했으나
이번 지시에도 답이 포함되지 않았다.

1. **라이브 permalink 이관을 진행할 것인가?** (구 URL 영구 404 + 색인·유입 손실 감수, 발행 freeze 예외 승인 포함)
2. **새 슬러그를 무엇으로 할 것인가?** (제안: `how-to-validate-an-ai-assisted-side-hustle.html` — 현재 공개 제목과 일치)
3. **구 URL → 신 URL 301 리다이렉트를 설정할 것인가?**

추가로, §4에 따라 **이 작업은 API로 수행할 수 없다.** 승인되더라도 실행 경로는 둘 중 하나다:

- (A) Blogger 웹 UI 로그인 세션에서 사람이 직접 수행 (초안 전환 → 커스텀 permalink → 재발행)
- (B) 브라우저 자동화 + 유효 Google 로그인 세션 확보 후 수행

**승인 없이 대안으로 취할 수 있는 조치는 없다.** 게시물 삭제 후 재발행은 post ID가 바뀌어
`recovery-queue.yaml`의 `canonical_draft_id` 7건 정합성과 duplicate-absence guard를 깨뜨린다.

## 10. 증거 경로와 SHA-256

디렉터리: `evidence/audit-sns-remediation-20260731-c2/`

| 파일 | SHA-256 |
|---|---|
| `live-358633405030996903.html` | `040b371aa4b534c8faab5e5de3eaadd2368dfcdb947f3eb1380db8622f4dc2b8` |
| `publication-verification.json` | `4f43b40dabd7a4b6ff0ca44e37ba45438e7d0d9a9cc0da09d7f85ef10933d501` |
| `blogger-api-permalink-writability.json` | `6a7ef2243a1c07d04889e0752b3cda7e63b28e6a88aa886fda5bec4ff07c4848` |
| `verification-suite.log` | `62a980efe757abf0ee74177b349bdc318d74d3f63b32080cd582f20c2f83301b` |
| `loop-detail.json` | `e0870e4facf6c80e1e9733d9ee48a2868f3dd166c7d38d245736a2ae0b96e887` |
| `task-runs.json` | `fe68f44d421d0bf19742ee6a0edfb851f52dbf2f4fe82797be23fac50f65c58b` |
| `remediation-action.json` | `450316eb20096ded006751a55c08140c419ec0c9909d68dd1c1aa0c887c655bc` |
| `loop-attempts.json` | `50a8e4efff0a11460b7beeb746e76c48de2aec33f2d43560bc529587adfa3319` |

목록 파일: `SHA256SUMS.txt`
외부 참조: `nova-sns/data/quality-recovery/2026-07-31/publication-verification.json` (원본)

## 11. 이번 감사가 원장에 남긴 변경

- Nova-AX DB **쓰기 없음** — 새 run·receipt·loop·directive를 생성하지 않았다.
- Blogger **쓰기 없음** — GET만 수행.
- 로컬 파일 생성만: 위 증거 디렉터리 + `nova-sns/.../2026-07-31/publication-verification.json`(신규, 덮어쓰기 아님).
