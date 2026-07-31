# Nova-AX 감사 보고서 — task_FHLgqgdCaR5Vk7Sp

- 회사: org_nco-evolution
- 팀: team_gov-evolution-learning
- 감사 대상: task_FHLgqgdCaR5Vk7Sp (assignee=ollama, status=reviewing)
- workReportId: wr_5WtIdFWRnPBW-pQ3 (status=missed, body_bytes=0)
- 대상 응답 SHA-256: 6c45dac6ac2ccff0ef04c911b01612ba8a77fdf6c9654cdd94c9a379f581d90a (chars=43)
- 생성(UTC): 2026-07-31T04:34:41.061Z

## 방법

대상 작업·업무보고·프롬프트 실데이터에서 기계 검증 가능 주장 11건을 추출해 지상 진실로 재판정했다.

- NCO 원장 `/Users/nova-ai/project/nco/db/nco.db` — tasks / work_reports
- Nova-AX 원장 `/Users/nova-ai/project/nova-ax/db/nova-ax.db` — verification_runs / receipts / loops
- HTTP — `http://127.0.0.1:6300/api/health`, oversight, loops / `http://127.0.0.1:6200/api/tasks/task_FHLgqgdCaR5Vk7Sp`

자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

## 대상 응답 (전문)

```
# 2026-07-31 오전 업무보고

## 핵심 업무 요약

- **작업 총
```

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | upheld | task_FHLgqgdCaR5Vk7Sp status=reviewing 이고 verificationStatus=pending 이며 completed_at=null |
| C02 | upheld | work_report wr_5WtIdFWRnPBW-pQ3 는 status=missed 이고 body_bytes=0 |
| C03 | upheld | 대상 응답은 요구된 markdown 업무보고 본문을 충족하지 못한다 (chars=43) |
| C04 | upheld | task_FHLgqgdCaR5Vk7Sp에 대한 Nova-AX verification_runs / receipts 가 아직 없다 |
| C05 | upheld | 팀 open remediation loop 는 0건이다 |
| C06 | upheld | metadata.workReportId 는 wr_5WtIdFWRnPBW-pQ3 이다 |
| C07 | upheld | 프롬프트 실데이터 submitted=9 는 현재 7일 work_reports submitted 집계와 일치한다 |
| C08 | contradicted | 프롬프트 실데이터 완료=29/전체=47 은 현재 7일 tasks 집계와 일치한다 |
| C09 | upheld | 과거 성공 사례 task_oaN6v1Lat0_vvH0A 는 approved run이 실재한다 |
| C10 | upheld | 독립 HTTP probe 4건이 exit=0 이다 |
| C11 | upheld | 대상 응답은 한국어 제목으로 시작하나 mid-bullet에서 잘렸다 |

집계: upheld=10, contradicted=1 · 미판정 0건

## Findings

### F01 — 오전 업무보고 본문이 mid-bullet에서 잘려 요구사항을 충족하지 못한다

response_chars=43, sha256=6c45dac6ac2ccff0ef04c911b01612ba8a77fdf6c9654cdd94c9a379f581d90a. 전문: "# 2026-07-31 오전 업무보고\n\n## 핵심 업무 요약\n\n- **작업 총". 필수 섹션(이슈/다음 액션) 없음. assignee=ollama.

참조 주장: C03, C11

### F02 — 연결된 work_report 가 missed 이고 body_md 가 비어 있다

wr_5WtIdFWRnPBW-pQ3: status=missed, body_bytes=0, submitted_at=null, report_date=2026-07-31, slot=am. 업무보고 의무 수신 실패.

참조 주장: C02, C06

### F03 — 프롬프트 주입 실데이터 수치와 감사 시점 SQLite 7일 집계가 불일치한다

prompt: total=47, completed=29, failed=8, inProgress=10, rate=61.7%; db_now: total=65, completed=33, failed=15, inFlight=12, rate=50.8%. 대상 응답은 수치를 서술하지 않았으므로 응답 허위가 아니라 스냅샷 시차다.

참조 주장: C08

### F04 — 원본 작업은 reviewing/pending 이며 6/6 영수증 결박이 아직 없다

task_FHLgqgdCaR5Vk7Sp: AX runs=0, receipts=0. 새 POST /api/verification/runs 와 NCO verification 결박이 필요하다.

참조 주장: C01, C04

## 7일 집계 (감사 시점 SQLite)

- tasks: [{"status":"assigned","c":1},{"status":"cancelled","c":5},{"status":"completed","c":33},{"status":"failed","c":15},{"status":"queued","c":3},{"status":"reviewing","c":6},{"status":"running","c":2}]
- derived: {"total":65,"completed":33,"failed":15,"inFlight":12,"completionRatePct":50.8,"submittedWorkReports":9,"missedWorkReports":1}
- work_reports: [{"status":"missed","c":1},{"status":"submitted","c":9}]
- promptClaims: {"tasksTotal":47,"tasksCompleted":29,"tasksFailed":8,"tasksInProgress":10,"completionRate":61.7,"workReportsSubmitted":9}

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

- task_FHLgqgdCaR5Vk7Sp AX runs: 0
- 팀 open remediation loops: 0
- oversight.activeRemediationLoops: 0
- HTTP probes ok: 4/4

## 결론

대상 오전 업무보고는 mid-bullet 절단(43자)과 work_report missed(body=0)로 산출물 요건을 충족하지 못한다. 열린 remediation loop는 없다. 이번 감사는 결함을 T1로 기록한 독립 기계 증거를 6기관에 제출하고 영수증을 NCO 완료 이벤트에 결박하는 것이 남은 일이다.
