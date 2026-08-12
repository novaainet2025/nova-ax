I read `persistTaskQueueAttempt` (task-queue.ts:2017), `heartbeatTaskQueueInstance` (:375), both call sites of the private `prepareQueueAttempt` (:4132) — `prepareQueueAttemptWithRetry` (:4190, already retry-wrapped via `withSqliteBusyRetry`) and `tryTierEscalation` (:4549, **not** wrapped) — plus the off-thread `sqlite-write-broker.ts` and the existing busy-retry test coverage in `task-queue.p1.test.ts` and `task-queue.attempt-history.test.ts`. Findings below.

## 선택 설계: `withSqliteBusyRetry`(기존 `prepareQueueAttemptWithRetry` 재사용) — writer broker 아님

두 메커니즘 모두 저장소에 이미 존재한다:
- `withSqliteBusyRetry`(src/storage/sqlite-busy-retry.ts) — 이미 `prepareQueueAttemptWithRetry`(task-queue.ts:4190)로 감싸져 있고, `enqueueWithRetries`의 1차 경로(:4324)에서 실사용 중.
- `writeSqliteBatchOffThread`(src/core/sqlite-write-broker.ts) — worker thread FIFO. **원시 SQL 문 배열**만 받고 JS 콜백/분기 실행 불가.

`persistTaskQueueAttempt`는 SELECT→JS 분기(9가지 duplicate-execution 사유 판정, `metadata` mutation)→조건부 UPDATE를 **하나의 트랜잭션**으로 묶는다. 이를 writer broker로 옮기려면 그 분기 로직을 `sqlite-write-broker-worker.ts`에 통째로 복제하거나, SELECT/UPDATE를 두 번의 off-thread 왕복으로 쪼개야 한다 — 둘 다 스코프 밖 파일(`sqlite-write-broker.ts`)을 건드려야 하고 후자는 새로운 TOCTOU 창을 연다. 반면 `withSqliteBusyRetry`는 기존 동기 트랜잭션 모양을 그대로 유지한 채 바깥에서 재시도 루프만 추가한다.

**핵심 발견**: 인프라는 이미 만들어져 있다. `prepareQueueAttemptWithRetry`가 이미 `TASK_QUEUE_ATTEMPT_WRITE_TIMEOUT_MS=5000`(broker `DEFAULT_WRITE_TIMEOUT_MS=5000`과 정합됨, task-queue.ts:1523 vs sqlite-write-broker.ts:44), `TASK_EXECUTION_START_MAX_ATTEMPTS=40`, bounded backoff로 구현되어 있고 실제 테스트(task-queue.p1.test.ts:432, :466)로 검증돼 있다. 그런데 `tryTierEscalation`(:4549, rate-limit exhaustion/stall escalation 재라우팅 경로)만 이 래퍼를 안 쓰고 raw `this.prepareQueueAttempt(...)`를 직접 호출한다. 이 경로가 SQLITE_BUSY를 맞으면 바깥 `catch`(:4557)가 `duplicateExecutionResultFromError`로도 못 걸러내고 그냥 `log.warn` 후 `return null` — 재시도 없이 침묵 실패한다. 이게 "5개 durable task가 ncoQueueAttempt/queue_owner/acked_at NULL"의 정확한 재현 지점이다.

**멱등성**은 이미 구조적으로 보장된다: UPDATE가 `WHERE id=? AND status=? AND assigned_to IS ?` 낙관적 CAS(:2154, :2166)를 쓰므로, 재시도나 경쟁 writer가 둘 다 통과해도 진 쪽은 0-row UPDATE → `queueAttemptDuplicateExecutionError`(duplicate_execution:) throw로 걸러진다(`isDuplicateExecutionFailure`와 `SQLITE_BUSY`는 메시지 접두사로 구분되어 혼동 안 됨). 이건 이미 `task-queue.p1.test.ts:466` "keeps concurrent queue-attempt retries idempotent after a real WAL writer lock" 테스트로 실증돼 있다.

## 정확한 변경 — src/core/task-queue.ts (단 1개 호출부, 시그니처 불변)

