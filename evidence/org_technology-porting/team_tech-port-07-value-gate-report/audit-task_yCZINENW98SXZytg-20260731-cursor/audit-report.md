# 기술이식 07 가치판단게이트 팀 — Nova-AX 정기 감사 소견서

- 상태: final (확정 기록)
- 회사 / 팀: `org_technology-porting` / `team_tech-port-07-value-gate-report`
- 감사 대상 원본 작업: `task_yCZINENW98SXZytg` (지시 `vdir_3af5c3dd-fb42-439d-acb4-f6249c43d08c`)
- 감사 actor: `cursor-agent` · 관측 시각 `2026-07-31T03:52:31.335Z`
- 판정 근거: NCO SQLite `db/nco.db` 와 Nova-AX SQLite `db/nova-ax.db` 원본 행. 자가보고 점수·업무일지·LLM 서술은 읽지 않았다.
- 반시드 루프: `vloop_d2e5b144-c065-4934-9f92-481fb0b43169` → attempt approved → status=completed (latestRun `vrun_7d514bd9-9af0-4012-986a-1ad2109527e3`)

## 1. 팀 헌장과 판정 규칙

헌장(`teams.charter`): 7단계 가치판단 게이트. 안전, 복구 가능성, 기능·성능, 유지보수, 라이선스와 적합성을 종합한다. 첫 부분에 정확히 한 줄 PORT_DECISION: APPROVE 또는 PORT_DECISION: REJECT를 기록하며 증거 부족 시 기본값은 거부다.

따라서 헌장 준수는 `body_md` 의 첫 비어있지 않은 줄이 정규식 `^PORT_DECISION:\s*(APPROVE|REJECT)\s*$` 에 일치하는지로 기계 판정된다.
윈도 분할 시점은 `2026-07-29T00:00:00.000Z` (관측 이력의 중간점)이고 KPI 계산 전에 고정했다.

## 2. 실측 KPI

| 지표 | 기준선 | 현재 | 목표 | 방향 | 표본 |
|---|---|---|---|---|---|
| charter-port-decision-compliance-rate | 10 | 100 | 100 | higher_is_better | 5 |
| work-report-reception-rate-current-window | 80 | 100 | 100 | higher_is_better | 5 |
| agent-protocol-residue-rate | 20 | 0 | 0 | lower_is_better | 5 |

- 기준선 윈도: 마감 10건 / 수신 8건 / 헌장준수 1건 / 프로토콜 잔재 2건
- 현재 윈도: 마감 5건 / 수신 5건 / 헌장준수 5건 / 프로토콜 잔재 0건
- 전기간: 마감 15건 / 수신 13건(86.67%) / 헌장준수 6건(40%)

전기간 수치를 함께 싣는 이유는 현재 윈도만으로 100% 를 주장하지 않기 위해서다. 목표 달성은 현재 윈도 한정이다.

## 3. 보고서별 판정

| 보고 | 상태 | 헌장 | 프로토콜 잔재 | 본문 바이트 |
|---|---|---|---|---|
| 2026-07-24 am | submitted | X | - | 777 |
| 2026-07-24 pm | submitted | X | - | 789 |
| 2026-07-25 am | submitted | O | - | 1938 |
| 2026-07-25 pm | missed | X | - | 0 |
| 2026-07-26 am | missed | X | - | 0 |
| 2026-07-26 pm | submitted | X | - | 542 |
| 2026-07-27 am | late | X | - | 1083 |
| 2026-07-27 pm | submitted | X | - | 968 |
| 2026-07-28 am | submitted | X | thinking-tag | 2600 |
| 2026-07-28 pm | submitted | X | raw-tool-call-json | 12272 |
| 2026-07-29 am | submitted | O | - | 3419 |
| 2026-07-29 pm | submitted | O | - | 2562 |
| 2026-07-30 am | submitted | O | - | 2100 |
| 2026-07-30 pm | submitted | O | - | 1462 |
| 2026-07-31 am | submitted | O | - | 2646 |

## 4. 검증 원장 상태

- 이 스코프의 실행 17건, task_id 그룹별 최신 실행 8건
- 미해결 실패 그룹 1건: task_id='' → vrun_8b939586-3c08-48fd-a9d6-8ac13fbe0db4
- 열린 반시드 루프 0건 (대상 `vloop_d2e5b144-c065-4934-9f92-481fb0b43169` 는 completed)
- 열린 지시 8건

## 5. 종결되지 않은 실패 (공시)

### OF-1-empty-taskid-poison-group — 빈 taskId 실행 그룹이 스코프 준수를 구조적으로 차단

verification_runs 에 task_id='' 인 그룹이 있고 최신 실행 vrun_8b939586-3c08-48fd-a9d6-8ac13fbe0db4 가 rejected 다. 준수 판정은 task_id 로 그룹핑한 최신 실행 기준이라 이 그룹이 unresolved_failures=1 을 고정시킨다. submit() 은 taskId 를 ID_RE 로 먼저 검사하므로 task_id='' 인 실행은 6개 기관 전부에서 필연 거부된다 — 즉 정상 제출로는 이 그룹을 approved 로 뒤집을 수 없다.

### OF-2-scope-directive-deadlock — 스코프 지시 vdir_b8905d39 는 종결 경로가 없음

지시 종결 경로는 두 가지뿐이다. (a) 승인 제출 시 스코프 unresolved_failures=0 이면 일괄 completed — OF-1 로 차단. (b) 영수증 소비 시 subject_task_id=input.taskId 인 지시만 completed — 이 지시의 subject_task_id 는 NULL 이므로 NULL/'' 로는 성립하지 않는다.

### OF-3-all-time-reception-below-target — 전기간 보고 수신률 미달

전기간 수신률은 13/15 = 86.67% 이며 100% 가 아니다. 미수신 2026-07-25 pm, 2026-07-26 am 두 건은 본문·source_task_id 가 모두 없어 소급 재유도가 불가능하다.

이 세 건은 이번 감사로 해소되지 않았다. 특히 OF-1·OF-2 는 팀의 산출물 결함이 아니라 검증 권한 모듈의 구조적 결함이며, 스코어러나 판정 코드를 자가 수정해 통과시키는 것은 감사 무결성 위반이므로 수정 없이 공시만 한다.

## 6. 결론

현재 윈도 기준 헌장 게이트·보고 수신·산출물 청결도 세 지표는 목표를 충족하고 기준선 대비 개선됐다. 열린 반시드 루프는 0건이다. 스코프 준수 플래그(compliantScopes)는 OF-1 이 남아 있는 한 1 이 될 수 없다. 이 소견서는 그 상태를 있는 그대로 기록한다.
