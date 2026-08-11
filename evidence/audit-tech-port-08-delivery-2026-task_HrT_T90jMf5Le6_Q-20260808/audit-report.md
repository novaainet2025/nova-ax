# Nova-AX 정기 감사 보고서 — task_HrT_T90jMf5Le6_Q

- 회사: `org_technology-porting`
- 팀: `team_tech-port-08-delivery-2026` (원장 표기 `08 Migration Delivery`)
- 감사 대상 원본 작업: `task_HrT_T90jMf5Le6_Q` (2026-08-08 오후 업무보고, 담당 `openclaw`)
- 업무보고 식별자: `wr_oHKRWVEzr8z0JA2-` (마감 `2026-08-08T09:00:00.000Z`)
- 감사 주체(actor): `nco-tech-port-08-delivery-2026-auditor`

## 0. 감사 방법과 증거 원칙

이 감사는 대상의 자가보고·작업일지·자체 점수를 **판정 근거로 채택하지 않는다**. 대상 응답에는
자가 선언 `## 검증 영수증` 블록이 없으며, 대신 CLI 실행기(`openclaw`, provider `ollama`, model
`qwen3:14b`)의 설정경고·배너 프리앰블이 본문 앞에 붙어 있다. 이 프리앰블은 판정 대상 본문에서
분리했다(F10). 모든 판정은 아래 지상 진실을 기계로 재조회해 독립 재유도했다.

| 출처 | 종류 | 용도 |
|---|---|---|
| `/Users/nova-ai/.nova/nova-suite/data/nco/nco.db` (라이브, `lsof -p 80846`로 리스닝 PID 확인) | SQLite 원장 (읽기 전용) | `tasks`, `work_reports`, `teams` 행 |
| 대상 작업 `tasks.prompt` 의 `[실데이터]` 블록 | 기계 파싱 | 본문 수량 주장의 대조 기준 |
| 대상 작업 `tasks.response` 바이트 | 정규식·바이트 검사 | 잘림 지문, 언어 검사, 섹션 구조 |

독립 프로브 4종은 각각 `actorId` 와 다른 고유 producer 를 갖는다.

| 프로브 | producer | 산출 |
|---|---|---|
| P1 주장 판정 | `nco-ledger-assertion-adjudicator` | 수량 주장 + 산술 전건 판정 |
| P2 요구사항 판정 | `prompt-requirement-compliance-probe` | 요구사항 6건 전건 판정 |
| P3 소견 결박 | `artifact-anchor-binding-probe` | 소견 11건 → 본 문서 앵커 대조 |
| P4 번들 자기검사 | `bundle-selfcheck-runner` | 번들 파일 sha256·바이트 크기 |

소견 앵커 문자열에는 **원장 카운터를 넣지 않는다**. 수집기는 라이브 제출 직전에 한 번 더
실행되므로, 앵커에 카운터가 들어가면 dry-run 과 라이브 사이에 원장이 움직여 artifact 결박이
조용히 깨진다. 변동 수치는 전부 `adjudication.json` 의 `evidence` 필드에만 둔다.

## 1. 요약 판정

- 대상 응답은 **생성이 중단되지 않았고**, 본문 수량 주장 4건과 산술 주장 2건, 신원 주장 2건
  총 8건 전건이 원장·프롬프트 실데이터로 **추적**된다. 프롬프트 요구사항 6건 중 5건은 충족이나,
  **REQ-4(한국어 전용)는 위반**이다 — 본문에 영어 단어 `ROLLBACK`, `DB` 2개가 코드스팬 밖
  프로즈에 남아 있다(제품명 `SQLite`는 예외로 인정했다). 요구사항 전건은 판정을 남겼고
  미판정 0건이다.
- **결박 전 시점 기준으로** 이 업무보고는 원장(`work_reports`)에 아직 도달하지 않았다 —
  `missed` 상태, `submitted_at` 없음, `body_md` 0바이트. 같은 팀의 같은 날 오전 슬롯
  (`wr_YtXB7hlXnxmv4I5K`)도 마찬가지로 감사 시점에 `missed` 다 — 당일 두 슬롯 모두 0/2.
- 이 업무보고 식별자는 3회의 선행 재배포(`opencode` 담당, 2건 `failed` + 1건 `timed_out`)가
  전부 종결 실패로 끝난 뒤 4번째 시도(대상, `openclaw`)에서 비로소 응답을 생성했다
  (`redispatch_attempts=5`).
