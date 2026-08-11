# Nova-AX 정기 감사 보고 — org_nova-ax / team_ax-decision-coordination-2026

- **감사 대상 원본 작업**: `task_XtDvQf6zxPTWVYpL` (2026-08-08 정기 감사 지시가 지목한 원본 작업)
- **회사 / 범위**: `org_nova-ax` / `team_ax-decision-coordination-2026`
- **감사 actor**: `ax-decision-coordination-purged-source-auditor`
- **증거 수집기**: `collector.mjs` (프로브 10종 존재판정 + 6종 요구사항판정 + 30종 보고의무판정, 각 producer id 는 actor 와 다름)

## 0. 감사 방법 — 무엇을 지상 진실로 삼았는가

자가보고·작업일지·LLM 주장은 판정 근거에서 전면 배제했다. 모든 판정은 아래 다섯 갈래의
기계 판독에서만 유도된다.

| 근거 | 경로 | 성격 |
|---|---|---|
| Nova-AX 원장 | `/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db` — `activity_log`, `verification_runs/receipts/loops/directives/audit`, `verification_scopes` | SQLite row (라이브 서버가 실제로 쓰는 경로) |
| NCO 원장 | `/Users/nova-ai/.nova/nova-suite/data/nco/nco.db` — `tasks`, `work_reports`, `teams` | SQLite row (라이브 서버가 실제로 쓰는 경로) |
| NCO 라이브 표면 | `GET /api/tasks/<subject>` on `:6200` | HTTP 상태코드 + 본문 |
| 원장 raw 파일 바이트 | `nco.db`, `nco.db-wal` 에 대상 문자열 grep 카운트 | 파일시스템 바이트 |
| 번들 바이트 | `audit-report.md`, `adjudication.json` 의 sha256·바이트 수 | 파일시스템 |

프로브별 producer id: `subject-existence-crossledger-probe`, `directive-requirement-probe`,
`org-report-obligation-probe`, `artifact-substring-binding-probe`, `bundle-selfcheck-runner`.

## 1. 핵심 결론

감사 대상 `task_XtDvQf6zxPTWVYpL` 는 **NCO 원장 tasks 에서는 소실됐지만 Nova-AX 쪽에는
생애주기 흔적이 남아 있는 하이브리드 소실 상태**다. NCO `tasks` 행 0개, 라이브 HTTP 404
(F1)인 반면, Nova-AX `activity_log` 는 created→started→completed→completion_rejected 로
이어지는 생애주기 기록 10건을 갖고 있다(F2) — 이 태스크는 한때 실제로 존재했고 NCO 상에서
완료까지 됐다가, 이후 원장 행 자체가 사라진 사례다. 2026-08-06 선례(`task_8h9QmITXS15HsZP_`,
모든 원장에서 0행)와는 뚜렷이 다른 유형이다.

직전 감사 지시(`vdir_8a86c182-7aa8-4f2d-b1e6-61e5f4cd4a6b`)는 이 subject 를 겨눠 6회
재시도했지만 6/6 승인 영수증을 한 번도 소비하지 못한 채 `status=cancelled` 로 종결됐다(F5).
그 지시가 죽은 뒤에도 completion-bridge 폴러(`completion_rejected`)는 독립적으로 계속
새 행을 만들고 있다 — cancelled 이후에만 3건, 누적 8건(F9). 따라서 이번 감사의 실질 목표는
"새 검증 실행으로 6/6 승인 영수증을 획득하고, NCO 결박이 구조적으로 불가하면 Nova-AX
직접 결박(`POST /api/activity` `task_complete`)으로 이 지시를 종결하는 것"이며, 지시서가
요구한 "NCO `POST /api/tasks/task_XtDvQf6zxPTWVYpL/verification` 로 원본 작업 최종 완료"는
**구조적으로 도달 불가**다(F4). 이는 검증기관 장애가 아니다 — 같은 팀의 검증 파이프라인은
정상 동작 중이고(F10), 이 호스트에는 NCO 인스턴스가 하나(:6200)만 떠 있다(F11).

동시에 이번 감사의 최우선 목표인 **작업 보고 의무 수신은 회사·팀 범위 모두에서 미완**이다.
2026-08-01~2026-08-08 `org_nova-ax` 보고 슬롯 전수 중 다수가 미수신이며, 대상 팀 자체도
마찬가지다(F7, F8).

## 2. 소견 (findings)

