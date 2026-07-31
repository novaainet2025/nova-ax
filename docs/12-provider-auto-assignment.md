# PC별 NCO 허용 프로바이더 자동 배정 설계

상태: 구현 기준안
작성일: 2026-08-01
적용 범위: NCO의 organization/team 실행자 선택과 Nova-AX 조직 디렉터리 표시

## 1. 문제와 현재 근거

PC마다 설치된 CLI, 로컬 모델, 계정 한도와 허용 정책이 다르다. 따라서 회사와 팀에 `codex`, `ollama`, `claude-code` 같은 공급자 ID를 영구 저장하면 다른 PC에서 즉시 드리프트가 발생한다.

현재 코드에는 다음 결합이 남아 있다.

- NCO `organizations.manager`, `teams.lead`, `team_members.member_ref`가 공급자 ID를 직접 저장한다.
- NCO `required_organizations.manager`, `required_capabilities.lead`와 조직 설계 감사가 해당 ID를 다시 복원한다.
- Nova-AX `src/core/organization-directory.ts`의 UI 팀 정의가 `lead`와 provider `members`를 고정한다.
- 반면 NCO `src/utils/config.ts`는 `config/ai-providers.local.json`을 머신별 오버레이로 병합하고 플랫폼별 enabled 상태를 계산한다.
- NCO `src/core/provider-registry.ts`는 현재 등록 집합을 SSOT로 사용하며 capability 기반 신규 공급자 편입을 이미 지원한다.
- NCO circuit breaker, rate-limit, provider health와 task failover는 런타임 가용성 정보를 이미 보유한다.

따라서 새로운 권위 계층은 NCO에 두고 Nova-AX는 정책과 해석 결과를 조회·표시만 한다.

## 2. 권위 경계

```text
회사 기본 정책 ─┐
                ├─ 정책 병합 ─┐
팀 override ────┘             │
                              ├─ eligibility + 결정론적 ranking
이 PC의 NCO enabled registry ─┤
circuit/quota/health/capacity ─┘
                                      │
                                      ├─ manager/lead/member assignment snapshot
                                      └─ task dispatch binding + audit receipt
```

- 공유·영구 데이터: 역할과 역량을 표현하는 회사/팀 정책
- 머신별 권위: 이 PC에서 NCO가 enabled로 읽은 공급자 레지스트리
- 순간 상태 권위: NCO circuit admission, 활성 rate limit, health와 실행 용량
- 표시 책임: Nova-AX는 NCO가 반환한 `providerAssignment`를 그대로 표시한다.
- 실행 책임: NCO company orchestrator와 task intake만 실제 공급자를 task에 고정한다.

Nova-AX가 자체 후보를 계산하거나 NCO에 없는 공급자를 보충해서는 안 된다.

## 3. 정책 모델

회사와 팀에는 공급자 이름 대신 다음 정책만 저장한다.

```ts
interface ProviderAssignmentPolicy {
  requiredCapabilities: string[];
  preferredCapabilities: string[];
  preferredRoles: string[];
  deniedProviderIds: string[]; // 로컬 보안 차단용 예외만 허용
  allowedCosts: Array<"free" | "paid">;
  allowedTypes: Array<"cli" | "api" | "local">;
  preferLocal: boolean;
  minimumCandidates: number;
  assignmentSize: number;
  fallback: "strict" | "relax-preferences" | "any-allowed";
  ttlSeconds: number;
}
```

정책 병합 순서는 시스템 기본값 → 회사 정책 → 팀 override → 작업별 required capability다.

- `requiredCapabilities`, `deniedProviderIds`: 합집합
- `preferredCapabilities`, `preferredRoles`: 팀 항목을 앞에 두고 중복 제거
- `allowedCosts`, `allowedTypes`, `minimumCandidates`, `assignmentSize`, `fallback`, `ttlSeconds`: 팀이 명시한 값이 회사 값을 대체
- 작업별 capability는 required 조건으로 추가하며 영구 정책을 변경하지 않는다.
- `preferredProviderIds`는 제공하지 않는다. 기존 `manager`, `lead`, provider member ID는 마이그레이션 기간의 낮은 가중치 힌트로만 읽는다.

## 4. Eligibility와 결정론적 순위

