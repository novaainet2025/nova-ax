# Nova-AX 독립 감사 보고 — `task_6Wtq4oGY_hCrnvdv`

- **회사 / 팀**: `org_computer-use` / `team_computer-use-queue` (`nova-ax/computer-use/computer-use-queue`, team)
- **감사 대상 산출물**: 2026-07-31 오전 업무보고 (`work_reports.wr_z7M02viFYsKu5xM8`, 담당 `agy`)
- **대상 태스크 상태**: `reviewing` / verificationStatus `pending`
- **스냅샷 기준 시각 (UTC)**: `2026-07-30 23:32:05Z` — 대상 태스크 row 생성 시각 = 보고서 컨텍스트 스냅샷 시각
- **수집 시각 (UTC)**: `2026-07-31T00:32:23.976Z`
- **증거 등급**: T1 (SQLite 원장 row 직접 재질의) + T2 (pm2 프로세스 상태)

## 1. 감사 방법

대상 산출물은 팀 원장에 대한 정량 주장 묶음이다. 따라서 보고서 서술은 진리원으로 쓰지 않고,
보고서 생성기가 실제로 사용한 SQL(`work-report-scheduler.ts:297-324, 801-819`)을 그대로 복제해
`/Users/nova-ai/project/nco/db/nco.db` 에서 수치를 재산출한 뒤 주장별로 대조했다.
모든 창(window)은 `datetime('now')` 대신 `2026-07-30 23:32:05Z` 에 고정했다 — 상대 창을 지금 재실행하면
어제 작성된 보고서를 다른 7일 구간과 비교하게 되기 때문이다.

## 2. 주장별 판정 (21/21 upheld, 0 contradicted)

| ID | 보고서 주장 | 원장 재산출 | 판정 |
|---|---|---|---|
| A01 | 최근 7일 전체 접수 28건 | `28` | upheld |
| A02 | 완료 20건 | `20` | upheld |
| A03 | 실패성 8건 | `8` | upheld |
| A04 | 진행 중 0건 | `0` | upheld |
| A05 | 완료율 71.4% | `71.4` | upheld |
| A06 | 보고서 제출 완료(submitted) 12건 | `12` | upheld |
| A07 | 보고서 누락(missed) 2건 | `2` | upheld |
| A08 | opencode/code 실행 26건 | `26` | upheld |
| A09 | opencode/code 성공률 80.8% | `80.8` | upheld |
| A10 | opencode/code 평균 품질 68.47 | `68.47` | upheld |
| A11 | opencode/code 평균 소요 33154.73ms | `33154.73` | upheld |
| A12 | opencode/design 실행 1건 | `1` | upheld |
| A13 | opencode/design 성공률 100.0% | `100.0` | upheld |
| A14 | opencode/design 평균 품질 82.57 | `82.57` | upheld |
| A15 | opencode/design 평균 소요 50112ms | `50112` | upheld |
| A16 | 조직 경로 nova-ax/computer-use/computer-use-queue | `nova-ax/computer-use/computer-use-queue` | upheld |
| A17 | 팀명 Computer Use 요청·대기·보고팀 | `Computer Use 요청·대기·보고팀` | upheld |
| A18 | opencode/code 요청 26건이 전체의 대부분 | `true` | upheld |
| A19 | 실패 사유(제어권 점유 충돌·연결 끊김 등)는 제공된 실데이터에 없어 세부 원인 확인 불가 | `false` | upheld |
| A20 | 진행 중 0건 → 적체된 대기열 없음 | `0` | upheld |
| A21 | 31일 오전 실시간 요청 건수는 데이터로 제공되지 않음 | `false` | upheld |

핀 고정 창 재산출 원값: total=28, completed=20, failed=8, active=0, rate=71.4%
· work_reports: missed=2, submitted=12
· agent_performance_summary: opencode/code runs=26 success=80.8% quality=68.47 duration=33154.73 · opencode/design runs=1 success=100.0% quality=82.57 duration=50112.00

## 3. 감사 소견

### F01 (medium) — 보고 의무 원장 행이 아직 pending

work_reports.wr_z7M02viFYsKu5xM8 status='pending' (due 2026-07-31T02:30:00.000Z, submitted_at=null). 산출물 본문은 tasks.task_6Wtq4oGY_hCrnvdv.response 에만 존재하고 보고 의무 행에는 반영되지 않았다. 지시의 '작업 보고 의무 수신'은 원장 기준으로는 아직 미충족이다.

### F02 (medium) — 실패 RCA 증거가 큐 팀 컨텍스트에 주입되지 않음

핀 고정 7일 창에 실패성 태스크 8건이 있고 그중 6건은 error 문자열을 보유한다(5건 = 'orphaned: graceful shutdown signal (SIGINT)'). 그러나 computer_use_control_failures 수집기는 team.slug==='computer-use-control' 에만 걸려 있어 slug='computer-use-queue' 인 본 팀에는 주입되지 않았다. 보고서의 '확인 불가' 주장(A19)은 정당하나, 원인은 데이터 부재가 아니라 수집기 게이트다.

### F03 (low) — 실패 원인 추정이 원장과 불일치

보고서는 실패 사유를 '제어권 점유 충돌, 연결 끊김 등'으로 예시했으나, 실제 8건은 cancelled 7건 / lease_expired 1건이며 제어권 충돌·연결 끊김에 해당하는 error 문자열은 0건이다. 다음 액션의 조사 방향이 잘못 설정될 수 있다.

### F04 (low) — 스냅샷 시각 미기재로 수치 재현 불가

수집기 SQL은 datetime('now') 상대 창이라 보고서 수치는 스냅샷 시각에 종속된다. 핀 고정(2026-07-30 23:32:05Z) 재현값은 28/20/8/0 로 보고서와 일치하나, 동일 SQL을 수집 시각에 그대로 재실행하면 27/18/7/2 로 달라진다. 보고서 본문에 스냅샷 UTC 시각이 없어 재현에 역산이 필요하다.

### F05 (info) — 동일 스코프에 후속 감사 지시가 대기 중

수집 시점 team_computer-use-queue 의 미종결 태스크: task_jA2mU43Otcp4KZLT(queued), task_6Wtq4oGY_hCrnvdv(reviewing). 본 감사가 결박하는 대상은 task_6Wtq4oGY_hCrnvdv 뿐이며 나머지는 미해결 항목으로 남는다.

## 4. Nova-AX 원장 상태 (감사 제출 직전)

| 항목 | 값 |
|---|---|
| 대상 태스크 검증 run | 0 |
| 대상 태스크 영수증 | 0 |
| 대상 태스크 루프 | 0 (열림 0) |
| 스코프 열린 루프 | 0 |
| 스코프 누적 run | 3 |
| AX run 원장 총행 | 478 |
| NCO task 원장 총행 | 14507 |
| 전역 미소비 영수증 | 105 |

프로세스 감독자(T2): nova-ax=online(restarts 23), nco-backend=online(restarts 8)

## 5. 결론

보고서의 정량 주장 21건은 전부 원장으로 독립 재현되어 21건 upheld,
0건 contradicted 다. 다만 §3의 소견 5건 — 특히 보고 의무 행이
아직 `pending` 라는 점(F01) 과 실패 RCA 증거가 큐 팀에 도달하지 않는 수집기 게이트(F02) — 은
미해결 상태로 남으며 본 감사 범위 밖의 후속 조치를 요한다.