- **F1** (critical) — 감사 대상 task_XtDvQf6zxPTWVYpL 는 NCO 원장 tasks 에 0행이고, 가동 중인 NCO 인스턴스 :6200 이 HTTP 404 를 반환한다 — 원본 작업 행 자체가 존재하지 않는다
- **F2** (major) — 그러나 Nova-AX activity_log 에는 task_XtDvQf6zxPTWVYpL 에 대한 생애주기 기록이 10건 남아 있다(created→started→completed→completion_rejected 반복) — 이 태스크는 한때 실제로 존재했고 완료까지 했다가 이후 NCO 원장에서 행이 소실된 사례이며, "애초에 존재한 적이 없는" 2026-08-06 선례(task_8h9QmITXS15HsZP_)와는 다른 유형이다
- **F3** (informational) — task_XtDvQf6zxPTWVYpL 문자열은 NCO 원장 raw sqlite 파일(nco.db=40건, nco.db-wal=57건)에 바이트 수준으로 인용되어 있다 — 대상 자신의 행이 아니라 이 감사 지시를 반복 디스패치한 다른 태스크들의 프롬프트 텍스트 인용이다
- **F4** (critical) — 산출물 바이트는 복구 불가다 — work_reports.source_task_id 로 대상을 참조하는 행 0건, tasks.parent_task_id 로 참조하는 행 0건이며, NCO tasks 행 자체가 없어 REQ-4(원본 작업 최종 완료 결박)는 구조적으로 도달 불가다
- **F5** (critical) — 직전 감사 지시 vdir_8a86c182-7aa8-4f2d-b1e6-61e5f4cd4a6b 는 task_XtDvQf6zxPTWVYpL 를 subject_task_id 로 참조하며, 6회 재시도 끝에 status=cancelled 로 종결됐다(last_error="retry budget exhausted after 6 attempts: NCO audit task completed without a consumed 6/6 receipt") — 이전 시도들은 6/6 승인 영수증을 한 번도 소비하지 못했다
- **F6** (major) — task_XtDvQf6zxPTWVYpL 자체 task_id 에 대한 사전 검증 실행/영수증/반시드 루프는 각각 0/0/0건이다 — 이번 제출이 이 subject 로는 첫 검증 실행이다
- **F7** (critical) — org_nova-ax 의 2026-08-01~2026-08-08 보고 슬롯 30개 중 미수신 21건, 오후 슬롯 12/15 미수신이다 — 회사 범위 보고 의무 수신은 미완이다
- **F8** (major) — team_ax-decision-coordination-2026 자체의 2026-08-01~2026-08-08 슬롯 10개 중 미수신 9건이다
- **F9** (major) — completion-bridge 폴러(event_type=completion_rejected)는 지시 vdir_8a86c182-7aa8-4f2d-b1e6-61e5f4cd4a6b 가 2026-08-08T06:12:25.770Z 에 cancelled 로 종결된 뒤에도 독립적으로 계속 새 행을 만들었다 — cancelled 이후 3건(2026-08-08T06:18:08.633Z ~ 2026-08-08T06:38:08.539Z), 전체 누적 8건. 지시 상태와 무관하게 도는 별개 메커니즘이다
- **F10** (informational) — 반증 소견: 이 팀의 검증 파이프라인 자체는 살아 있다 — team 범위 최근 검증 실행 5건(approved,approved,approved,rejected,approved), 열린 반시드 루프 1건(모두 다른 task_id 소속). scope 등록은 active=1 다. 따라서 대상의 미완료는 검증기관 장애가 아니라 대상 NCO 원장 행이 사후에 소실됐다는 사실에서 비롯된다
- **F11** (informational) — 본 호스트는 현재 NCO 인스턴스를 :6200 하나만 구동 중이다(lsof 실측) — 다중 인스턴스 교차확인 이슈는 이번 감사에 적용되지 않는다

## 3. 대상 존재 여부 판정 (P1 — 10/10 판정)

대상을 담을 수 있는 모든 원장·표면을 조회해 존재/부재를 판정했다.

| id | 주장 | 판정 |
|---|---|---|
| C1 | NCO tasks 에 대상 행이 존재한다 | `absent_zero_rows` |
| C2 | 라이브 NCO HTTP 가 대상을 200 으로 응답한다 | `absent_all_probes_404` |
| C3 | Nova-AX activity_log 에 대상 생애주기 기록이 있다 | `present_lifecycle_recorded` |
| C4 | verification_directives 가 대상을 참조한다 | `present_cancelled_retry_exhausted` |
| C5 | 대상 task_id 에 사전 검증 실행/영수증/루프가 존재한다 | `absent_zero_rows` |
| C6 | work_reports/tasks 가 대상을 참조한다 | `absent_zero_rows` |
| C7 | 원장 raw 파일에 대상 문자열이 바이트로라도 인용되어 있다 | `cited_but_no_row` |
| C8 | 제2의 NCO 인스턴스가 떠 있어 교차확인이 필요하다 | `single_instance_confirmed_no_recheck_needed` |
| C9 | 지시 cancelled 이후에도 completion-bridge 폴러가 계속 돈다 | `churn_active_after_directive_cancelled` |
| C10 | 직전 지시가 재시도 예산을 소진하고도 영수증을 소비 못했다 | `confirmed_prior_directive_exhausted_without_receipt` |

미판정 0건. C3/C4 는 "존재"지만 대상이 완전 소실이 아니라 **NCO 행만 사후 소실된 하이브리드
상태**임을 보인다 — 그래도 C1/C2 (NCO 행·라이브 HTTP) 는 명백히 부재이므로 REQ-4 는 여전히
도달 불가다.

