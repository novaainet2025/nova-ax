import type Database from "better-sqlite3";
import crypto from "crypto";
import { NCORequestError } from "./nco-client.js";

export const DEFAULT_PROVIDER_CHAIN = [
  "cursor-agent",
  "opencode",
  "codex",
  "claude-code",
  "hermes",
  "agy",
  "ollama",
] as const;

/**
 * 케이스가 아니라 인프라가 원인인 실패들.
 *
 * 이것들은 잠시 뒤면 스스로 풀리므로 재시도 예산을 태우면 안 된다. 예산을 태우면
 * 케이스가 operator_attention 으로 떨어지고, 사람이 손댈 것이 없는데도 사람을
 * 기다리며 영구히 갇힌다.
 */
const TRANSIENT_RECOVERY_FAILURE_PATTERNS = [
  "background_queue_backpressure",
  "nco_background_queue_high_water",
  "background_queue_telemetry_unavailable",
  "no_healthy_provider",
  "team_circuit_open",
  "fetch failed",
  "econnrefused",
  "econnreset",
  "etimedout",
  "socket hang up",
  "aborted due to timeout",
] as const;

export function isTransientRecoveryFailure(message: string): boolean {
  const normalized = String(message ?? "").toLowerCase();
  return TRANSIENT_RECOVERY_FAILURE_PATTERNS.some(pattern => normalized.includes(pattern));
}

/**
 * 원본을 재시도 대상으로 집을 수 없을 때 NCO 가 내는 404.
 *
 * NCO 의 loadRetryPayload 는 존재가 아니라 상태로 원본을 고른다
 * (status IN ('failed','timed_out','lease_expired')). 그래서 이 한 문구가 성질이
 * 다른 두 상황을 함께 가리킨다.
 *   영구: 원본은 보이는데 적격 상태가 아니다(macStudio 실측 — 87건 전수 대조 결과
 *         소실 0건·존재 87건, 전부 status=cancelled). 사람이 와도 되살릴 수 없다.
 *   가역: NCO 가 원본을 아예 못 본다. 설정 문제일 수 있다(kangNote 실측 —
 *         activation 전환 시 DATABASE_PATH 누락으로 빈 DB 를 새로 만들었고,
 *         정본 경로로 되돌리자 같은 task id 의 재시도가 404 에서 newTaskId 반환으로
 *         바뀌었다).
 * 그래서 이 문구만으로 종결을 결정하면 안 된다. 원본 조회로 갈라야 한다.
 */
const UNRETRYABLE_SOURCE_PATTERNS = [
  "retry source not found",
  "task_not_found",
] as const;

export function isUnretryableSourceFailure(message: string): boolean {
  const normalized = String(message ?? "").toLowerCase();
  return UNRETRYABLE_SOURCE_PATTERNS.some(pattern => normalized.includes(pattern));
}

/** 인프라 사유로 물러날 때의 재시도 간격(ms). */
export const TRANSIENT_DEFER_BACKOFF_MS = (() => {
  const configured = Number(process.env.AX_RECOVERY_TRANSIENT_BACKOFF_MS || 120_000);
  return Number.isFinite(configured)
    ? Math.min(30 * 60_000, Math.max(10_000, Math.trunc(configured)))
    : 120_000;
})();

/**
 * 인프라 사유로 예산을 면제해 줄 수 있는 총 시간(ms). 케이스 생성 시각 기준이다.
 * 물러날 때마다 갱신되는 값을 기준으로 삼으면 인프라가 계속 나쁜 동안 창이 영원히
 * 리셋되어 정말 막힌 케이스가 영영 드러나지 않는다.
 */
export const TRANSIENT_DEFER_WINDOW_MS = (() => {
  const configured = Number(process.env.AX_RECOVERY_TRANSIENT_WINDOW_MS || 6 * 60 * 60_000);
  return Number.isFinite(configured)
    ? Math.min(48 * 60 * 60_000, Math.max(10 * 60_000, Math.trunc(configured)))
    : 6 * 60 * 60_000;
})();

export const BACKOFF_MS = [30_000, 120_000, 600_000, 1_800_000, 7_200_000] as const;
export const COLD_RETRY_MS = 6 * 60 * 60 * 1000;
export const SCAN_LIMIT = 200;
export const RETRY_BATCH_SIZE = 5;
export const STALE_QUEUED_MS = 10 * 60 * 1000;

export type RecoveryCaseStatus =
  | "waiting_retry"
  | "retrying"
  | "awaiting_result"
  | "awaiting_verification"
  | "awaiting_remediation"
  | "resolved"
  | "policy_paused"
  | "operator_attention";

export interface NCOTaskRecord {
  id: string;
  status: string;
  prompt?: string | null;
  assigned_to?: string | null;
  parent_task_id?: string | null;
  priority?: number | null;
  metadata_json?: string | Record<string, unknown> | null;
  error?: string | null;
  response?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  acked_at?: string | null;
  last_heartbeat_at?: string | null;
  lease_expires_at?: string | null;
  liveness?: string | null;
}

export interface RecoveryNCOClient {
  getTasks(limit?: number): Promise<{ tasks?: NCOTaskRecord[] } | NCOTaskRecord[]>;
  getTask(id: string): Promise<{ task?: NCOTaskRecord } | NCOTaskRecord | null>;
  retryTask(id: string, ai?: string): Promise<{ newTaskId: string; retryOf: string }>;
  createRecoveryTask(payload: Record<string, unknown>): Promise<{
    taskId?: string;
    id?: string;
    deduplicated?: boolean;
  }>;
  cancelTask?(id: string): Promise<{ ok: boolean; killed?: boolean; status?: string }>;
  providersStatus(): Promise<{
    providers?: Record<string, { status?: string; health?: { circuitState?: string } }>;
  }>;
}

interface RecoveryCaseRow {
  id: string;
  root_task_id: string;
  current_task_id: string;
  generation: number;
  status: RecoveryCaseStatus;
  next_retry_at: number | null;
  retry_count: number;
  attempt_count: number;
  company_id: string | null;
  team_id: string | null;
  work_report_id: string | null;
  source_provider: string | null;
  last_error: string | null;
  audit_task_id: string | null;
  audit_generation: number | null;
  active_successor_task_id: string | null;
  cold_rearm_at: number | null;
  cold_rearm_reason: string | null;
  audit_next_at: number | null;
  created_at: string;
  updated_at: string;
}

