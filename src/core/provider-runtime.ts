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
  private lastFetchAt = 0;
  private readonly CACHE_TTL = 30_000; // 30초 캐시

  /** NCOClient 연결 (index.ts에서 주입) */
  connect(ncoClient: NCOClient) {
    this.nco = ncoClient;
  }

  /** NCO 프로바이더 목록 조회 (캐시됨) */
  async listProviders(): Promise<ProviderInfo[]> {
    if (!this.nco) return [];
    if (Date.now() - this.lastFetchAt < this.CACHE_TTL && this.cachedProviders.length > 0) {
      return this.cachedProviders;
    }
    try {
      const data = await this.nco.providers() as any;
      const providers = data.providers || data;
      if (Array.isArray(providers)) {
        this.cachedProviders = providers.map((p: any) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          model: p.model,
          score: p.score,
          enabled: p.enabled,
          status: p.ai_status || p.status || "unknown",
          type: p.type,
          capabilities: p.capabilities || [],
        }));
        this.lastFetchAt = Date.now();
      }
    } catch {}
    return this.cachedProviders;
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
      .filter(p => p.enabled && p.capabilities.includes(capability))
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
      lastFetchAt: this.lastFetchAt ? new Date(this.lastFetchAt).toISOString() : null,
      providers: this.cachedProviders.map(p => ({ id: p.id, role: p.role, score: p.score, status: p.status })),
    };
  }
}
