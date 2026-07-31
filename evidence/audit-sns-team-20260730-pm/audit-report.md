# Nova-AX 정기 감사 보고 (재실행) — org_sns-blog / team_sns

- companyId: `org_sns-blog`
- teamId: `team_sns`
- auditVerdict: **`BLOCKED_NOT_COMPLETED`**
- newVerificationRunSubmitted: `false`
- newReceiptId: `null`
- 이전 감사: `evidence/audit-sns-team-20260730/audit-report.md` (동일 판정)
- 변화: **없음** — 차단 원인이 이전 감사 이후 그대로 유지됨(신선 재관측으로 확인)

## 1. 작업 보고 수신 현황 (최우선 목표 항목)

team_sns 범위의 작업 보고는 **8/8 전건 Nova-AX에 수신·심사 완료**됐다. 미수신·미제출 작업은 0건이다.

DB 대조: `activity_log`의 team_sns task_id 집합 ⊖ `verification_runs`의 task_id 집합 = **공집합**.

| 항목 | 값 |
|---|---|
| 수신된 작업 보고 | 8 |
| 심사 완료 | 8 (approved 7 / rejected 1) |
| 미수신 | 0 |
| 소비된 영수증 | 7 |

즉 "수신 의무"는 충족, "6/6 통과"는 1건 미충족.

## 2. 범위 검증 상태 (DB 직접 조회, T1)

| 항목 | 값 |
|---|---|
| total runs | 8 |
| approved | 7 |
| rejected | 1 |
| 열린 반시드 루프 | 1 (`vloop_ac915746-8541-4cf3-b73f-c180cb475c69`) |
| 루프 status | `action_required`, iteration 1/5, **attempts 0** |
| 루프 action | `vaction_22b6da754cb60b111480c17969dcaa9f` — `pending` |

증거: `scope-runs.txt`, `scope-loops.txt`, `loop-detail.json`

## 3. 미해결 검증 실행

- runId: `vrun_1f51380e-48a3-4f55-a353-71d32583c7ec`
- taskId: `sns-blog-publish-358633405030996903-20260730`
- actorId: `sns-blog-publisher`
- status: `rejected`, passedInstitutions **5/6**, receiptId `null`
- 유일 실패: `goal` 목표달성 체크기관 — `material-permalink-integrity is not satisfied`
- 나머지 5개 기관(inspection·validation·measurement·performance·optimization) 전부 approved

## 4. 신선한 독립 기계 증거 — 공개 산출물 직접 재관측

canonical 7건 전부 공개 HTTP GET으로 이번 감사에서 새로 관측했다(자기보고 미사용).

| postId | HTTP | bytes | slug | 근거없는 수익주장 |
|---|---:|---:|---|---:|
| 6772014054014784875 | 200 | 135933 | roth-ira-vs-401k-explained-tax-strategy.html | 0 |
| 8175326543191535666 | 200 | 136885 | the-complete-s-500-investing-guide.html | 0 |
| 2105630616789044400 | 200 | 140471 | the-complete-guide-to-fire-movement_0735419363.html | 0 |
| **358633405030996903** | 200 | 137443 | **how-to-turn-chatgpt-into-1200month-side.html** | **21** |
| 6047368069300453881 | 200 | 134836 | the-2026-best-passive-income.html | 0 |
| 3394211178661849875 | 200 | 135731 | the-2026-bitcoin-investment-strategy.html | 0 |
| 224134937926692968 | 200 | 136613 | defi-explained-simply-banking-without.html | 0 |

차단 산출물 정밀 분석 (`post-358633405030996903.html`, sha256 `4b1c007f…b2b330d08`):

- 본문 수익 문구 `$1,200` / `1,200/mo`: **0건** — 본문 교정은 완료됨
- 공개 제목: `How to Validate an AI-Assisted Side Hustle Before You Scale It` — 교정 완료
- `1200month` 잔존 21건: **전량 permalink URL 문자열** — `rel=canonical` 1, `og:url` 1, `rel=bookmark` 1, 공유/메타 링크 18
- 즉 실패 원인은 콘텐츠가 아니라 **불변 permalink 슬러그 단 하나**

## 5. 성능테스트 증거 (이번 실행)

`npm run test:verification` → **exit 0**

- `verification-authority`: tests 22 / pass 22 / fail 0, 28 assertions
- `verification-loop`: start/attempt/continue/complete/exhausted/reject 전 시나리오 통과
- `verification-http`: `unverified=409, six-of-six=approved, completion=200, replay=409, UI-missing=409, UI-bundle=200`
- `verification-loop-http`: `attempt=200/completed`, `exhausted=200`, `terminal-reuse=409`
- `verification-readiness-http`: `scopeRegistryReady=false, completion=409`

로그: `verification-suite.log` (sha256 `bdc9c760…7fc06313`)

## 6. 새 검증 실행을 제출하지 않은 이유 (코드 근거)