type AttemptPhase =
  | "scan"
  | "retry"
  | "successor"
  | "audit"
  | "cold_rearm"
  | "stale_cancel"
  | "verify";

export class SubagentRecoveryEngine {
  private running = false;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private isTicking = false;
  private providerChain: readonly string[] = DEFAULT_PROVIDER_CHAIN;
  private healthyProviders = new Set<string>(DEFAULT_PROVIDER_CHAIN);

  constructor(
    private db: Database.Database,
    private nco: RecoveryNCOClient,
    private injectTime?: () => number,
    private injectRandom?: () => number,
  ) {
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS subagent_recovery_cases (
        id TEXT PRIMARY KEY,
        root_task_id TEXT NOT NULL UNIQUE,
        current_task_id TEXT NOT NULL,
        generation INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'waiting_retry',
        next_retry_at INTEGER,
        retry_count INTEGER NOT NULL DEFAULT 0,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        company_id TEXT,
        team_id TEXT,
        work_report_id TEXT,
        source_provider TEXT,
        last_error TEXT,
        audit_task_id TEXT,
        audit_generation INTEGER,
        active_successor_task_id TEXT,
        cold_rearm_at INTEGER,
        cold_rearm_reason TEXT,
        audit_next_at INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS subagent_recovery_attempts (
        id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL,
        phase TEXT NOT NULL,
        provider TEXT,
        outcome TEXT NOT NULL,
        error TEXT,
        task_id TEXT,
        next_retry_at INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    this.ensureColumns();
    this.db.exec(`
      DROP INDEX IF EXISTS idx_recovery_active_successor;
      CREATE INDEX IF NOT EXISTS idx_recovery_cases_status_retry
        ON subagent_recovery_cases(status, next_retry_at);
      CREATE INDEX IF NOT EXISTS idx_recovery_attempts_case
        ON subagent_recovery_attempts(case_id, created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_recovery_active_successor
        ON subagent_recovery_cases(root_task_id)
        WHERE active_successor_task_id IS NOT NULL
          AND status IN ('retrying', 'awaiting_result');
    `);
  }

  private ensureColumns(): void {
    const columns = new Set(
      (this.db.prepare("PRAGMA table_info(subagent_recovery_cases)").all() as Array<{ name: string }>)
        .map((column) => column.name),
    );
    const additions: Array<[string, string]> = [
      ["attempt_count", "INTEGER NOT NULL DEFAULT 0"],
      ["company_id", "TEXT"],
      ["team_id", "TEXT"],
      ["work_report_id", "TEXT"],
      ["source_provider", "TEXT"],
      ["last_error", "TEXT"],
      ["audit_task_id", "TEXT"],
      ["audit_generation", "INTEGER"],
      ["active_successor_task_id", "TEXT"],
      ["cold_rearm_at", "INTEGER"],
      ["cold_rearm_reason", "TEXT"],
      ["audit_next_at", "INTEGER"],
    ];
    for (const [name, ddl] of additions) {
      if (!columns.has(name)) {
        this.db.exec(`ALTER TABLE subagent_recovery_cases ADD COLUMN ${name} ${ddl}`);
      }
    }

    const attemptColumns = new Set(
      (this.db.prepare("PRAGMA table_info(subagent_recovery_attempts)").all() as Array<{ name: string }>)
        .map((column) => column.name),
    );
    const attemptAdditions: Array<[string, string]> = [
      ["phase", "TEXT NOT NULL DEFAULT 'retry'"],
      ["provider", "TEXT"],
      ["outcome", "TEXT NOT NULL DEFAULT 'legacy'"],
      ["error", "TEXT"],
      ["next_retry_at", "INTEGER"],
    ];
    for (const [name, ddl] of attemptAdditions) {
      if (!attemptColumns.has(name)) {
        this.db.exec(`ALTER TABLE subagent_recovery_attempts ADD COLUMN ${name} ${ddl}`);
      }
    }
  }

  private now(): number {
    return this.injectTime ? this.injectTime() : Date.now();
  }

  private random(): number {
    return this.injectRandom ? this.injectRandom() : 0.5;
  }

  start(intervalMs = 30_000): void {
    if (this.running) return;
    this.running = true;
    void this.tick();
    this.tickInterval = setInterval(() => void this.tick(), intervalMs);
  }

  stop(): void {
    this.running = false;
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  /** 케이스 생성 시각 기준으로 인프라 예산 면제 창 안에 있는지 판정한다. */
  private withinTransientDeferWindow(caseRow: RecoveryCaseRow): boolean {
    const createdAt = Number(caseRow.created_at);
    if (!Number.isFinite(createdAt) || createdAt <= 0) return false;
    return this.now() - createdAt < TRANSIENT_DEFER_WINDOW_MS;
  }

  /**
   * 인프라 사유로 operator_attention 에 갇힌 케이스를 재시도 대기로 되돌린다.
   *
   * 코드를 고쳐도 이미 갇힌 케이스는 스스로 나오지 못한다. 이 경로가 없으면
   * macStudio 의 663건(backpressure)·19건(telemetry)·29건(no_healthy_provider)이
   * 영구히 남는다. 창 안의 케이스만 회수하고, 창을 넘긴 것은 실제로 사람이 볼
   * 필요가 있다고 보고 그대로 둔다.
   */
  private reclaimTransientOperatorAttention(): { reclaimed: number; released: number } {
    const rows = this.db.prepare(`
      SELECT id, created_at, last_error
      FROM subagent_recovery_cases
      WHERE status='operator_attention' AND last_error IS NOT NULL
    `).all() as Array<{ id: string; created_at: number; last_error: string }>;
    let reclaimed = 0;
    let released = 0;
    const cutoff = this.now() - TRANSIENT_DEFER_WINDOW_MS;
    const update = this.db.prepare(`
      UPDATE subagent_recovery_cases
      SET status='waiting_retry', attempt_count=0, next_retry_at=?, updated_at=?
      WHERE id=? AND status='operator_attention'
    `);
    const retryAt = this.now() + TRANSIENT_DEFER_BACKOFF_MS;
    // 재시도 불가 원본도 여기서 바로 종결하지 않는다. 원본이 정말 영구히 못 쓰는
    // 것인지(cancelled)와 NCO 가 잠시 못 보는 것인지(설정 문제)는 원본을 조회해야
    // 갈리는데, 그 판정은 handleRetryFailure 가 이미 한다. 여기서는 갇힌 상태만
    // 풀어 주고 판정은 재시도 경로에 맡긴다 — 종결은 되돌아오는 경로가 없으므로
    // 조회 없이 내려서는 안 되는 결정이다.
    const tx = this.db.transaction(() => {
      for (const row of rows) {
        const unretryable = isUnretryableSourceFailure(row.last_error);
        if (!unretryable && !isTransientRecoveryFailure(row.last_error)) continue;
        if (!unretryable && Number(row.created_at) <= cutoff) continue;
        update.run(retryAt, this.now(), row.id);
        if (unretryable) released++; else reclaimed++;
      }
    });
    tx();
    return { reclaimed, released };
  }

  async tick(): Promise<void> {
    if (this.isTicking) return;
    this.isTicking = true;
    try {
      await this.refreshProviderHealth();
      const sweep = this.reclaimTransientOperatorAttention();
      if (sweep.reclaimed > 0 || sweep.released > 0) {
        console.info(
          `[RecoveryEngine] operator_attention sweep: reclaimed ${sweep.reclaimed} transient, `
          + `released ${sweep.released} source-not-found for re-classification`,
        );
      }
      await this.scanRecentTasks();
      await this.processCases();
    } catch (error) {
      console.warn("[RecoveryEngine] tick error", error);
    } finally {
      this.isTicking = false;
    }
  }

  private async refreshProviderHealth(): Promise<void> {
    try {
      const response = await this.nco.providersStatus();
      const providers = response.providers ?? {};
      const registered = Object.keys(providers);
      // 정적 체인은 우선순위 seed 일 뿐 후보 명단이 아니다. NCO 에 등록된 provider 가
      // 체인 배열에 없으면(실제로 openclaw 가 빠져 있었다) 복구가 그 실행자를 영영
      // 쓰지 못하고, 체인 상위가 전부 offline 이면 복구 자체가 정지한다.
      const seeded = DEFAULT_PROVIDER_CHAIN.filter((id) => registered.includes(id));
      const discovered = registered.filter(
        (id) => !(DEFAULT_PROVIDER_CHAIN as readonly string[]).includes(id),
      );
      const ordered = [...seeded, ...discovered];
      this.providerChain = ordered.length > 0 ? ordered : DEFAULT_PROVIDER_CHAIN;
      this.healthyProviders = new Set(
        this.providerChain.filter((id) => this.isProviderHealthy(id, providers)),
      );
    } catch {
      this.providerChain = DEFAULT_PROVIDER_CHAIN;
      this.healthyProviders = new Set(DEFAULT_PROVIDER_CHAIN);
    }
  }

  private isProviderHealthy(
    id: string,
    providers: Record<string, { status?: string; health?: { circuitState?: string } }>,
  ): boolean {
    const entry = providers[id];
    if (!entry) return false;
    if (entry.status === "offline" || entry.status === "disabled") return false;
    if (entry.health?.circuitState === "open") return false;
    return true;
  }

  private unwrapTask(response: { task?: NCOTaskRecord } | NCOTaskRecord | null): NCOTaskRecord | null {
    if (!response) return null;
    if ("task" in response && response.task) return response.task;
    if ("id" in response && typeof response.id === "string") return response;
    return null;
  }

  private unwrapTasks(response: { tasks?: NCOTaskRecord[] } | NCOTaskRecord[]): NCOTaskRecord[] {
    if (Array.isArray(response)) return response;
    return response.tasks ?? [];
  }

  private parseMetadata(task: NCOTaskRecord): Record<string, unknown> {
    const raw = task.metadata_json;
    if (!raw) return {};
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return {};
      }
    }
    return raw;
  }

  private recoveryRoot(task: NCOTaskRecord): string {
    const meta = this.parseMetadata(task);
    if (meta.audit === true || typeof meta.auditForTaskId === "string") {
      return task.id;
    }
    if (typeof meta.recoveryRootTaskId === "string" && meta.recoveryRootTaskId.length > 0) {
      return meta.recoveryRootTaskId;
    }
    if (task.parent_task_id) {
      const inherited = this.db.prepare(`
        SELECT c.root_task_id
        FROM subagent_recovery_cases c
        LEFT JOIN subagent_recovery_attempts a ON a.case_id = c.id
        WHERE c.root_task_id = ?
          OR c.current_task_id = ?
          OR c.active_successor_task_id = ?
          OR a.task_id = ?
        ORDER BY c.updated_at DESC
        LIMIT 1
      `).get(
        task.parent_task_id,
        task.parent_task_id,
        task.parent_task_id,
        task.parent_task_id,
      ) as { root_task_id: string } | undefined;
      return inherited?.root_task_id ?? task.parent_task_id;
    }
    return task.id;
  }

  private recoveryGeneration(task: NCOTaskRecord): number {
    const meta = this.parseMetadata(task);
    const generation = meta.recoveryGeneration;
    return typeof generation === "number" && Number.isFinite(generation) ? generation : 0;
  }

  private isOrphanCancelled(task: NCOTaskRecord): boolean {
    if (task.status !== "cancelled") return false;
    const error = task.error ?? "";
    return error.includes("SIGINT") || error.toLowerCase().includes("orphan");
  }

  private isAutoRecoverable(task: NCOTaskRecord): boolean {
    return (
      task.status === "failed"
      || task.status === "timed_out"
      || task.status === "lease_expired"
      || this.isOrphanCancelled(task)
    );
  }

  private isActiveTaskStatus(status: string): boolean {
    return status === "queued" || status === "assigned" || status === "running" || status === "streaming";
  }

  private hasValidLease(task: NCOTaskRecord): boolean {
    if (!task.lease_expires_at) return false;
    const expires = Date.parse(task.lease_expires_at);
    return Number.isFinite(expires) && expires > this.now();
  }

  private isStaleQueued(task: NCOTaskRecord): boolean {
    if (task.status !== "queued") return false;
    if (task.acked_at || task.last_heartbeat_at || this.hasValidLease(task)) return false;
    const created = task.created_at ? Date.parse(task.created_at) : NaN;
    if (!Number.isFinite(created)) return false;
    return this.now() - created >= STALE_QUEUED_MS;
  }

  private jitterMs(caseId: string, baseMs: number): number {
    const hash = crypto.createHash("sha256").update(caseId).digest();
    const deterministic = (hash[0]! / 255) * 0.1;
    const fraction = this.injectRandom ? this.random() * 0.1 : deterministic;
    return Math.floor(baseMs * fraction);
  }

  private computeNextRetryAt(caseId: string, attemptCount: number): number {
    const base = attemptCount < BACKOFF_MS.length
      ? BACKOFF_MS[attemptCount]!
      : COLD_RETRY_MS;
    return this.now() + base + this.jitterMs(caseId, base);
  }

  private async scanRecentTasks(): Promise<void> {
    try {
      const response = await this.nco.getTasks(SCAN_LIMIT);
      const tasks = this.unwrapTasks(response);
      for (const task of tasks) {
        if (!task?.id) continue;
        if (this.isAutoRecoverable(task)) {
          this.registerRecoverableTask(task);
        } else if (task.status === "cancelled" && !this.isOrphanCancelled(task)) {
          this.registerPolicyPaused(task);
        } else if (this.isStaleQueued(task)) {
          this.registerRecoverableTask(task, "stale_queued");
        } else if (task.status === "completed") {
          await this.syncCompletedTask(task);
        }
      }
    } catch (error) {
      console.warn("[RecoveryEngine] scanRecentTasks error", error);
    }
  }

  private extractScope(task: NCOTaskRecord): {
    companyId: string | null;
    teamId: string | null;
    workReportId: string | null;
    sourceProvider: string | null;
  } {
    const meta = this.parseMetadata(task);
    return {
      companyId: typeof meta.companyId === "string"
        ? meta.companyId
        : typeof meta.organizationId === "string"
          ? meta.organizationId
          : null,
      teamId: typeof meta.teamId === "string" ? meta.teamId : null,
      workReportId: typeof meta.workReportId === "string" ? meta.workReportId : null,
      sourceProvider: task.assigned_to ?? null,
    };
  }

  private registerRecoverableTask(task: NCOTaskRecord, reason = "failure"): void {
    const rootId = this.recoveryRoot(task);
    const generation = this.recoveryGeneration(task);
    const scope = this.extractScope(task);
    const existing = this.getCaseByRoot(rootId);
    if (existing) {
      if (existing.status === "policy_paused" || existing.status === "resolved") return;
      if (existing.current_task_id === task.id && existing.status === "awaiting_result") {
        this.updateCase(existing.id, {
          status: "waiting_retry",
          next_retry_at: this.computeNextRetryAt(existing.id, existing.attempt_count),
          last_error: task.error ?? reason,
        });
      }
      return;
    }

    const caseId = crypto.randomUUID();
    const nextRetryAt = this.computeNextRetryAt(caseId, 0);
    this.db.prepare(`
      INSERT INTO subagent_recovery_cases (
        id, root_task_id, current_task_id, generation, status, next_retry_at,
        retry_count, attempt_count, company_id, team_id, work_report_id, source_provider, last_error
      ) VALUES (?, ?, ?, ?, 'waiting_retry', ?, 0, 0, ?, ?, ?, ?, ?)
    `).run(
      caseId,
      rootId,
      task.id,
      generation,
      nextRetryAt,
      scope.companyId,
      scope.teamId,
      scope.workReportId,
      scope.sourceProvider,
      task.error ?? reason,
    );
    this.recordAttempt(caseId, "scan", scope.sourceProvider, "registered", null, task.id, nextRetryAt);
  }

  private registerPolicyPaused(task: NCOTaskRecord): void {
    const rootId = this.recoveryRoot(task);
    const generation = this.recoveryGeneration(task);
    const scope = this.extractScope(task);
    const existing = this.getCaseByRoot(rootId);
    if (existing) {
      const recoveryCancelled = this.db.prepare(`
        SELECT 1
        FROM subagent_recovery_attempts
        WHERE case_id = ? AND task_id = ? AND phase = 'stale_cancel' AND outcome = 'success'
        LIMIT 1
      `).get(existing.id, task.id);
      if (recoveryCancelled) return;
      if (existing.status !== "policy_paused") {
        this.updateCase(existing.id, { status: "policy_paused", next_retry_at: null });
      }
      return;
    }
    const caseId = crypto.randomUUID();
    this.db.prepare(`
      INSERT INTO subagent_recovery_cases (
        id, root_task_id, current_task_id, generation, status,
        company_id, team_id, work_report_id, source_provider, last_error
      ) VALUES (?, ?, ?, ?, 'policy_paused', ?, ?, ?, ?, ?)
    `).run(
      caseId,
      rootId,
      task.id,
      generation,
      scope.companyId,
      scope.teamId,
      scope.workReportId,
      scope.sourceProvider,
      task.error ?? "explicit_cancel",
    );
  }

  private async syncCompletedTask(task: NCOTaskRecord): Promise<void> {
    const rootId = this.recoveryRoot(task);
    const existing = this.getCaseByRoot(rootId);
    if (!existing) return;
    if (existing.current_task_id !== task.id) return;
    if (existing.status === "resolved" || existing.status === "policy_paused") return;
    if (existing.status !== "awaiting_verification" && existing.status !== "awaiting_result") {
      this.updateCase(existing.id, { status: "awaiting_verification" });
    }
  }

  private async processCases(): Promise<void> {
    let remaining = RETRY_BATCH_SIZE;
    remaining -= await this.processColdRearms(remaining);
    if (remaining > 0) {
      await this.processDueRetries(remaining);
    }
    await this.processActiveCases();
  }

  private async processColdRearms(limit: number): Promise<number> {
    if (limit <= 0) return 0;
    const rows = this.db.prepare(`
      SELECT * FROM subagent_recovery_cases
      WHERE cold_rearm_at IS NOT NULL
        AND cold_rearm_at <= ?
        AND status IN ('waiting_retry', 'operator_attention')
      ORDER BY cold_rearm_at ASC
      LIMIT ?
    `).all(this.now(), limit) as RecoveryCaseRow[];

    for (const row of rows) {
      if (row.cold_rearm_reason === "lifetime_limit") {
        await this.performSuccessor(row, "cold_rearm");
      } else {
        this.updateCase(row.id, {
          cold_rearm_at: null,
          cold_rearm_reason: null,
          next_retry_at: this.now(),
        });
      }
    }
    return rows.length;
  }

  private async processDueRetries(limit: number): Promise<void> {
    if (limit <= 0) return;
    const rows = this.db.prepare(`
      SELECT * FROM subagent_recovery_cases
      WHERE status IN ('waiting_retry', 'operator_attention')
        AND (next_retry_at IS NULL OR next_retry_at <= ?)
        AND (cold_rearm_at IS NULL OR cold_rearm_at <= ?)
      ORDER BY next_retry_at ASC
      LIMIT ?
    `).all(this.now(), this.now(), limit) as RecoveryCaseRow[];

    for (const row of rows) {
      await this.performRetry(row);
    }
  }

  private async processActiveCases(): Promise<void> {
    const rows = this.db.prepare(`
      SELECT * FROM subagent_recovery_cases
      WHERE status IN ('awaiting_result', 'awaiting_verification', 'awaiting_remediation', 'retrying')
      ORDER BY updated_at ASC
      LIMIT 50
    `).all() as RecoveryCaseRow[];

    for (const row of rows) {
      if (row.status === "retrying") {
        this.updateCase(row.id, { status: "awaiting_result" });
        await this.checkAwaitingResult({ ...row, status: "awaiting_result" });
      } else if (row.status === "awaiting_result") {
        await this.checkAwaitingResult(row);
      } else if (row.status === "awaiting_verification") {
        await this.checkVerification(row);
      } else if (row.status === "awaiting_remediation") {
        await this.checkRemediation(row);
      }
    }
  }

  private recentProviders(caseId: string): string[] {
    const rows = this.db.prepare(`
      SELECT provider FROM subagent_recovery_attempts
      WHERE case_id = ? AND provider IS NOT NULL
      ORDER BY created_at DESC
      LIMIT 8
    `).all(caseId) as Array<{ provider: string | null }>;
    return rows.map((row) => row.provider).filter((provider): provider is string => Boolean(provider));
  }

  private selectProvider(caseRow: RecoveryCaseRow, task: NCOTaskRecord | null): string | null {
    const avoid = new Set<string>();
    if (caseRow.source_provider) avoid.add(caseRow.source_provider);
    if (task?.assigned_to) avoid.add(task.assigned_to);
    for (const provider of this.recentProviders(caseRow.id)) avoid.add(provider);

    const candidates = this.providerChain.filter(
      (provider) => this.healthyProviders.has(provider) && !avoid.has(provider),
    );
    const pool = candidates.length > 0
      ? candidates
      : this.providerChain.filter((provider) => this.healthyProviders.has(provider));
    if (pool.length === 0) return null;
    return pool[caseRow.attempt_count % pool.length]!;
  }

  private async performRetry(caseRow: RecoveryCaseRow): Promise<void> {
    if (caseRow.status === "policy_paused" || caseRow.status === "resolved") return;
    if (caseRow.active_successor_task_id) {
      const active = await this.fetchTask(caseRow.active_successor_task_id);
      if (active && this.isActiveTaskStatus(active.status)) return;
    }

    const claimed = this.db.prepare(`
      UPDATE subagent_recovery_cases
      SET status = 'retrying', updated_at = datetime('now')
      WHERE id = ?
        AND status IN ('waiting_retry', 'operator_attention', 'policy_paused')
    `).run(caseRow.id);
    if (claimed.changes === 0) return;

    const current = this.getCaseById(caseRow.id);
    if (!current) return;

    const task = await this.fetchTask(current.current_task_id);
    const provider = this.selectProvider(current, task);
    if (!provider) {
      await this.handleRetryFailure(current, "none", new Error("no_healthy_provider"));
      return;
    }

    if (task && this.isStaleQueued(task)) {
      if (!this.nco.cancelTask) {
        await this.handleRetryFailure(current, provider, new Error("stale_task_cancel_not_supported"));
        return;
      }
      try {
        const cancelled = await this.nco.cancelTask(task.id);
        if (!cancelled.ok) throw new Error("stale_task_cancel_rejected");
        this.recordAttempt(current.id, "stale_cancel", provider, "success", null, task.id, null);
      } catch (error) {
        await this.handleRetryFailure(current, provider, error);
        return;
      }
    }

    try {
      const result = await this.nco.retryTask(current.current_task_id, provider);
      const newTaskId = result.newTaskId;
      this.db.prepare(`
        UPDATE subagent_recovery_cases
        SET current_task_id = ?, generation = generation + 1, status = 'awaiting_result',
            retry_count = retry_count + 1, active_successor_task_id = ?, last_error = NULL,
            cold_rearm_at = NULL, cold_rearm_reason = NULL, updated_at = datetime('now')
        WHERE id = ?
      `).run(newTaskId, newTaskId, current.id);
      this.recordAttempt(current.id, "retry", provider, "success", null, newTaskId, null);
    } catch (error) {
      await this.handleRetryFailure(current, provider, error);
    }
  }

  private async handleRetryFailure(caseRow: RecoveryCaseRow, provider: string, error: unknown): Promise<void> {
    let errorText0 = error instanceof Error ? error.message : String(error);
    if (error instanceof NCORequestError) {
      errorText0 = JSON.stringify(
        (error.body as Record<string, unknown> | undefined) ?? { status: error.status },
      );
    }
    // NCO 큐 포화·텔레메트리 부재·가용 프로바이더 없음은 이 케이스의 문제가 아니라
    // 잠시 뒤면 풀리는 인프라 상태다. 그런데도 예산을 태워 operator_attention 으로
    // 보내고 있었다. 실측(macStudio): operator_attention 947건 중 663건이
    // background_queue_backpressure, 19건이 telemetry_unavailable, 29건이
    // no_healthy_provider — 75%가 사람이 손댈 일이 아닌데 사람을 부르고 있었다.
    // 예산을 태우지 않고 물러난다. 다만 창을 넘기면 태워서 정말 막힌 케이스는
    // 드러나게 한다(fail-open).
    // "Retry source not found" 는 두 가지를 같은 문구로 말한다. 원본이 있는데 재시도
    // 적격 상태가 아니거나(cancelled 등 — 영구), NCO 가 원본을 아예 못 보거나(설정
    // 문제일 수 있음 — 가역). 후자를 종결시키면 안 된다. kangNote 실측: DATABASE_PATH
    // 를 바로잡자 같은 task id 의 재시도가 404 에서 newTaskId 반환으로 바뀌었다.
    // 종결(policy_paused)은 되돌아오는 경로가 없으므로, 원본이 실제로 보이는데
    // 적격이 아닐 때만 종결한다.
    if (isUnretryableSourceFailure(errorText0)) {
      const source = await this.fetchTask(caseRow.current_task_id);
      if (source) {
        this.updateCase(caseRow.id, {
          status: "policy_paused",
          next_retry_at: null,
          last_error: errorText0,
        });
        this.recordAttempt(
          caseRow.id, "retry", provider,
          `unretryable_source:${source.status ?? "unknown"}`, errorText0, null, null,
        );
        return;
      }
      // 원본이 보이지 않는다 — 설정 문제라면 고쳐졌을 때 되살아나야 한다.
      // 종결하지 말고 인프라 사유와 같이 물러난다.
      const retryAt = this.now() + TRANSIENT_DEFER_BACKOFF_MS;
      this.updateCase(caseRow.id, {
        status: "waiting_retry",
        next_retry_at: retryAt,
        last_error: errorText0,
      });
      this.recordAttempt(
        caseRow.id, "retry", provider, "source_invisible_deferred", errorText0, null, retryAt,
      );
      return;
    }

    if (isTransientRecoveryFailure(errorText0) && this.withinTransientDeferWindow(caseRow)) {
      const retryAt = this.now() + TRANSIENT_DEFER_BACKOFF_MS;
      this.updateCase(caseRow.id, {
        status: "waiting_retry",
        next_retry_at: retryAt,
        last_error: errorText0,
      });
      this.recordAttempt(caseRow.id, "retry", provider, "transient_deferred", errorText0, null, retryAt);
      return;
    }

    const attemptCount = caseRow.attempt_count + 1;
    const nextRetryAt = this.computeNextRetryAt(caseRow.id, attemptCount);
    const status: RecoveryCaseStatus = attemptCount >= BACKOFF_MS.length
      ? "operator_attention"
      : "waiting_retry";
    let coldRearmAt: number | null = null;
    let coldRearmReason: string | null = null;
    let errorText = errorText0;

    if (error instanceof NCORequestError) {
      const body = error.body as { error?: string; reason?: string } | undefined;
      if (error.status === 429 && body?.error === "retry limit exceeded") {
        coldRearmAt = this.now() + COLD_RETRY_MS;
        coldRearmReason = body.reason ?? "window_limit";
        if (body.reason === "lifetime_limit") {
          this.updateCase(caseRow.id, {
            status,
            attempt_count: attemptCount,
            next_retry_at: nextRetryAt,
            cold_rearm_at: coldRearmAt,
            cold_rearm_reason: coldRearmReason,
            last_error: errorText,
          });
          this.recordAttempt(caseRow.id, "retry", provider, "lifetime_limit", errorText, null, coldRearmAt);
          return;
        }
      }
    }

    this.updateCase(caseRow.id, {
      status,
      attempt_count: attemptCount,
      next_retry_at: coldRearmAt ?? nextRetryAt,
      cold_rearm_at: coldRearmAt,
      cold_rearm_reason: coldRearmReason,
      last_error: errorText,
    });
    this.recordAttempt(
      caseRow.id,
      coldRearmAt ? "cold_rearm" : "retry",
      provider,
      "failure",
      errorText,
      null,
      coldRearmAt ?? nextRetryAt,
    );
  }

  private async performSuccessor(caseRow: RecoveryCaseRow, phase: AttemptPhase): Promise<void> {
    if (caseRow.active_successor_task_id) {
      const active = await this.fetchTask(caseRow.active_successor_task_id);
      if (active && this.isActiveTaskStatus(active.status)) return;
    }

    const task = await this.fetchTask(caseRow.current_task_id);
    if (!task) {
      await this.handleRetryFailure(caseRow, caseRow.source_provider ?? "unknown", new Error("task_not_found"));
      return;
    }

    const provider = this.selectProvider(caseRow, task);
    if (!provider) {
      await this.handleRetryFailure(caseRow, "none", new Error("no_healthy_provider"));
      return;
    }
    const meta = this.parseMetadata(task);
    const rootId = this.recoveryRoot(task);
    const generation = caseRow.generation + 1;
    const scope = this.extractScope(task);

    try {
      const created = await this.nco.createRecoveryTask({
        prompt: task.prompt ?? "",
        ai: provider,
        priority: 9,
        parentTaskId: task.id,
        metadata: {
          ...meta,
          recoveryRootTaskId: rootId,
          recoveryGeneration: generation,
          companyId: scope.companyId ?? meta.companyId,
          teamId: scope.teamId ?? meta.teamId,
          workReportId: scope.workReportId ?? meta.workReportId,
        },
      });
      const newTaskId = created.taskId ?? created.id;
      if (!newTaskId) throw new Error("successor_missing_task_id");

      this.db.prepare(`
        UPDATE subagent_recovery_cases
        SET current_task_id = ?, generation = ?, status = 'awaiting_result',
            retry_count = retry_count + 1, active_successor_task_id = ?,
            cold_rearm_at = NULL, cold_rearm_reason = NULL, last_error = NULL,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(newTaskId, generation, newTaskId, caseRow.id);
      this.recordAttempt(caseRow.id, phase, provider, "success", null, newTaskId, null);
    } catch (error) {
      await this.handleRetryFailure(caseRow, provider, error);
    }
  }

  private async fetchTask(taskId: string): Promise<NCOTaskRecord | null> {
    try {
      const response = await this.nco.getTask(taskId);
      return this.unwrapTask(response);
    } catch {
      return null;
    }
  }

  private async checkAwaitingResult(caseRow: RecoveryCaseRow): Promise<void> {
    const task = await this.fetchTask(caseRow.current_task_id);
    if (!task) return;

    if (task.status === "completed") {
      this.updateCase(caseRow.id, { status: "awaiting_verification", active_successor_task_id: null });
      return;
    }

    if (task.status === "failed" || task.status === "timed_out" || task.status === "lease_expired") {
      const attemptCount = caseRow.attempt_count + 1;
      this.updateCase(caseRow.id, {
        status: attemptCount >= BACKOFF_MS.length ? "operator_attention" : "waiting_retry",
        attempt_count: attemptCount,
        next_retry_at: this.computeNextRetryAt(caseRow.id, attemptCount),
        active_successor_task_id: null,
        last_error: task.error ?? task.status,
      });
      this.recordAttempt(
        caseRow.id,
        "retry",
        task.assigned_to ?? caseRow.source_provider,
        "task_failed",
        task.error ?? task.status,
        task.id,
        this.computeNextRetryAt(caseRow.id, attemptCount),
      );
      return;
    }

    if (task.status === "cancelled") {
      if (this.isOrphanCancelled(task)) {
        const attemptCount = caseRow.attempt_count + 1;
        this.updateCase(caseRow.id, {
          status: attemptCount >= BACKOFF_MS.length ? "operator_attention" : "waiting_retry",
          attempt_count: attemptCount,
          next_retry_at: this.computeNextRetryAt(caseRow.id, attemptCount),
          active_successor_task_id: null,
          last_error: task.error ?? "orphan_cancelled",
        });
        this.recordAttempt(
          caseRow.id,
          "retry",
          task.assigned_to ?? caseRow.source_provider,
          "orphan_cancelled",
          task.error ?? "orphan_cancelled",
          task.id,
          this.computeNextRetryAt(caseRow.id, attemptCount),
        );
      } else {
        this.updateCase(caseRow.id, { status: "policy_paused", next_retry_at: null, active_successor_task_id: null });
      }
      return;
    }

    if (this.isStaleQueued(task)) {
      const attemptCount = caseRow.attempt_count + 1;
      this.updateCase(caseRow.id, {
        status: attemptCount >= BACKOFF_MS.length ? "operator_attention" : "waiting_retry",
        attempt_count: attemptCount,
        next_retry_at: this.computeNextRetryAt(caseRow.id, attemptCount),
        active_successor_task_id: null,
        last_error: "stale_queued",
      });
      this.recordAttempt(
        caseRow.id,
        "retry",
        task.assigned_to ?? caseRow.source_provider,
        "stale_queued",
        "stale_queued",
        task.id,
        this.computeNextRetryAt(caseRow.id, attemptCount),
      );
    }
  }

  private latestVerificationRun(taskId: string): {
    id: string;
    status: string;
    passed_institutions: number;
  } | undefined {
    return this.db.prepare(`
      SELECT id, status, passed_institutions
      FROM verification_runs
      WHERE task_id = ?
      ORDER BY created_at DESC, rowid DESC
      LIMIT 1
    `).get(taskId) as { id: string; status: string; passed_institutions: number } | undefined;
  }

  private hasConsumedReceipt(runId: string): boolean {
    const receipt = this.db.prepare(`
      SELECT id FROM verification_receipts WHERE run_id = ? LIMIT 1
    `).get(runId) as { id: string } | undefined;
    if (!receipt) return false;
    const consumption = this.db.prepare(`
      SELECT id FROM verification_receipt_consumptions WHERE receipt_id = ? LIMIT 1
    `).get(receipt.id) as { id: string } | undefined;
    return Boolean(consumption);
  }

  private latestVerificationLoop(taskId: string): {
    id: string;
    original_run_id: string;
    latest_run_id: string | null;
    status: string;
  } | undefined {
    return this.db.prepare(`
      SELECT id, original_run_id, latest_run_id, status
      FROM verification_loops
      WHERE task_id = ?
      ORDER BY updated_at DESC, created_at DESC
      LIMIT 1
    `).get(taskId) as {
      id: string;
      original_run_id: string;
      latest_run_id: string | null;
      status: string;
    } | undefined;
  }

  private isActiveLoopStatus(status: string): boolean {
    return status === "action_required" || status === "resubmitted";
  }

  private async checkVerification(caseRow: RecoveryCaseRow): Promise<void> {
    const run = this.latestVerificationRun(caseRow.current_task_id);
    if (run) {
      if (run.status === "approved" && run.passed_institutions === 6 && this.hasConsumedReceipt(run.id)) {
        this.updateCase(caseRow.id, { status: "resolved" });
        return;
      }
      if (run.status === "rejected") {
        const loop = this.latestVerificationLoop(caseRow.current_task_id);
        if (loop && this.isActiveLoopStatus(loop.status)) {
          this.updateCase(caseRow.id, { status: "awaiting_remediation" });
          return;
        }
        if (loop?.status === "completed") {
          this.updateCase(caseRow.id, { status: "awaiting_verification" });
          return;
        }
        if (loop?.status === "exhausted") {
          const attemptCount = caseRow.attempt_count + 1;
          const coldAt = this.now() + COLD_RETRY_MS;
          this.updateCase(caseRow.id, {
            status: attemptCount >= BACKOFF_MS.length ? "operator_attention" : "waiting_retry",
            attempt_count: attemptCount,
            next_retry_at: coldAt,
            cold_rearm_at: coldAt,
            cold_rearm_reason: "exhausted_loop",
            last_error: "verification_loop_exhausted",
          });
          this.recordAttempt(
            caseRow.id,
            "cold_rearm",
            null,
            "verification_loop_exhausted",
            "verification_loop_exhausted",
            caseRow.current_task_id,
            coldAt,
          );
          return;
        }
        const attemptCount = caseRow.attempt_count + 1;
        this.updateCase(caseRow.id, {
          status: attemptCount >= BACKOFF_MS.length ? "operator_attention" : "waiting_retry",
          attempt_count: attemptCount,
          next_retry_at: this.computeNextRetryAt(caseRow.id, attemptCount),
          last_error: "verification_rejected",
        });
        return;
      }
      return;
    }

    if (caseRow.audit_task_id && caseRow.audit_generation === caseRow.generation) return;
    if (caseRow.audit_next_at && caseRow.audit_next_at > this.now()) return;

    const task = await this.fetchTask(caseRow.current_task_id);
    if (!task) return;
    const scope = this.extractScope(task);
    const provider = this.selectProvider(caseRow, task);
    if (!provider) {
      const next = this.computeNextRetryAt(caseRow.id, caseRow.attempt_count);
      this.updateCase(caseRow.id, { audit_next_at: next, last_error: "no_healthy_audit_provider" });
      this.recordAttempt(caseRow.id, "audit", null, "failure", "no_healthy_audit_provider", null, next);
      return;
    }
    const prompt = [
      "Submit a Nova-AX 6-institution verification audit for the completed NCO task.",
      `Target task: ${caseRow.current_task_id}`,
      `Company: ${scope.companyId ?? "unknown"}`,
      `Team: ${scope.teamId ?? "unknown"}`,
      "Requirements: submit to all 6 institutions and consume the verification receipt.",
    ].join("\n");

    try {
      const created = await this.nco.createRecoveryTask({
        prompt,
        ai: provider,
        priority: 10,
        parentTaskId: caseRow.current_task_id,
        metadata: {
          auditForTaskId: caseRow.current_task_id,
          recoveryRootTaskId: caseRow.root_task_id,
          recoveryGeneration: caseRow.generation,
          companyId: scope.companyId,
          teamId: scope.teamId,
          workReportId: `recovery_audit_${caseRow.current_task_id}_${caseRow.generation}`,
          sourceWorkReportId: scope.workReportId,
          audit: true,
        },
      });
      const auditTaskId = created.taskId ?? created.id;
      if (!auditTaskId) throw new Error("audit_task_missing_id");
      this.updateCase(caseRow.id, {
        audit_task_id: auditTaskId,
        audit_generation: caseRow.generation,
        audit_next_at: null,
        last_error: null,
      });
      this.recordAttempt(caseRow.id, "audit", provider, "dispatched", null, auditTaskId, null);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const attemptCount = caseRow.attempt_count + 1;
      const next = this.computeNextRetryAt(caseRow.id, attemptCount);
      this.updateCase(caseRow.id, {
        attempt_count: attemptCount,
        audit_next_at: next,
        last_error: message,
      });
      this.recordAttempt(caseRow.id, "audit", provider, "failure", message, null, next);
    }
  }

  private async checkRemediation(caseRow: RecoveryCaseRow): Promise<void> {
    const loop = this.latestVerificationLoop(caseRow.current_task_id);
    if (!loop) return;

    if (this.isActiveLoopStatus(loop.status)) return;

    if (loop.status === "completed") {
      const targetTaskId = loop.latest_run_id
        ? (this.db.prepare("SELECT task_id FROM verification_runs WHERE id = ?").get(loop.latest_run_id) as { task_id?: string } | undefined)?.task_id
        : caseRow.current_task_id;
      const run = targetTaskId ? this.latestVerificationRun(targetTaskId) : undefined;
      if (run?.status === "approved" && run.passed_institutions === 6 && this.hasConsumedReceipt(run.id)) {
        this.updateCase(caseRow.id, { status: "resolved" });
        return;
      }
      this.updateCase(caseRow.id, { status: "awaiting_verification" });
      return;
    }

    if (loop.status === "exhausted") {
      const attemptCount = caseRow.attempt_count + 1;
      this.updateCase(caseRow.id, {
        status: attemptCount >= BACKOFF_MS.length ? "operator_attention" : "waiting_retry",
        attempt_count: attemptCount,
        next_retry_at: this.now() + COLD_RETRY_MS,
        cold_rearm_at: this.now() + COLD_RETRY_MS,
        cold_rearm_reason: "exhausted_loop",
        last_error: "verification_loop_exhausted",
      });
    }
  }

  private recordAttempt(
    caseId: string,
    phase: AttemptPhase,
    provider: string | null,
    outcome: string,
    error: string | null,
    taskId: string | null,
    nextRetryAt: number | null,
  ): void {
    this.db.prepare(`
      INSERT INTO subagent_recovery_attempts (
        id, case_id, phase, provider, outcome, error, task_id, next_retry_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), caseId, phase, provider, outcome, error, taskId, nextRetryAt);
  }

  private updateCase(caseId: string, fields: Partial<{
    status: RecoveryCaseStatus;
    next_retry_at: number | null;
    attempt_count: number;
    retry_count: number;
    last_error: string | null;
    cold_rearm_at: number | null;
    cold_rearm_reason: string | null;
    active_successor_task_id: string | null;
    audit_task_id: string | null;
    audit_generation: number | null;
    audit_next_at: number | null;
  }>): void {
    const entries = Object.entries(fields);
    if (entries.length === 0) return;
    const sets = entries.map(([key]) => `${key} = ?`).join(", ");
    const values = entries.map(([, value]) => value);
    this.db.prepare(`
      UPDATE subagent_recovery_cases
      SET ${sets}, updated_at = datetime('now')
      WHERE id = ?
    `).run(...values, caseId);
  }

  private getCaseByRoot(rootId: string): RecoveryCaseRow | undefined {
    return this.db.prepare("SELECT * FROM subagent_recovery_cases WHERE root_task_id = ?")
      .get(rootId) as RecoveryCaseRow | undefined;
  }

  private getCaseById(caseId: string): RecoveryCaseRow | undefined {
    return this.db.prepare("SELECT * FROM subagent_recovery_cases WHERE id = ?")
      .get(caseId) as RecoveryCaseRow | undefined;
  }

  getPolicy() {
    return {
      backoffSeconds: BACKOFF_MS.map((ms) => ms / 1000),
      coldRetrySeconds: COLD_RETRY_MS / 1000,
      retryBatchSize: RETRY_BATCH_SIZE,
      scanLimit: SCAN_LIMIT,
      providers: [...this.providerChain],
      healthyProviders: [...this.healthyProviders],
    };
  }

  getStatus() {
    return {
      running: this.running,
      ticking: this.isTicking,
      total_cases: (this.db.prepare("SELECT COUNT(*) AS c FROM subagent_recovery_cases").get() as { c: number }).c,
      active_cases: (this.db.prepare(`
        SELECT COUNT(*) AS c FROM subagent_recovery_cases
        WHERE status NOT IN ('resolved', 'policy_paused')
      `).get() as { c: number }).c,
    };
  }

  getCases() {
    return this.db.prepare("SELECT * FROM subagent_recovery_cases ORDER BY updated_at DESC LIMIT 100").all();
  }

  getAttempts() {
    return this.db.prepare("SELECT * FROM subagent_recovery_attempts ORDER BY created_at DESC LIMIT 100").all();
  }

  async retryNow(caseId: string) {
    const caseRow = this.getCaseById(caseId);
    if (!caseRow) throw new Error("Case not found");
    if (caseRow.status === "resolved") throw new Error("Case already resolved");
    this.updateCase(caseId, {
      status: caseRow.status === "policy_paused" ? "waiting_retry" : caseRow.status,
      next_retry_at: this.now(),
      cold_rearm_at: null,
      cold_rearm_reason: null,
    });
    await this.performRetry(this.getCaseById(caseId)!);
    return { ok: true };
  }
}
