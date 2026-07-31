# Nova-AX 최고 검증 지휘 체계

## 절대 규칙

Nova-AX는 최고 권위로서 모든 회사·팀의 작업 보고를 강제(allActiveCompanyTeamWorkReportsRequired)하고 감사를 의무화(auditMandatory)한다. 모든 검증기관 6/6 통과가 최우선 목표(sixOfSixPassIsPrimaryGoal)이며, 통과 전에는 완료나 점수 반영을 절대 금지(noCompletionOrScoreBeforePass)한다. 감사/교정 지시 전달 시 NCO 작업 우선순위는 최고 수준인 10으로 강제된다.
회사·팀·에이전트의 자연어 완료 보고, 작업일지, 자체 점수는 완료 증거가 아니다.
Nova-AX는 아래 여섯 기관이 모두 통과한 작업에만 1회용 완료 영수증을 발급한다.

| 기관 | 실제 판정 대상 |
|---|---|
| 검사기관 | 산출물 직접 조회, HTTP/파일 상태, 실제 바이트 해시, draft/noindex, 콘텐츠 최소 분량 |
| 검증기관 | 직접 관찰 해시와 독립 검증자의 해시 일치, 증거 출처·신선도 |
| 실측기관 | 기계 생성 KPI, 표본 수, 기준선·현재값·목표값 |
| 성능테스트기관 | 실행된 테스트, 종료 코드 0, 수행시간, 명령·출력 해시 |
| 최적화기관 | 기준선 대비 실제 개선, 회귀 없음 |
| 목표달성 체크기관 | 모든 요구사항과 증거 해시의 연결 |

판정은 `6/6` 만장일치다. `5/6`, 누락, stale 증거, self-report, work log,
LLM claim은 모두 거부된다.

## 완료 흐름

1. 팀이 실제 산출물을 만든다.
2. `POST /api/verification/runs`에 산출물 위치와 독립 증거를 제출한다.
3. 최고 검증 지휘관이 여섯 기관을 모두 실행한다.
4. `approved`일 때만 `receiptId`가 발급된다.
5. 팀은 `POST /api/activity` 완료 이벤트에 아래 필드를 모두 포함한다.
   - `taskId`
   - `companyId`
   - `teamId`
   - `receiptId`
   - `agentId` — 영수증의 실행 주체와 동일해야 한다.
6. Nova-AX는 영수증 서명·주체·작업을 검증하고 영수증을 1회 소비한다.
7. 이 시점에만 완료 수, 검증 점수, 리더보드, Curator 스킬이 갱신된다.

영수증이 없거나 재사용·변조·주체 불일치이면 HTTP `409`와
`verification_rejected` 감사 이벤트가 기록된다.
운영 환경에서는 영수증의 회사·팀 범위가 최근 NCO 동기화 registry에 활성
상태로 존재해야 한다. 새 회사·팀은 다음 동기화로 편입되기 전까지 승인 영수증도
소비할 수 없다.
같은 task/company/team/actor에 열린 반시드 loop가 있으면 승인 영수증도 즉시
소비할 수 없다. 새 6/6 실행을 loop attempt로 제출해 loop가 `completed`된 뒤에만
영수증 소비와 완료·점수 반영이 허용된다.

## Verification Remediation Loop

거부된 검증 실행은 완료로 바뀌지 않고 즉시 `action_required` remediation
loop를 자동 시작한다. 시작 시점의 응답에도 `remediationLoop`와 개선 action이
포함된다. 이미 같은 task/company/team/actor의 활성 loop가 있으면 새 병렬 loop를
만들지 않고 기존 loop에 연결한다. 승인된 실행으로는 loop를 시작할 수 없다. 시작 시 실패한
기관의 각 실패 사유에 대해 다음 필드를 가진 결정론적 action을 만든다.

- `id`, `loopId`, `iteration`
- `ownerCompanyId`, `ownerTeamId`
- `institution`, `failure`, `action`, `passCriteria`
- `evidenceRequired` (`string[]`), `priority`, `status`

loop 상태는 `action_required`, `resubmitted`, `completed`, `exhausted`만 사용한다.
`maxIterations` 기본값은 5이고 허용 범위는 1~20이다. 회사가 새 검증 실행을
제출하면 다음 조건을 모두 검사한다.

동일한 `taskId`, `companyId`, `teamId`, `actorId`에는 활성 loop를 하나만 허용한다.
이 규칙은 API 검사뿐 아니라 SQLite partial unique index로도 강제하며, 동시 생성
충돌이 발생하면 이미 만들어진 활성 loop를 재조회해 그 loop에 연결한다.

1. 새 실행의 `taskId`, `companyId`, `teamId`, `actorId`가 source와 같다.
2. 새 실행은 source 또는 직전 attempt보다 나중에 생성됐다.
3. 같은 `runId`가 어떤 loop에서도 소비되지 않았고, 같은 `(loopId, iteration)`
   attempt가 없다.
