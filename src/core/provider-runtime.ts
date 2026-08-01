/**
 * Provider Runtime — NCO 프로바이더 프록시 모드
 *
 * Nova-AX 자체 API 키 관리 대신, NCO의 9개 프로바이더를 그대로 사용.
 * NCO가 키 로테이션, 쿨다운, rate limit, cost tracking을 모두 처리.
 * AX는 NCOClient를 통해 태스크를 위임하거나 직접 프로바이더 상태를 조회만 함.
 */

import type { NCOClient } from "./nco-client.js";

export interface ProviderInfo {
  id: string;
  name: string;
  role: string;
  model: string;
  score: number;
  enabled: boolean;
  status: string;
  type: string;
  capabilities: string[];
  protocol?: string;
  adapter?: string;
  loaded?: boolean;
  executionModes?: string[];
  departments: string[];
}

/**
 * A provider roster may only consume this view. It is emitted after the whole
 * Registry v2 response has been validated and atomically committed as the
 * ProviderRuntime last-known-good snapshot.
 */
export interface ProviderRegistrySnapshot {
  revision: string;
  etag: string | null;
  stale: boolean;
  providers: readonly ProviderInfo[];
}

interface ProviderCatalogEnvelope {
  revision?: string | number;
  providers?: unknown[];
  data?: { revision?: string | number; providers?: unknown[] };
  snapshot?: { revision?: string | number; providers?: unknown[] };
}

export interface CompletionRequest {
  prompt: string;
  agent?: string; // 특정 프로바이더 지정 (없으면 NCO Smart Router가 자동 선택)
  mode?: "task" | "conductor" | "hive"; // NCO 실행 모드
  maxTokens?: number;
  temperature?: number;
}

export interface CompletionResponse {
  taskId: string;
  status: "queued" | "running" | "completed" | "failed";
  result?: string;
  provider?: string;
  durationMs?: number;
}

export class ProviderRuntime {
  private nco: NCOClient | null = null;
  private cachedProviders: ProviderInfo[] = [];
  private hasSnapshot = false;
  private lastFetchAt = 0;
  private lastAttemptAt = 0;
  private catalogRevision: string | null = null;
  private catalogEtag: string | undefined;
  private catalogSource: "nco-catalog" | "legacy-ai-providers" | null = null;
  private stale = false;
  private lastError: string | null = null;
  private invalidationEpoch = 0;
  private refreshInFlight: Promise<ProviderInfo[]> | null = null;
  private readonly CACHE_TTL = 30_000; // 30초 캐시

  /** NCOClient 연결 (index.ts에서 주입) */
  connect(ncoClient: NCOClient) {
    this.nco = ncoClient;
  }

  /** NCO 프로바이더 목록 조회 (캐시됨) */
  async listProviders(force = false): Promise<ProviderInfo[]> {
    if (!this.nco) return [];
    if (!force && this.hasSnapshot && Date.now() - this.lastFetchAt < this.CACHE_TTL) {
      return this.cachedProviders;
    }
    if (this.refreshInFlight) return this.refreshInFlight;

    const epoch = this.invalidationEpoch;
    const refresh = this.refreshProviders(epoch).finally(() => {
      if (this.refreshInFlight === refresh) this.refreshInFlight = null;
    });
    this.refreshInFlight = refresh;
    const providers = await refresh;
    // An event that raced the HTTP response means its revision is not proven.
    // Revalidate once more instead of allowing the older response to win.
    if (epoch !== this.invalidationEpoch) return this.listProviders(true);
    return providers;
  }

  private async refreshProviders(epoch: number): Promise<ProviderInfo[]> {
    const nco = this.nco;
    if (!nco) return [];
    this.lastAttemptAt = Date.now();
    try {
      try {
        const response = await nco.providerCatalog<ProviderCatalogEnvelope | unknown[]>(this.catalogEtag);
        if (response.status === 304) {
          if (!this.hasSnapshot || !this.catalogEtag) {
            throw new Error("NCO provider catalog returned 304 without a cached ETag snapshot");
          }
          if (epoch !== this.invalidationEpoch) return this.cachedProviders;
          this.lastFetchAt = Date.now();
          this.stale = false;
          this.lastError = null;
          return this.cachedProviders;
        }
        const { providers, revision } = this.unwrapRegistryCatalog(response.data);
        if (epoch !== this.invalidationEpoch) return this.cachedProviders;
        this.commitSnapshot(providers, revision, "nco-catalog", response.etag);
      } catch (error) {
        if (!this.isNotFound(error)) throw error;
        // Once Registry v2 has produced a committed snapshot, disappearance of
        // the endpoint is a failure, not authority to replace it with the
        // differently-shaped legacy health endpoint.
        if (this.catalogSource === "nco-catalog") {
          throw new Error("NCO provider registry disappeared after a committed snapshot");
        }
        const legacy = await nco.providers() as ProviderCatalogEnvelope | unknown[];
        const { providers, revision } = this.unwrapCatalog(legacy);
        if (epoch !== this.invalidationEpoch) return this.cachedProviders;
        this.commitSnapshot(providers, revision, "legacy-ai-providers");
      }
    } catch (error) {
      if (epoch !== this.invalidationEpoch) return this.cachedProviders;
      this.stale = true;
      this.lastError = error instanceof Error ? error.message : String(error);
    }
    return this.cachedProviders;
  }

