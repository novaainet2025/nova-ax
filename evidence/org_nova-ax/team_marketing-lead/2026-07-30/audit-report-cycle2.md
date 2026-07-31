# Nova-AX 정기 감사 보고 — org_nova-ax / team_marketing-lead (cycle 2)

- 회사: `org_nova-ax`
- 팀: `team_marketing-lead` (마케팅 운영팀)
- 검증 작업: `task_6ri7yR6wsyJxciMd` (`audit_required` directive 등록 taskId)
- 신규 검증 run: `vrun_5345cd06-ca59-4321-b96e-98d3b96a24c9`
- 판정: `approved` (`6/6`)
- receiptId: `vrcpt_8dbdb8ff-145e-42b0-965a-bfaffbcf214e`
- evidenceDigest: `5ef7e5319fc38c8598cce9b140905d00aa9db1310ff2182605b2b2866900d560`
- 제출 시각: `2026-07-30T09:00:17.447Z`
- 전송 경로: HTTP `POST http://127.0.0.1:6300/api/verification/runs` (직접 DB 주입 아님)

## 기관별 판정

| 기관 | passed | failures | evidenceRefs |
|---|---|---|---:|
| 검사기관 (`inspection`) | true | 없음 | 1 |
| 검증기관 (`validation`) | true | 없음 | 1 |
| 실측기관 (`measurement`) | true | 없음 | 2 |
| 성능테스트기관 (`performance`) | true | 없음 | 1 |
| 최적화기관 (`optimization`) | true | 없음 | 1 |
| 목표달성 체크기관 (`goal`) | true | 없음 | 5 |

`verification_runs.results_json` 실행에서 6개 기관 모두 `passed=true`, `failures=[]`로 직접 재조회 확인.

## 감사한 실제 산출물

기계 수집기(`marketing-lead-evidence-collector`)가 파일시스템과 `nco.db`에서 직접 수집. 자가보고·작업일지·LLM 주장은 입력으로 사용하지 않음.

| 항목 | 값 |
|---|---:|
| 카탈로그된 실산출물 파일 | 40 |
| 총 바이트 | 109,844 |
| 총 한글 문자 | 24,929 |
| `nco.db work_reports` 행 | 44 |
| `submitted` + 본문 비어있지 않음 | 27 |
| `missed` (본문 0바이트) | 17 |
| 구분 보고일자 | 22 |

산출물 유형: `team-runner-report` 22, `team-runner-pointer` 1, `role-report` 7, `dated-role-report` 6, `role-doc` 3, `team-doc` 1.

## 독립 기계 검증

- 명령: `node --test verify-evidence.test.mjs`
- exit code: `0`
- 테스트: `9 passed`, `0 failed` (duration 100.2ms, 제출 실행 wall clock 152ms)
- 출력 SHA-256: 감사 결과 파일 `audit-submission-result.json`의 `testOutputHash`
- 검사 내용: 40개 파일 전수 재해시·바이트 재측정·한글자수 재계산, `work_reports` 44행 전수 본문 해시 재계산, 파일시스템↔DB 교차검증 재산출, 상위 집계 재계산
- 음성 대조군 2건: (a) 1바이트 변조 시 해시 불일치 검출, (b) 부재 경로 관측 실패 — 검출기가 무력화된 상태로 통과할 수 없음을 보장

## 실측 지표 (실측기관·최적화기관 근거)

| 지표 | baseline | current | target | 방향 | 달성 |
|---|---:|---:|---:|---|---|
| `cataloged-marketing-lead-deliverables` | 2 | 40 | 3 | higher_is_better | 예 |
| `db-grounded-submitted-work-reports` | 0 | 27 | 1 | higher_is_better | 예 |

baseline은 직전 cycle 1 감사(`vrun_375dc3d5`)의 `audit-artifact.json`이 실제로 카탈로그한 산출물 2건 / DB 근거 0행을 그대로 인용한 실측치다.

## 완료 이벤트 결박 및 영수증 단일 사용

- 완료 이벤트 ID: `axevt_marketing_lead_audit_cycle2_7110e392-c8d4-4b0f-94d0-20647e52b3c5`
- action: `task_complete`, HTTP 200
- receipt 소비: `vuse_8e5a0b30-3d2a-4ab7-b07f-00bc1dd7f8c7` @ `2026-07-30T09:00:17.454Z`
- 감사 이벤트: `verification_approved` → `completion_accepted`
- **단일 사용 음성 대조군**: 동일 receiptId 재사용 시도 → HTTP 409 `verification receipt has already been consumed`. 이 시도로 `verification_audit`에 `completion_rejected` 2행(`2026-07-30T09:00:41`)이 의도적으로 기록되었다. 실패가 아니라 재사용 차단이 실제로 작동함을 보인 통제된 대조군이다.

## 반시드 루프 상태

- 스코프 내 loop: `vloop_2a8ad0a3-b515-46c2-8de6-25d8ccaeb388` — `status=completed` (cycle 1에서 종결)
- 열린 loop(`action_required`/`resubmitted`): **0건**
- pending remediation action: **0건**
- 따라서 이번 cycle에서 새로 생성하거나 완료해야 할 loop attempt는 없다.
- directive: `audit_required` `completed`, `remediation` `completed`

## 남은 실패와 운영 관찰 사항

검증 실패: **0건**. 아래는 감사 실패가 아니라 팀 운영 지표로 기록한다.

1. **미제출 슬롯 17건** — `work_reports` 44행 중 17행이 `status=missed`, 본문 0바이트. 제출률 27/44 = 61.4%.
2. **데이터 정합성 이상 없음** — `submitted` 27행 전부 본문 비어있지 않고 한글 본문 보유. "제출됨인데 본문 없음" 유령 행 0건.
3. **파일 영속화 100%** — 제출 실적이 있는 17개 일자 전부 `team_marketing-lead-<date>.md` 실파일 존재. 러너 파일이 없는 2개 일자(`2026-07-11`, `2026-07-14`)는 해당 일자 4개 슬롯 전부 `missed`라 생성될 산출물 자체가 없었던 정상 케이스다.

## 증거 경로

- 제출 아티팩트(관측 대상): `/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_marketing-lead/2026-07-30/marketing-lead-audit-bundle-cycle2.json` (33,234 B, sha256 `06e05fe896f798e21c297269e4a64412b0b71646db7b207958b54bf285dd5dc2`)
- 수집기: `/Users/nova-ai/project/nco/data/nova-ax-audit-staging/org_nova-ax/team_marketing-lead/2026-07-30/collect-evidence.mjs`
- 독립 검증 스위트: `.../verify-evidence.test.mjs`
- 스위트 출력: `.../verification-suite.log`
- 제출 페이로드: `.../verification-submission.json`
- 제출 결과: `.../audit-submission-result.json`
- 지상 진실 DB: `/Users/nova-ai/project/nova-ax/db/nova-ax.db`, `/Users/nova-ai/project/nco/db/nco.db`

Evidence Tier: **T1** — 파일 내용·SHA-256 재계산·HTTP 응답 본문·SQLite 실행 직접 확인.
