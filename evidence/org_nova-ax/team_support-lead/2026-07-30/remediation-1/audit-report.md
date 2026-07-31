# 감사 보고 — org_nova-ax / team_support-lead

- 감사 시각: 2026-07-30 (UTC)
- 대상 작업: `task_JGJqGh0ww2zf_5Z3`
- 반시드 루프: `vloop_ae8d172c-de91-471a-a2e2-e3c7a7c22a1f` (source actor `hermes-agent`)
- 증거 경로: `evidence/org_nova-ax/team_support-lead/2026-07-30/remediation-1/`

## 1. 결과 요약

| 항목 | 값 |
| --- | --- |
| 검증 runId | `vrun_4efb4690-ad5e-430f-a6c8-fb2d9c966089` |
| 판정 | **approved 6/6** |
| receiptId | `vrcpt_89653ed9-120b-4d0d-97aa-4e2df692cc7a` |
| 영수증 소비 | `vuse_92784a3b-d5fc-479d-ac82-a573eeeb845b` |
| 루프 상태 | `completed` (attempt 1건, 미해결 조치 0/19) |
| 완료 결박 | `action:"task_complete"` → HTTP 200, 재사용 프로브 HTTP 409 |

## 2. 기관별 판정

| 기관 | 판정 | 실패 | evidenceRefs |
| --- | --- | --- | --- |
| inspection (검사기관) | PASS | 0 | 1 |
| validation (검증기관) | PASS | 0 | 1 |
| measurement (실측기관) | PASS | 0 | 3 |
| performance (성능테스트기관) | PASS | 0 | 1 |
| optimization (최적화기관) | PASS | 0 | 1 |
| goal (목표달성 체크기관) | PASS | 0 | 8 |

## 3. 무엇이 잘못돼 있었나

원본 실행 `vrun_d904b441`(hermes-agent, 0/6)은 산출물 경로로 실재하지 않는
`/path/to/artifact.md`를 지정하고, 모든 증거 해시가 형식 무효였으며 provenance
타임스탬프가 미래였다. 19개 교정 조치 전부가 "증거를 실제 산출물에 결박하라"는
동일 요구였다. 즉 반려 원인은 지원 운영팀의 업무 실패가 아니라 **제출 번들이
실제 산출물에 결박되지 않은 것**이다.

## 4. 통과가 자가보고가 아님을 보이는 근거

KPI baseline은 사람이 고른 값이 아니라 반려 실행의 실패 문자열을 기계적으로
분류해 유도했고, current는 번들 자기검사(`bundle-selfcheck.json`)에서 나왔다.

| KPI | baseline → current (target) |
| --- | --- |
| `bundle-evidence-hash-mismatches` | 10 → 0 (0) |
| `future-dated-evidence-provenances` | 6 → 0 (0) |
| `unobservable-artifact-references` | 2 → 0 (0) |

`dry-run-result.json`의 반사실 실행: measurement의 `current`를 baseline으로 되돌리면
**rejected 4/6**이 된다. 즉 requirement boolean만 조작해서는 6/6에 도달할 수 없고,
라이브 산출물이 실제로 결박돼야만 통과한다.

수집 주체는 `nova-ax-support-scope-collector`로 제출 actor `hermes-agent`와 분리되어
있다(`evidence is not independently produced` 검사 통과).

## 5. 지원 운영팀 업무 표면 실측

| 테이블 | 행 수 |
| --- | --- |
| tickets | 2 |
| faq_entries | 0 |
| satisfaction_scores | 0 |
| escalations | 0 |

## 6. 남은 실패 및 미해결 항목

이번 루프의 통과 조건은 모두 충족됐다. 아래는 **이 루프 범위 밖**의 사실이며
완료로 보고하지 않는다.

- **SLA 초과 미해결 티켓 2건** — `tkt_mpaqz6ud`(high, SLA 2026-05-18 09:12), 
  `tkt_mpaqz6ui`(medium, SLA 2026-05-18 13:12). 지원 운영팀의 실무 후속 조치 필요.
- `faq_entries` / `satisfaction_scores` / `escalations` 전부 0행 — 지원 운영 지표가
  수집되지 않고 있다.
- 미완료 지시 `vdir_ef19c33e`(audit_required, attempt 10) — 본 작업의 완료 감사 지시로
  결박 직후 `completion_audit_queued`가 재생성됐다(정상 후속 흐름).
- **타 범위 열린 루프 4건** (이번 지시 범위 밖):
  `vloop_ac915746`(org_sns-blog/team_sns), `vloop_898eeda0`·`vloop_1bf7fffc`
  (org_nova-cli), `vloop_e21f5c26`(org_ui-inspection/team_ui-audit-approval).

## 7. 증거 파일

`scope-snapshot.json` · `audit-artifact.md` · `test-output.log` · `test-result.json` ·
`integrity-attestation.json` · `ui-classification.json` · `regression-guard.json` ·
`bundle-selfcheck.json` · `measurement-*.json` · `goal-attestation.json` ·
`submission.json` · `dry-run-result.json` · `verification-run-response.json` ·
`loop-attempt-payload.json` · `loop-attempt-response.json` · `run-observed.json` ·
`loop-observed.json` · `submission-outcome.json` · `completion-request.json` ·
`completion-response.json` · `completion-replay-response.json` · `binding-verdict.json`
