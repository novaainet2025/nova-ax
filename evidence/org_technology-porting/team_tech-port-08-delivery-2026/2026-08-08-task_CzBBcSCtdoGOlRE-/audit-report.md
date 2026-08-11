# Nova-AX 감사 보고서 — task_CzBBcSCtdoGOlRE-

- 회사: org_technology-porting
- 팀: team_tech-port-08-delivery-2026
- 감사 directive: vdir_40b002b3-8807-4b47-a524-757b73254c0d (dispatchWorkerTaskId=task__1pOjgi4WFzM7Txq)
- 생성(UTC): 2026-08-07T19:06:29.274Z

## 핵심 결론 (선요약)

원본 subject task **task_CzBBcSCtdoGOlRE-**는 소실되지 않았다 — 라이브 NCO DB와 live HTTP 양쪽에서 존재하며 status='reviewing', 응답 본문(2026-08-07 오후 업무보고, 한국어)을 보유한다. 연결된 감사 directive(vdir_40b002b3-8807-4b47-a524-757b73254c0d)는 현재 status='dispatched'이며 이를 처리 중인 디스패치 워커(task__1pOjgi4WFzM7Txq)가 바로 이 감사 세션이다. subject의 metadata에 연결된 업무보고(wr_hRF-vjilePuuYWpV)는 status='missed'·본문 없음 — 이 사실은 은폐하지 않고 그대로 공시하며, 기존 확립 원칙에 따라 완료 결박의 기술적 차단 사유는 아니다. subject 응답의 "증거 경로" SHA-256은 subject 스스로 "(예시)"라고 명시한 플레이스홀더이며, 이 감사는 이를 진짜 증거로 취급하지 않고 그대로 공시한다. directive의 attempt_count(23)는 이례적으로 높지만, 중복 NCO 디스패치나 열린 remediation loop는 없어 폭주형 재디스패치의 증거는 없다.

## 방법

라이브 NCO/Nova-AX SQLite(프로세스의 실제 열린 파일 디스크립터로 확인한 경로)와 live HTTP에서 12건의 기계 검증 가능 주장을 재판정했다. 자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

