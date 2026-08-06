import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { NCORequestError } from "./nco-client.js";
import {
  BACKOFF_MS,
  isTransientRecoveryFailure,
  isUnretryableSourceFailure,
  TRANSIENT_DEFER_WINDOW_MS,
  COLD_RETRY_MS,
  RETRY_BATCH_SIZE,
  SubagentRecoveryEngine,
  type NCOTaskRecord,
  type RecoveryNCOClient,
} from "./subagent-recovery-engine.js";

function createVerificationSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS verification_runs (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      status TEXT NOT NULL,
      passed_institutions INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS verification_receipts (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS verification_receipt_consumptions (
      id TEXT PRIMARY KEY,
      receipt_id TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS verification_loops (
      id TEXT PRIMARY KEY,
      original_run_id TEXT NOT NULL,
      latest_run_id TEXT,
      task_id TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function task(
  id: string,
  status: string,
  extra: Partial<NCOTaskRecord> & { metadata?: Record<string, unknown> } = {},
): NCOTaskRecord {
  const { metadata, ...rest } = extra;
  return {
    id,
    status,
    prompt: "do work",
    assigned_to: "cursor-agent",
    created_at: new Date(0).toISOString(),
    metadata_json: metadata ? JSON.stringify(metadata) : null,
    ...rest,
  };
}

function createHarness(options?: {
  providers?: Record<string, { status?: string; health?: { circuitState?: string } }>;
}) {
  let mockTime = 1_000_000;
  let randomValue = 0;
  const fakeTasks = new Map<string, NCOTaskRecord>();
  const retryCalls: Array<{ id: string; ai: string }> = [];
  const createCalls: Array<Record<string, unknown>> = [];
  const cancelCalls: string[] = [];
  let providers = options?.providers ?? {
    "cursor-agent": { status: "online", health: { circuitState: "closed" } },
    opencode: { status: "online", health: { circuitState: "closed" } },
    codex: { status: "online", health: { circuitState: "closed" } },
    "claude-code": { status: "online", health: { circuitState: "closed" } },
    hermes: { status: "online", health: { circuitState: "closed" } },
    agy: { status: "online", health: { circuitState: "closed" } },
    ollama: { status: "online", health: { circuitState: "closed" } },
  };

  const nco: RecoveryNCOClient = {
    getTasks: async () => ({ tasks: [...fakeTasks.values()] }),
    getTask: async (id: string) => {
      const found = fakeTasks.get(id);
      return found ? { task: found } : null;
    },
    retryTask: async (id: string, ai?: string) => {
      retryCalls.push({ id, ai: ai ?? "" });
      if (id === "task-window-limit") {
        throw new NCORequestError(429, {
          error: "retry limit exceeded",
          reason: "window_limit",
          count: 3,
          totalCount: 3,
        });
      }
      if (id === "task-lifetime-limit") {
        throw new NCORequestError(429, {
          error: "retry limit exceeded",
          reason: "lifetime_limit",
          count: 10,
          totalCount: 10,
        });
      }
      if (id === "task-network-fail") {
        throw new NCORequestError(503, { error: "upstream unavailable" });
      }
      const source = fakeTasks.get(id);
      const newTaskId = `${id}-retry-${retryCalls.length}`;
      const created = task(newTaskId, "queued", {
        assigned_to: ai ?? "opencode",
        created_at: new Date(mockTime).toISOString(),
        parent_task_id: source?.id ?? id,
      });
      fakeTasks.set(newTaskId, created);
      return { newTaskId, retryOf: id };
    },
    createRecoveryTask: async (payload: Record<string, unknown>) => {
      createCalls.push(payload);
      const parentTaskId = String(payload.parentTaskId ?? "unknown");
      const newTaskId = `${parentTaskId}-succ-${createCalls.length}`;
      const created = task(newTaskId, "queued", {
        assigned_to: String(payload.ai ?? "codex"),
        created_at: new Date(mockTime).toISOString(),
        metadata: (payload.metadata as Record<string, unknown>) ?? {},
      });
      fakeTasks.set(newTaskId, created);
      return { taskId: newTaskId, status: "accepted", agentId: payload.ai };
    },
    cancelTask: async (id: string) => {
      cancelCalls.push(id);
      const found = fakeTasks.get(id);
      if (found) found.status = "cancelled";
      return { ok: true, killed: true, status: "cancelled" };
    },
    providersStatus: async () => ({ providers }),
  };

  const db = new Database(":memory:");
  createVerificationSchema(db);
  const engine = new SubagentRecoveryEngine(
    db,
    nco,
    () => mockTime,
    () => randomValue,
  );

  return {
    db,
    engine,
    nco,
    fakeTasks,
    retryCalls,
    createCalls,
    cancelCalls,
    setProviders(next: typeof providers) {
      providers = next;
    },
    advance(ms: number) {
      mockTime += ms;
    },
    setRandom(value: number) {
      randomValue = value;
    },
    now() {
      return mockTime;
    },
    addTask(next: NCOTaskRecord) {
      fakeTasks.set(next.id, next);
    },
    getCaseByRoot(root: string) {
      return db.prepare("SELECT * FROM subagent_recovery_cases WHERE root_task_id = ?").get(root) as Record<string, unknown> | undefined;
    },
  };
}

test("1 orphan cancelled auto recovery + provider rotation + newTaskId", async () => {
  const h = createHarness();
  h.addTask(task("task-orphan", "cancelled", { error: "SIGINT orphaned", assigned_to: "cursor-agent" }));

  await h.engine.tick();
  const registered = h.getCaseByRoot("task-orphan");
  assert.ok(registered);
  assert.equal(registered.status, "waiting_retry");

  h.advance(BACKOFF_MS[0]! + 1_000);
  await h.engine.tick();

  const after = h.getCaseByRoot("task-orphan");
  assert.equal(after?.status, "awaiting_result");
  assert.match(String(after?.current_task_id), /task-orphan-retry-/);
  assert.equal(h.retryCalls.length, 1);
  assert.equal(h.retryCalls[0]?.ai, "opencode");
  assert.ok(h.fakeTasks.has(String(after?.current_task_id)));

  h.fakeTasks.get(String(after?.current_task_id))!.status = "failed";
  await h.engine.tick();
  assert.equal(
    (h.db.prepare("SELECT COUNT(*) AS c FROM subagent_recovery_cases").get() as { c: number }).c,
    1,
    "retry child must stay in the original recovery lineage",
  );
  assert.equal(h.getCaseByRoot("task-orphan")?.status, "waiting_retry");
});

test("2 explicit cancel policy_paused, tick skip, retryNow manual resume", async () => {
  const h = createHarness();
  h.addTask(task("task-user-cancel", "cancelled", { error: "user requested cancel" }));

  await h.engine.tick();
  const paused = h.getCaseByRoot("task-user-cancel");
  assert.equal(paused?.status, "policy_paused");

  h.advance(BACKOFF_MS[0]! + 1_000);
  const retriesBefore = h.retryCalls.length;
  await h.engine.tick();
  assert.equal(h.retryCalls.length, retriesBefore);

  await h.engine.retryNow(String(paused?.id));
  const resumed = h.getCaseByRoot("task-user-cancel");
  assert.equal(resumed?.status, "awaiting_result");
  assert.equal(h.retryCalls.length, retriesBefore + 1);
});

test("3 restart with same SQLite DB does not duplicate successor or audit", async () => {
  const db = new Database(":memory:");
  createVerificationSchema(db);
  let mockTime = 1_000_000;
  const fakeTasks = new Map<string, NCOTaskRecord>();
  fakeTasks.set("task-restart", task("task-restart", "failed", { assigned_to: "cursor-agent" }));

  const nco: RecoveryNCOClient = {
    getTasks: async () => ({ tasks: [...fakeTasks.values()] }),
    getTask: async (id: string) => ({ task: fakeTasks.get(id)! }),
    retryTask: async (id: string, ai?: string) => {
      const newTaskId = "task-restart-retry-1";
      fakeTasks.set(newTaskId, task(newTaskId, "queued", {
        assigned_to: ai ?? "opencode",
        created_at: new Date(mockTime).toISOString(),
      }));
      return { newTaskId, retryOf: id };
    },
    createRecoveryTask: async (payload) => {
      const newTaskId = "audit-once";
      fakeTasks.set(newTaskId, task(newTaskId, "queued", {
        assigned_to: String(payload.ai),
        created_at: new Date(mockTime).toISOString(),
      }));
      return { taskId: newTaskId };
    },
    cancelTask: async () => ({ ok: true }),
    providersStatus: async () => ({
      providers: {
        "cursor-agent": { status: "online", health: { circuitState: "closed" } },
        opencode: { status: "online", health: { circuitState: "closed" } },
      },
    }),
  };

  const engine1 = new SubagentRecoveryEngine(db, nco, () => mockTime, () => 0);
  await engine1.tick();
  mockTime += BACKOFF_MS[0]! + 1_000;
  await engine1.tick();

  const caseRow = db.prepare("SELECT * FROM subagent_recovery_cases WHERE root_task_id = 'task-restart'").get() as Record<string, unknown>;
  fakeTasks.get("task-restart-retry-1")!.status = "completed";
  const engine2 = new SubagentRecoveryEngine(db, nco, () => mockTime, () => 0);
  await engine2.tick();
  await engine2.tick();

  const attempts = db.prepare("SELECT COUNT(*) AS c FROM subagent_recovery_attempts WHERE phase = 'retry'").get() as { c: number };
  const audits = db.prepare("SELECT COUNT(*) AS c FROM subagent_recovery_cases WHERE audit_task_id IS NOT NULL").get() as { c: number };
  assert.equal(attempts.c, 1);
  assert.equal(audits.c, 1);
  assert.equal(caseRow.current_task_id, "task-restart-retry-1");
});

test("4 tick mutex and retry batch size 5", async () => {
  const h = createHarness();
  for (let i = 0; i < 10; i += 1) {
    h.addTask(task(`task-batch-${i}`, "failed", { assigned_to: "cursor-agent" }));
  }
  await h.engine.tick();
  h.advance(BACKOFF_MS[0]! + 1_000);

  let releaseFirst: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const originalRetry = h.nco.retryTask.bind(h.nco);
  let inFlight = 0;
  h.nco.retryTask = async (id, ai) => {
    inFlight += 1;
    if (inFlight === 1) await gate;
    return originalRetry(id, ai);
  };

  const first = h.engine.tick();
  await new Promise((resolve) => setTimeout(resolve, 10));
  const second = h.engine.tick();
  releaseFirst!();
  await Promise.all([first, second]);

  assert.equal(h.retryCalls.length, RETRY_BATCH_SIZE);
});

test("5 backoff, cold 6h, window_limit, lifetime_limit, and network failure accumulation", async () => {
  const window = createHarness();
  window.addTask(task("task-window-limit", "failed"));
  await window.engine.tick();
  window.advance(BACKOFF_MS[0]!);
  await window.engine.tick();
  const windowCase = window.getCaseByRoot("task-window-limit");
  assert.equal(windowCase?.status, "waiting_retry");
  assert.equal(windowCase?.cold_rearm_reason, "window_limit");
  assert.equal(windowCase?.cold_rearm_at, 1_000_000 + BACKOFF_MS[0]! + COLD_RETRY_MS);

  const lifetime = createHarness();
  lifetime.addTask(task("task-lifetime-limit", "failed"));
  await lifetime.engine.tick();
  lifetime.advance(BACKOFF_MS[0]!);
  await lifetime.engine.tick();
  const lifetimeCase = lifetime.getCaseByRoot("task-lifetime-limit");
  assert.equal(lifetimeCase?.cold_rearm_reason, "lifetime_limit");
  assert.equal(lifetime.createCalls.length, 0, "lifetime successor must wait for cold rearm");

  lifetime.advance(COLD_RETRY_MS);
  await lifetime.engine.tick();
  const lifetimeAfter = lifetime.getCaseByRoot("task-lifetime-limit");
  assert.equal(lifetimeAfter?.status, "awaiting_result");
  assert.match(String(lifetimeAfter?.current_task_id), /task-lifetime-limit-succ-/);
  assert.equal(lifetime.createCalls.length, 1);

  const network = createHarness();
  network.addTask(task("task-network-fail", "failed"));
  await network.engine.tick();
  network.advance(BACKOFF_MS[0]!);
  await network.engine.tick();
  let networkCase = network.getCaseByRoot("task-network-fail");
  assert.equal(networkCase?.attempt_count, 1);
  assert.equal(networkCase?.next_retry_at, 1_000_000 + BACKOFF_MS[0]! + BACKOFF_MS[1]!);

  for (let attempt = 2; attempt <= BACKOFF_MS.length; attempt += 1) {
    const dueAt = Number(network.getCaseByRoot("task-network-fail")?.next_retry_at);
    network.advance(dueAt - network.now());
    await network.engine.tick();
    networkCase = network.getCaseByRoot("task-network-fail");
  }
  assert.equal(networkCase?.attempt_count, BACKOFF_MS.length);
  assert.equal(networkCase?.status, "operator_attention");
  assert.equal(Number(networkCase?.next_retry_at) - network.now(), COLD_RETRY_MS);
});

test("6 stale queued only when ack/heartbeat/lease are absent", async () => {
  const h = createHarness();
  const staleCreated = new Date(h.engine.getPolicy().backoffSeconds[0]! * 0).toISOString();
  h.addTask(task("task-stale", "queued", { created_at: new Date(1_000_000 - 11 * 60_000).toISOString() }));
  h.addTask(task("task-live", "queued", {
    created_at: new Date(1_000_000 - 11 * 60_000).toISOString(),
    last_heartbeat_at: new Date(1_000_000).toISOString(),
  }));
  h.addTask(task("task-lease", "queued", {
    created_at: new Date(1_000_000 - 11 * 60_000).toISOString(),
    lease_expires_at: new Date(1_000_000 + 60_000).toISOString(),
  }));
  void staleCreated;

  await h.engine.tick();
  assert.ok(h.getCaseByRoot("task-stale"));
  assert.equal(h.getCaseByRoot("task-live"), undefined);
  assert.equal(h.getCaseByRoot("task-lease"), undefined);

  h.advance(BACKOFF_MS[0]!);
  await h.engine.tick();
  assert.deepEqual(h.cancelCalls, ["task-stale"]);
  assert.equal(h.retryCalls.filter((call) => call.id === "task-stale").length, 1);
  assert.equal(h.getCaseByRoot("task-stale")?.status, "awaiting_result");
  await h.engine.tick();
  assert.equal(h.getCaseByRoot("task-stale")?.status, "awaiting_result");
});

test("7 completed-but-unverified stays open and dispatches one priority-10 audit", async () => {
  const h = createHarness();
  h.addTask(task("task-unverified", "failed"));
  await h.engine.tick();
  h.advance(BACKOFF_MS[0]! + 1_000);
  await h.engine.tick();

  const caseRow = h.getCaseByRoot("task-unverified");
  const currentTaskId = String(caseRow?.current_task_id);
  h.fakeTasks.get(currentTaskId)!.status = "completed";

  await h.engine.tick();
  assert.equal(h.getCaseByRoot("task-unverified")?.status, "awaiting_verification");
  await h.engine.tick();
  await h.engine.tick();

  const auditCreates = h.createCalls.filter((payload) => payload.priority === 10);
  assert.equal(auditCreates.length, 1);
  assert.match(String(auditCreates[0]?.prompt), /6-institution/);
  assert.equal(h.getCaseByRoot("task-unverified")?.status, "awaiting_verification");

  const auditTaskId = String(h.getCaseByRoot("task-unverified")?.audit_task_id);
  h.fakeTasks.get(auditTaskId)!.status = "failed";
  h.fakeTasks.get(auditTaskId)!.error = "auditor failed";
  await h.engine.tick();
  assert.ok(h.getCaseByRoot(auditTaskId), "failed audit task must receive its own recovery case");
  assert.equal(
    h.createCalls.filter((payload) => payload.priority === 10).length,
    1,
    "original task must not dispatch a duplicate audit",
  );
});

test("8 only approved 6/6 consumed receipt resolves; 5/6 rejected", async () => {
  const h = createHarness();
  h.addTask(task("task-verify", "failed"));
  await h.engine.tick();
  h.advance(BACKOFF_MS[0]! + 1_000);
  await h.engine.tick();

  const currentTaskId = String(h.getCaseByRoot("task-verify")?.current_task_id);
  h.fakeTasks.get(currentTaskId)!.status = "completed";
  await h.engine.tick();
  assert.equal(h.getCaseByRoot("task-verify")?.status, "awaiting_verification");

  h.db.prepare("INSERT INTO verification_runs (id, task_id, status, passed_institutions) VALUES ('run-5', ?, 'approved', 5)")
    .run(currentTaskId);
  await h.engine.tick();
  assert.notEqual(h.getCaseByRoot("task-verify")?.status, "resolved");

  h.db.prepare("INSERT INTO verification_runs (id, task_id, status, passed_institutions) VALUES ('run-6', ?, 'approved', 6)")
    .run(currentTaskId);
  h.db.prepare("INSERT INTO verification_receipts (id, run_id) VALUES ('rec-6', 'run-6')").run();
  await h.engine.tick();
  assert.notEqual(h.getCaseByRoot("task-verify")?.status, "resolved");

  h.db.prepare("INSERT INTO verification_receipt_consumptions (id, receipt_id) VALUES ('cons-6', 'rec-6')").run();
  await h.engine.tick();
  assert.equal(h.getCaseByRoot("task-verify")?.status, "resolved");
});

test("9 remediation loop statuses action_required/resubmitted/completed/exhausted", async () => {
  const h = createHarness();
  h.addTask(task("task-loop", "failed"));
  await h.engine.tick();
  h.advance(BACKOFF_MS[0]! + 1_000);
  await h.engine.tick();

  const currentTaskId = String(h.getCaseByRoot("task-loop")?.current_task_id);
  h.fakeTasks.get(currentTaskId)!.status = "completed";
  await h.engine.tick();

  h.db.prepare("INSERT INTO verification_runs (id, task_id, status, passed_institutions) VALUES ('run-rej', ?, 'rejected', 2)")
    .run(currentTaskId);
  h.db.prepare(`
    INSERT INTO verification_loops (id, original_run_id, latest_run_id, task_id, status)
    VALUES ('loop-active', 'run-rej', 'run-rej', ?, 'action_required')
  `).run(currentTaskId);
  await h.engine.tick();
  assert.equal(h.getCaseByRoot("task-loop")?.status, "awaiting_remediation");

  h.db.prepare("UPDATE verification_loops SET status = 'resubmitted' WHERE id = 'loop-active'").run();
  await h.engine.tick();
  assert.equal(h.getCaseByRoot("task-loop")?.status, "awaiting_remediation");

  h.db.prepare("UPDATE verification_loops SET status = 'completed', latest_run_id = 'run-final' WHERE id = 'loop-active'").run();
  h.db.prepare("INSERT INTO verification_runs (id, task_id, status, passed_institutions) VALUES ('run-final', ?, 'approved', 6)")
    .run(currentTaskId);
  h.db.prepare("INSERT INTO verification_receipts (id, run_id) VALUES ('rec-final', 'run-final')").run();
  h.db.prepare("INSERT INTO verification_receipt_consumptions (id, receipt_id) VALUES ('cons-final', 'rec-final')").run();
  await h.engine.tick();
  assert.equal(h.getCaseByRoot("task-loop")?.status, "resolved");

  h.addTask(task("task-exhausted", "failed"));
  await h.engine.tick();
  h.advance(BACKOFF_MS[0]! + 1_000);
  await h.engine.tick();
  const exhaustedTaskId = String(h.getCaseByRoot("task-exhausted")?.current_task_id);
  h.fakeTasks.get(exhaustedTaskId)!.status = "completed";
  await h.engine.tick();
  h.db.prepare("INSERT INTO verification_runs (id, task_id, status, passed_institutions) VALUES ('run-ex', ?, 'rejected', 1)")
    .run(exhaustedTaskId);
  h.db.prepare(`
    INSERT INTO verification_loops (id, original_run_id, latest_run_id, task_id, status)
    VALUES ('loop-ex', 'run-ex', 'run-ex', ?, 'exhausted')
  `).run(exhaustedTaskId);
  await h.engine.tick();
  const exhaustedCase = h.getCaseByRoot("task-exhausted");
  assert.equal(exhaustedCase?.status, "waiting_retry");
  assert.equal(exhaustedCase?.cold_rearm_reason, "exhausted_loop");
});

test("10 provider health excludes offline/disabled/open-circuit", async () => {
  const h = createHarness({
    providers: {
      "cursor-agent": { status: "offline", health: { circuitState: "closed" } },
      opencode: { status: "disabled", health: { circuitState: "closed" } },
      codex: { status: "online", health: { circuitState: "open" } },
      "claude-code": { status: "online", health: { circuitState: "closed" } },
      hermes: { status: "online", health: { circuitState: "closed" } },
      agy: { status: "online", health: { circuitState: "closed" } },
      ollama: { status: "online", health: { circuitState: "closed" } },
    },
  });
  h.addTask(task("task-provider", "failed", { assigned_to: "cursor-agent" }));
  await h.engine.tick();
  h.advance(BACKOFF_MS[0]! + 1_000);
  await h.engine.tick();
  assert.equal(h.retryCalls[0]?.ai, "claude-code");
});

test("11 no healthy provider is visible and backed off without dispatch", async () => {
  const h = createHarness({
    providers: Object.fromEntries(
      [
        "cursor-agent",
        "opencode",
        "codex",
        "claude-code",
        "hermes",
        "agy",
        "ollama",
      ].map((id) => [id, { status: "offline", health: { circuitState: "open" } }]),
    ),
  });
  h.addTask(task("task-no-provider", "failed"));
  await h.engine.tick();
  h.advance(BACKOFF_MS[0]!);
  await h.engine.tick();

  assert.equal(h.retryCalls.length, 0);
  assert.equal(h.getCaseByRoot("task-no-provider")?.attempt_count, 1);
  assert.match(String(h.getCaseByRoot("task-no-provider")?.last_error), /no_healthy_provider/);
});

test("12 legacy recovery tables migrate before indexes are created", () => {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE subagent_recovery_cases (
      id TEXT PRIMARY KEY,
      root_task_id TEXT NOT NULL UNIQUE,
      current_task_id TEXT NOT NULL,
      generation INTEGER DEFAULT 0,
      status TEXT DEFAULT 'waiting_retry',
      next_retry_at INTEGER,
      retry_count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE subagent_recovery_attempts (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      ai_provider TEXT,
      success INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  createVerificationSchema(db);
  const nco: RecoveryNCOClient = {
    getTasks: async () => ({ tasks: [] }),
    getTask: async () => null,
    retryTask: async () => ({ newTaskId: "unused", retryOf: "unused" }),
    createRecoveryTask: async () => ({ taskId: "unused" }),
    providersStatus: async () => ({ providers: {} }),
  };

  assert.doesNotThrow(() => new SubagentRecoveryEngine(db, nco));
  const caseColumns = new Set(
    (db.prepare("PRAGMA table_info(subagent_recovery_cases)").all() as Array<{ name: string }>)
      .map((column) => column.name),
  );
  const attemptColumns = new Set(
    (db.prepare("PRAGMA table_info(subagent_recovery_attempts)").all() as Array<{ name: string }>)
      .map((column) => column.name),
  );
  assert.ok(caseColumns.has("active_successor_task_id"));
  assert.ok(caseColumns.has("audit_next_at"));
  assert.ok(attemptColumns.has("phase"));
  assert.ok(attemptColumns.has("outcome"));
});

test("13 인프라 실패는 재시도 예산을 태우지 않고, 갇힌 케이스는 회수된다", async () => {
  const h = createHarness();
  const { db, engine } = h;
  const baseNow = h.now();

  // 분류기: 인프라 사유만 true.
  assert.equal(isTransientRecoveryFailure('{"error":"background_queue_backpressure"}'), true);
  assert.equal(isTransientRecoveryFailure("no_healthy_provider"), true);
  assert.equal(isTransientRecoveryFailure('{"error":"team_circuit_open"}'), true);
  // 사람이 봐야 하는 사유는 그대로 예산을 태워야 한다.
  assert.equal(isTransientRecoveryFailure('{"error":"Retry source not found"}'), false);
  assert.equal(isTransientRecoveryFailure('{"error":"retry limit exceeded","reason":"window_limit"}'), false);

  // 창 안에서 인프라 사유로 갇힌 케이스는 재시도 대기로 회수된다.
  const now = Date.now();
  db.prepare(`
    INSERT INTO subagent_recovery_cases (
      id, root_task_id, current_task_id, status, attempt_count,
      created_at, updated_at, last_error, next_retry_at
    ) VALUES (?,?,?,?,?,?,?,?,?)
  `).run(
    "case_infra", "task_infra", "task_infra", "operator_attention", 5,
    baseNow - 60_000, baseNow - 60_000, '{"error":"background_queue_backpressure"}',
    baseNow + 3_600_000,
  );
  // 같은 창 안이어도 사람이 봐야 하는 사유는 회수하지 않는다.
  db.prepare(`
    INSERT INTO subagent_recovery_cases (
      id, root_task_id, current_task_id, status, attempt_count,
      created_at, updated_at, last_error, next_retry_at
    ) VALUES (?,?,?,?,?,?,?,?,?)
  `).run(
    "case_human", "task_human", "task_human", "operator_attention", 5,
    baseNow - 60_000, baseNow - 60_000, '{"error":"Retry source not found"}',
    baseNow + 3_600_000,
  );
  // 창을 넘긴 인프라 케이스는 정말 막힌 것으로 보고 그대로 둔다.
  db.prepare(`
    INSERT INTO subagent_recovery_cases (
      id, root_task_id, current_task_id, status, attempt_count,
      created_at, updated_at, last_error, next_retry_at
    ) VALUES (?,?,?,?,?,?,?,?,?)
  `).run(
    "case_stale", "task_stale", "task_stale", "operator_attention", 5,
    baseNow - TRANSIENT_DEFER_WINDOW_MS - 60_000, baseNow, '{"error":"background_queue_backpressure"}',
    baseNow + 3_600_000,
  );

  await engine.tick();

  const status = (id: string) => (db.prepare(
    "SELECT status, attempt_count FROM subagent_recovery_cases WHERE id=?",
  ).get(id) as { status: string; attempt_count: number });
  assert.equal(status("case_infra").status, "waiting_retry");
  assert.equal(status("case_infra").attempt_count, 0);
  assert.equal(isUnretryableSourceFailure('{"error":"Retry source not found"}'), true);
  assert.equal(isUnretryableSourceFailure('{"error":"background_queue_backpressure"}'), false);
  // source-not-found 는 sweep 이 종결하지 않는다. 영구(원본이 부적격)인지
  // 가역(NCO 가 못 봄 — 설정 문제)인지는 원본 조회로만 갈리고, 그 판정은
  // handleRetryFailure 가 한다. 여기서는 갇힌 상태만 풀어 준다.
  assert.equal(status("case_human").status, "waiting_retry");
  assert.equal(status("case_stale").status, "operator_attention");
  db.close();
});

test("14 source-not-found 는 원본이 보일 때만 종결한다", async () => {
  // 영구: 원본이 보이는데 재시도 적격 상태가 아니다 → 종결.
  const permanent = createHarness();
  permanent.addTask(task("task-cancelled-src", "cancelled", { assigned_to: "codex" }));
  permanent.db.prepare(`
    INSERT INTO subagent_recovery_cases (
      id, root_task_id, current_task_id, status, attempt_count,
      created_at, updated_at, next_retry_at
    ) VALUES (?,?,?,?,?,?,?,?)
  `).run(
    "case_perm", "task-cancelled-src", "task-cancelled-src", "waiting_retry", 0,
    String(permanent.now()), String(permanent.now()), permanent.now() - 1_000,
  );
  permanent.nco.retryTask = async () => {
    throw new NCORequestError(404, { error: "Retry source not found" }, "retry failed");
  };
  await permanent.engine.tick();
  assert.equal(
    (permanent.db.prepare("SELECT status FROM subagent_recovery_cases WHERE id=?")
      .get("case_perm") as { status: string }).status,
    "policy_paused",
  );
  permanent.db.close();

  // 가역: NCO 가 원본을 아예 못 본다 → 종결 금지. 설정이 고쳐지면 되살아나야 한다.
  const reversible = createHarness();
  reversible.db.prepare(`
    INSERT INTO subagent_recovery_cases (
      id, root_task_id, current_task_id, status, attempt_count,
      created_at, updated_at, next_retry_at
    ) VALUES (?,?,?,?,?,?,?,?)
  `).run(
    "case_rev", "task-invisible", "task-invisible", "waiting_retry", 0,
    String(reversible.now()), String(reversible.now()), reversible.now() - 1_000,
  );
  reversible.nco.retryTask = async () => {
    throw new NCORequestError(404, { error: "Retry source not found" }, "retry failed");
  };
  await reversible.engine.tick();
  const rev = reversible.db.prepare(
    "SELECT status, next_retry_at FROM subagent_recovery_cases WHERE id=?",
  ).get("case_rev") as { status: string; next_retry_at: number };
  assert.notEqual(rev.status, "policy_paused");
  assert.ok(rev.next_retry_at > reversible.now());
  reversible.db.close();
});