`persistTaskQueueAttempt`/`prepareQueueAttempt`의 공개 시그니처는 **전혀 바꾸지 않는다** — index.ts:416, lease-sweeper.test.ts, shutdown-multi-execution.integration.test.ts, task-queue.lifecycle.test.ts가 전부 동기 `persistTaskQueueAttempt(...)`를 그대로 호출하는데 이 파일들은 스코프 밖이라 손댈 수 없다. 만약 `persistTaskQueueAttempt` 자체를 async로 바꾸면 그 파일들에서 `route.attempt` 같은 접근이 tsc에서 깨진다 — 그래서 **이미 존재하는 `prepareQueueAttemptWithRetry`(비공개 메서드, 시그니처 동일)로 호출부만 스위치**하는 게 유일하게 안전한 최소 변경이다.

```diff
--- a/src/core/task-queue.ts
+++ b/src/core/task-queue.ts
@@ -4543,13 +4543,19 @@ export class TaskQueueManager {
         log.info({
           taskId: task.taskId,
           from: failedAgentId,
           to: escalation.nextAgentId,
           reason: escalation.reason,
         }, `Escalating task after ${context}`);
-        const prepared = this.prepareQueueAttempt(
+        // This reroute write sits outside enqueueWithRetries' own bounded-retry
+        // path (prepareQueueAttemptWithRetry) — a transient WAL writer busy here
+        // used to escape immediately, get swallowed by the catch below as a
+        // generic warning, and leave ncoQueueAttempt/queue_owner_instance_id/
+        // acked_at NULL instead of applying the escalated route (2026-08-12,
+        // 5 concurrent durable tasks). Reuse the same bounded retry policy.
+        const prepared = await this.prepareQueueAttemptWithRetry(
           task,
           nextMetadata,
           escalation.nextAgentId,
           queueAttempt,
         );
         return await this.runEnqueue(prepared.task);
```

`tryTierEscalation`은 이미 `async`이고 이미 `try {}` 안이므로 `await` 추가에 아무 문제 없음. 반환 타입은 `ReturnType<TaskQueueManager['prepareQueueAttempt']>`로 동일해 `prepared.task`/`prepared.agentId` 등 이후 코드도 무변경.

이 한 줄로 heartbeat도 같이 커버된다: `prepareQueueAttemptWithRetry`는 `prepareQueueAttempt` 호출 **전체**(즉 `persistTaskQueueAttempt` 내부의 `heartbeatTaskQueueInstance(db)` pre-queue 쓰기 + CAS 트랜잭션)를 하나의 재시도 단위로 감싼다(:4206-4220 주석 "covers both the idempotent instance heartbeat and the atomic route/ownership transaction"). 별도 heartbeat 패치 불필요.

## 테스트 설계 — src/core/task-queue.p1.test.ts

기존에 이미 존재하는 두 검증된 패턴을 조합한다: (a) 이 파일의 "retries durable queue-attempt routing when the WAL writer is transiently busy"(:432, `attempts<3`이면 throw)와 (b) `task-queue.attempt-history.test.ts:343` "max-iteration final escalation skips an actively limited claude-code"(codex 실패 → claude-code는 rate-limited → opencode로 escalate, `__setRegistryForTest`+`manager.agents` 조합으로 결정론적). 후자는 다른 파일이라 스코프 밖이지만, **동일한 입력**(`decideFinalEscalation`은 순수 함수)을 이 파일에 복제하면 opencode escalation이 결정론적으로 재현된다.

