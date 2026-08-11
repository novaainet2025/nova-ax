# 완료 감사 보고 — `org_nova-cli` / `team_cli-experience-2026`

- 감사 대상 작업: `task_r36ulDULzApWoP0M` — `[업무보고 작성]` 계열 (팀: CLI 경험 설계팀, 조직 경로: `nova-cli/cli-design`)
- 감사 지시(directive): `vdir_0e3d4ad0-fbb7-49b9-9082-7c8b0a1b5b81` (subject=본 작업, work_report_id=`completion_audit_task_r36ulDULzApWoP0M`, status=`dispatched`, attempt_count은 collector 재실행마다 증가하는 재시도 카운터라 앵커에서 제외)
- 이 지시가 파견한 워커 작업: `task_wjkkF7i37FY6PYtG` — 라이브 게이트웨이에서 `status=running`·`assigned_to=claude-code`로 조회되며 프롬프트가 이 대상 taskId를 그대로 포함한다. 이는 바로 이 감사를 수행 중인 현재 세션 자신이다.
- 감사 행위자: `nco-ax-cli-experience-completion-auditor`
- 증거 번들: `evidence/audit-cli-experience-task_r36ulDULzApWoP0M-20260808/`
- 반시드 루프 센서스 시각(UTC): `2026-08-08T10:00:00.000Z`

이 감사는 앞서 이 세션이 수행한 다른 팀 감사들(대상 행 자체가 원장에서 소실된 사례)과 구조가
다르다. 이 대상 작업은 **라이브 원장에 그대로 존재**하며 `GET /api/tasks/task_r36ulDULzApWoP0M`는
200을 반환하고 `tasks.response`에는 실제로 생성된 한국어 업무보고 본문이 들어 있다(F1). 그러나
이 작업이 채우도록 배정된 공식 업무보고 행(`work_reports.id=wr_qyqScD_L2EuvqICy`)은 마감
(`2026-08-08T09:00:00.000Z`, 관측 시점 기준 이미 경과)이 지난 뒤에도 여전히 `status=missed`,
`submitted_at`이 비어 있으며 `body_md` 길이가 0이다(F2) — 생성된 응답이 공식 업무보고로
반영되지 않았다. 이 divergence(생성됨 vs 반영 안 됨)가 이 감사의 핵심 발견이다.

## 1. 판정 요약

- 라이브 NCO 게이트웨이(`GET :6200/api/tasks/task_r36ulDULzApWoP0M`)는 **200**이며, 이 작업
  행은 존재한다(`count(*)=1`). `tasks.response`에는 내용이 있다(F1).
- 이 작업이 채우도록 배정된 `work_reports` 행 `wr_qyqScD_L2EuvqICy`는 **`status=missed`**,
  `submitted_at IS NULL`, `body_md` 길이 0이다 — 응답 본문이 생성되었다는 사실과 공식 제출
  여부는 서로 다른 질문이며, 후자는 미충족이다(F2).
- 팀 `team_cli-experience-2026`의 현재(가장 최근 마감) 슬롯은 위와 동일한 행이므로
  **`missed`**다(F3) — 팀 보고 의무는 관측 시점 기준 미충족.
- 조직 `org_nova-cli`의 현재(가장 최근 마감) 슬롯은 **`late`**(지연 제출이지만 제출은 됨)로
  충족되어 있다(F4).
- `activity_log`는 이 작업의 자체 완료 시도가 격리(quarantine)되어 `verification_rejected`로
  기록되었음을 보여준다(사유: `verified completion requires companyId, teamId, receiptId`).
  이후 `nco-audit-pending:` 자동 재시도 대기 마커가 약 10분 간격으로 계속 기록되었다(F5).
- Nova-AX 원장에는 이 작업 앞으로 발급된 `verification_runs`·`verification_receipts` 행이
  **0건** — 이번이 이 대상에 대한 첫 실제 검증 제출이다(F6).
- 감사 지시 `vdir_0e3d4ad0-fbb7-49b9-9082-7c8b0a1b5b81`는 `status=dispatched`이며, 파견된
  워커 작업(`task_wjkkF7i37FY6PYtG`)은 바로 이 감사를 수행 중인 현재 세션 자신이다(F7).
- 팀 스코프의 열린(`action_required`/`resubmitted`) 반시드 루프는 **0건**이고, 이 작업 자신
  앞으로 생성된 `verification_loops` 행도 **0건**이다(F8).
- 이 작업 프롬프트에 주입된 `[실데이터]` 블록(`[tasks]`/`[work_reports]` 집계)은 팀 원장을
  독립 재집계한 값과 어긋난다 — 프롬프트 생성 시각과 이 감사 관측 시각 사이의 시간 경과 및
  이 작업 자신의 슬롯이 `pending`에서 `missed`로 전환된 데 따른 스냅샷 특성으로 공시한다(F9).
