# Nova-AX 감사 보고서 — task_a2gMIKPrdiSRdTMm

- 회사: org_nco-assurance
- 팀: team_gov-assurance-audit
- 감사 대상: task_a2gMIKPrdiSRdTMm (assignee=ollama, status=reviewing)
- 업무보고: wr_EB1sQzuFl2KKeGE9 (status=submitted, body_len=329, lateness_minutes=64)
- 대상 응답 SHA-256: 8478ab31fc569fa24cbbe8db7ce2d9204de95aabb9b9093ef36bbad9ad71f380
- 생성(UTC): 2026-07-31T03:36:10.019Z

## 방법

대상 응답·업무보고 원장·검증 원장에서 기계 검증 가능 주장 10건을 추출해 지상 진실로 재판정했다.

- NCO 원장 `/Users/nova-ai/project/nco/db/nco.db` — tasks / work_reports
- Nova-AX 원장 `/Users/nova-ai/project/nova-ax/db/nova-ax.db` — verification_runs / loops / directives
- live HTTP — NCO /api/tasks, /api/work-reports, AX /api/verification/oversight

자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | upheld | 원본 작업 status=reviewing 이고 completed_at=null 이며 verificationStatus=pending |
| C02 | upheld | workReportId=wr_EB1sQzuFl2KKeGE9 가 metadata에 기록되어 있다 |
| C03 | upheld | 업무보고 원장이 수신되어 body가 비어 있지 않다 (status in submitted|late) |
| C04 | upheld | 업무보고 bodyMd는 원본 tasks.response와 길이·접두가 일치한다 |
| C05 | upheld | task_a2gMIKPrdiSRdTMm에 대한 Nova-AX verification_runs 행이 없다 (감사 전 상태) |
| C06 | upheld | 팀·대상에 열린 remediation loop가 없다 |
| C07 | upheld | 대상 응답은 제공된 실데이터 수치(17/16/1/94.1%/9)를 그대로 인용했다 |
| C08 | upheld | 감사 지시가 subjectTaskId로 원장에 존재한다 (status/dispatch는 관측값으로 기록) |
| C09 | upheld | 대상 응답이 cursor-agent 100%·hermes 0%와 다음 액션(검증 영수증 재검토)을 명시했다 |
| C10 | upheld | live HTTP로 subject·oversight·work-reports 조회가 성공했다 |

집계: upheld=10, contradicted=0, unadjudicated=0

## Findings

### F01 — 업무보고가 due 이후 수신됐다 (was_missed→submitted)

wr=wr_EB1sQzuFl2KKeGE9 status=submitted lateness_minutes=64 due_at=2026-07-31T02:30:00.000Z submitted_at=2026-07-31T03:33:28.754Z.

참조 주장: C03

### F02 — 대상 task에 대한 Nova-AX 검증 실행이 아직 없다

task_a2gMIKPrdiSRdTMm verification_runs=0. 6/6 통과를 위해 새 POST /api/verification/runs 가 필요하다.

참조 주장: C05

### F03 — 원본 작업이 reviewing/pending — 영수증 결박 필요

task_a2gMIKPrdiSRdTMm completed_at=null, evidence_json=null. NCO POST /api/tasks/task_a2gMIKPrdiSRdTMm/verification 결박이 필요하다.

참조 주장: C01

## 현재 원장 스냅샷

- task_a2gMIKPrdiSRdTMm AX runs: 0
- 팀 open remediation loops: 0
- 팀 7d tasks: total=22, completed=16, failedish=4, reviewing=1
- 팀 7d work_reports: total=10, submitted=10, late=0, missed=0
- 감사 지시: vdir_d3bfee45-313c-4e09-9c83-0002c7462f7d status=queued ncoTask=n/a

## 결론

업무보고 수신 의무는 was_missed→submitted 상태로 충족됐다(본문=원본 tasks.response). 남은 일은 본 감사의 독립 기계 증거를 Nova-AX 6개 기관에 제출해 6/6 승인 영수증을 받고 NCO verification에 결박하는 것이다.