```diff
--- a/src/core/task-queue.p1.test.ts
+++ b/src/core/task-queue.p1.test.ts
@@ -31,7 +31,9 @@ import {
   terminalDuplicateExecutionError,
 } from './task-queue.js';
 import { getDb } from '../storage/database.js';
-import { providerQualificationRegistry } from './provider-registry.js';
+import { __setRegistryForTest, providerQualificationRegistry, registeredProviders } from './provider-registry.js';
+import { circuitBreakerRegistry } from '../security/circuit-breaker-registry.js';
 
 describe('task queue P1 reliability guards', () => {
@@ -527,6 +529,89 @@ describe('task queue P1 reliability guards', () => {
     }
   });
 
+  it('retries a transient WAL-writer busy error during tier escalation instead of silently dropping the recovery route', async () => {
+    __setRegistryForTest(registeredProviders().map(provider => ({ ...provider, enabled: true })));
+    const db = getDb();
+    const taskId = 'tier-escalation-busy-retry-task';
+    const manager = taskQueue as any;
+    const originalAgents = manager.agents;
+    const originalPrepareQueueAttempt = manager.prepareQueueAttempt;
+    const originalRunEnqueue = manager.runEnqueue;
+    const listSnapshots = vi.spyOn(circuitBreakerRegistry, 'listSnapshots').mockReturnValue([]);
+
+    db.prepare(`
+      INSERT INTO tasks (id, mode, prompt, assigned_to, status, metadata_json)
+      VALUES (?, 'task', 'test', 'codex', 'running', ?)
+    `).run(taskId, JSON.stringify({
+      allowProviderFailover: true,
+      ncoQueueAttempt: 7,
+      ncoQueueAttemptAgentId: 'codex',
+      ncoQueueAttemptClaimed: 7,
+      ncoQueueAttemptFinished: 7,
+      attemptedAgents: ['codex'],
+    }));
+    db.prepare(`
+      INSERT INTO rate_limit_state (agent_id, is_limited, reset_at, updated_at)
+      VALUES ('claude-code', 1, datetime('now', '+5 minutes'), datetime('now'))
+    `).run();
+    manager.agents = new Map([
+      ['codex', {}],
+      ['claude-code', {}],
+      ['opencode', {}],
+    ]);
+
+    let attempts = 0;
+    manager.prepareQueueAttempt = vi.fn((task, metadata, agentId, attempt) => {
+      attempts += 1;
+      if (attempts < 3) {
+        throw Object.assign(new Error('database is locked'), { code: 'SQLITE_BUSY' });
+      }
+      return {
+        task: { ...task, agentId, metadata: { ...metadata, ncoQueueAttempt: attempt } },
+        metadata: { ...metadata, ncoQueueAttempt: attempt },
+        agentId,
+        attempt,
+      };
+    });
+    manager.runEnqueue = vi.fn().mockResolvedValue({ success: true, output: 'opencode recovered' });
+    vi.useFakeTimers();
+
+    try {
+      const pending = manager.tryTierEscalation(
+        {
+          taskId,
+          agentId: 'codex',
+          prompt: 'test',
+          metadata: {
+            allowProviderFailover: true,
+            ncoQueueAttempt: 7,
+            ncoQueueAttemptAgentId: 'codex',
+            ncoQueueAttemptClaimed: 7,
+            ncoQueueAttemptFinished: 7,
+          },
+        },
+        'codex',
+        'Loop reached maximum iterations (20) before completion',
+        ['codex'],
+        {
+          allowProviderFailover: true,
+          ncoQueueAttempt: 7,
+          ncoQueueAttemptAgentId: 'codex',
+          ncoQueueAttemptClaimed: 7,
+          ncoQueueAttemptFinished: 7,
+        },
+        'non-rate-limit failure',
+        8,
+      );
+      await vi.runAllTimersAsync();
+      await expect(pending).resolves.toMatchObject({ success: true, output: 'opencode recovered' });
+      // 1 initial call + 2 transient-busy retries before success — proves the
+      // escalation route no longer gives up after the first SQLITE_BUSY the
+      // way the unretried `prepareQueueAttempt` call used to.
+      expect(manager.prepareQueueAttempt).toHaveBeenCalledTimes(3);
+      expect(manager.prepareQueueAttempt).toHaveBeenCalledWith(
+        expect.anything(),
+        expect.anything(),
+        'opencode',
+        8,
+      );
+      expect(manager.runEnqueue).toHaveBeenCalledOnce();
+      // No duplicate queue-attempt row/state was created by the retries.
+      const row = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE id=?').get(taskId) as { n: number };
+      expect(row.n).toBe(1);
+    } finally {
+      vi.useRealTimers();
+      __setRegistryForTest(null);
+      listSnapshots.mockRestore();
+      manager.agents = originalAgents;
+      manager.prepareQueueAttempt = originalPrepareQueueAttempt;
+      manager.runEnqueue = originalRunEnqueue;
+      db.prepare('DELETE FROM tasks WHERE id=?').run(taskId);
+      db.prepare(`DELETE FROM rate_limit_state WHERE agent_id='claude-code'`).run();
+    }
+  });
+
   it('keeps best-effort SQLite activity writes from escaping the stream callback', () => {
```