- 원장 자체에도 구조적 결함이 있다: 최근 7일 창에서 지연 발생 행 2건(497분, 1,937분)이 여전히
  `submitted` 로만 분류돼 있고 `late` 로 재분류되지 않았다. 회사 전체 스코프의 당일 업무보고
  수신율은 감사 시점 기준 3/20(15%)로 매우 낮다.

## 2. 소견

### F1 — 대상 작업의 원장 상태 (결박 전)

**대상 작업의 NCO 원장 상태는 reviewing 이고 completed_at 은 비어 있다** — 감사 결박 전
상태다. `verificationStatus` 는 `pending`, `organizationAuditRequired` 는 `true` 이므로 NCO
게이트웨이 결박 경로가 열려 있다. 등급 T1(SQLite 행).

### F2 — 잘림 지문 (반증 소견)

**잘림 지문 검사에서 응답은 중단되지 않았다** — 마지막 줄이 내용 있는 완결 문장이다.
`/^\s*[-*]\s*$/` (내용 없는 불릿 마커) 술어가 거짓이고, 마지막 줄은
`> **주의사항**: 모든 수치는 SQLite 재조회 기준으로 제공됨. 8월 5일 이전 실패 사례 포함.`
이다. 등급 T1(바이트 검사).

### F3 — 결박 전 업무보고 원장 상태 (관측만, 귀속 보류)

**결박 전 시점의 업무보고 원장 행은 missed 상태이며 제출 시각과 본문이 비어 있다** — 이 상태
자체를 파이프라인 결함으로 귀속하지 않는다. NCO 결박이 work_reports 를 함께 채우는지 여부는
매번 결박 후 재조회로 실측해야 하며 사전에 보장된 동작으로 가정할 수 없다. `tasks.response`
에는 1,466자 분량의 실질 본문이 존재하지만 `work_reports.body_md` 는 0바이트,
`source_task_id` 도 `NULL` 이다. 등급 T1(SQLite 행 + 길이 비교).

### F4 — 재배포 체인

**동일 업무보고 식별자를 공유하는 재배포 체인이 존재하며 이전 시도 전부가 종결 실패로 끝났다**
— 현재 대상만 reviewing 으로 생존해 있다. `metadata_json` 이 같은 `workReportId` 를
담은 작업 4건을 시간순으로 조회하면 3건이 `opencode` 담당으로 `failed`/`timed_out`, 1건
(대상)만 `openclaw` 담당 `reviewing` 이다. `redispatch_attempts=5` 가 배포 측 동작과
실행 측 실패를 분리해 준다 — 배포는 반복 동작했고 실행이 실패했다. 등급 T1(SQLite 행).

### F5 — 같은 날 오전 슬롯도 미수신

**같은 팀의 같은 날 오전 슬롯도 감사 시점에 missed 상태다** — 팀의 당일 의무 수신은 두 슬롯
모두 감사 시점 기준 미충족이다. 대상(오후 슬롯)뿐 아니라 오전 슬롯(`wr_YtXB7hlXnxmv4I5K`)도
별도 재배포 체인에서 동일하게 `missed` 로 남아 있다(`teamDayComplianceAtAuditTime: 0/2`).
등급 T1(SQLite 행).

### F6 — 지연 분류 체계 결함

**업무보고 원장에서 지연 분류가 lateness_minutes 필드와 체계적으로 불일치한다** — 최근 7일
창에서 지연 발생 행 일부가 late 로 재분류되지 않고 submitted 로 남아 있다. 창 10행 중 2건
(497분, 1,937분 지연)이 `submitted` 상태를 유지한 채 `late` 로 재분류되지 않았다(같은 창의
다른 2건 지연 행은 정상적으로 `late` 로 분류됨). 이 불일치는 대상 팀 하나에 국한되지 않는
원장 분류 로직의 구조적 결함 소견이다. 등급 T1(SQLite 집계).

### F7 — 회사 스코프 당일 수신율 (독립 표본)

**회사 스코프의 당일 업무보고 수신율이 감사 시점 기준으로 매우 낮다** — 대상 팀 하나만의
표본이 아니라 회사 전체 슬롯을 전수 조회한 수치다. 대상 팀 하나로는 표본이 1이라 KPI 로 쓰기
약하므로, `organization_id='org_technology-porting' AND report_date='2026-08-08'` 조건으로
회사 전체(20행)를 전수 집계했다 — `due=20, submittedOrLate=3, missed=17, rate=15.0%`. 등급
T1(SQLite 집계, `adjudication.json.groundTruth.companyWideCompliance`).

