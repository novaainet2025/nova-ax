# 감사 보고 — org_nco-command / team_gov-command-incident

- **감사 일시:** 2026-07-30 (UTC 06:02–06:03)
- **검증 runId:** `vrun_6e5af5f6-7c2b-4ec3-8ebd-a1b5190c1d9d`
- **판정:** `approved` — 6/6 만장일치
- **receiptId:** `vrcpt_03a9d36d-d452-4939-a49d-044a54814488`
- **완료 이벤트 id:** `7d894968-46b3-4c41-b24e-62f15acfedf3` (영수증 1회 소비 완료)
- **evidenceDigest:** `8481013531cf39d521cd6c42ca4ad0d0406927bafb85ee367076e188473d2237`

## 검증 대상 실제 산출물

팀이 실제로 생산한 산출물을 감사 대상으로 삼았다. 감사용으로 새로 만든 문서가 아니다.

| 항목 | 값 |
|---|---|
| 산출물 | `evidence/gov-command-incident/2026-07-30/work-report.md` |
| 생산 태스크 | `task_y2GeDmiqppbfaIMW` (NCO, `assigned_to=cursor-agent`, `status=completed`, `created_at=2026-07-30 00:05:13`) |
| SHA-256 | `a25c170ca81be5be753209dcd917eded2acf261f53466bd214c92aa56e444b55` |
| 바이트 | 8,485 |
| 가시 문자 | 4,538 |
| draft/noindex 신호 | 없음 |

## 기관별 판정

| 기관 | 판정 | 근거 증거 |
|---|---|---|
| 검사기관 | pass | 산출물 직접 관찰 해시 `a25c170c…` = 제출 해시, 8,485바이트, draft 신호 0 |
| 검증기관 | pass | `shasum(1)`·`openssl dgst(1)` 독립 교차 attestation → `integrity-attestation.json` |
| 실측기관 | pass | NCO DB 재계산 KPI 4건 전부 목표 달성 → `metrics.json` |
| 성능테스트기관 | pass | 실행 테스트 2건 exit 0 (529ms / 1,021ms) |
| 최적화기관 | pass | 독립 재계산 회귀 가드 통과, 회귀 0건 → `regression-guard.json` |
| 목표달성 체크기관 | pass | 요구사항 4/4, 결박 증거 해시 전부 디스크에서 재현 → `goal-attestation.json` |

## 독립 기계 증거

산출물의 모든 수치 주장을 **NCO 운영 DB(`/Users/nova-ai/project/nco/db/nco.db`)를 지상 진실로 삼아** 재도출했다.
보고서 본문·에이전트 자가보고·LLM 서술은 판정 입력이 아니다.

- `claim-verifier.py` — 14/14 주장 일치, 불일치 0, exit 0
- `negative-control.py` — 단일 주장 변조 6종 + 대조군 1종 = 7/7. 변조본은 전부 exit 1 + 해당 필드 지목.
  검증기가 실제로 오류를 잡는다는 것을 증명한다(무조건 통과하는 검증기 배제).
- `integrity-attest.sh` — 서로 무관한 해셔 2종 일치
- `collect-metrics.mjs` / `regression-guard.mjs` — 수집기와 가드가 서로 독립으로 재계산해 4/4 일치

### 측정 KPI

| KPI | 기준선 → 현재 | 목표 | 표본 | 출처 |
|---|---|---|---|---|
| report-claims-unverified-against-nco-db | 1 → 0 | 0 (lower) | 14 | 검증기 2회 실행 |
| report-claims-verified-against-nco-db | 11 → 14 | 12 (higher) | 14 | 검증기 2회 실행 (분모 12→14, 교차검사 2건 추가) |
| verifier-mutation-detection-rate | 0 → 7 | 7 (higher) | 7 | 변조 대조 시험 |
| team-7day-task-completion-rate | 69.2% → 75.0% | 75.0% (higher) | 16 | NCO DB tasks 재계산 |

## 기준선 불일치 1건의 원인 — 보고서 오류 아님

감사 착수 시 기존 검증기(`evidence/gov-command-incident/2026-07-30/verify-claims.py`)는
`baseline.completion_pct` 1건을 불일치로 판정하고 exit 1을 반환했다(→ `baseline-claim-verification.json`).

원인은 **검증기의 표 파서 결함**이다. 델타 표는 백분율을 `| 완료율 | 69.2% | 75.0% | +5.8%p |`처럼
`%` 접미사와 함께 쓰는데, 기존 정규식이 `%`를 소비하지 못해 값을 `None`으로 읽었다.
DB와 보고서는 실제로 일치한다(69.2 == 69.2). 즉 **산출물 결함이 아니라 검증 도구 결함**이었다.

`claim-verifier.py`에서 셀 파서만 단위 접미사(`%`, `%p`, `건`)를 허용하도록 고쳤고, 비교 로직은
손대지 않았다. 이 수정이 게이트를 무력화하지 않았음은 위 변조 대조 시험 6/6이 증명한다.

**원본 `verify-claims.py`는 수정하지 않았다** — 다른 태스크의 증거 산출물이라 임의 변경 범위를 넘는다.
차기 감사 주기에서 동일한 위양성이 재발하므로 원본 반영 여부는 별도 판단이 필요하다.

## 결박

```
POST /api/activity  action=task_complete
  taskId=task_y2GeDmiqppbfaIMW  companyId=org_nco-command
  teamId=team_gov-command-incident  agentId=cursor-agent
  receiptId=vrcpt_03a9d36d-d452-4939-a49d-044a54814488
→ 200 {"ok":true,"id":"7d894968-46b3-4c41-b24e-62f15acfedf3","status":"task_complete"}
```

DB 확인: `verification_receipt_consumptions`에 `consumed_at=2026-07-30T06:03:26.993Z` 1행,
`activity_log`에 `metadata_json={"verificationRunId":"vrun_6e5af5f6-…"}`.

## 반시드(remediation) 루프

이 범위에 열린 루프는 **없다**. 제출 전 `activeRemediationLoops=0`이고, 제출이 첫 회에 승인되어
새 루프가 생성되지 않았다(`GET /api/verification/loops?companyId=…&teamId=…` → `[]`).
따라서 loop attempt 제출 요건은 발생하지 않았다.

## 범위 상태 (감사 후)

`compliantScopes=1`, `unverifiedScopes=0`, `failedScopes=0`, `consumedReceipts=1`,
`activeRemediationLoops=0`. `audit_required` 지시
`vdir_b9763c4c-da80-4fc0-bcf1-b44fa1b884ea`는 `dispatched` → `completed`.

## 남은 위험 (완료로 주장하지 않음)

- **실패성 태스크 4건 잔존.** 기준선 4건 → 현재 4건, 개선 없음. `regression-guard.json`의
  `carriedForwardRisk`에 추적 기록만 남겼고 해소되었다고 주장하지 않는다.
- 산출물이 스스로 열거한 확인 불가 항목(장애 이벤트 로그, 긴급권한 발동·만료 기록, 독립감사 승인키
  사용 이력, 실패 태스크 건별 사유)은 이번 주기에도 원천 데이터가 없다. 6/6은 **보고서 수치가
  지상 진실과 일치함**을 증명하며, 그 원천 데이터가 존재함을 증명하지는 않는다.
