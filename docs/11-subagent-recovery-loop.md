# 11-subagent-recovery-loop

## Subagent Recovery Engine

Nova-AX는 실패한 NCO(Neural CLI Orchestrator) 태스크들을 신뢰성 있게 복구하기 위해 `SubagentRecoveryEngine`을 운영합니다.
이 루프는 SQLite(`subagent_recovery_cases`, `subagent_recovery_attempts`)에 상태를 영속화하여, 서버가 재시작되어도 작업을 안전하게 이어받습니다.

### 1. 주요 상태기계 (State Machine)
- `waiting_retry`: 다음 재시도 시간을 기다림 (지수 백오프 적용).
- `retrying`: 재시도 요청을 NCO에 전달 중.
- `awaiting_result`: NCO에서 작업이 실행/대기 중이며 완료되기를 기다림.
- `awaiting_verification`: 작업은 완료(completed)되었으나, `verification_authority`에 의한 6/6 승인 및 영수증(receipt consumption)을 기다림.
- `awaiting_remediation`: 작업이 반려(rejected)되고 활성화된 verification_loop에서 보완 중임.
- `resolved`: 6/6 승인 및 영수증 처리가 완료된 최종 완료 상태.
- `policy_paused`: 사용자/운영자의 명시적 취소에 의해 정책적으로 재시도가 정지됨 (자동 재시작 금지).
- `operator_attention`: 백오프 임계치 초과 시 운영자의 개입을 기다리는 상태. (여전히 cold retry가 무기한 주기적으로 발생함).

### 2. 재시도 정책 및 무기한 콜드 리트라이 (No-Abandon Principle)
NCO 작업 실패 (failed, timed_out, lease_expired) 시 즉시 복구 루프에 진입합니다.
- 고아 작업 (Orphaned / SIGINT에 의한 취소) 역시 실패로 간주하고 자동 복구합니다.
- 재시도 지수 백오프: 30s -> 2m -> 10m -> 30m -> 2h, 이후 무기한 6시간(Cold Retry)으로 계속 진행됩니다. `abandoned`나 `dead` 상태는 존재하지 않으며, 재시도를 중단하는 유일한 길은 `resolved` 또는 `policy_paused` 뿐입니다.
- AI Provider 회전: 실패 시 설정된 Provider 배열을 순회하며 건강한 대체 모델을 투입합니다.
- 429 Window 제한: 6시간 윈도우가 끝날 때까지 cold rearm으로 대기한 뒤 다시 시도합니다.
- Lifetime/Dead-letter 제한: 즉시 우회 태스크를 만들지 않습니다. 6시간 cold rearm 후에만
  `recoveryRootTaskId` 계보와 세대 번호를 유지한 priority 9 successor를 정확히 하나 생성합니다.
- 폭주 방지: 한 tick에서 최대 5건만 재시도하며, 같은 케이스에는 활성 successor를 하나만 허용합니다.
- 정체 큐: 10분 이상 ACK·heartbeat·유효 lease가 모두 없는 queued 작업만 정체로 판정합니다.
  원 작업을 먼저 취소한 뒤 successor를 만들기 때문에 두 작업이 동시에 실행되지 않습니다.

### 3. 감사 결박 (Verification Bind)
성공적으로 완료(completed)된 NCO 작업이라 할지라도, `AutonomyEngine`에서는 임의로(Math.random 등) 성공으로 위장하지 않습니다. 반드시 Nova-AX 내부 로컬 DB에서 다음 조건이 충족되어야 `resolved` 됩니다.
1. `verification_runs.status = 'approved'` 및 `passed_institutions = 6`
2. `verification_receipts` 및 `verification_receipt_consumptions` 기록 존재
이를 통해 6/6 최고 기관 승인이 엄격하게 적용됩니다.

완료됐지만 검증 run이 없는 작업에는 세대당 하나의 priority 10 감사 태스크만 생성합니다.
그 감사 태스크가 실패하면 원 작업의 감사 태스크를 중복 생성하지 않고, 감사 태스크 자체를 별도 복구
케이스로 등록해 같은 재시도 루프를 적용합니다.

### 4. 수동 취소 예외
운영자가 명시적으로 취소(Cancel)하거나 거절(Reject)한 작업은 `policy_paused` 상태로 기록되며, 시스템은 이를 다시 실행하지 않고 가시화합니다.

### 5. 운영 API
- `GET /api/engines/recovery/policy` : 재시도 정책 및 프로바이더 설정 반환
- `GET /api/engines/recovery/status` : 엔진 실행 상태 및 활성 케이스 카운트 반환
- `GET /api/engines/recovery/cases` : 최근 복구 케이스 로그 반환
- `GET /api/engines/recovery/attempts` : 복구 시도 이력 반환
- `POST /api/engines/recovery/:id/retry-now` : 특정 케이스를 명시적으로 수동 재개

### 6. UI 전용 시각 검증 조직

`UI 검사 회사`는 백엔드 테스트만으로 UI 작업을 통과시키지 않으며 다음 네 팀으로 책임을 분리합니다.

- `UI E2E 실행팀`: Playwright 실제 브라우저 사용자 흐름과 콘솔 오류 검사
- `시각 회귀·반응형 검사팀`: 데스크톱·모바일 스크린샷, 한글 잘림·겹침·오버플로 검사
- `접근성 검사팀`: 키보드 탐색, 의미 구조, 상태 전달, 가독성 검사
- `UI 독립 감사 승인팀`: 앞선 세 팀의 증거를 교차검토하고 6/6 receipt 소비 전에는 최종 통과 금지

Nova-AX 시작 시 조직과 팀을 NCO에 멱등 동기화하며, 대시보드는 회사·팀명을 한글로 표시합니다.

### 7. UI 작업 완료 이중 게이트

- 모든 검증 제출은 독립 기계 증거가 붙은 `uiInspection.required` 분류를 포함합니다. 누락은 fail-closed 반려됩니다.
- HTML·블로그·소셜처럼 직접 관측된 UI 산출물을 비UI로 선언하면 검증기관이 반려합니다.
- UI 작업의 완료·점수 반영에는 원 회사·팀의 일반 6/6 영수증과 `UI 검사 회사 / UI 독립 감사 승인팀`의 같은 작업용 영수증이 모두 필요합니다.
- UI 승인 영수증은 원 작업자와 다른 독립 actor가 발급하고, 원 작업의 `evidenceDigest`에 결박되며, 브라우저·시각 E2E 테스트 및 UI 요구사항 증거를 포함해야 합니다.
- 두 영수증은 하나의 SQLite 트랜잭션에서 소비합니다. 누락·위조·범위/작업 불일치·재사용이 발견되면 둘 다 소비하지 않습니다.
