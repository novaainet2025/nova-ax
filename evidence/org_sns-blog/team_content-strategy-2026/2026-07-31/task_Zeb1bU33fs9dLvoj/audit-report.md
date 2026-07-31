# Nova-AX 감사 보고서 — task_Zeb1bU33fs9dLvoj

- 회사: org_sns-blog
- 팀: team_content-strategy-2026
- 감사 대상: task_Zeb1bU33fs9dLvoj (assignee=agy, status=reviewing)
- 업무보고: wr_DF00D44PT3CSRiwf (status=submitted, body_len=1757, lateness_minutes=92)
- 대상 응답 SHA-256: 02e498e96d10ab8e3dca14a309cf659f1053d943fca379e574266cd2e7b912fe
- 생성(UTC): 2026-07-31T04:03:14.655Z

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
| C02 | upheld | workReportId=wr_DF00D44PT3CSRiwf 가 metadata에 기록되어 있다 |
| C03 | upheld | 업무보고 원장이 수신되어 body가 비어 있지 않다 (status in submitted|late) |
| C04 | upheld | 업무보고 bodyMd는 원본 tasks.response와 길이·접두가 일치한다 |
| C05 | upheld | task_Zeb1bU33fs9dLvoj에 대한 Nova-AX verification_runs 행이 없다 (감사 전 상태) |
| C06 | upheld | 팀·대상에 열린 remediation loop가 없다 |
| C07 | upheld | 대상 응답은 제공된 실데이터 수치(40/21/19/0/52.5%/4)를 그대로 인용했다 |
| C08 | upheld | 감사 지시가 subjectTaskId로 존재하고 감사 task가 해당 directive를 참조한다 |
| C09 | upheld | 대상 응답이 데이터 가용성/확인 불가 항목과 한국어 핵심 섹션을 명시했다 |
| C10 | upheld | live HTTP로 subject·oversight·work-reports 조회가 성공했다 |

집계: upheld=10, contradicted=0, unadjudicated=0

## Findings

### F01 — 업무보고가 due 이후 수신됐다 (was_missed→submitted/late)

wr=wr_DF00D44PT3CSRiwf status=submitted lateness_minutes=92 due_at=2026-07-31T02:30:00.000Z submitted_at=2026-07-31T04:01:58.437Z.

참조 주장: C03

### F02 — 대상 task에 대한 Nova-AX 검증 실행이 아직 없다

task_Zeb1bU33fs9dLvoj verification_runs=0. 6/6 통과를 위해 새 POST /api/verification/runs 가 필요하다.

참조 주장: C05

### F03 — 원본 작업이 reviewing/pending — 영수증 결박 필요

task_Zeb1bU33fs9dLvoj completed_at=null, evidence_json=null. NCO POST /api/tasks/task_Zeb1bU33fs9dLvoj/verification 결박이 필요하다.

참조 주장: C01

## 현재 원장 스냅샷

- task_Zeb1bU33fs9dLvoj AX runs: 0
- 팀 open remediation loops: 0
- 팀 7d tasks: total=42, completed=21, failedish=19, reviewing=1
- 팀 7d work_reports: total=5, submitted=5, late=0, missed=0
- 감사 지시: vdir_e736c2e2-d726-4c60-98a7-027ec64100ff status=dispatched ncoTask=task_Lj69dHf5Gnl03GtO
- 감사 작업: task_Lj69dHf5Gnl03GtO status=running

## 결론

업무보고 수신 의무는 was_missed→submitted 상태로 충족됐다(본문=원본 tasks.response). 남은 일은 본 감사의 독립 기계 증거를 Nova-AX 6개 기관에 제출해 6/6 승인 영수증을 받고 NCO verification에 결박하는 것이다.