4. 현재 iteration의 모든 pending action에 criteria가 정확히 하나씩 있다.
5. 각 `evidenceHashes`는 SHA-256이며 새 실행의 같은 기관 `evidenceRefs`에 실제
   포함된다.

criteria 형식은 다음과 같다.

```json
{
  "actorId": "actor-1",
  "runId": "vrun_...",
  "criteria": [
    {
      "actionId": "vaction_...",
      "evidenceHashes": ["64자리 SHA-256"]
    }
  ]
}
```

회사 설명, 기존 실패 원문, criteria 제출 자체는 action 통과 근거가 아니다.
새 실행에서 해당 기관이 `passed=true`로 판정된 경우에만 action이 해결된다.
새 실행이 거부되면 다음 iteration의 action을 생성하고, 현재 iteration이
`maxIterations`에 도달했으면 `exhausted`가 된다. 새 실행이 실제 `6/6 approved`
일 때만 `completed`가 된다.

remediation loop는 완료 영수증을 발급·대체·소비하지 않는다. 승인된 새 검증
실행의 기존 receipt 정책은 그대로 유지된다. start, attempt, continue, complete,
exhausted, reject 전이는 모두 `verification_audit`에 기록된다.

## API

- `GET /api/verification/institutions` — 여섯 기관
- `GET /api/verification/policies` — 강제 정책
- `POST /api/verification/runs` — 검증 실행; 거부 시 `remediationLoop`와 개선안 즉시 반환
- `GET /api/verification/runs/:id` — 실행 결과와 기관별 실패 사유
- `POST /api/verification/loops` — 자동 시작이 꺼졌거나 복구가 필요한 거부 실행의 loop 수동 시작
- `GET /api/verification/loops` — loop 목록 (`companyId`, `teamId` 필터 지원)
- `GET /api/verification/loops/:id` — actions와 attempts를 포함한 loop 상세
- `POST /api/verification/loops/:id/attempts` — 새 실행과 action별 evidence 제출 및 즉시 판정
- `GET /api/verification/oversight` — 전체 회사·팀 감독 현황
- `GET /api/verification/oversight?companyId=...&teamId=...` — 특정 팀 감독
- `POST /api/verification/scopes/sync` — NCO의 회사·팀 범위를 즉시 재동기화
- `POST /api/verification/directives/dispatch` — 대기 감사/교정 지시를 제한 배치로 NCO에 전달

요청 형식 오류는 `400`, 없는 run/loop는 `404`, 승인 source·scope/actor/task/
chronology 불일치·중복·terminal loop 재사용·증거 미연결은 `409`로 반환한다.
oversight는 `remediationLoops`, `nextActions`와
`activeRemediationLoops`, `completedRemediationLoops`,
`exhaustedRemediationLoops` 합계를 노출한다.

SQLite 스키마는 `CREATE TABLE IF NOT EXISTS`로 신규 설치를 만들고, 이전
`verification_loops`/`verification_remediations` 스키마가 있으면 action,
iteration, ownership, JSON evidence를 보존해 현재 상태명과 컬럼으로 이관한다.
attempts는 `run_id`를 전체 loop에서 한 번만 허용하고 `(loop_id,iteration)`도
unique로 강제한다.
프로세스 시작 시에는 각 task/company/team/actor의 최신 미해결 거부 실행을
재조정해 누락된 loop를 자동 생성한다. 이전 버전에서 이미 열린 loop에
remediation directive가 없으면 현재 iteration의 지시를 역보정하며, 이미
`queued`/`dispatched`인 지시는 재시작으로 초기화하거나 중복 발행하지 않는다.
기본 반복 횟수는 5이며
`AX_REMEDIATION_AUTO_START=0`, `AX_REMEDIATION_MAX_ITERATIONS=1..20`으로만
운영 설정을 바꿀 수 있다.

시작 시 CommsEngine에 `urgent`+`pinned` 정책 공지(`Supreme Verification Commander Policy`)가 발행되고, directive dispatch 시에도
동일한 최우선 공지가 추가된다. 감사 지시 전달은 `AX_VERIFICATION_DISPATCH_BATCH`(기본 5),
`AX_VERIFICATION_DISPATCH_INTERVAL_MS`(기본 60000, 최소 10000)로 제한한다.

## 검증 스위트

`npm run test:verification`이 전체 게이트를 재실행한다.

- `src/core/verification-authority.test.ts` — 기관 판정·영수증 단위 테스트
- `src/test-verification.ts` — 6기관 시나리오와 활성 분모 단정
- `src/test-verification-loop.ts` — loop start/attempt/continue/complete/
  exhausted/reject, 결정론적 action 생성, 레거시 스키마 이관
- `src/test-verification-http.ts` — 기본 설정(자동 시작 on) HTTP 경로:
  6/6 승인, 영수증 소비·재사용, loop 자동 시작 후 중복 시작 `409`, 상세 조회,
  actor 불일치 `409`, attempt `200` → `completed`, terminal 재사용 `409`
