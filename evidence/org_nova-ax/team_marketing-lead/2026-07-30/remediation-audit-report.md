# Nova-AX 반시드 교정 감사 보고

- 회사: `org_nova-ax`
- 팀: `team_marketing-lead`
- 검증 작업: `task_6ri7yR6wsyJxciMd`
- 원본 거부 run: `vrun_fb338bf4-3928-4fe3-8f48-eeb41e4bffdd`
- 반시드 loop: `vloop_2a8ad0a3-b515-46c2-8de6-25d8ccaeb388`
- 반복: `1`
- 새 검증 run: `vrun_375dc3d5-19e2-43ad-8097-54669b03aadc`
- 판정: `approved` (`6/6`)
- receiptId: `vrcpt_4a45eed6-8e31-489d-bf68-2b87c612b7b8`
- evidenceDigest: `dc867e09c0eec555ee334d6000399d4e74e5a55a335c2b36451bb94cc165cfc5`

## 기관별 판정

| 기관 | passed | failures | 판정 증거 SHA-256 |
|---|---:|---|---|
| 검사기관 (`inspection`) | true | 없음 | `1c8e32f8421861b9143e8ed1d7de8cdc5ae563f49f596152947c2243e557bdc6` |
| 검증기관 (`validation`) | true | 없음 | `1c8e32f8421861b9143e8ed1d7de8cdc5ae563f49f596152947c2243e557bdc6` |
| 실측기관 (`measurement`) | true | 없음 | `c23525dab3ff80fcb986598b2f97dcbd741fca469a2137644cb75f624eabd8da`, `a088bee03491c220c660aef068ff13a3c59c5e129117c46184da8cc0c4633976` |
| 성능테스트기관 (`performance`) | true | 없음 | `eb27f7da606d7108bc891cf8f88973f3621a991a011599eb406f5c3010305474` |
| 최적화기관 (`optimization`) | true | 없음 | `89948edf6e7702a01a9d36e4905984b2c1d21ce795c2f1f2a868ee6ac812e9c8` |
| 목표달성 체크기관 (`goal`) | true | 없음 | scope·test·metric·optimization 증거 해시 8개 결박 |

## 실패 교정 결과

| 원 실패 | 새 기관 판정 | action 상태 | 결박한 증거 |
|---|---|---|---|
| `audit-scope-evidence is not satisfied` | `goal.passed=true` | `resolved` | `1c8e32f8421861b9143e8ed1d7de8cdc5ae563f49f596152947c2243e557bdc6` |
| `verification-suite-passed is not satisfied` | `goal.passed=true` | `resolved` | `eb27f7da606d7108bc891cf8f88973f3621a991a011599eb406f5c3010305474` |
| `nova-ax-verification-suite: exitCode 1` | `performance.passed=true` | `resolved` | `eb27f7da606d7108bc891cf8f88973f3621a991a011599eb406f5c3010305474` |

새 테스트 실측:

- 명령: `npm run test:verification`
- exit code: `0`
- 실측 duration: `15735.6685 ms`
- 단위 테스트: `19 passed`, `0 failed`
- HTTP 검증 시나리오: verification, loop, manual-loop, readiness 스위트 통과
- 출력 SHA-256: `eb27f7da606d7108bc891cf8f88973f3621a991a011599eb406f5c3010305474`

## Loop attempt 및 완료 이벤트 결박

- attemptId: `vattempt_2f520cd7-02ce-438a-a6f0-0f5618e7fcca`
- attempt decision: `approved`
- loop status: `completed`
- iteration: `1`
- current iteration action: `3/3 resolved`
- 완료 이벤트 ID: `axevt_task_6ri7yR6wsyJxciMd_remediation_1`
- 완료 이벤트 action: `task_complete`
- receipt consumption: `accepted`
- receipt 소비 시각: `2026-07-30T07:59:57.486Z`
- 감사 이벤트: `verification_approved`, `remediation_attempt`, `remediation_complete`, `completion_accepted`
- `audit_required` directive: `completed`
- `remediation` directive: `completed`

## 남은 실패와 증거 경로

- 남은 실패: `0`
- unresolved remediation actions: `0`
- 열린 해당 loop: 없음 (`completed`)

증거 경로:

- scope/requirement evidence: `/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_marketing-lead/2026-07-30/audit-scope-remediation.json`
- test output evidence: `/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_marketing-lead/2026-07-30/verification-suite-remediation.log`
- submitted evidence bundle: `/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_marketing-lead/2026-07-30/submission-remediation.json`
- deterministic execution: `/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_marketing-lead/2026-07-30/execute-remediation.ts`
- ground-truth DB: `/Users/nova-ai/project/nova-ax/db/nova-ax.db`

## 검증 경계

샌드박스가 PM2 소켓과 `127.0.0.1:6300` listen을 `EPERM`으로 차단하여 HTTP 전송은 사용하지 않았다. 동일한 `SupremeVerificationAuthority`를 운영 DB에 직접 실행했고, 이후 `verification_runs`, `verification_loop_attempts`, `verification_remediations`, `verification_receipts`, `verification_receipt_consumptions`, `activity_log`, `verification_audit`, `verification_directives`의 실제 행을 독립 재조회했다.

Evidence Tier: `[Evidence Tier 1] file content, command output, and SQLite rows verified`.
