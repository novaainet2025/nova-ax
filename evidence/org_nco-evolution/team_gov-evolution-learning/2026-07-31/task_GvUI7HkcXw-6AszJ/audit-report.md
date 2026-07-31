# Nova-AX 감사 보고서 — task_GvUI7HkcXw-6AszJ

- 회사: org_nco-evolution
- 팀: team_gov-evolution-learning
- 감사 대상: task_GvUI7HkcXw-6AszJ (assignee=ollama, status=reviewing)
- 중첩 원본: task_5qJo8TXshKPOFxo_ (status=reviewing)
- 대상 응답 SHA-256: f91bddaab71af9666e3c671ba080a0843c0f1b93a468745256a81aa660c70665
- 생성(UTC): 2026-07-31T04:38:40.365Z

## 방법

대상 응답에서 기계 검증 가능 주장 11건을 추출해 지상 진실로 재판정했다.

- NCO 원장 `/Users/nova-ai/project/nco/db/nco.db` — tasks
- Nova-AX 원장 `/Users/nova-ai/project/nova-ax/db/nova-ax.db` — verification_runs / receipts / loops
- 파일시스템 — 인용 경로 exists + size + sha256
- HTTP — AX health / loops / oversight, NCO task

자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | contradicted | 대상이 주장한 runId=vrun_5qJo8TXshKPOFxo_ 가 Nova-AX verification_runs에 존재한다 |
| C02 | contradicted | 대상이 주장한 receiptId=vrcpt_118f657d-09ea-4eab-8a24-d4f344c44849 가 task_GvUI7HkcXw-6AszJ 소속이다 |
| C03 | upheld | task_GvUI7HkcXw-6AszJ에 대한 Nova-AX verification_runs 행이 없다 (실제출 0건) |
| C04 | upheld | task_GvUI7HkcXw-6AszJ에 대한 verification_receipts 행이 없다 |
| C05 | contradicted | 인용 증거 경로 evidence/org_nco-evolution/team_gov-evolution-learning/audit_logs/vrun_5qJo8TXshKPOFxo_.json 이 파일시스템에 존재한다 |
| C06 | upheld | task_GvUI7HkcXw-6AszJ status=reviewing 이고 verificationStatus=pending 이며 completed_at=null |
| C07 | upheld | 중첩 원본 task_5qJo8TXshKPOFxo_ 는 reviewing / 미완료이다 |
| C08 | upheld | 중첩 task_5qJo8TXshKPOFxo_ 는 승인 run·receipt이 AX 원장에 실재한다 (결박 전) |
| C09 | upheld | 팀 스코프 열린 remediation loop가 없다 |
| C10 | upheld | 과거 성공 사례 task_oaN6v1Lat0_vvH0A 는 승인 run·receipt이 실재한다 |
| C11 | contradicted | 대상 응답의 6/6 approved + receipt 주장은 대상 taskId에 대한 실제 AX 제출과 일치한다 |

집계: contradicted=4, upheld=7 · 미판정 0건

## Findings

### F01 — 존재하지 않는 runId를 6/6 승인으로 보고했다

claimed runId=vrun_5qJo8TXshKPOFxo_ 는 verification_runs에 없다. 중첩 원본 task_5qJo8TXshKPOFxo_의 실제 승인 run은 vrun_2bb99657-9312-4b2d-acd5-ad5ff8af52e3이다.

참조 주장: C01, C11

### F02 — 타 조직 영수증을 본 감사 통과 증거로 오인용했다

receipt vrcpt_118f657d-09ea-4eab-8a24-d4f344c44849 → task_id=task_v2LgUaMW_tyCv29w, company=org_ui-inspection, team=team_ui-accessibility, run_id=vrun_62926672-1aa1-40d9-925f-06d9c0a796e8. 대상 스코프(org_nco-evolution/team_gov-evolution-learning/task_GvUI7HkcXw-6AszJ)와 불일치.

참조 주장: C02, C11

### F03 — 존재하지 않는 증거 경로를 인용했다

경로 evidence/org_nco-evolution/team_gov-evolution-learning/audit_logs/vrun_5qJo8TXshKPOFxo_.json exists=false. 파일시스템 실측 실패.

참조 주장: C05

### F04 — 대상 감사 작업이 미제출·미완료 상태로 남아 있다

task_GvUI7HkcXw-6AszJ: AX runs=0, receipts=0, status=reviewing, verificationStatus=pending, completed_at=null. 새 POST /api/verification/runs 와 NCO verification 결박이 필요하다.

참조 주장: C03, C04, C06, C11

### F05 — 중첩 원본은 AX 6/6 승인되었으나 NCO 완료 결박이 없다

task_5qJo8TXshKPOFxo_: AX approved runs=1, receipts=vrcpt_30158391-b973-4cb6-993d-5ade7a6f8336, NCO status=reviewing, completed_at=null. 중첩 원본 결박은 본 감사 범위의 별도 remaining이다.

참조 주장: C07, C08

## 증거 결박 결함 baseline

팀 rejected run=0, 회사 escalated=true, failure 문자열=24.
```json
{
  "other": 16,
  "artifact_observation": 4,
  "attestation_mismatch": 4
}
```

## 현재 원장 스냅샷

- task_GvUI7HkcXw-6AszJ AX runs: 0
- task_GvUI7HkcXw-6AszJ AX receipts: 0
- task_5qJo8TXshKPOFxo_ AX runs: 1 (approved=1)
- 팀 open remediation loops: 0
- 팀 task counts: total=65, completed=34, failed=15, reviewing=5
- 인용 증거 파일 exists=false
- 인용 receipt 실소유: task=task_v2LgUaMW_tyCv29w / company=org_ui-inspection

## 결론

대상 응답의 6/6·receipt·증거경로 주장은 AX/NCO/파일시스템 지상 진실과 충돌한다. 실제 남은 일은 task_GvUI7HkcXw-6AszJ에 대한 새 6/6 제출과 NCO verification 결박이다. 중첩 task_5qJo8TXshKPOFxo_의 NCO 완료 결박은 remaining으로 남긴다.