- `src/test-verification-loop-http.ts` — `AX_REMEDIATION_AUTO_START=0`으로
  수동 시작 경로를 실제 응답으로 검증: start `200`(loop 본문·action 필드),
  `maxIterations=21` `400`, 없는 run `404`, 승인 source `409`,
  중복 시작 `409`, 상세 `200`/없는 loop `404`, 거부 attempt `200` → iteration 2,
  동일 run 재제출 `409`, maxIterations 도달 시 `exhausted` `200`,
  terminal 재사용 `409`, oversight/policies 노출
- `src/test-verification-readiness-http.ts` — 최초 NCO scope 동기화 전
  `scopeRegistryReady=false` 노출과 완료 이벤트 `409` 격리를 HTTP로 검증

## 활성 회사·팀 분모

Nova-AX는 NCO `GET /api/organizations`와 `GET /api/teams`를 시작 시점과
5분마다 함께 동기화한다. 각 활성 회사는 `teamId=company-scope`인 독립 범위로,
각 활성 팀은 실제 `teamId` 범위로 등록한다. 따라서 팀이 없는 회사도 감독
분모에서 빠지지 않으며, 검증 제출 이력이 없는 활성 회사·팀도 제외되지 않는다.
프로세스 재시작 뒤 두 NCO 목록의 최초 동기화가 성공하고 활성 범위가 확인되기
전에는 scope registry를 준비되지 않은 상태로 두며, 완료 이벤트를 `409`로
격리한다. 마지막 성공 동기화 시각과 준비 상태는 oversight의 `runtime`에 노출한다.

- 검증 이력 없음 → `unverifiedScopeQueue`
- 최신 검증 거부 → 비준수
- 최근 30일에 제출된 각 작업의 최신 검증이 모두 승인 → 준수

활성 범위가 0개이면 승인 실행 이력이 있더라도 거버넌스 준수 점수는 0이다.
범위에 아직 제출되지 않은 개별 작업은 scope 준수 집계에서 발견할 수 없지만,
그 작업의 완료 이벤트 자체는 결박된 6/6 영수증 없이는 수락되지 않는다.

따라서 “보고가 없어서 100점”이나 “검증에 참여하지 않아 분모에서 제외”되는
방식은 허용되지 않는다.

비준수 범위에는 `audit_required`, 반려 실행의 열린 loop에는 `remediation`
지시를 만든다. 모든 활성 회사·팀 보고 수신, 의무 감사, 6/6 감사 통과가 최우선 운영 목표이므로,
`audit_required`와 `remediation` NCO 작업은 모두 `priority=10`(`NCO_DIRECTIVE_PRIORITY`)으로 강제 발행되며
프롬프트에 `최우선 목표`가 명시된다. dispatch 순서는 `remediation` → `audit_required`다.
`GET /api/verification/policies`의 `directiveDelivery`는 `ncoPriority=10`과
`directiveOrder: ["remediation", "audit_required"]`를 노출한다. 지시는 한 번에 기본 5건만 NCO `/api/task`로 전달하고,
안정적인 `workReportId`로 중복을 억제한다. 실제 NCO `taskId` 응답이 있어야
`dispatched`가 되며, 실패 시 최대 1시간의 지수 백오프로 재시도한다.
NCO 작업 완료 문자열은 감사 통과가 아니다. 감사 통과 전에는 완료·점수 반영이 금지되며,
해당 범위의 새 6/6 판정만 감사 지시를 `completed`로 만들고,
반시드 loop의 새 6/6 attempt만 교정 지시를 `completed`로 만든다.

## 콘텐츠 하드 게이트

- `blog`, `social`은 실제 HTTP(S) 공개 산출물이 필요하다.
- draft·임시저장·작성중·noindex 신호는 차단한다.
- 게시 증명이 필요하다.
- 블로그 본문은 최소 1,200자, SNS 콘텐츠는 최소 80자다.
- 공개 URL은 사설·예약 주소와 비표준 포트를 거부하고 리다이렉트마다 재검사한다.
- 본문은 최대 2MB까지만 스트리밍 관찰한다.

이 기준은 얇은 콘텐츠를 걸러내는 결정적 최소선이다. 의미 품질, 사실 정확성,
E-E-A-T 평가는 별도 기계 검증 결과를 실측·성능테스트 증거로 제출해야 한다.

## 권위 경계

Nova-AX 대시보드·리더보드·업무 이력·완료 수·검증 점수의 권위 상태는 이
게이트로 강제된다. NCO 원본 task 상태는 실행 수명주기 기록이며 그 자체로
Nova-AX의 완료나 점수가 되지 않는다. NCO의 미검증 완료 이벤트는 Nova-AX에서
즉시 격리되고, 회사·팀 감사 지시는 6/6 판정이 들어올 때까지 열린 상태로 남는다.
