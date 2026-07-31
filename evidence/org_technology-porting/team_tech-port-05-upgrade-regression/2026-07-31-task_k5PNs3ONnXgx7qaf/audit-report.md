# Nova-AX 감사 보고서 — task_k5PNs3ONnXgx7qaf

- 회사: org_technology-porting
- 팀: team_tech-port-05-upgrade-regression
- 감사 대상: task_k5PNs3ONnXgx7qaf (assignee=codex, status=reviewing)
- 업무보고: wr_ulNTf-FxFuqWBQ9X (status=submitted, body_len=1319, lateness_minutes=84)
- 대상 응답 SHA-256: 69908fc9e73b9fb2a72798666e598c1f22fa7e32007c1a1ad5e4d97fc4f89607
- 생성(UTC): 2026-07-31T03:57:38.766Z

## 방법

대상 응답·업무보고 원장·검증 원장에서 기계 검증 가능 주장 11건을 추출해 지상 진실로 재판정했다.

- NCO 원장 `/Users/nova-ai/project/nco/db/nco.db` — tasks / work_reports
- Nova-AX 원장 `/Users/nova-ai/project/nova-ax/db/nova-ax.db` — verification_runs / loops / directives / scopes
- live HTTP — NCO /api/tasks, /api/work-reports, AX /api/verification/oversight

자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | upheld | 원본 작업 status=reviewing 이고 completed_at=null 이며 verificationStatus=pending |
| C02 | upheld | workReportId=wr_ulNTf-FxFuqWBQ9X 가 metadata에 기록되어 있다 |
| C03 | upheld | 업무보고 원장이 수신되어 body가 비어 있지 않다 (status in submitted|late) |
| C04 | upheld | 업무보고 bodyMd는 원본 tasks.response와 길이·접두가 일치한다 |
| C05 | upheld | task_k5PNs3ONnXgx7qaf에 대한 Nova-AX verification_runs 행이 없다 (감사 전 상태) |
| C06 | upheld | 팀·대상에 열린 remediation loop가 없다 |
| C07 | upheld | 대상 응답은 제공된 실데이터 수치(71/24/36/11/33.8%/12·2)를 그대로 인용했다 |
| C08 | upheld | 감사 지시가 subjectTaskId로 원장에 존재한다 |
| C09 | upheld | 대상 응답이 cursor-agent/codex 성과·hermes 0 집계·다음 액션을 명시했다 |
| C10 | upheld | live HTTP로 subject·oversight·work-reports 조회가 성공했다 |
| C11 | upheld | 검증 스코프가 활성이다 |

집계: upheld=11, contradicted=0, unadjudicated=0

## Findings

### F01 — 업무보고가 due 이후 수신됐다 (was_missed→submitted)

wr=wr_ulNTf-FxFuqWBQ9X status=submitted lateness_minutes=84 due_at=2026-07-31T02:30:00.000Z submitted_at=2026-07-31T03:53:32.604Z.

참조 주장: C03

### F02 — 대상 task에 대한 Nova-AX 검증 실행이 아직 없다

task_k5PNs3ONnXgx7qaf verification_runs=0. 6/6 통과를 위해 새 POST /api/verification/runs 가 필요하다.

참조 주장: C05

### F03 — 원본 작업이 reviewing/pending — 영수증 결박 필요

task_k5PNs3ONnXgx7qaf completed_at=null. NCO POST /api/tasks/task_k5PNs3ONnXgx7qaf/verification 결박이 필요하다.

참조 주장: C01

### F04 — 팀 스코프에 latest=rejected task 그룹이 남아 있다

unresolved latest rejected task groups=1: task_test123/vrun_ee569c65-bdb4-4a8e-bdfa-acec9d4b82bf. Subject 6/6과 별도로 스코프 준수(compliantScopes)를 막는다.

참조 주장: C06

## 현재 원장 스냅샷

- task_k5PNs3ONnXgx7qaf AX runs: 0
- 팀 open remediation loops: 0
- 팀 latest rejected task groups: 1
- 팀 7d tasks: total=72, completed=25, failedish=36, reviewing=6
- 팀 7d work_reports: submitted=13, late=0, missed=2

## 증거 파일

- probes.json
- adjudication.json
- measurements.json

