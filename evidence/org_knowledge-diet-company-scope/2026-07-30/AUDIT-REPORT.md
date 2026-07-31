# org_knowledge-diet / company-scope — 6기관 검증 감사 보고 (2026-07-30)

- 지시: `task_I1wS2tVB0I1pTytl` / directive `vdir_32bdf6e8-6908-403a-88fe-f5e3f0fbbbdb`
- runId: `vrun_41466292-a285-4da0-8941-1edff5410e1e` — **approved 6/6**
- receiptId: `vrcpt_3464a763-3b9a-4176-92e8-7fae7e364887` — 소비 완료 (event `431635c9-1c0b-468d-8462-e4811f79f24e`)
- actorId: `claude-code` (영수증 주체 = 완료 이벤트 agentId)

## 기관별 판정

| 기관 | 판정 | evidenceRefs | 실패 |
|---|---|---|---|
| 검사기관 (inspection) | PASS | 1 | 없음 |
| 검증기관 (validation) | PASS | 1 | 없음 |
| 실측기관 (measurement) | PASS | 1 | 없음 |
| 성능테스트기관 (performance) | PASS | 2 | 없음 |
| 최적화기관 (optimization) | PASS | 1 | 없음 |
| 목표달성 체크기관 (goal) | PASS | 4 | 없음 |

## 제출된 기계 증거

산출물(artifact): `company-scope-audit-report.json`
sha256 `474bd6bce511d6e1aed114d05d229d1e9086c0926ccb2e4311ee17f938fd12cd`

- `work-product-observation.json` — KD 실제 산출물 14건 직접 재관찰 (14/14 present·non-empty·draft marker 0). 팀 러너 일일 산출물 6건, 개선 사이클 증거 4건, 라이브 캡처 2건, 회사 조직설계 소스 1건, 회사 charter 커버리지 체크리스트 1건. **NCO `REPORTS/*.md`와 `work_reports` 본문은 작업일지이므로 증거 집합에서 제외.**
- `company-kpi-measurement.json` — nco.db / nova-ax.db SQLite 실측
  - `kd_company_work_products_reobserved` 0→14 (target 14, met)
  - `kd_company_completed_tasks` 32→34 (target 32, met, Δ+2)
  - `kd_company_task_failures_24h` 0→0 (target 0, met) — 152건 실패는 전부 07-24~07-27 구간, 최근 48시간 신규 실패 0
  - `kd_company_submitted_work_reports` 18→21 (target 18, met, Δ+3)
- `performance-test-runs.json` — 실행된 테스트 2건, 모두 exit 0
  - `npx vitest run src/core/organization-design-audit.test.ts` → 5 passed, exit 0
  - KD JSON 산출물 무결성 파싱 테스트 → exit 0
- `optimization-regression-guard.json` — 승인 회귀 0, 음수 KPI delta 0, 24h 실패 증가 없음
- `independent-integrity-attestation.json` — 별도 프로세스가 artifact 해시 재계산 + 산출물 14건 해시 전건 재검증 (mismatch 0)
- `goal-attestation.json` — 요구사항 5건을 원시 증거 본문에서 독립 재도출, collector와 불일치 0

## 반시드(remediation) 루프

`verification_loops WHERE company_id='org_knowledge-diet'` → **0건**. 열린 루프가 없어 loop attempt 제출 대상이 없었고, 이번 실행은 즉시 6/6 approved로 종결됨.

## 남은 실패 / 미검증

- `team_hr-incubator-2026-w30`, `team_kd-quality-hygiene` 두 **팀 스코프**는 여전히 `unverifiedScopeQueue`에 있고 각각 directive `vdir_7eefa7f0`, `vdir_e3472bfe`가 dispatched 상태. 이번 지시 범위(회사 자체)가 아니므로 미수행.
- `GET /api/verification/runs/:id`는 소비 후 `receiptId: null`을 반환 — 영수증 존재·소비는 `verification_receipts` / `verification_receipt_consumptions` row로 확인.

## 증거 경로

`/Users/nova-ai/project/nova-ax/evidence/org_knowledge-diet-company-scope/2026-07-30/`