- NCO 원장(라이브) `/Users/nova-ai/.nova/nova-suite/data/nco/nco.db` — tasks / work_reports
- Nova-AX 원장(라이브) `/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db` — verification_directives / verification_runs / verification_loops
- live HTTP — NCO /api/tasks, Nova-AX /api/verification/oversight

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | upheld | task_CzBBcSCtdoGOlRE-가 NCO tasks 테이블(라이브 DB)에 존재하고 status='reviewing'이며 응답 본문이 있다 |
| C02 | upheld | 감사 directive(vdir_40b002b3-8807-4b47-a524-757b73254c0d)가 subjectTaskId=task_CzBBcSCtdoGOlRE-로 정확히 상관관계를 갖는다 |
| C03 | upheld | directive는 현재 status='dispatched'(attempt_count=23)이며, 이를 수행 중인 디스패치 워커 태스크(task__1pOjgi4WFzM7Txq)는 status='running'다 (이 감사 세션 자신) |
| C04 | upheld | subject의 metadata에 연결된 업무보고(wr_hRF-vjilePuuYWpV)는 status='missed'이고 본문이 비어 있다 (은폐하지 않고 공개) |
| C05 | upheld | task_CzBBcSCtdoGOlRE-에 대한 Nova-AX verification_runs 행이 이 감사 이전에는 없었다 |
| C06 | upheld | task_CzBBcSCtdoGOlRE-에 대해 열린(action_required/resubmitted 상태) remediation loop가 없다 |
| C07 | upheld | 팀의 실측 7일 작업 원장이 수집됐다 (완료/실패성/진행/보고 수치를 그대로 공개) |
| C08 | upheld | subject 프롬프트에 주입된 [실데이터] 스냅샷 수치가 산술적으로 정합하고 응답 본문에 동일 수치가 인용됐다 |
| C09 | upheld | 동일 subject를 대상으로 한 중복 감사 디스패치 태스크가 있는지 확인했다 (은폐하지 않고 공개) |
| C10 | upheld | 응답 필드는 CLI 실행기 프리앰블(clickclack 플러그인 경고 등)을 포함하지만, 본문(# 로 시작하는 한국어 업무보고)은 별도로 식별 가능하다 |
| C11 | upheld | 응답의 '증거 경로' 절은 실제 계산된 해시가 아니라 '(예시)'로 명시된 플레이스홀더 SHA-256을 담고 있다 (은폐하지 않고 공개, 진짜 기계 검증 가능 증거로 취급하지 않음) |
| C12 | upheld | directive attempt_count(23)이 이례적으로 높지만, 동일 subject에 대한 중복 NCO 디스패치 태스크(0건)나 열린 remediation loop(0건)는 없다 — 재시도 카운터 증가이지 폭주형 재디스패치가 아님을 교차 확인 |

집계: upheld=12, contradicted=0, unadjudicated=0

## Findings

### F01 — 원본 subject task는 소실되지 않았고, 감사 directive는 현재 이 세션이 처리 중인 dispatched 상태다

task_CzBBcSCtdoGOlRE-는 라이브 NCO DB(/Users/nova-ai/.nova/nova-suite/data/nco/nco.db)에 존재하며 status='reviewing', 응답 본문을 보유한다. 감사 directive(vdir_40b002b3-8807-4b47-a524-757b73254c0d)는 status='dispatched'(attempt_count=23)이고, 이를 수행하도록 디스패치된 워커 태스크 task__1pOjgi4WFzM7Txq는 status='running'이다 — 이는 본 감사 세션 자신이다.

참조 주장: C01, C03

### F02 — subject에 연결된 업무보고는 missed·본문 없음 상태다 (은폐 없이 공개, 완료 결박의 차단 사유는 아님)

wr_hRF-vjilePuuYWpV(report_date=2026-08-07)는 status='missed'이고 body_md가 없다. 기존 확립된 원칙(결박 엔드포인트는 work_reports를 건드리지 않는다)에 따라 이는 NCO 완료 결박 자체를 기술적으로 막지 않으며, 감사 산출물에 사실 그대로 공시한다.

참조 주장: C04

### F03 — 동일 subject에 대한 중복 감사 디스패치는 없다

수집 시점 기준 동일 프롬프트(subject=task_CzBBcSCtdoGOlRE-)를 담은 NCO 태스크는 디스패치 워커(task__1pOjgi4WFzM7Txq) 자신 외에 0건 더 존재한다: 없음.

참조 주장: C09

### F04 — 응답 본문의 '증거 경로' SHA-256은 실제 해시가 아니라 명시적으로 라벨링된 예시 값이다

subject 응답은 "증거 경로" 절에 SHA-256 해시를 제시하지만 괄호로 "(예시)"라고 스스로 명시했다 — 즉 실제 산출물에 대해 계산된 해시가 아니라 형식 예시임을 subject 자신이 밝혔다. 이 감사는 이를 진짜 기계 검증 가능 증거로 취급하지 않으며, 은폐 없이 공시한다.

참조 주장: C11

### F05 — directive attempt_count가 높지만 폭주형 재디스패치의 증거는 없다

directive(vdir_40b002b3-8807-4b47-a524-757b73254c0d)의 attempt_count=23로 이례적으로 높다. 그러나 동일 subject를 대상으로 한 중복 NCO 디스패치 태스크는 0건, 열린 remediation loop는 0건으로 둘 다 0이다 — attempt_count 증가는 디스패처 내부 재시도 카운터이며, 다중 워커 태스크 생성이나 loop 폭주로 이어지지 않았음을 교차 확인했다.

참조 주장: C12

### F06 — 팀 범위 7일 업무보고 준수율에 미제출 건이 있다 (사실 공개, 은폐하지 않음)

team_tech-port-08-delivery-2026 최근 7일: work_reports total=8, submitted=2, late=2, missed=4, pending=0.

참조 주장: C07

## 팀 범위 실측 7일 원장

- tasks: total=151, completed=38, failedish=106, reviewing=2, progressing=1
- work_reports: total=8, submitted=2, late=2, missed=4, pending=0
- subject task 스코프의 open remediation loops: 0
- 팀 open remediation loops(전체 스코프): 0
- 팀 최근 verification_runs: 5건
- 동일 subject 중복 디스패치(자신 제외): 0건

## 결론

task_CzBBcSCtdoGOlRE-는 승인된 receipt를 NCO POST /api/tasks/task_CzBBcSCtdoGOlRE-/verification에 결박할 수 있는 정상 상태다 (task가 존재하고 status='reviewing'). 이 감사는 소실이 아님을 확인하고, 미제출 업무보고·플레이스홀더 증거 해시·높은 attempt_count를 은폐 없이 팀의 실제 현재 상태 그대로 6개 기관에 제출한다.

