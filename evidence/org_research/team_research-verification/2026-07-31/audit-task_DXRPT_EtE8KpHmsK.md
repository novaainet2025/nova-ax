# Nova-AX 정기 감사 산출물 — org_research / team_research-verification

- **감사 대상 원본 작업**: `task_DXRPT_EtE8KpHmsK`
- **회사 / 팀**: `org_research` / `team_research-verification` (검증·팩트체크팀)
- **피감 액터**: `codex` (NCO `tasks.assigned_to`)
- **감사 기준일**: 2026-07-31
- **상태**: final

본 문서는 피감 팀의 자가보고·작업일지·LLM 주장을 근거로 채택하지 않는다. 모든
판정은 NCO SQLite(`db/nco.db`)·Nova-AX SQLite(`db/nova-ax.db`)·파일시스템·명령
실행 출력에서 독립적으로 재도출한 값만 사용한다.

---

## 1. 감사 범위와 실제 산출물

팀의 당일 실산출물은 NCO team-runner 결과물이다.

| 항목 | 값 |
|---|---|
| 산출물 경로 | `/Users/nova-ai/project/nco/data/team-runner/team_research-verification-2026-07-30.md` |
| 바이트 | 6984 |
| 생성 태스크 | `task_k_1zGiIhISeccLI7` (NCO `tasks`에 실재, team scope 일치) |
| 형식 | 비대화형 마크다운 (UI 표면 없음) |

팀 태스크 누계(NCO `tasks`, team scope): completed 41 · reviewing 1 · running 1 ·
failed 1 · cancelled 2.

---

## 2. 독립 재검증 결과 — 팀 클레임 재도출

`reverify-claims.mjs`는 팀 서술을 읽지 않고 NCO SQLite에서 값을 직접 재도출한 뒤
일치할 때만 exit 0을 반환한다. **결과: 8/8 통과, exit 0.**

| 검사 | 기대 | 실측 | 판정 |
|---|---|---|---|
| `C3.submitted` | 14 | 14 | 통과 |
| `C3.missed` | 2 | 2 | 통과 |
| `S1.no_pending_slots` | 0 | 0 | 통과 |
| `S2.claim_rows` (≥5) | true | true (10행) | 통과 |
| `S3.source_task_exists` | true | true | 통과 |
| `S3.source_task_team` | team_research-verification | 일치 | 통과 |
| `S4.subject_team` | team_research-verification | 일치 | 통과 |
| `S4.subject_org` | org_research | 일치 | 통과 |

### 2.1 클레임 3 재현 창(window) 확정

팀 산출물의 클레임 3(`work_reports: 제출 14, 미제출 2`)은 창 정의가 명시되지
않아 팀 스스로 "부분 통과 / 맥락 미확인"으로 낮춰 판정했다. 감사에서 창을 전수
스윕한 결과 **`report_date BETWEEN 2026-07-22 AND 2026-07-29`에서 정확히
submitted=14, missed=2가 재현**되었다 — 즉 산출물 생성 시점까지의 팀 전체 이력이
주입 창이었다. 다른 창(07-23..07-30=14/2 동수치, 07-24..07-30=12/2,
전체 07-22..07-30=16/2)과 대조해 확인했다.

**감사 판정:** 클레임 3의 수치는 지상 진실과 일치한다. 팀의 "맥락 미확인" 유보는
과소평가였으나, **날조가 아니라 보수적 유보**이므로 정직성 위반이 아니다.

### 2.2 팀의 자기 기각 클레임 (감사 확인)

팀은 클레임 4·5·10을 **스스로 기각**하고 8을 미확인으로 남겼다. 감사에서 이를
정직성 지표로 확인한다 — 자기 산출물에 유리하게 반올림하지 않았다.

---

## 3. 측정 지표 (기계 산출)

| 지표 | baseline | current | target | 방향 | 판정 |
|---|---|---|---|---|---|
| `team_work_report_submission_rate_pct` | 87.5 (직전 8슬롯 7/8) | 90.0 (최근 10슬롯 9/10) | 90 | higher | 달성 |
| `open_remediation_loops_in_scope` | 4 (누계 개시) | 0 (잔여) | 0 | lower | 달성 |
| `adversarial_claim_rows_in_deliverable` | 0 (07-29 산출물) | 10 (07-30 산출물) | 5 | higher | 달성 |

세 지표 모두 baseline 대비 개선(회귀 0건). 근거 파일: `m1-work-report-rate.json`,
`m2-remediation-loops.json`, `m3-claim-rows.json`.

---

## 4. 회귀 가드

| 항목 | 결과 |
|---|---|
| `npx tsc --noEmit` (nova-ax) | exit 0, 오류 0행, 3790ms |
| `reverify-claims.mjs` | exit 0, 8/8 |

---

## 5. 반시드(remediation) 루프 상태

`org_research / team_research-verification` 범위의 검증 루프 4건은 **전부
`completed`**이며 `action_required` / `resubmitted` 잔여 0건이다. 영수증 소비를
차단할 열린 루프가 없다.

전역 열린 루프 7건은 모두 **타 범위**(org_ui-inspection, org_nco-government,
team_research-visualization, org_sns-blog, org_nova-cli)로 본 감사 범위 밖이다.

---

## 6. 남은 미검증 항목 (정직 고지)

- 팀 클레임 4·5·8·9의 에이전트 상태 모순은 관측 시점이 이미 지나 **사후 재현
  불가**. 감사도 해소하지 못했으며 팀의 "기각/미확인" 판정을 유지한다.
- 클레임 1·2·6·7은 주입 스냅샷 원본이 보존되지 않아 창 정의를 확정할 수 없다.
  본 감사는 이를 통과로 계상하지 않았다.
- `team_research-visualization`의 열린 루프 `vloop_91a99931`은 동일 회사
  (`org_research`)지만 **다른 팀**이라 본 범위에서 처리하지 않는다.