- 발견 9건(`F1`~`F9`), 전부 이 산출물에 기록.

## 2. 발견

- **F1** (informational) — 대상 작업 `task_r36ulDULzApWoP0M`는 라이브 NCO 게이트웨이에서 200으로 조회되며, `tasks.response`에 한국어 업무보고 본문이 실제로 생성되어 있다(길이는 `groundTruth.liveResponseLength` 참조) — 이 작업은 소실되지 않았다
- **F2** (critical) — 이 작업이 채우도록 배정된 업무보고 행(`wr_qyqScD_L2EuvqICy`, 마감 `2026-08-08T09:00:00.000Z`)은 `status=missed`, `submitted_at`이 비어 있고 `body_md` 길이가 0이다 — `tasks.response`에 내용이 있음에도 그 내용이 공식 업무보고로 반영되지 않았다
- **F3** (major) — 팀 `team_cli-experience-2026`의 현재(가장 최근 마감) 업무보고 슬롯(F2와 동일 행)이 `missed`이므로, 팀의 보고 의무는 이 감사 관측 시점 기준 미충족 상태다
- **F4** (informational) — 조직 `org_nova-cli`의 가장 최근 마감 슬롯은 `status=late`로 제출은 되어 있어(지연 제출) 조직 스코프의 보고 의무는 충족된 것으로 집계된다
- **F5** (major) — `activity_log`는 이 작업의 자체 완료 시도가 격리되어 `verification_rejected`로 기록되었음을 보여준다(사유: `verified completion requires companyId, teamId, receiptId`) — 이후 `nco-audit-pending:` 자동 재시도 대기 마커가 약 10분 간격으로 계속 기록되었다
- **F6** (major) — Nova-AX 원장에 이 작업 앞으로 발급된 `verification_runs`·`verification_receipts` 행이 0건이라 이번 제출 이전에는 결박 가능한 증거가 전혀 없었다
- **F7** (informational) — `verification_directives` 행 `vdir_0e3d4ad0-fbb7-49b9-9082-7c8b0a1b5b81`(이 작업이 subject)는 `status=dispatched`이며, 이 지시가 파견한 워커 작업(`task_wjkkF7i37FY6PYtG`)은 `status=running`·`assigned_to=claude-code`이고 프롬프트가 이 대상 taskId를 포함한다 — 그 워커가 바로 이 감사를 수행 중인 현재 세션 자신이다
- **F8** (informational) — 팀 스코프에 열린(`action_required`/`resubmitted`) 반시드 루프는 0건이며, 이 작업 자신 앞으로 생성된 `verification_loops` 행도 0건이다
- **F9** (informational) — 이 작업 프롬프트에 주입된 `[실데이터]` 블록의 `[tasks]`·`[work_reports]` 집계는 팀 원장을 독립 재집계한 값과 어긋난다 — 이는 프롬프트 생성 시각(07:20:59Z)과 이 감사 관측 시각 사이에 새 작업이 쌓이고 이 작업 자신의 슬롯이 `pending`에서 `missed`로 전환된 시간 경과 때문이며, NCO 프롬프트 주입 파이프라인의 스냅샷 특성으로 공시한다

## 3. 지시 요구사항 이행 판정 (이 감사 산출물 자신)

| ID | 요구사항 | 판정 |
|---|---|---|
| REQ-1 | 대상에 관한 모든 주장을 지상 진실과 대조해 판정 | `assertions[].verdict` 전부 산출, 미판정 0건 |
| REQ-2 | 이 감사 산출물의 모든 발견을 본문에 마커·앵커로 기록 | `F1`~`F9` 전부 이 문서에 기록 |
| REQ-3 | 팀 스코프 열린 반시드 루프를 전부 산출물에 식별자로 기록 | 0건(공집합) — 공란이 아니라 판정 |
| REQ-4 | 증거 번들 파일 무결성(해시·바이트) 자기검사 | `bundle-selfcheck.json` 결함 0건 |
| REQ-5 | 이 작업이 채우도록 배정된 업무보고 슬롯이 실제로는 missed로 남아있는 조직적 결함을 findings에 명시 | 본 문서 F2/F3에 명시 |

## 4. 업무보고 수신 현황 (팀·조직 스코프, 라이브 원장 최근 이력)

