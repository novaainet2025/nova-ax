# Nova-AX 감사 보고서 — task_sRrMrDhYuVmZuCKs

- 회사: org_nco-command
- 팀: team_gov-command-routing
- 감사 대상: task_sRrMrDhYuVmZuCKs (assignee=hermes, status=completed)
- 업무보고: wr_zoHgds4njFqTRNn2 (status=submitted, body_len=1109, lateness_minutes=76)
- 대상 응답 SHA-256: 3d851b73e6dad5dae2005b08de4ac800f4ee1839036e2b7c0a594cf342bfc8c2
- 생성(UTC): 2026-07-31T04:22:50.624Z

## 방법

대상 응답·업무보고 원장·검증 원장에서 기계 검증 가능 주장 11건을 추출해 지상 진실로 재판정했다.

- NCO 원장 `/Users/nova-ai/project/nco/db/nco.db` — tasks / work_reports
- Nova-AX 원장 `/Users/nova-ai/project/nova-ax/db/nova-ax.db` — verification_runs / loops / directives / scopes
- live HTTP — NCO /api/tasks, /api/work-reports, AX /api/verification/oversight

자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | contradicted | 원본 작업 status=reviewing 이고 completed_at=null 이며 verificationStatus=pending |
| C02 | upheld | workReportId=wr_zoHgds4njFqTRNn2 가 metadata에 기록되어 있다 |
| C03 | upheld | 업무보고 원장이 수신되어 body가 비어 있지 않다 (status in submitted|late) |
| C04 | upheld | 업무보고 bodyMd는 원본 tasks.response와 길이·접두가 일치한다 |
| C05 | contradicted | task_sRrMrDhYuVmZuCKs에 대한 Nova-AX verification_runs 행이 없다 (감사 전 상태) |
| C06 | upheld | 팀·대상에 열린 remediation loop가 없다 |
| C07 | upheld | 대상 응답은 제공된 실데이터 수치(31/21/9/1/67.7%/9)를 그대로 인용했다 |
| C08 | upheld | 감사 지시가 subjectTaskId로 원장에 존재한다 |
| C09 | upheld | 대상 응답이 opencode/codex 성과·hermes 0 집계·다음 액션을 명시했다 |
| C10 | upheld | live HTTP로 subject·oversight·work-reports 조회가 성공했다 |
| C11 | upheld | 검증 스코프가 활성이다 |

집계: upheld=9, contradicted=2, unadjudicated=0

## Findings

### F01 — 업무보고가 due 이후 수신됐다 (was_missed→submitted)

wr=wr_zoHgds4njFqTRNn2 status=submitted lateness_minutes=76 due_at=2026-07-31T02:30:00.000Z submitted_at=2026-07-31T03:45:09.434Z.

참조 주장: C03

## 현재 원장 스냅샷

- task_sRrMrDhYuVmZuCKs AX runs: 1
- 팀 open remediation loops: 0
- 팀 7d tasks: total=34, completed=22, failedish=9, reviewing=1
- 팀 7d work_reports: total=10, submitted=10, late=0, missed=0
- 감사 지시: vdir_3ee0fcb1-1417-490e-96ff-ef1eabf71091 status=dispatched ncoTask=task_tksy1FFoyRLGzYIk
- 스코프 active: 1

## 결론

업무보고 수신 의무는 was_missed→submitted 상태로 충족됐다(본문=원본 tasks.response). 남은 일은 본 감사의 독립 기계 증거를 Nova-AX 6개 기관에 제출해 6/6 승인 영수증을 받고 NCO verification에 결박하는 것이다.

