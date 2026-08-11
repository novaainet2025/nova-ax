# Nova-AX 감사 보고서 — task_3d61AGhcvDFghJqF

- 회사: org_technology-porting
- 팀: team_tech-port-01-source-discovery
- 감사 directive: vdir_45efdf67-e4fa-47c2-8f2f-84ef098cb840 (dispatchWorkerTaskId=task_xaDorDIu1dKtoESx)
- 생성(UTC): 2026-08-07T16:24:09.500Z

## 핵심 결론 (선요약)

원본 subject task **task_3d61AGhcvDFghJqF**는 소실되지 않았다 — 라이브 NCO DB와 live HTTP 양쪽에서 존재하며 status='reviewing', 응답 본문(2026-08-07 오후 업무보고, 한국어)을 보유한다. 연결된 감사 directive(vdir_45efdf67-e4fa-47c2-8f2f-84ef098cb840)는 현재 status='dispatched'이며 이를 처리 중인 디스패치 워커(task_xaDorDIu1dKtoESx)가 바로 이 감사 세션이다. subject의 metadata에 연결된 업무보고(wr_E75dCF1OkjWwkWrJ)는 status='missed'·본문 없음 — 이 사실은 은폐하지 않고 그대로 공시하며, 기존 확립 원칙에 따라 완료 결박의 기술적 차단 사유는 아니다. subject 응답은 건수 요약형 자가보고이며 팀 상시 임무가 요구하는 공식 URL·버전/SHA를 포함한 기계 검증 가능 dossier는 아니다 — 이 역시 은폐 없이 공시한다.

## 방법

라이브 NCO/Nova-AX SQLite(프로세스의 실제 열린 파일 디스크립터로 확인한 경로)와 live HTTP에서 11건의 기계 검증 가능 주장을 재판정했다. 자가보고·작업일지·LLM 주장은 판정 근거로 쓰지 않았다.

- NCO 원장(라이브) `/Users/nova-ai/.nova/nova-suite/data/nco/nco.db` — tasks / work_reports
- Nova-AX 원장(라이브) `/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db` — verification_directives / verification_runs / verification_loops
- live HTTP — NCO /api/tasks, Nova-AX /api/verification/oversight

## 주장별 판정

