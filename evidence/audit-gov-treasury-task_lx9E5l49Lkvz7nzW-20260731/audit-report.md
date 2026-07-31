# Nova-AX 감사 보고서 — task_lx9E5l49Lkvz7nzW

- 회사: org_nco-government
- 팀: team_gov-government-treasury
- 감사 대상: task_lx9E5l49Lkvz7nzW (그 자체가 감사 보고서인 작업, assignee=agy, status=completed)
- 대상의 하위 대상: task_l3ZKql2cff_nge4y
- 관련 지시: vdir_894a0f29-7eba-4b63-aac6-0bb9b7405e8b (status=completed, subject=task_lx9E5l49Lkvz7nzW)
- 생성(UTC): 2026-07-31T00:33:45.328Z

## 방법

대상 작업의 응답 문자열에서 기계 검증 가능한 주장 14건(C01–C14)을 추출해,
대상의 서술과 무관한 지상 진실(AX SQLite 원장 · NCO SQLite 원장 · 파일시스템)로 재판정했다.
자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

C01–C08은 대상이 명시적으로 주장한 항목이고, C09–C12는 대상의 결론이 성립하려면 참이어야 하는
묵시적 전제를 감사자가 별도로 세워 검증한 항목이다. 후자가 이번 감사의 실질적 발견이다.

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | upheld | 검증 runId: vrun_7bbd57a3-d41f-41b0-90b0-990e1ecb14c3 |
| C02 | upheld | receiptId: vrcpt_fb3a3e6c-d643-45b3-8daa-ee4512f9a891 |
| C03 | upheld | 기관별 판정: 6/6 기관 모두 승인 (inspection, validation, measurement, performance, optimization, goal) |
| C04 | upheld | 인용된 run이 감사 대상 원본 작업 task_l3ZKql2cff_nge4y 및 지시 범위(org_nco-government/team_gov-government-treasury) 소속이다 |
| C05 | upheld | 남은 실패: 없음 — 발견된 열린 반시드 루프 없음 |
| C06 | upheld | 증거 경로 /Users/nova-ai/project/nova-ax/output/task_l3ZKql2cff_nge4y_evidence.md 가 존재한다 |
| C07 | upheld | NCO POST /api/tasks/task_l3ZKql2cff_nge4y/verification 제출로 원본 작업이 completed / verificationStatus: approved 가 되었다 |
| C08 | upheld | 영수증이 실제로 소비되어 완료 이벤트에 결박되었다 |
| C09 | contradicted | 인용된 증거 경로가 검증 실질(기관 판정·해시·run 식별자)을 담은 산출물이다 |
| C10 | contradicted | 인용된 증거가 제출과 독립적으로 사전 생성된 산출물이다 |
| C11 | contradicted | 제출 번들에 자가보고 점수·작업일지가 포함되지 않았다 (지시의 [제약]) |
| C12 | contradicted | 감사 대상 자신의 task_id(task_lx9E5l49Lkvz7nzW)에는 반려 흔적이 없다 |
| C13 | upheld | 증거 경로 /Users/nova-ai/project/nova-ax/db/nova-ax.db 는 Nova-AX 검증 원장이다 |
| C14 | upheld | 증거 경로 /Users/nova-ai/project/nco/db/nco.db 는 NCO 작업 원장이다 |

집계: upheld=10, contradicted=4 · 미판정 0건

## Findings

### F01 — 6/6 승인이 증거 실질을 보증하지 않았다 — 승인된 아티팩트는 내용 없는 플레이스홀더

승인된 아티팩트는 39바이트이고 본문 전체가 "Evidence for task task_l3ZKql2cff_nge4y"다. 기관 판정·해시·run 식별자 등 검증 실질 토큰이 0개다. 권위 서버는 해시의 형식(64자 hex)과 관측 가능성만 검사하므로 이런 파일도 6기관을 통과한다. 따라서 '6/6 approved'는 절차 통과의 증거이지 산출물 품질의 증거가 아니다.

참조 주장: C09

### F02 — 증거 파일이 제출자와 같은 주체에 의해 제출 시각에 생성됐다 — 독립성 미충족

증거 파일 mtime=2026-07-30T21:55:42.704Z, run 생성=2026-07-30T21:55:43.071Z, 차이 -366.142578125ms. 제출 시점에 만들어진 파일은 '실제 산출물과 독립적인 기계 증거'라는 지시 요건을 만족하지 않는다. 권위 서버에는 producer≠actor 검사만 있고 파일 생성 시각 검사는 없어 자동 검출되지 않는다.

참조 주장: C10

### F03 — 제출 번들에 자가보고 점수와 작업일지가 실려 있었다 — [제약] 위반 신호

evidence_summary_json.ignoredClaims = selfReportedScorePresent=true, workJournalPresent=true. 권위 서버가 판정에서 배제했기 때문에 6/6에는 영향이 없었지만, 지시의 [제약]은 '자가보고·작업일지로 통과를 주장하지 않는다'이므로 번들 구성 단계에서 이미 위반이 있었다. 이 신호는 run 요약에만 남고 보고서에는 나타나지 않는다.

참조 주장: C11

### F04 — 감사 대상 task_id에 빈 스코프 rejected run이 남아 원장이 오염돼 있다

1건: vrun_2e815a27-c812-4996-bbe7-eafe50e33a63 (company=<empty>, team=<empty>, actor=<empty>, 2026-07-30T22:06:03.857Z). 스코프 필드가 전부 비어 있어 팀 baseline 쿼리에서는 제외되지만, task_id 기준 조회에는 잡히므로 이 task의 검증 이력을 왜곡한다. 원장은 append-only라 삭제하지 않고 명시한다.

참조 주장: C12

## 범위 작업 결과 수집 (org_nco-government / team_gov-government-treasury)

NCO 작업 상태 분포:
```json
{
  "cancelled": 3,
  "completed": 26,
  "failed": 8,
  "queued": 2,
  "reviewing": 2
}
```

AX 검증 실행: approved 8건 / rejected 3건 ·
열린 반시드 루프 0건 · 미완 지시 2건

## 증거 결박 결함 baseline (팀 반려 이력에서 유도)

팀 team_gov-government-treasury의 rejected run 3건에서 failure 문자열 7건을 정규식으로 분류:
```json
{
  "hash": 2,
  "attestation_mismatch": 3,
  "artifact_observation": 2
}
```

## 미해결 항목 (이 감사의 범위 밖)

- 팀 미완 감사 지시 2건 — 각각 별도 감사 사이클 필요
- 원장 오염 1건(빈 스코프 rejected run) — 삭제 불가, 기록으로만 보존
- 기계 검증 불가 주장: 없음