후보 `p`는 아래를 모두 만족할 때만 eligible이다.

```text
p.enabledByLocalNco
AND p.id not in deniedProviderIds
AND requiredCapabilities subset-of p.capabilities
AND p.cost in allowedCosts (정책이 비어 있으면 제한 없음)
AND p.type in allowedTypes (정책이 비어 있으면 제한 없음)
AND circuitAdmission(p) == available
AND not activelyRateLimited(p)
AND capacityAvailable(p)
```

half-open 공급자는 일반 배정에서 제외하고 NCO의 단일 probe 경로만 사용한다. health를 읽지 못한 공급자는 fail-open하지 않는다.

순위는 동일 입력에서 항상 동일해야 한다.

1. required capability 충족은 gate이며 점수 요소가 아니다.
2. preferred capability 일치 수
3. preferred role 일치
4. `preferLocal` 일치
5. NCO provider score
6. 남은 capacity 비율
7. 최종 tie-break는 provider ID 오름차순

선택 결과에는 전체 후보별 포함·제외 사유와 점수 구성요소를 남긴다. 운영 telemetry로 순위를 바꿀 때도 그 telemetry snapshot을 영수증에 포함한다.

## 5. 배정 스냅샷과 재선정

```ts
interface ProviderAssignmentSnapshot {
  assignmentId: string;
  scopeType: "organization" | "team";
  scopeId: string;
  status: "assigned" | "unassigned";
  primaryProviderId: string | null;
  providerIds: string[];
  policyFingerprint: string;
  providerConfigFingerprint: string;
  availabilityFingerprint: string;
  reason: string;
  candidates: Array<{ id: string; eligible: boolean; score: number; reasons: string[] }>;
  createdAt: string;
  validUntil: string;
}
```

다음 조건에서는 TTL이 남아 있어도 즉시 재선정한다.

- NCO 재시작
- 로컬 provider config/platform overlay fingerprint 변경
- 회사/팀 정책 fingerprint 변경
- 선택된 공급자의 circuit, quota, enabled 또는 capacity 상태 변경
- 운영자의 명시적 reconcile 요청

이미 dispatch된 task의 `assigned_to`는 스냅샷 재선정으로 바꾸지 않는다. 실행 실패 후 failover가 필요하면 원 task, 이전 공급자, 새 공급자, 실패 분류와 assignment fingerprint를 연결한 새 영수증을 남긴다.

## 6. Fail-closed 불변식

1. NCO enabled 집합 밖의 공급자는 후보가 될 수 없다.
2. 필수 역량을 만족하지 않는 공급자는 fallback으로도 선택하지 않는다.
3. eligible 후보가 `minimumCandidates`보다 적으면 `status=unassigned`로 반환한다.
4. 배정 실패 시 `ollama`, `codex` 또는 첫 번째 등록 공급자로 암묵 fallback하지 않는다.
5. API는 HTTP 409 `provider_assignment_unavailable`과 구조화된 제외 사유를 반환한다.
6. Nova-AX는 마지막 정상 배정을 현재 배정처럼 표시하지 않고 `stale=true`를 명시한다.
7. task 완료 영수증에는 실제 실행 provider, 최초 요청 provider, failover lineage와 fingerprint가 있어야 한다.

## 7. DB와 API 계약

NCO에 다음 테이블을 추가한다.

- `provider_assignment_policies(scope_type, scope_id, policy_json, version, created_at, updated_at)`
- `provider_assignment_snapshots(id, scope_type, scope_id, status, primary_provider_id, provider_ids_json, policy_fingerprint, provider_config_fingerprint, availability_fingerprint, reason, candidates_json, created_at, valid_until)`
- `provider_assignment_events(id, assignment_id, event_type, task_id, from_provider_id, to_provider_id, reason, evidence_json, created_at)`

권장 API는 다음과 같다.

- `GET /api/organizations/:id/provider-policy`
- `PUT /api/organizations/:id/provider-policy`
- `GET /api/organizations/:id/provider-assignment?refresh=0|1`
- `GET /api/teams/:id/provider-policy`
- `PUT /api/teams/:id/provider-policy`
- `GET /api/teams/:id/provider-assignment?refresh=0|1&taskCapability=...`
- `POST /api/provider-assignments/reconcile`