  /** 레지스트리 커밋 이벤트 수신 시 다음 조회가 즉시 NCO를 재검증하도록 한다. */
  invalidate() {
    this.invalidationEpoch++;
    this.lastFetchAt = 0;
    this.stale = true;
  }

  /**
   * Return the exact committed Registry v2 snapshot used by the runtime.
   * Legacy fallback data is intentionally excluded so roster membership can
   * never drift onto `/api/ai-providers` while selections use Registry v2.
   */
  async getProviderRegistrySnapshot(force = false): Promise<ProviderRegistrySnapshot | null> {
    await this.listProviders(force);
    if (!this.hasSnapshot || this.catalogSource !== "nco-catalog" || !this.catalogRevision) {
      return null;
    }
    return {
      revision: this.catalogRevision,
      etag: this.catalogEtag ?? null,
      stale: this.stale,
      providers: this.cachedProviders.map(provider => ({
        ...provider,
        capabilities: [...provider.capabilities],
        departments: [...provider.departments],
        executionModes: provider.executionModes ? [...provider.executionModes] : undefined,
      })),
    };
  }

  private unwrapCatalog(data: ProviderCatalogEnvelope | unknown[] | undefined): {
    providers: unknown[];
    revision: string | null;
  } {
    if (Array.isArray(data)) return { providers: data, revision: null };
    if (!data || typeof data !== "object") throw new Error("NCO provider catalog is not an object");

    const envelope = data as ProviderCatalogEnvelope;
    const nested = envelope.data ?? envelope.snapshot;
    const providers = envelope.providers ?? nested?.providers;
    if (!Array.isArray(providers)) throw new Error("NCO provider catalog has no providers array");
    const revision = envelope.revision ?? nested?.revision;
    return { providers, revision: revision === undefined ? null : String(revision) };
  }

