# Nova-AX 정기 감사 보고 — org_nco-evolution / team_gov-evolution-learning

- 감사 대상: `task_Oia_oa_Bb0A3lDQV` ([업무보고 작성] 2026-08-07 오후, Continuous Learning)
- 감사 지시: `vdir_4f2ec868-195d-4df0-998c-7862bb3a6cc7`
- 생성 시각: 2026-08-08 (UTC 타임스탬프는 본문 각 항목에 개별 명시)
- 산출물 성격: NCO/AX SQLite 원장 행 + 라이브 HTTP 게이트웨이 응답. 대상은 대화형 업무보고 텍스트이며 public UI 표면이 없다.

## 1. 대상 요약

`task_Oia_oa_Bb0A3lDQV`는 팀 `team_gov-evolution-learning`의 2026-08-07 오후 정기 업무보고 작성 작업이다. 대상은 완전한 한국어 markdown 응답을 생성했고 스스로 완료를 시도했으나, Nova-AX 조직 감사(`organizationAuditRequired=true`)를 통과하지 못해 `status=reviewing` 상태로 정지되어 있다. 이 감사는 독립적인 기계 증거를 수집해 6개 기관에 제출하고, 승인 시 수령한 receiptId로 이 작업의 완료 이벤트를 결박한다.

## 2. 주장 대조 (assertions)

| ID | 주장 | 판정 |
|---|---|---|
| A1 | 대상은 라이브 NCO 원장에서 조회 가능하며 status=reviewing이다 | 아래 F1 참조 |
| A2 | 응답 본문은 잘림 없음 + 요구사항 1-4 구조적 충족 | 아래 F2 참조 |
| A3 | 응답이 인용한 실데이터 8개 수치가 프롬프트 원 수치와 일치 | 아래 F2 참조 |
| A4 | [묵시] response 필드 전체(프리앰블 포함)가 제목·불릿 기준 한국어 전용 요구사항 충족 | 아래 F3 참조 |
| A5 | [묵시] 보고서 본문만 기준으로도 한국어 전용 요구사항 충족 | 아래 F3 참조 |
| A6 | [묵시] 응답이 이미 work_reports 행으로 제출완료됨 | 아래 F5 참조 — 반증됨 |
| A7 | [묵시] 대상이 외부 감사 없이 자체 완료될 수 있었음 | 아래 F4 참조 — 반증됨 |
| A8 | [묵시] 이 지시의 워커 작업은 이 감사 세션과 별개 | 아래 F8 참조 — 반증됨 |
| A9 | 이 작업 앞으로 이미 발급된 verification_runs/receipts 존재 | 아래 F7 참조 — 반증됨(최초 제출) |
| A10 | [묵시] 팀 스코프의 열린 반시드 루프는 이 대상 자신에게 귀속된다 | 아래 F9 참조 — 반증됨 |

## 3. 발견 사항 (findings)

**F1** 라이브 NCO 게이트웨이 원장에 `task_Oia_oa_Bb0A3lDQV` 행이 존재하며 `GET /api/tasks/task_Oia_oa_Bb0A3lDQV` 는 200과 함께 `status=reviewing`(조직 감사 대기)을 반환한다

**F2** 이 작업의 보고서 본문(마크다운 제목 이후, 길이 2287자)은 잘림 지문이 없고 요구사항 1-4를 구조적으로 모두 충족하며, 프롬프트에 주입된 `[tasks]`/`[work_reports]` 8개 수치(전체=413/완료=140/실패성=265/진행=8/완료율=33.9%, late=1/missed=6/submitted=3)를 본문이 전부 값 단위로 그대로 인용한다

**F3** `tasks.response` 필드는 실제 보고서 본문(마크다운 제목 `# 2026`부터) 앞에 openclaw CLI 실행기가 덧붙인 프리앰블(예: "plugin not installed: clickclack", "install the official external plugin with: openclaw plugins install @openclaw/clickclack", "model.run via local", "provider: ollama")을 포함한다 — 이 프리앰블은 상자-그림 문자(│)로 들여쓰기되어 마크다운 제목·불릿 구조를 취하지 않으므로, 제목·소제목·불릿 줄 단위 한국어 전용 스캔은 필드 전체 기준(A4)과 본문만 기준(A5) 모두에서 위반 0건으로 동일하게 충족된다

