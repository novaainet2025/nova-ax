# 보충 F08 — 스코프 감사 지시 적체는 기계적으로 영구 교착 상태다

> **증거 지위**: 이 문서는 `vrun_a559ba18` 제출 **이후**에 수행된 분석이다.
> 영수증 `vrcpt_f4997f38`이 담보하는 6/6 판정 범위에 **포함되지 않는다**.
> 재현 스크립트(`probes/backlog-deadlock.mjs`)로 독립 확인 가능하며, 그 stdout은
> `out/backlog-deadlock.stdout.txt` (sha256 `a2e8bb96497a3b6cb9971c2667c24c26a5c40437e384c46f3a37ecb35351f6dd`)에 원문 보존돼 있다.

## 관측

`org_technology-porting / team_tech-port-07-value-gate-report`의 `audit_required` 지시 8건은
2026-07-30T04:14Z부터 큐에 남아 있고 `attempt_count`가 5~9까지 누적됐다. 이 감사가 6/6 승인
run(`vrun_a559ba18`)을 남겼는데도 적체는 그대로였다.

## 원인

`src/core/verification-authority.ts:1853-1875` — 승인 run마다 스코프의 queued/dispatched
`audit_required` 지시를 일괄 `completed`로 닫지만, **조건이 `unresolved_failures == 0`**이다.
이 값은 최근 30일 run을 `task_id`로 파티션해 **각 task의 최신 run**만 보고 rejected를 센다.

```
scope_verified_tasks=7
scope_unresolved_failures=1
autoclose_condition_met=no
blocking_task=[]|vrun_8b939586-3c08-48fd-a9d6-8ac13fbe0db4|ollama|2026-07-30T17:32:55.841Z
```

차단자는 **`task_id`가 빈 문자열인 유사 task 1건**이다. 이 버킷에는 run 3건이 들어 있고
전부 `ollama`가 2026-07-30T17:29~17:32에 남긴 0/6 rejected다 — 스코프 필드가 전부 비어 있는
전형적인 엔드포인트 프로브 산물이다. 실제 작업 task 6건은 최신 run이 모두 approved다.

## 교착임을 보인 방법

빈 버킷을 지우려면 `task_id=''`인 **approved** run이 필요하다. 그런데 빈 taskId는
`submit()`의 identity 게이트에서 6개 기관 전부에 `taskId is invalid`로 꽂힌다. 샌드박스
권위(원장 미기록)에 그런 복구 제출을 넣어 확인했다:

```
repair_attempt_status=rejected
repair_attempt_passed=0
repair_attempt_identity_failures=6
deadlock_confirmed=yes
```

즉 **제출 경로로는 해소가 불가능**하다. 이 스코프의 감사 지시는 앞으로 몇 건을 6/6으로
통과시키든 자동으로 닫히지 않는다. 지시가 10분 주기로 재큐잉되며 `attempt_count`만 계속
올라가는 현재 상태가 정상 동작의 귀결이다.

## 권고 (이 감사의 권한 밖)

1. `task_latest` 게이팅 쿼리에서 `task_id`가 빈 문자열인 행을 제외한다 — 스코프 식별자가
   없는 run은 애초에 어떤 task의 상태도 대표하지 않는다.
2. 또는 `submit()` 초입에서 identity 검증 실패 시 원장 기록 자체를 하지 않는다. 지금은
   0/6 판정을 정상 제출로 받아 영구 오염을 남긴다.
3. 기존 3개 행은 **삭제하지 않는다** (원장 조작 금지). 위 1번으로 무해화한다.

`vrun_5eeb822f` · `vrun_e7d3df6a` · `vrun_8b939586`은 감사 유발 산물(`auditInducedArtifact`)로
기록해 둔다 — 업무 실패가 아니라 프로브 호출의 부작용이다.