`GET /api/organizations`와 `GET /api/teams`에는 additive 필드 `providerPolicy`, `providerAssignment`, `legacyProviderHints`를 넣는다. 기존 `manager`, `lead`, `members` 필드는 한 릴리스 동안 보존하지만 실행 권위로 사용하지 않는다.

## 8. 런타임 통합

NCO에서의 처리 순서는 다음과 같다.

1. `loadEnabledProviders()`와 circuit/rate-limit 상태로 현재 PC 후보 snapshot을 만든다.
2. organization policy를 읽고 manager assignment를 해석한다.
3. team policy를 병합하고 lead/member assignment를 해석한다.
4. company orchestrator는 DB의 고정 `lead`/`members` 대신 해석된 provider chain을 사용한다.
5. task intake 직전에 availability fingerprint를 다시 확인한다.
6. 선택 결과와 fingerprint를 task metadata와 decision log에 기록한다.

Nova-AX `ensureKoreanUiInspectionDirectory`는 팀을 만들 때 `lead`와 provider `members`를 보내지 않고 기능별 정책만 보낸다. 예:

```json
{
  "requiredCapabilities": ["testing"],
  "preferredCapabilities": ["verification", "browser"],
  "preferredRoles": ["Validator", "Reviewer"],
  "minimumCandidates": 1,
  "assignmentSize": 2,
  "fallback": "relax-preferences"
}
```

## 9. 마이그레이션과 롤백

1. additive schema와 읽기 API를 먼저 배포한다.
2. 기존 회사/팀의 slug, name, charter로 초기 capability 정책을 생성한다. 기존 provider ID는 자동 정책에 복사하지 않는다.
3. shadow 모드에서 기존 실행자와 신규 해석 결과를 비교하고 영수증만 기록한다.
4. mismatch와 unassigned 팀을 해소한 뒤 company orchestrator의 실행 권위를 신규 resolver로 전환한다.
5. Nova-AX의 고정 provider 정의를 정책으로 바꾼다.
6. 한 릴리스 후 고정 필드는 UI 호환 필드로만 남기거나 제거한다.

롤백은 `NCO_PROVIDER_ASSIGNMENT_MODE=legacy|shadow|enforce`로 제어한다. `enforce`에서 배정 불가가 발생했다고 자동으로 legacy 실행자를 사용하는 것은 금지하며, 운영자가 명시적으로 `legacy`로 전환해야 한다.

## 10. 필수 테스트 행렬

- 서로 다른 두 PC fixture의 enabled provider 집합에서 같은 정책이 각기 유효한 공급자를 선택한다.
- 등록되지 않은 legacy lead/member가 결과에 포함되지 않는다.
- 회사 정책 상속과 팀 override 병합이 결정론적이다.
- required capability 불충족, 빈 허용집합, 최소 후보 미달은 409와 `unassigned`를 만든다.
- circuit open/quota/rate-limit/capacity-full 공급자는 제외된다.
- half-open은 일반 배정에서 제외되고 probe 슬롯만 사용한다.
- provider config 또는 정책 fingerprint 변경은 TTL을 무효화한다.
- 동일 입력은 provider ID tie-break까지 동일한 결과를 만든다.
- 재시작 후 유효 snapshot은 복구되고 만료·불일치 snapshot은 재계산된다.
- dispatch 이후 snapshot 갱신이 기존 task의 `assigned_to`를 바꾸지 않는다.
- failover 이벤트가 원 task와 실제 from/to provider를 연결한다.
- Nova-AX directory가 고정 provider를 재주입하지 않고 NCO assignment와 stale/unassigned를 표시한다.

## 11. 완료 기준

- 회사·팀 신규 생성 API가 provider ID 없이 유효한 정책만으로 동작한다.
- 현재 PC에서 NCO가 허용하지 않은 provider ID가 organization/team 실행 체인에 0건이다.
- provider 제거·추가·circuit open을 재현한 E2E에서 자동 재선정 또는 명시적 fail-closed가 확인된다.
- 정책·후보·선택·재선정·실제 task binding을 연결하는 T1 DB/HTTP 영수증이 존재한다.
- 서로 다른 provider fixture로 동일 테스트를 실행해 PC 이식성이 검증된다.