**F4** `activity_log`는 이 작업의 자체 완료 시도가 격리되어 `verification_rejected`로 기록되었음을 보여준다(사유: "verified completion requires companyId, teamId, receiptId") — 이후 `nco-audit-pending:` 자동 재시도 대기 마커가 약 10분 간격으로 계속 누적 기록되어, 이 작업은 외부 감사가 발급한 receiptId 없이는 스스로 완료 상태로 전환될 수 없다

**F5** 이 작업이 작성하도록 배정된 팀 `team_gov-evolution-learning`의 2026-08-07 오후 업무보고 슬롯 `wr_1M0cPc5bnRU2ypSN`는 관측 시점까지 `status=missed`, `submitted_at=NULL`, `source_task_id=NULL`, `body_md` 길이 NULL로 남아 있다 — NCO task의 `response` 필드에는 완성된 본문이 존재하지만 `work_reports` 원장에는 이 감사의 결박 이전까지 전혀 반영되지 않는다

**F6** 조직 `org_nco-evolution`의 현재(가장 최근 마감) 업무보고 슬롯(`wr_t_0OYeR0bcsA1Uyu`, 2026-08-08 오후, 마감 `2026-08-08T09:00:00.000Z`)은 `status=submitted`(제출시각 `2026-08-08T08:24:59.000Z`)로 충족되어 있다

**F7** Nova-AX 원장에 이 작업 앞으로 발급된 `verification_runs`·`verification_receipts` 행이 0건이라 이번 제출 이전에는 결박 가능한 증거가 전혀 없었다

**F8** 이 작업을 subject로 하는 감사 지시 `vdir_4f2ec868-195d-4df0-998c-7862bb3a6cc7`가 배정한 워커 작업 `task_omYjr6HBgeuloxbh`는 `status=running`, `assigned_to=claude-code`로 이 감사를 수행 중인 세션 자신이다

**F9** 팀 스코프에 열린(`action_required`/`resubmitted`) 반시드 루프가 존재하나(census cutoff `2026-08-08T12:25:03.000Z`) 전부 이 대상과 무관한 다른 task_id에 귀속되어 있다 — 유일한 열린 루프 `vloop_556a4fa1-adf5-4976-b63c-598023bf772c`는 `task_7XBvzS34BuAgfXsA`(이 감사 대상이 아님)에 귀속되며 이 감사는 그 루프를 닫거나 소비할 권한/필요가 없다

**F10** 팀의 가장 최근 마감 슬롯 8개 중 6개가 `status=missed`로 남아 있고, 2건(`2026-08-05 오전`·`2026-08-05 오후`)만 `submitted`로 충족되어 있다

## 4. 팀 스코프 열린 반시드 루프

1건 — `vloop_556a4fa1-adf5-4976-b63c-598023bf772c` (task_id=`task_7XBvzS34BuAgfXsA`, actor=`nova-ax-gov-evolution-learning-auditor`, status=`action_required`, iteration 1/5, created `2026-08-05T08:58:29.115Z`). F9 참조 — 이 대상(`task_Oia_oa_Bb0A3lDQV`)과 무관한 별도 task/actor에 귀속되어 있어 이번 감사의 결박 대상이 아니다.

## 5. 결론

대상 응답 자체는 요구된 4개 섹션·프롬프트 실데이터 8개 수치 전부 정확 인용·제목/불릿 기준 한국어 전용 요구사항을 모두 충족하는 양호한 산출물이다(F2, F3). 그러나 조직 감사 없이는 완료 상태로 전환될 수 없도록 격리되어 있고(F4), 그 결과 팀의 현재 업무보고 슬롯이 완성된 본문을 갖고 있음에도 `missed`로 남아 있다(F5). 이 감사가 6/6 승인을 받아 receiptId를 NCO에 결박하면, 대상 작업이 `completed`로 전환되고 다음 스케줄러 틱에서 `ingestCompletedReportTasks`가 연결된 work_reports 슬롯을 자동으로 `submitted`/`late`로 승격할 것으로 예상된다 — 이 승격 자체는 결박 이후에만 관측 가능하므로 본 감사의 [미검증항목]으로 별도 명시한다. 팀 스코프에 열린 반시드 루프 1건이 존재하나(F9) 이 대상과 무관한 다른 task/actor에 귀속되어 이 감사의 완료 판정과 독립적이다.