이 테스트는 **패치 전에는 실패**한다(현재 코드는 `prepareQueueAttempt`를 1회만 호출하고 첫 SQLITE_BUSY에서 `null`을 반환 → `pending`이 `null`로 resolve, `toMatchObject({success:true,...})` 불일치) — 즉 회귀를 정확히 고정한다.

## 위험 목록
1. **동일 파일 내 다른 두 테스트(간접 영향 없음, 검증 필요)**: `task-queue.attempt-history.test.ts:277`, `:343`은 `manager.prepareQueueAttempt`를 성공-즉시-반환 mock으로 쓰므로 `withSqliteBusyRetry`가 1회 만에 통과해 동작·타이밍 불변 — 그러나 이 파일은 스코프 밖이라 실제 `npx vitest run`으로 재확인 필요.
2. **지연 증가**: escalation 경로가 이제 최대 5000ms(`TASK_QUEUE_ATTEMPT_WRITE_TIMEOUT_MS`)까지 재시도 후 실패할 수 있음(기존엔 즉시 실패) — bounded이고 1차 enqueue 경로와 동일 정책이라 허용 범위로 판단.
3. **테스트 결정성**: `decideFinalEscalation`의 tier 판정은 `config/ai-providers.json` 기반 provider-catalog `routing.tier`에 의존 — `__setRegistryForTest`로 고정하지만 codex/claude-code/opencode의 실제 tier 배치가 바뀌면 escalation 대상이 opencode가 아닐 수 있어 테스트가 깨질 수 있음(기존 `attempt-history.test.ts:343`도 동일 가정에 의존 — 새로운 리스크 아님, 기존 리스크 재사용).
4. **fake timers + 공유 `getDb()` 싱글턴**: 테스트 프로세스 전역 DB에 행을 삽입하므로 `finally`에서 반드시 정리(포함시켰음) — 누락 시 다른 테스트 오염.
5. **미실행**: 제약상 파일을 직접 수정하지 않았으므로 `npx tsc --noEmit` / `npx vitest run src/core/task-queue.p1.test.ts` / `git diff --stat`을 이 패치에 대해 실제로 실행하지 못했음 — 적용 담당자가 적용 직후 반드시 3종 모두 실행 필요.

## 검증 영수증
- [변경] 코드 변경 없음(파일 미수정, 제약 준수) — 산출물은 `src/core/task-queue.ts:4549` 1개 호출부 diff + `src/core/task-queue.p1.test.ts` import 2줄 + 신규 테스트 1건 diff
- [검증방법] `Read`로 task-queue.ts:1-60, 375-450, 1480-1535, 1970-2246, 4080-4600 전체 실독 / `grep -n "persistTaskQueueAttempt(\|prepareQueueAttempt\b"` 전 레포 스캔으로 호출부 2곳(4210 내부, 4549 미보호) 확정 / sqlite-write-broker.ts, sqlite-busy-retry.ts 전문 실독 / 기존 테스트(task-queue.p1.test.ts:432-527, task-queue.attempt-history.test.ts:277-426) 실독으로 재사용 가능한 검증된 패턴 확인
- [등급] T1 (파일 내용 직접 확인, grep으로 호출부 전수 조사)
- [Gap] 설계·diff 산출물 기준 100% — 단, 이 패치를 실제 파일에 적용한 뒤의 `npx tsc --noEmit`/`npx vitest run`/`git diff --stat` 3종 실행은 스코프 제약(파일 미수정)상 이번 턴에 수행 못 함
- [미검증항목] 패치 적용 후 실제 tsc/vitest 통과 여부, `task-queue.attempt-history.test.ts:277`·`:343` 회귀 없음 여부(간접 추론만, 실행 안 함), opencode escalation 결정성이 현재 `config/ai-providers.json` tier 배치와 실제로 일치하는지
- [자동재진행] blocked: 이 요청은 "파일 직접 수정 금지, patch 제안만 반환"이 명시 제약이라 적용·실행은 요청자(발신 세션) 승인 후 별도 턴에서 수행해야 함