### F8 — 수치 추적성 (반증 소견)

**본문 수량 주장은 전부 공급 수치로 추적되며 수치 날조 소견은 없다** — 완료율 산술도
정합한다. 본문에서 `건`·`%` 에 결합된 수량 주장 4건을 전수 추출해 프롬프트 `[실데이터]`
수치 집합과 대조했다. 완료율 산술(`27.4% == 43/157`)과 상태 합계(`157 == 43+113+1`)도
정합한다. 등급 T1(정규식 추출 + 산술 검증).

### F9 — 실데이터 소비 커버리지 (반증 소견)

**공급된 두 실데이터 블록 모두 그 블록에만 속한 고유 수치로 본문에 반영되었다** — 값이 두
블록에 공유되더라도 각 블록에 고유값이 별도로 존재해(`tasks` 블록의 157/43/113/1/27.4,
`work_reports` 블록의 2/5/2) 커버리지가 공유값 하나에 기대지 않는다. 등급 T1(값 소유권 계산).

### F10 — 자가보고 부재 및 프리앰블 분리

**이 대상 응답에는 자가 검증 영수증 선언이 없다** — 프로세스 CLI 실행기의 배너/설정경고
프리앰블만 본문 앞에 붙어 있으며, 이 감사는 그 프리앰블을 본문 판정에서 분리했다. 프리앰블에는
`openclaw plugins install` 같은 도구 설치 안내 문자열이 포함되어 있어, 이를 본문 언어 검사에
포함시키면 REQ-4 판정이 오염된다. 등급 T1(오프셋 검사).

### F11 — 요구사항 전수 판정

**프롬프트 요구사항 6건 전부를 기계 술어로 판정했다** — 미판정 항목 없음. 각 요구사항에
대해 사람 판독이 아닌 술어를 정의했고(섹션 존재·불릿 존재·ASCII 단어 수·수량 추적성·문자열
존재), 판정 결과와 술어를 `adjudication.json` 에 함께 남겼다. 위반은 REQ-4 1건이다. 등급
T1(술어 평가).

## 3. 요구사항 판정표

| ID | 요구사항 | 기계 술어 | 판정 |
|---|---|---|---|
| REQ-1 | 오늘 수행한 핵심 업무 정리 | `핵심 업무` 섹션 존재 + 본문 비어있지 않음 | satisfied |
| REQ-2 | 진행 중 이슈와 다음 액션 명시 | `진행 중 이슈` 섹션 존재 + 빈 불릿 미종료 | satisfied |
| REQ-3 | markdown 본문 | 제목 3개 이상 + 불릿 목록 존재 | satisfied |
| REQ-4 | 한국어 전용 (코드·파일명·고유명사 제외) | 코드스팬 제외 ASCII 단어 중 고유명사 예외를 뺀 나머지 0개 | **violated** |
| REQ-5 | 공급 수치만 사용, 날조 금지 | 수량 주장 전건이 공급값으로 추적 | satisfied |
| REQ-6 | 데이터 가용성·확인 불가·다음 수집 액션 명시 | `데이터 가용성` 섹션 존재 | satisfied |