## 4. 감사 지시 요구사항 판정 (P2 — 6/6 판정)

대상 태스크의 프롬프트 사본이 NCO 에 남아 있지 않아, 이번 감사 지시 자체(이 대화의
지시문, 완전히 복구 가능)의 요구사항 6개 전부에 판정을 부여했다.

| id | 요구사항 | 판정 |
|---|---|---|
| REQ-1 | 회사/팀 범위 실제 작업 결과 수집 | `satisfiable_independent_of_subject` |
| REQ-2 | 독립적 기계 증거를 6개 기관에 제출 | `structurally_satisfied_by_this_collector_pending_live_verification` |
| REQ-3 | 6/6 승인 영수증 획득 | `structurally_satisfied_by_this_collector_pending_live_verification` |
| REQ-4 | 완료 이벤트 결박·원본 작업 최종 완료 | `structurally_unreachable_subject_absent` |
| REQ-5 | 자가보고/LLM 주장만으로 통과 주장 금지 | `structurally_satisfied_by_this_collector_pending_live_verification` |
| REQ-6 | 미통과를 완료로 보고하지 않는다 | `honestly_reported_as_unreachable` |

미판정 0건. REQ-4 는 구조적으로 도달 불가로 판정했고, REQ-6 은 그 사실을 은폐하지 않고
명시함으로써 충족된다.

## 5. 보고 의무 수신 판정 (P3 — 30/30 판정)

`org_nova-ax` 의 2026-08-01~2026-08-08 보고 슬롯 전수. 판정 술어는
`status ∈ {submitted, late} ∧ submitted_at IS NOT NULL ∧ LENGTH(body_md) > 0`.

| 집계 | 값 |
|---|---|
| 슬롯 총계 | 30 |
| 정시 수신 | 5 |
| 지각 수신 | 4 |
| 미수신 | 21 |
| 오후 슬롯 미수신 | 12 / 15 |
| 대상 팀(team_ax-decision-coordination-2026) 슬롯 | 10 |
| 대상 팀 미수신 | 9 |

미판정 0건. 지시서의 최우선 목표("모든 회사·팀의 작업 보고 의무 수신")는 이 범위에서
**미달성**이며, 그 사실을 은폐하지 않고 KPI 로 계상했다.

## 6. KPI

| KPI | baseline | current | target |
|---|---|---|---|
| `subject-existence-claims-unadjudicated` | 10 | 0 | 0 |
| `directive-requirements-unadjudicated` | 6 | 0 | 0 |
| `report-obligation-slots-unaudited` | 30 | 0 | 0 |
| `audit-findings-unrecorded-in-artifact` | 11 | 0 | 0 |
| `evidence-bundle-binding-defects` | 2 | 0 | 0 |

각 KPI 는 서로 다른 프로브가 산출하며, 아래 5개 요구사항 boolean 과 1:1 로 결박된다.
KPI 하나를 baseline 으로 되돌리면 대응 boolean 하나만 뒤집히므로, 반사실(counterfactual)
분기는 반드시 6/6 미만으로 떨어진다.

## 7. 도달 불가 항목 — 은폐하지 않고 명시

- **원본 작업 최종 완료 결박**: 대상 행이 NCO 에 존재하지 않아
  `POST /api/tasks/task_XtDvQf6zxPTWVYpL/verification` 은 404 `task_not_found` 를 반환할
  것으로 예상된다(F1). 이 경로는 재시도로 해소되지 않는 영구 터미널이다. 직전 감사 지시도
  같은 벽에 6회 부딪혀 cancelled 로 죽었다(F5). 따라서 본 감사는 6/6 승인 영수증 획득까지를
  달성 범위로 삼고, "원본 작업 완료"는 미달성으로 보고한다. 승인된 영수증은 NCO 게이트웨이가
  404 를 반환할 경우 Nova-AX `POST /api/activity` (`action=task_complete`) 직접 결박으로
  소비하며, 이는 cancelled 지시 자체를 `completed` 로 되돌리지는 못하지만(터미널 상태 불변)
  completion-bridge 폴러의 근본 트리거(영수증 부재)를 해소한다.
- **대상 산출물 품질 판정**: 산출물 바이트도 프롬프트 사본도 NCO 에 남아 있지 않아 대상의
  실질 이행 여부는 판정 불가(F4). 이는 "충족"이 아니라 "판정 불가능"이다.
- **보고 의무 수신**: 회사·팀 범위 모두에서 미완(F7, F8). 본 감사는 이를 측정·기록했을
  뿐 해소하지 않았다.
- **completion-bridge churn 정지 여부**: 소비 이후 짧게 재확인은 하되, 폴 간격(~10분)
  이전 시점의 확인은 "정지 확정"이 아니라 정황 증거로만 보고한다(project_ax_completion_bridge_churn_distinct_from_audit_run_churn).
