# Nova-AX 감사 보고서 — task_OWwRxGvP6mC2sMXE

- 회사: org_nco-evolution
- 팀: team_gov-evolution-evaluation
- 감사 대상: task_OWwRxGvP6mC2sMXE (assignee=codex, status=completed)
- 감사 지시 작업: task_UT8ZeFHlK7yIyT3I
- 업무보고: wr_p9A55R08YBfuo70c (status=submitted, body_len=1701, lateness_minutes=72)
- 대상 응답 SHA-256: 13dc12a1addd4cc1880d30fbcacfab313adf938a46efdc68a74972dce5e7e59b
- 생성(UTC): 2026-07-31T04:11:52.904Z

## 방법

대상 응답·업무보고 원장·검증 원장에서 기계 검증 가능 주장 10건을 추출해 지상 진실로 재판정했다.

- NCO 원장 `/Users/nova-ai/project/nco/db/nco.db` — tasks / work_reports / agent_performance_summary
- Nova-AX 원장 `/Users/nova-ai/project/nova-ax/db/nova-ax.db` — verification_runs / loops / directives
- live HTTP — NCO /api/tasks, /api/work-reports, AX /api/verification/oversight

자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | contradicted | 원본 작업 status=reviewing 이고 completed_at=null 이며 verificationStatus=pending |
| C02 | upheld | workReportId=wr_p9A55R08YBfuo70c 가 metadata에 기록되어 있다 |
| C03 | upheld | 업무보고 원장이 수신되어 body가 비어 있지 않다 (status in submitted|late) |
| C04 | upheld | 업무보고 bodyMd는 원본 tasks.response와 길이·접두가 일치한다 |
| C05 | contradicted | task_OWwRxGvP6mC2sMXE에 대한 Nova-AX verification_runs 행이 없다 (감사 전 상태) |
| C06 | upheld | 팀·대상에 열린 remediation loop가 없다 |
| C07 | upheld | 대상 응답은 제공된 실데이터 수치(20/16/4/0/80.0%/9)와 산술 검산을 그대로 인용했다 |
| C08 | upheld | 대상이 인용한 7개 agent_performance_summary 수치가 원장과 일치한다 |
| C09 | upheld | 감사 지시가 subjectTaskId로 원장에 존재한다 |
| C10 | upheld | live HTTP로 subject·oversight·work-reports 조회가 성공했다 |

집계: upheld=8, contradicted=2, unadjudicated=0

## Findings

### F01 — 업무보고가 due 이후 수신됐다 (was_missed→submitted)

wr=wr_p9A55R08YBfuo70c status=submitted lateness_minutes=72 due_at=2026-07-31T02:30:00.000Z submitted_at=2026-07-31T03:41:26.975Z.

참조 주장: C03

### F04 — 프롬프트 실데이터 스냅샷과 현재 7일 원장이 불일치한다

프롬프트 스냅샷 total=20 completed=16 failedish=4 progressing=0. 현재 재조회 total=22 completed=17 failedish=4 reviewing=0 progressing=1. 대상은 스냅샷만 인용(요구사항 준수).

참조 주장: C07

## 현재 원장 스냅샷

- task_OWwRxGvP6mC2sMXE AX runs: 1
- 팀 open remediation loops: 0
- 팀 7d tasks: total=22, completed=17, failedish=4, reviewing=0, progressing=1
- 팀 7d work_reports: total=10, submitted=10, late=0, missed=0
- APS match: 7/7
- 감사 지시: vdir_386c0aa0-43e0-4956-bd29-53c008459f1b status=dispatched ncoTask=task_-JPspcDItng9OpUV

## 결론

업무보고 수신 의무는 was_missed→submitted 상태로 충족됐다(본문=원본 tasks.response). 대상 응답의 실데이터 수치·APS 인용은 원장과 일치한다. 남은 일은 본 감사의 독립 기계 증거를 Nova-AX 6개 기관에 제출해 6/6 승인 영수증을 받고 NCO verification에 결박하는 것이다.