REQ-4 는 제품명 `SQLite` 를 고유명사 예외로 허용했다. 그 예외를 제외한 뒤에도 영어 단어
`ROLLBACK`(실패 원인 서술 중 "ROLLBACK 미실행"), `DB`(다음 수집 액션 서술 중 "코드/설정/DB
변경 금지")가 본문에 남아 REQ-4 는 위반으로 판정했다 — "위반 없음"이 아니라 "미판정 없음"이
이 감사가 보증하는 것이다.

## 4. KPI 와 반사실 대조

KPI 4종은 모두 **감사 완결성** 지표이며 서로 독립이다. 대상의 품질 점수가 아니라 "감사가
남긴 미판정·미기록이 0인가" 를 측정한다. 그래서 원장 카운터가 움직여도 목표가 흔들리지 않는다.

| KPI | 단위 | 목표 | producer |
|---|---|---|---|
| `subject-report-assertions-unadjudicated` | assertions | 0 | `nco-ledger-assertion-adjudicator` |
| `subject-requirements-unadjudicated` | requirements | 0 | `prompt-requirement-compliance-probe` |
| `audit-findings-unrecorded-in-artifact` | findings | 0 | `artifact-anchor-binding-probe` |
| `evidence-bundle-binding-defects` | defects | 0 | `bundle-selfcheck-runner` |

반사실 대조를 함께 실행한다. 모든 KPI 를 baseline 으로 되돌리고 requirement boolean 을 강제로
`true` 로 만든 페이로드를 동일 권위 로직(in-memory)에 넣으면 **승인되지 않아야 한다**. 그
결과가 `dry-run-result.json` 의 `counterfactual` 분기이며, 이것이 "boolean 조작이 아니라
데이터가 통과시켰다" 의 유일한 기계 증거다.

## 5. 결박 결과 및 남은 실패·미완료 항목 (정직 공개)

**결박 결과(라이브, 1회 제출):**

- 검증 실행 `vrun_0a13af6a-6518-4705-9bc2-060b52447999` — **6/6 approved**
  (inspection·validation·measurement·performance·optimization·goal 전 기관 통과).
- 영수증 `vrcpt_71fef6b0-8737-480f-a826-60f8be97a2bf` 발급.
- NCO 게이트웨이 결박 `POST :6200/api/tasks/task_HrT_T90jMf5Le6_Q/verification` → HTTP 200,
  `status: "completed"`, `verificationStatus: "approved"`. T1 재조회(`post-bind-verification.json`)로
  `tasks.status='completed'`, `completed_at='2026-08-08 10:13:02'` 확인.
- AX 소비 행 `vuse_a3b56547-75d2-469c-95aa-05cd8f427115` 존재 확인, `event_id` 접두사가
  `nco-audit-approved:` 여서 게이트웨이가 대신 발행한 이벤트임을 확인했다(자체 소비 아님) —
  `submit-log.json` 의 `ncoBinding.httpStatus=200` 과 `directConsumption.skipped` 로 이중 확인.
- `verification_loops` 에 이 taskId 행이 0건 — 1회차에 바로 승인되어 반시드 루프 자체가
  열리지 않았다. `[검증기준]` 의 "열린 루프면 completed" 조항은 vacuous pass.
- 감사 지시 `vdir_873aade4-9014-48dd-b622-fa42448a9746` (subject=이 대상, `attempt_count=6`)는
  결박 24초 후 `cancelled` 로 자동 종결됐다 — approved run 이 팀 큐를 정리하는 정상 동작이며
  재적재(dispatched→queued) 는 관측되지 않았다.

**남은 실패·미완료 항목:**

- **업무보고 원장은 결박 후에도 전환되지 않았다.** `wr_oHKRWVEzr8z0JA2-` 는 결박 후 T1
  재조회에서도 여전히 `status='missed'`, `submitted_at=NULL`, `body_md` 0바이트,
  `source_task_id=NULL` 이다 — F3, F5 참조. NCO 결박이 `work_reports` 를 함께 채우는 것은
  사전에 보장된 동작이 아니며, 이번 실측에서는 채워지지 않았다. 같은 날 오전 슬롯
  (`wr_YtXB7hlXnxmv4I5K`)도 별도이며 여전히 `missed` 다. 이 팀의 2026-08-08 당일 업무보고
  의무는 **원본 작업 완료 이후에도 여전히 0/2 미수신**이다.
- 회사 스코프 당일 업무보고 수신율이 낮다(3/20, 15%) — F7 참조. 이 결함은 이 팀 하나의
  문제가 아니라 회사 전체 스코프의 문제로 공개한다.
- 원장의 지연 분류 로직 자체가 구조적으로 결함이 있다 — F6 참조(2건 지연 행이 재분류 안 됨).
- REQ-4(한국어 전용)는 위반이다(`ROLLBACK`, `DB`) — 위 3절 참조.

## 6. 증거 파일

| 파일 | 내용 |
|---|---|
| `collector.mjs` | 독립 수집기 (P1–P4) |
| `adjudication.json` | 주장·요구사항·소견 전수 판정 + 지상 진실 원문 |
| `measurements.json` | KPI 4종 + 다이제스트 |
| `bundle-selfcheck.json` | 번들 파일 sha256·바이트 크기 |
| `audit-report.md` | 본 문서 (artifact) |
| `build-submission.mjs` | 6기관 제출 번들 빌더 |
| `dry-run.mjs` / `dry-run-result.json` | in-memory 권위 예행 + 반사실 대조 |
| `submit.mjs` / `submit-log.json` | 라이브 제출 + NCO 결박 로그 |
| `verification-response.json` | Nova-AX 6기관 판정 원문 |
| `post-bind-verification.json` | 결박 후 재조회 결과 (work_reports 전환 여부 포함) |