| 스코프 | 행 | 날짜 | 슬롯 | 상태 | 제출시각 |
|---|---|---|---|---|---|
| 팀 | `wr_qyqScD_L2EuvqICy` | 2026-08-08 | pm | missed | — (이 감사 대상 작업이 채웠어야 할 슬롯) |
| 팀 | `wr_yDbLIfxEQeb7QhjA` | 2026-08-08 | am | missed | — |
| 팀 | `wr_3rvGXFQIOXkWcVaF` | 2026-08-07 | pm | submitted | 2026-08-07T08:48:09.000Z |
| 팀 | `wr__o3WyhJRJWtnyh00` | 2026-08-07 | am | late | 2026-08-07T02:48:50.365Z |
| 팀 | `wr_AdszEj2tu18ZiCI5` | 2026-08-06 | pm | submitted | 2026-08-06T16:24:26.082Z |
| 팀 | `wr_fyyy-5BsYIDiqyVb` | 2026-08-06 | am | missed | — |
| 조직 | `wr_zt2Ic-1jQUIO5Uy3` | 2026-08-08 | pm | late | 2026-08-08T09:00:16.000Z |
| 조직 | `wr__i9u1KQ_QpQ_M7Uy` | 2026-08-08 | am | missed | — |
| 조직 | `wr_nhlcXw_IL_fVLwEX` | 2026-08-07 | pm | submitted | 2026-08-07T08:04:13.000Z |
| 조직 | `wr_6OXDAVndI0w128XN` | 2026-08-07 | am | missed | — |

팀 스코프는 최근 6개 슬롯 중 2건 `missed`, 1건 `late`, 2건 `submitted`, 1건 `missed`로 혼재되어
있으며, 이 감사 대상(`task_r36ulDULzApWoP0M`)이 채웠어야 할 가장 최신 슬롯이 바로 그 `missed`
행이다. 조직 스코프는 오늘 오후 슬롯이 `late`(지연 제출)로 충족되어 있다.

## 5. 반시드 루프 센서스 (팀 스코프, 센서스 `2026-08-08T10:00:00.000Z`)

팀 `team_cli-experience-2026` 스코프에 `action_required`/`resubmitted` 상태의 열린 루프는
0건이다(F8). 이 작업 자신 앞으로 생성된 `verification_loops` 행도 0건이다 — 이번이 이 대상에
대한 첫 검증 시도이므로 아직 반시드 루프가 만들어질 기회가 없었다.

## 6. 감사 자신의 결박 조건

이 감사가 제출하는 실행은 대상 작업 `task_r36ulDULzApWoP0M` 앞으로 나간다. 이 작업은 라이브
NCO 게이트웨이 원장에 실제로 존재하므로(F1), `POST :6200/api/tasks/task_r36ulDULzApWoP0M/verification`은
정상적으로 이 작업의 검증 상태를 갱신할 것으로 예상된다(결박 순서: 먼저 NCO 게이트웨이 POST,
그것이 터미널 실패로 끝나는 경우에만 Nova-AX 직접 소비로 대체). 이 결박은 **이 감사 산출물
자신의 완결성**(모든 주장 판정, 모든 발견 기록, 열린 루프 공개, 번들 자기검사 무결성)을
증명하는 것이지, 대상 작업이 실제로 업무보고 의무를 이행했다는 것을 의미하지 않는다 — 그
의무는 F2/F3에 명시된 대로 여전히 미충족이며, 이 결박이 그 사실을 바꾸지 않는다.

제출 요구사항 5건은 각각 자기만의 KPI로 결박한다. `requirements[].satisfied`는 제출자가
공급하는 boolean이므로 그것만으로는 아무것도 증명하지 못한다. 같은 술어를 `measurements[]`로
한 번 더 걸어두면, 값을 되돌린 반사실 예행이 반드시 떨어진다 — 그 반사실 결과를
`dry-run-result.json`에 증거로 남긴다. 다만 이것은 시스템이 강제하는 장치가 아니라 제출자의
자기 규율이다.

## 7. 원본 작업(`task_r36ulDULzApWoP0M`) 완료에 대한 결론

이 작업 자체는 라이브 원장에 존재하고 응답도 생성되어 있으므로(F1), NCO 결박
(`POST /api/tasks/task_r36ulDULzApWoP0M/verification`)은 구조적으로 도달 가능하다. 그러나
이 감사가 결박으로 종결하는 것은 **이 작업의 검증 사이클**(자체완료 실패 → 격리 →
completion-bridge 재시도 폭주 → 이 감사 지시 → 6/6 승인 → 결박)이지, "업무보고 의무를
실제로 이행했다"는 사실이 아니다. 업무보고 의무의 실질 미이행(F2/F3)은 이 감사가 결박한다고
해소되지 않는 팀 차원의 별개 결함이며, 원인은 이 작업이 생성한 응답이 `work_reports.body_md`로
승격(promote)되는 파이프라인 단계 어딘가에서 유실된 것으로 보인다(정확한 실패 지점은 이
감사의 관측 범위 밖이며, 코어팀 조사가 필요한 별도 항목으로 공시한다). 팀 스코프의 반시드
루프가 없으므로(F8) 검증기준의 루프 완료 조건은 공집합으로 충족된다.