`src/core/verification-authority.ts:1745-1747` — `goal` 기관은 제출자가 보내는
`requirements[].satisfied`를 그대로 결정론적 판정한다:

```ts
for (const requirement of submission.requirements) {
  if (!requirement.satisfied) goalFailures.push(`${requirement.id} is not satisfied`);
```

실제 permalink가 미교정인 현재:

- `satisfied: false` 제출 → 확정적으로 다시 5/6 거부. 루프 iteration만 1→2/5 소모(순손실)
- `satisfied: true` 제출 → **허위 보고**. 지시의 제약("자가보고·자체 주장으로 통과 주장 금지") 정면 위반

따라서 제출하지 않았다. 이는 감사 회피가 아니라 지시의 제약 조건 준수다.

## 7. 차단 해제에 필요한 조치 — 사용자 승인 필요

교정 경로가 **전부 되돌리기 어려운 외부 변경**이라 지휘관 단독 판단으로 실행하지 않았다.

| 경로 | 상태 | 외부 영향 |
|---|---|---|
| Blogger API `PATCH posts/{id}` 로 `url` 변경 | 이전 감사에서 실측: 요청 수락되나 `url` 무시(읽기전용) | — |
| Blogger API `POST posts?isDraft=true` | 이전 감사에서 실측: `403 PERMISSION_DENIED` | — |
| **Blogger 웹 UI 자동화** (초안 되돌리기 → Custom Permalink → 재발행) | 유일한 잔존 경로 | 공개 URL 변경, 구 URL 404, 유입·색인 손실 |
| 게시물 삭제 후 재발행 | 가능 | 위와 동일 + 콘텐츠 일시 소실 |
| 현상 유지 | — | 해당 1건 영구 5/6 |

※ 위 API 실측 2건은 **이번 실행에서 재검증하지 않았다**(변경 요청은 쓰기 작업이라 승인 없이 재시도하지 않음). 이전 감사 실측값을 인용한 것이다.

**필요한 결정 3가지**

1. 라이브 permalink 이관을 진행할 것인가
2. 새 슬러그를 무엇으로 할 것인가 (예: `how-to-validate-an-ai-assisted-side-hustle.html`)
3. 구 URL → 신 URL 301 리다이렉트를 설정할 것인가

## 8. 회사 전체 맥락 (org_sns-blog, 범위 외 참고)

| team | total | approved | rejected | 열린 루프 |
|---|---:|---:|---:|---:|
| team_content-strategy-2026 | 14 | 5 | 9 | 1 |
| team_content-quality | 10 | 3 | 7 | 4 |
| **team_sns** | **8** | **7** | **1** | **1** |
| company-scope | 1 | 1 | 0 | 0 |

회사 전체로는 열린 루프 6건. 본 감사 범위(team_sns)는 그중 1건이다.

## 9. 증거 경로와 SHA-256

디렉터리: `evidence/audit-sns-team-20260730-pm/`

| 파일 | SHA-256 |
|---|---|
| `verification-suite.log` | `bdc9c760bdf58596f2761b203871d37609095a53b367c252efa9344a7fc06313` |
| `live-artifact-observation.txt` | `7282fdac649dc571a760c3d7f71536afe2fbfb1d4f54259a2d1695e1afe963b5` |
| `loop-detail.json` | `bd0bc86e9e07d815daa9953a9e4fedd7d37c11df56e13c4c343486d07fdeed0a` |
| `oversight-scope.json` | `82a2696910a0cb0d6d5e0119c73ddf476f39d4aabb38e5f551050d46b62c2da1` |
| `rejected-run.json` | `3981dcc8216c3a5c55a3681db272d03453cb7fdfa69430c6563037eccfe1e444` |
| `scope-runs.txt` | `ebf4676f1c2191e7b879d073b4b356fd2f2f19239006552b10736be568549df7` |
| `scope-loops.txt` | `8d5b829e6291650454849e544dfe03a193458fdb2ff24afc1e660c5ffed6e773` |
| `post-358633405030996903.html` | `4b1c007f8794a1845d964888335e1c070b189a3bdb7162e17755befa2b330d08` |

## 10. 완료 조건 대비 현황

| # | 조건 | 상태 |
|---|---|---|
| 1 | 근거없는 수익 문구 없는 새 공개 permalink가 HTTP 200으로 관측 | ❌ |
| 2 | 같은 task/company/team/actor의 새 실행이 `6/6 approved` | ❌ (미제출) |
| 3 | 새 `goal` evidenceRefs가 requirement SHA-256 포함 | ❌ |
| 4 | loop attempt 후 loop `completed` + 새 receipt 1회 소비 | ❌ (attempts 0) |

**1~4 모두 미충족. 완료 아님.** 조건 1이 사용자 승인에 종속되어 있고, 1이 풀리면 2~4는 자동 연쇄 가능하다.
