# Nova-AX 감사 보고서 — task_4b1w9qEFbE2TrJOW

- 회사: org_technology-porting
- 팀: team_tech-port-03-recovery-checkpoint
- 감사 대상: task_4b1w9qEFbE2TrJOW (assignee=cursor-agent, status=completed)
- 업무보고: wr_a1mj5-8Pl0RksfhJ (status=submitted, body_len=1679, lateness_minutes=110)
- 대상 응답 SHA-256: 69afa1dd29a1dcec3071efd121eb7b0c25694028691b23f8a28a315f2f5fde76
- 생성(UTC): 2026-07-31T04:26:52.452Z

## 방법

대상 응답·업무보고 원장·검증 원장에서 기계 검증 가능 주장 11건을 추출해 지상 진실로 재판정했다.

- NCO 원장 `/Users/nova-ai/project/nco/db/nco.db` — tasks / work_reports
- Nova-AX 원장 `/Users/nova-ai/project/nova-ax/db/nova-ax.db` — verification_runs / loops / directives / scopes
- live HTTP — NCO /api/tasks, /api/work-reports, AX /api/verification/oversight

자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | upheld | 원본 작업 status=completed 이고 verificationStatus=approved 이며 receipt가 metadata에 결박됐다 |
| C02 | upheld | workReportId=wr_a1mj5-8Pl0RksfhJ 가 metadata에 기록되어 있다 |
| C03 | upheld | 업무보고 원장이 수신되어 body가 비어 있지 않다 (status in submitted|late) |
| C04 | upheld | 업무보고 bodyMd는 원본 tasks.response와 길이·접두가 일치한다 |
| C05 | upheld | task_4b1w9qEFbE2TrJOW에 대한 Nova-AX verification_runs 중 approved 6/6 실행이 있다 |
| C06 | upheld | 팀·대상에 열린 remediation loop가 없다 |
| C07 | upheld | 대상 응답은 제공된 실데이터 수치(26/18/8/0/69.2%/12·2)를 그대로 인용했다 |
| C08 | upheld | 감사 지시가 subjectTaskId로 원장에 존재한다 |
| C09 | upheld | 대상 응답이 opencode/cursor-agent/codex 성과·다음 액션을 명시했다 |
| C10 | upheld | live HTTP로 subject·oversight·work-reports 조회가 성공했다 |
| C11 | upheld | 검증 스코프가 활성이다 |

집계: upheld=11, contradicted=0, unadjudicated=0

## Findings

### F01 — 업무보고가 due 이후 수신됐다 (was_missed→submitted)

wr=wr_a1mj5-8Pl0RksfhJ status=submitted lateness_minutes=110 due_at=2026-07-31T02:30:00.000Z submitted_at=2026-07-31T04:19:06.802Z.

참조 주장: C03

## 현재 원장 스냅샷

- task_4b1w9qEFbE2TrJOW AX runs: 1
- 팀 open remediation loops: 0
- 팀 latest rejected task groups: 0
- 팀 7d tasks: total=28, completed=19, failedish=8, reviewing=0
- 팀 7d work_reports: submitted=13, late=0, missed=2

## 증거 파일

- probes.json
- adjudication.json
- measurements.json

업무보고 수신 의무는 was_missed→submitted 상태로 충족됐다(본문=원본 tasks.response). 남은 일은 본 감사의 독립 기계 증거를 Nova-AX 6개 기관에 제출해 6/6 승인 영수증을 받고 NCO verification에 결박하는 것이다.

