# Nova-AX 감사 보고서 — task_oaN6v1Lat0_vvH0A

- 회사: org_nco-evolution
- 팀: team_gov-evolution-learning
- 감사 대상: task_oaN6v1Lat0_vvH0A (assignee=ollama, status=reviewing)
- 중첩 원본: task_GvUI7HkcXw-6AszJ (status=reviewing)
- 대상 응답 SHA-256: cb6eb45f736cfae1b470a98a088b870e71b6a85b27109dac5cd3d5ae2ecd885e
- 생성(UTC): 2026-07-31T03:12:07.619Z

## 방법

대상 응답에서 기계 검증 가능 주장 10건을 추출해 지상 진실로 재판정했다.

- NCO 원장 `/Users/nova-ai/project/nco/db/nco.db` — tasks / learning_events
- Nova-AX 원장 `/Users/nova-ai/project/nova-ax/db/nova-ax.db` — verification_runs / receipts / loops
- 파일시스템 — 인용 경로 realpath + size + sha256

자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | contradicted | 대상이 인용한 증거 경로 evidence/org_nco-evolution/team_gov-evolution-learning/2026-07-30/audit-result.json 은 미생성이다 |
| C02 | upheld | task_oaN6v1Lat0_vvH0A에 대한 Nova-AX verification_runs 행이 없다 (runId 없음) |
| C03 | upheld | task_GvUI7HkcXw-6AszJ에 대한 Nova-AX verification_runs 행이 없다 |
| C04 | upheld | 열린 remediation loop가 없다 |
| C05 | contradicted | task_GvUI7HkcXw-6AszJ의 learning_event_evidence 에서 evidence_json=없음 |
| C06 | upheld | task_oaN6v1Lat0_vvH0A status=reviewing 이고 verificationStatus=pending 이며 completed_at=null |
| C07 | upheld | task_GvUI7HkcXw-6AszJ 는 여전히 reviewing / 미완료이다 |
| C08 | upheld | 과거 성공 사례 task_0ZbaZuOBNf5AtTxz 는 승인 run·receipt이 실재한다 |
| C09 | contradicted | 기관별 0/6 실패는 증거 파일 미생성 때문이다 |
| C10 | upheld | workReportId=completion_audit_task_GvUI7HkcXw-6AszJ 가 metadata에 기록되어 있다 |

집계: contradicted=3, upheld=7 · 미판정 0건

## Findings

### F01 — 실재하는 증거 파일을 '미생성'으로 오판정했다

경로 evidence/org_nco-evolution/team_gov-evolution-learning/2026-07-30/audit-result.json 은 bytes=18179, mtime=2026-07-30T11:32:03.662Z, sha256=36a491cb583743ed89b244e881337ebc005240995e5974446497502889479e90 로 존재한다. 대상 생성(2026-07-31 01:04:17)보다 이른 mtime이다. 파일 존재 여부를 파일시스템으로 확인하지 않고 미생성으로 보고했다.

참조 주장: C01, C09

### F02 — 존재하지 않는 learning_events.evidence_json 컬럼을 근거로 삼았다

pragma table_info(learning_events)=[id, agent_id, event_type, pattern, context, auto_applied, created_at]. evidence_json 컬럼이 없는데도 'evidence_json=없음'을 실패 원인으로 적시했다. 관련 learning_events 행은 1건이며 모두 failover_dispatch 등 실제 이벤트 타입을 가진다.

참조 주장: C05

### F03 — 0/6의 원인을 증거 파일 부재로 귀속했으나 실제 원인은 미제출이다

task_oaN6v1Lat0_vvH0A의 verification_runs=0, task_GvUI7HkcXw-6AszJ의 verification_runs=0. 인용된 audit-result.json은 존재하지만 이번 대상 task_id로 제출된 적이 없다. 감사 통과에는 해당 taskId로 POST /api/verification/runs 가 필요하다.

참조 주장: C02, C03, C09

### F04 — 원본·중첩 감사 작업이 모두 reviewing/pending으로 남아 완료 결박이 없다

task_oaN6v1Lat0_vvH0A: status=reviewing, verificationStatus=pending; task_GvUI7HkcXw-6AszJ: status=reviewing. 둘 다 completed_at=null, evidence_json=null. 6/6 영수증 결박이 필요하다.

참조 주장: C06, C07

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

- task_oaN6v1Lat0_vvH0A AX runs: 0
- task_GvUI7HkcXw-6AszJ AX runs: 0
- 팀 open remediation loops: 0
- 팀 task counts: total=64, completed=31, failed=16, reviewing=7
- 인용 증거 파일 exists=true bytes=18179

## 결론

대상은 자체 감사를 미제출(0/6)로 올바르게 보고했으나, 실패 원인을 '증거 파일 미생성'·'learning_events.evidence_json=없음'으로 귀속한 부분은 원장·파일시스템과 충돌한다. 실제 남은 일은 task_oaN6v1Lat0_vvH0A에 대한 새 6/6 제출과 NCO verification 결박이다.