  private unwrapRegistryCatalog(data: ProviderCatalogEnvelope | unknown[] | undefined): {
    providers: unknown[];
    revision: string;
  } {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("NCO provider registry is not an object");
    }
    const envelope = data as ProviderCatalogEnvelope;
    if (!Array.isArray(envelope.providers)) {
      throw new Error("NCO provider registry has no top-level providers array");
    }
    if (typeof envelope.revision !== "string" && typeof envelope.revision !== "number") {
      throw new Error("NCO provider registry has no committed revision");
    }
    const revision = String(envelope.revision).trim();
    if (!revision) throw new Error("NCO provider registry has no committed revision");
    return { providers: envelope.providers, revision };
  }

  private commitSnapshot(
    providers: unknown[],
    revision: string | null,
    source: "nco-catalog" | "legacy-ai-providers",
    etag?: string,
  ) {
    const seen = new Set<string>();
    const normalized = providers.map((rawProvider, index) => {
      if (!rawProvider || typeof rawProvider !== "object" || Array.isArray(rawProvider)) {
        throw new Error(`NCO provider catalog row ${index} is not an object`);
      }
      const provider = rawProvider as Record<string, any>;
      if (typeof provider.id !== "string" || provider.id.trim().length === 0) {
        throw new Error(`NCO provider catalog row ${index} has no provider id`);
      }
      const id = provider.id.trim();
      if (seen.has(id)) throw new Error(`NCO provider catalog has duplicate id: ${id}`);
      seen.add(id);
      if (provider.runtime !== undefined && (
        !provider.runtime || typeof provider.runtime !== "object" || Array.isArray(provider.runtime)
      )) {
        throw new Error(`NCO provider catalog ${id}.runtime is invalid`);
      }
      if (provider.routing !== undefined && (
        !provider.routing || typeof provider.routing !== "object" || Array.isArray(provider.routing)
      )) {
        throw new Error(`NCO provider catalog ${id}.routing is invalid`);
      }
      if (provider.enabled !== undefined && typeof provider.enabled !== "boolean") {
        throw new Error(`NCO provider catalog ${id}.enabled is invalid`);
      }
      if (provider.score !== undefined && (typeof provider.score !== "number" || !Number.isFinite(provider.score))) {
        throw new Error(`NCO provider catalog ${id}.score is invalid`);
      }
      if (provider.capabilities !== undefined && (
        !Array.isArray(provider.capabilities)
        || provider.capabilities.some((capability: unknown) => typeof capability !== "string")
      )) {
        throw new Error(`NCO provider catalog ${id}.capabilities is invalid`);
      }
      if (provider.routing?.departments !== undefined && (
        !Array.isArray(provider.routing.departments)
        || provider.routing.departments.some((department: unknown) => typeof department !== "string")
      )) {
        throw new Error(`NCO provider catalog ${id}.routing.departments is invalid`);
      }
      if (provider.runtime?.loaded !== undefined && typeof provider.runtime.loaded !== "boolean") {
        throw new Error(`NCO provider catalog ${id}.runtime.loaded is invalid`);
      }
      for (const field of ["executor", "adapter"] as const) {
        if (provider.runtime?.[field] !== undefined && (
          typeof provider.runtime[field] !== "string"
          || provider.runtime[field].trim().length === 0
        )) {
          throw new Error(`NCO provider catalog ${id}.runtime.${field} is invalid`);
        }
      }
      return {
        id,
        name: provider.name ?? provider.displayName ?? id,
        role: provider.role ?? provider.routing?.role ?? "provider",
        model: provider.model ?? provider.defaultModel ?? provider.defaults?.model ?? "",
        score: Number.isFinite(Number(provider.score)) ? Number(provider.score) : 0,
        enabled: provider.enabled ?? provider.availability?.enabled ?? true,
        status: provider.runtime?.loaded === false
          ? "offline"
          : provider.ai_status ?? provider.status ?? provider.health?.status ?? "unknown",
        type: provider.type ?? provider.transport?.kind ?? "nco",
        capabilities: Array.isArray(provider.capabilities) ? provider.capabilities : [],
        protocol: provider.protocol ?? provider.transport?.protocol ?? provider.runtime?.executor,
        adapter: provider.runtime?.adapter ?? provider.transport?.adapter,
        loaded: typeof provider.runtime?.loaded === "boolean" ? provider.runtime.loaded : undefined,
        executionModes: Array.isArray(provider.executionModes)
          ? provider.executionModes
          : provider.runtime?.executor ? [provider.runtime.executor] : undefined,
        departments: Array.isArray(provider.routing?.departments)
          ? [...new Set<string>(provider.routing.departments
            .map((department: string) => department.trim())
            .filter(Boolean))].sort()
          : [],
      };
    });
    this.cachedProviders = normalized;
    this.catalogRevision = revision;
    this.catalogEtag = etag;
    this.catalogSource = source;
    this.hasSnapshot = true;
    this.lastFetchAt = Date.now();
    this.stale = false;
    this.lastError = null;
  }

  private isNotFound(error: unknown): boolean {
    return !!error && typeof error === "object" && "status" in error && (error as { status?: number }).status === 404;
  }

  /** NCO를 통해 추론 요청 (Smart Router 자동 선택) */
  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    if (!this.nco) return { taskId: "", status: "failed", result: "NCO not connected" };

    try {
      let response: any;

      switch (request.mode) {
        case "conductor":
          response = await this.nco.conductor(request.prompt);
          break;
        case "hive":
          response = await this.nco.hive(request.prompt);
          break;
        default:
          response = await this.nco.createTask(request.prompt, request.agent);
          break;
      }

      return {
        taskId: response.taskId || response.id || "",
        status: response.status || "queued",
        result: response.result || response.response,
        provider: response.agentId || request.agent,
        durationMs: response.durationMs,
      };
    } catch (e: any) {
      return { taskId: "", status: "failed", result: e.message };
    }
  }

  /** 특정 프로바이더로 직접 태스크 실행 */
  async executeWith(providerId: string, prompt: string): Promise<CompletionResponse> {
    return this.complete({ prompt, agent: providerId, mode: "task" });
  }

  /** 최적 프로바이더 추천 (NCO의 score + capability 기반) */
  async recommend(capability: string): Promise<ProviderInfo | null> {
    const providers = await this.listProviders();
    const matching = providers
      .filter(p => p.enabled
        && p.loaded !== false
        && p.status !== "offline"
        && p.status !== "error"
        && p.capabilities.includes(capability))
      .sort((a, b) => b.score - a.score);
    return matching[0] || null;
  }

  /** 프로바이더 건강 상태 조회 */
  async healthCheck(): Promise<{ online: number; offline: number; providers: { id: string; status: string }[] }> {
    const providers = await this.listProviders();
    return {
      online: providers.filter(p => p.status === "idle" || p.status === "busy").length,
      offline: providers.filter(p => p.status === "offline" || p.status === "error").length,
      providers: providers.map(p => ({ id: p.id, status: p.status })),
    };
  }

  getStats() {
    return {
      mode: "nco-proxy",
      ncoConnected: !!this.nco,
      totalProviders: this.cachedProviders.length,
      enabled: this.cachedProviders.filter(p => p.enabled).length,
      catalogRevision: this.catalogRevision,
      catalogSource: this.catalogSource,
      catalogEtag: this.catalogEtag ?? null,
      stale: this.stale,
      lastError: this.lastError,
      lastAttemptAt: this.lastAttemptAt ? new Date(this.lastAttemptAt).toISOString() : null,
      lastFetchAt: this.lastFetchAt ? new Date(this.lastFetchAt).toISOString() : null,
      providers: this.cachedProviders.map(p => ({ id: p.id, role: p.role, score: p.score, status: p.status })),
    };
  }
}