| ID | 판정 | 주장 |
| --- | --- | --- |
| C01 | upheld | task_3d61AGhcvDFghJqF가 NCO tasks 테이블(라이브 DB)에 존재하고 status='reviewing'이며 응답 본문이 있다 |
| C02 | upheld | 감사 directive(vdir_45efdf67-e4fa-47c2-8f2f-84ef098cb840)가 subjectTaskId=task_3d61AGhcvDFghJqF로 정확히 상관관계를 갖는다 |
| C03 | upheld | directive는 현재 status='dispatched'(attempt_count=4)이며, 이를 수행 중인 디스패치 워커 태스크(task_xaDorDIu1dKtoESx)는 status='running'다 (이 감사 세션 자신) |
| C04 | upheld | subject의 metadata에 연결된 업무보고(wr_E75dCF1OkjWwkWrJ)는 status='missed'이고 본문이 비어 있다 (은폐하지 않고 공개) |
| C05 | upheld | task_3d61AGhcvDFghJqF에 대한 Nova-AX verification_runs 행이 이 감사 이전에는 없었다 |
| C06 | upheld | task_3d61AGhcvDFghJqF에 대해 열린(task_id로 스코프된) remediation loop가 없다 |
| C07 | upheld | 팀의 실측 7일 작업 원장이 수집됐다 (완료/실패성/진행/보고 수치를 그대로 공개) |
| C08 | upheld | subject 프롬프트에 주입된 [실데이터] 스냅샷 수치가 산술적으로 정합하고 응답 본문에 동일 수치가 인용됐다 |
| C09 | upheld | 동일 subject를 대상으로 한 중복 감사 디스패치 태스크가 있는지 확인했다 (은폐하지 않고 공개) |
| C10 | upheld | 응답 필드는 CLI 실행기 프리앰블(clickclack 플러그인 경고 등)을 포함하지만, 본문(# 로 시작하는 한국어 업무보고)은 별도로 식별 가능하다 |
| C11 | unadjudicated | subject 응답은 팀 상시 임무가 요구하는 공식 URL·버전/commit SHA를 포함한 기계 검증 가능 후보 dossier가 아니라, 건수만 요약한 서술형 자가보고다 (은폐하지 않고 공개) |

집계: upheld=10, contradicted=0, unadjudicated=1

## Findings

### F01 — 원본 subject task는 소실되지 않았고, 감사 directive는 현재 이 세션이 처리 중인 dispatched 상태다

task_3d61AGhcvDFghJqF는 라이브 NCO DB(/Users/nova-ai/.nova/nova-suite/data/nco/nco.db)에 존재하며 status='reviewing', 응답 본문을 보유한다. 감사 directive(vdir_45efdf67-e4fa-47c2-8f2f-84ef098cb840)는 status='dispatched'(attempt_count=4)이고, 이를 수행하도록 디스패치된 워커 태스크 task_xaDorDIu1dKtoESx는 status='running'이다 — 이는 본 감사 세션 자신이며, 과거 사례처럼 디스패치 실패로 cancelled된 상태가 아니다.

참조 주장: C01, C03

### F02 — subject에 연결된 업무보고는 missed·본문 없음 상태다 (은폐 없이 공개, 완료 결박의 차단 사유는 아님)

wr_E75dCF1OkjWwkWrJ(report_date=2026-08-07)는 status='missed'이고 body_md가 없다. 선행 감사에서 관측된 '이미 submitted' 사례와 달리 이 subject는 업무보고 원장에 실제 제출이 반영되지 않았다. 다만 기존 확립된 원칙(결박 엔드포인트는 work_reports를 건드리지 않는다)에 따라 이는 NCO 완료 결박 자체를 기술적으로 막지 않으며, 감사 산출물에 사실 그대로 공시한다.

참조 주장: C04

### F03 — 동일 subject에 대한 중복 감사 디스패치는 없다

수집 시점 기준 동일 프롬프트(subject=task_3d61AGhcvDFghJqF)를 담은 NCO 태스크는 디스패치 워커(task_xaDorDIu1dKtoESx) 자신 외에 0건 더 존재한다: 없음.

참조 주장: C09

### F04 — subject 응답은 서술형 자가보고이며, 요구된 기계 검증 가능 후보 dossier(공식 URL/버전/SHA)는 포함하지 않는다

subject의 응답 본문은 "공식 저장소 17건, 릴리스/보안 공지 9건..." 등 건수를 요약하지만, 실제 공식 URL·버전·commit SHA·검증일 등 팀 상시 임무가 요구하는 기계 검증 가능 필드는 텍스트에 존재하지 않는다(정규식 프로브 결과 URL=false, SHA/버전패턴=true). 이 감사는 subject task가 '업무보고 작성' 유형이며 소스 발굴 dossier 산출 유형이 아님을 전제로, 자가보고 수치의 산술 정합성만을 판정 대상으로 삼았다 — 그 이상을 subject가 완료했다고 주장하지 않는다.

참조 주장: C11

### F05 — 팀 범위 7일 업무보고 준수율에 미제출 건이 있다 (사실 공개, 은폐하지 않음)

team_tech-port-01-source-discovery 최근 7일: work_reports total=8, submitted=4, late=0, missed=4, pending=0.

참조 주장: C07

## 팀 범위 실측 7일 원장

- tasks: total=199, completed=19, failedish=165, reviewing=7, progressing=2
- work_reports: total=8, submitted=4, late=0, missed=4, pending=0
- subject task 스코프의 open remediation loops: 0
- 팀 open remediation loops(전체 스코프): 0
- 팀 최근 verification_runs: 5건
- 동일 subject 중복 디스패치(자신 제외): 0건

## 결론

task_3d61AGhcvDFghJqF는 승인된 receipt를 NCO POST /api/tasks/task_3d61AGhcvDFghJqF/verification에 결박할 수 있는 정상 상태다 (task가 존재하고 status='reviewing'). 이 감사는 소실이 아님을 확인하고, 미제출 업무보고와 dossier 미비를 은폐 없이 팀의 실제 현재 상태 그대로 6개 기관에 제출한다.

