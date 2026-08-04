/**
 * Nova-AX NCO Client — NCO 96개 API 100% 래핑
 * HMAC-SHA256 서명 기반 상호 인증 적용
 */

import type { AuthBridge } from "./auth-bridge.js";

export class NCORequestError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown, message?: string) {
    super(message ?? `NCO ${status}`);
    this.name = "NCORequestError";
    this.status = status;
    this.body = body;
  }
}

export interface NCOHooks {
  onError?: (info: { method: string; path: string; status: number; agentId?: string; body?: unknown }) => void;
  onSuccess?: (info: { method: string; path: string; agentId?: string; durationMs: number }) => void;
}

export interface NCOConditionalResponse<T> {
  status: 200 | 304;
  etag?: string;
  data?: T;
}

/**
 * 모든 NCO 호출의 상한 시간(ms). NCO 이벤트 루프가 포화되면 응답이 10초 이상
 * 지연되므로, 상한이 없으면 호출자가 무한 대기하며 지시 디스패치가 정체된다.
 */
export const NCO_REQUEST_TIMEOUT_MS = (() => {
  const configured = Number(process.env.AX_NCO_REQUEST_TIMEOUT_MS || 20_000);
  return Number.isFinite(configured) && configured > 0 ? Math.max(1_000, configured) : 20_000;
})();

export class NCOClient {
  private hooks: NCOHooks = {};
  constructor(private base = "http://localhost:6200", private auth?: AuthBridge, hooks?: NCOHooks) {
    if (hooks) this.hooks = hooks;
  }

  setHooks(hooks: NCOHooks) { this.hooks = { ...this.hooks, ...hooks }; }

  private async reqAccepted<T = any>(
    method: string,
    path: string,
    body?: unknown,
    acceptedStatuses: readonly number[] = [],
    requireAuthenticatedResponse = false,
  ): Promise<{ status: number; body: T }> {
    const bodyStr = body ? JSON.stringify(body) : undefined;
    const authHeaders = this.auth ? this.auth.signHeaders(method, path, bodyStr) : {};
    const opts: RequestInit = {
      method,
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      signal: AbortSignal.timeout(NCO_REQUEST_TIMEOUT_MS),
    };
    if (bodyStr) opts.body = bodyStr;
    const t0 = Date.now();
    const res = await fetch(`${this.base}${path}`, opts);
    const agentId = (body as { agent?: string; ai?: string } | undefined)?.agent
      ?? (body as { agent?: string; ai?: string } | undefined)?.ai
      ?? undefined;
    let parsedBody: unknown;
    const text = await res.text();
    if (requireAuthenticatedResponse) {
      const verified = this.auth?.verifyNcoResponse({
        method,
        path,
        status: res.status,
        headers: res.headers,
        rawBody: text,
      });
      if (!verified?.valid) {
        const failure = {
          error: "nco_response_authentication_failed",
          detail: verified?.error ?? "NCO authentication bridge is unavailable",
        };
        try { this.hooks.onError?.({ method, path, status: 502, agentId, body: failure }); } catch {}
        throw new NCORequestError(
          502,
          failure,
          `NCO ${method} ${path} response authentication failed`,
        );
      }
    }
    if (text) {
      try {
        parsedBody = JSON.parse(text);
      } catch {
        parsedBody = text;
      }
    }
    if (!res.ok && !acceptedStatuses.includes(res.status)) {
      try { this.hooks.onError?.({ method, path, status: res.status, agentId, body: parsedBody }); } catch {}
      throw new NCORequestError(res.status, parsedBody, `NCO ${method} ${path} → ${res.status}`);
    }
    try { this.hooks.onSuccess?.({ method, path, agentId, durationMs: Date.now() - t0 }); } catch {}
    return { status: res.status, body: parsedBody as T };
  }
  private async req<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    return (await this.reqAccepted<T>(method, path, body)).body;
  }
  private get<T = any>(p: string) { return this.req<T>("GET", p); }
  private getAccepted<T = any>(p: string, statuses: readonly number[]) {
    return this.reqAccepted<T>("GET", p, undefined, statuses);
  }
  private getAuthority<T = any>(p: string) {
    return this.reqAccepted<T>("GET", p, undefined, [], true).then(response => response.body);
  }
  private getAuthorityAccepted<T = any>(p: string, statuses: readonly number[]) {
    return this.reqAccepted<T>("GET", p, undefined, statuses, true);
  }
  private post<T = any>(p: string, b?: unknown) { return this.req<T>("POST", p, b); }
  private postAccepted<T = any>(p: string, b: unknown, statuses: readonly number[]) {
    return this.reqAccepted<T>("POST", p, b, statuses);
  }
  private postAuthorityAccepted<T = any>(p: string, b: unknown, statuses: readonly number[]) {
    return this.reqAccepted<T>("POST", p, b, statuses, true);
  }
  private put<T = any>(p: string, b: unknown) { return this.req<T>("PUT", p, b); }
  private putAuthority<T = any>(p: string, b: unknown) {
    return this.reqAccepted<T>("PUT", p, b, [], true).then(response => response.body);
  }
  private del<T = any>(p: string) { return this.req<T>("DELETE", p); }

  // ═══ Health & Stats ═══
  health() { return this.get("/api/health"); }
  stats() { return this.get("/api/stats"); }
  rateLimits() { return this.get("/api/rate-limits"); }
  queueMetrics() { return this.get("/api/queue/metrics"); }
  monitorOverview() { return this.get("/api/monitor/overview"); }
  daemons() { return this.get("/api/daemons"); }

  // ═══ AI Providers ═══
  providers() { return this.get("/api/ai-providers"); }
  providersEnabled() { return this.get("/api/ai-providers/enabled"); }
  providersStatus() { return this.get("/api/ai-providers/status"); }
  async providerCatalog<T = unknown>(ifNoneMatch?: string): Promise<NCOConditionalResponse<T>> {
    const path = "/api/ai-providers/registry";
    const authHeaders = this.auth ? this.auth.signHeaders("GET", path) : {};
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...authHeaders,
    };
    if (ifNoneMatch) headers["If-None-Match"] = ifNoneMatch;

    const startedAt = Date.now();
    const res = await fetch(`${this.base}${path}`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(NCO_REQUEST_TIMEOUT_MS),
    });
    const etag = res.headers.get("etag") ?? undefined;
    if (res.status === 304) {
      try { this.hooks.onSuccess?.({ method: "GET", path, durationMs: Date.now() - startedAt }); } catch {}
      return { status: 304, etag };
    }

    let parsedBody: unknown;
    const text = await res.text();
    if (text) {
      try {
        parsedBody = JSON.parse(text);
      } catch {
        parsedBody = text;
      }
    }
    if (!res.ok) {
      try { this.hooks.onError?.({ method: "GET", path, status: res.status, body: parsedBody }); } catch {}
      throw new NCORequestError(res.status, parsedBody, `NCO GET ${path} → ${res.status}`);
    }
    try { this.hooks.onSuccess?.({ method: "GET", path, durationMs: Date.now() - startedAt }); } catch {}
    return { status: 200, etag, data: parsedBody as T };
  }
  providerControl() { return this.getAuthority("/api/provider-control"); }

  // ═══ Provider assignment authority (NCO remains sole selector/store) ═══
  providerPolicy(scopeType: "organization" | "team", scopeId: string) {
    const plural = scopeType === "organization" ? "organizations" : "teams";
    return this.getAuthority(`/api/${plural}/${encodeURIComponent(scopeId)}/provider-policy`);
  }
  providerPolicyEffective(
    scopeType: "organization" | "team",
    scopeId: string,
    taskCapabilities: readonly string[] = [],
  ) {
    const plural = scopeType === "organization" ? "organizations" : "teams";
    const query = new URLSearchParams();
    for (const capability of taskCapabilities) query.append("taskCapability", capability);
    const suffix = query.size > 0 ? `?${query.toString()}` : "";
    return this.getAuthority(`/api/${plural}/${encodeURIComponent(scopeId)}/provider-policy/effective${suffix}`);
  }
  updateProviderPolicy(
    scopeType: "organization" | "team",
    scopeId: string,
    policy: Record<string, unknown>,
  ) {
    const plural = scopeType === "organization" ? "organizations" : "teams";
    return this.putAuthority(`/api/${plural}/${encodeURIComponent(scopeId)}/provider-policy`, policy);
  }
  providerAssignment(
    scopeType: "organization" | "team",
    scopeId: string,
    options: { refresh?: boolean; taskCapabilities?: readonly string[] } = {},
  ) {
    const plural = scopeType === "organization" ? "organizations" : "teams";
    const query = new URLSearchParams({ refresh: options.refresh ? "1" : "0" });
    for (const capability of options.taskCapabilities ?? []) {
      query.append("taskCapability", capability);
    }
    return this.getAuthorityAccepted(
      `/api/${plural}/${encodeURIComponent(scopeId)}/provider-assignment?${query.toString()}`,
      [409],
    );
  }
  reconcileProviderAssignment(input: {
    scopeType: "organization" | "team";
    scopeId: string;
    taskCapabilities: string[];
  }) {
    return this.postAuthorityAccepted("/api/provider-assignments/reconcile", input, [409]);
  }
  providerAssignmentDetail(assignmentId: string) {
    return this.getAuthority(`/api/provider-assignments/${encodeURIComponent(assignmentId)}`);
  }

  // ═══ Tasks ═══
  createTask(prompt: string, ai?: string, priority?: number, metadata?: Record<string, unknown>) {
    return this.post("/api/task", { prompt, ai, priority, metadata });
  }
  retryTask(id: string, ai?: string) {
    return this.post<{ newTaskId: string; retryOf: string }>(`/api/tasks/${id}/retry`, { ai });
  }
  createRecoveryTask(payload: Record<string, unknown>) { return this.post("/api/task", payload); }
  cancelTask(id: string) {
    return this.post<{ ok: boolean; killed?: boolean; status?: string }>(`/api/tasks/${id}/cancel`, {});
  }
  createTasks(tasks: unknown[]) { return this.post("/api/tasks", { tasks }); }
  getTasks(limit = 20) { return this.get(`/api/tasks?limit=${limit}`); }
  getTask(id: string) { return this.get(`/api/tasks/${id}`); }
  getTaskStatus(id: string) { return this.get(`/api/tasks/${id}/status`); }
  deleteTask(id: string) { return this.del(`/api/tasks/${id}`); }

  // ═══ Commander (4-Layer) ═══
  commander(prompt: string) { return this.post("/api/commander", { prompt }); }
  commanderLayers() { return this.get("/api/commander/layers"); }

  // ═══ Conductor (Smart Router) ═══
  conductor(prompt: string) { return this.post("/api/conductor", { prompt }); }

  // ═══ Hive (전원 동시) ═══
  hive(prompt: string) { return this.post("/api/hive", { prompt }); }

  // ═══ Broadcast ═══
  broadcast(prompt: string) { return this.post("/api/broadcast", { prompt }); }

  // ═══ Discussion ═══
  discussionCreate(topic: string, agents?: string[]) { return this.post("/api/discussion/create", { topic, agents }); }
  discussionStart(sessionId: string) { return this.post("/api/discussion/start", { sessionId }); }
  realtimeDiscussion(prompt: string) { return this.post("/api/realtime/discussion", { prompt }); }
  discussions() { return this.get("/api/discussions"); }
  discussion(id: string) { return this.get(`/api/discussions/${id}`); }
  discussionMessages(id: string) { return this.get(`/api/discussions/${id}/messages`); }
  discussionExport(id: string) { return this.get(`/api/discussions/${id}/export`); }

  // ═══ Consensus ═══
  consensus(prompt: string) { return this.post("/api/realtime/consensus", { prompt }); }

  // ═══ Parallel ═══
  parallel(prompt: string) { return this.post("/api/realtime/parallel", { prompt }); }

  // ═══ Collaboration ═══
  collabCreate(topic: string, agents?: string[]) { return this.post("/api/collab/create", { topic, agents }); }
  collabJoin(id: string, agentId: string) { return this.post(`/api/collab/${id}/join`, { agentId }); }
  collabContribute(id: string, content: string) { return this.post(`/api/collab/${id}/contribute`, { content }); }
  collabVote(id: string, optionId: string) { return this.post(`/api/collab/${id}/vote`, { optionId }); }
  collabStartVoting(id: string) { return this.post(`/api/collab/${id}/voting`, {}); }
  collabClose(id: string) { return this.post(`/api/collab/${id}/close`, {}); }
  collabs() { return this.get("/api/collab"); }
  collab(id: string) { return this.get(`/api/collab/${id}`); }
  collabsOpen() { return this.get("/api/collab/open"); }

  // ═══ Mesh (CLI 세션 간 인식) ═══
  meshHeartbeat(sessionId: string, agentId: string, work?: string) { return this.post("/api/mesh/heartbeat", { sessionId, agentId, currentWork: work }); }
  meshCheck(sessionId: string) { return this.post("/api/mesh/check", { sessionId }); }
  meshSessions() { return this.get("/api/mesh/sessions"); }
  meshSummary() { return this.get("/api/mesh/summary"); }
  meshSend(to: string, message: string) { return this.post("/api/mesh/send", { to, message }); }
  meshBroadcast(message: string) { return this.post("/api/mesh/broadcast", { message }); }
  meshDelegate(to: string, task: string) { return this.post("/api/mesh/delegate", { to, task }); }
  meshComplete(sessionId: string) { return this.post("/api/mesh/complete", { sessionId }); }
  meshDisconnect(sessionId: string) { return this.post("/api/mesh/disconnect", { sessionId }); }
  meshMessages(sessionId?: string) { return this.get(sessionId ? `/api/mesh/messages/${sessionId}` : "/api/mesh/messages"); }
  meshDelegations(sessionId?: string) { return this.get(sessionId ? `/api/mesh/delegations/session/${sessionId}` : "/api/mesh/delegations"); }
  meshDelegationRespond(id: string, response: string) { return this.post(`/api/mesh/delegations/${id}/respond`, { response }); }
  meshDelegationProgress(id: string, progress: unknown) { return this.post(`/api/mesh/delegations/${id}/progress`, progress); }
  meshDelegationComplete(id: string, result: unknown) { return this.post(`/api/mesh/delegations/${id}/complete`, result); }
  meshDelegationCancel(id: string) { return this.post(`/api/mesh/delegations/${id}/cancel`, {}); }
  meshFlow() { return this.get("/api/mesh/flow"); }

  // ═══ Plan ═══
  planCreate(prompt: string) { return this.post("/api/plan/create", { prompt }); }
  planExecute(planId: string) { return this.post("/api/plan/execute", { planId }); }
  planSync(planId: string) { return this.post(`/api/plan/${planId}/sync`, {}); }
  plan(id: string) { return this.get(`/api/plan/${id}`); }

  // ═══ Kanban ═══
  kanban() { return this.get("/api/kanban"); }
  kanbanMove(taskId: string, to: string) { return this.post("/api/kanban/move", { taskId, to }); }

  // ═══ Knowledge Base ═══
  learnSave(content: string, tags?: string[]) { return this.post("/api/learn/save", { content, tags }); }
  learnQuery(q: string) { return this.get(`/api/learn/query?q=${encodeURIComponent(q)}`); }
  learnContext() { return this.get("/api/learn/context"); }

  // ═══ Observability ═══
  leaderboard() { return this.get("/api/observability/leaderboard"); }
  metrics() { return this.get("/api/observability/metrics"); }
  observeAgent(id: string) { return this.get(`/api/observability/agent/${id}`); }

  // ═══ Invocations ═══
  invocations() { return this.get("/api/invocations"); }
  invocationsOverview() { return this.get("/api/invocations/overview"); }
  invocationsByAgent(agentId: string) { return this.get(`/api/invocations/agent/${agentId}`); }
  invocationsBySession(sessionId: string) { return this.get(`/api/invocations/session/${sessionId}`); }

  // ═══ Agent Sessions ═══
  agentStart(provider: string, prompt?: string) { return this.post("/api/agent/start", { provider, prompt }); }
  agentSessions() { return this.get("/api/agent/sessions"); }
  agentStatus(sessionId: string) { return this.get(`/api/agent/${sessionId}/status`); }
  agentApprove(sessionId: string) { return this.post(`/api/agent/${sessionId}/approve`, {}); }
  agentReject(sessionId: string) { return this.post(`/api/agent/${sessionId}/reject`, {}); }
  agentAbort(sessionId: string) { return this.post(`/api/agent/${sessionId}/abort`, {}); }
  agentActions() { return this.get("/api/agent-actions"); }

  // ═══ Harness ═══
  harnessCreate(config: unknown) { return this.post("/api/harness", config); }
  harnesses() { return this.get("/api/harness"); }
  harness(id: string) { return this.get(`/api/harness/${id}`); }

  // ═══ Chat ═══
  chatAIs() { return this.get("/api/chat/ais"); }
  chatSend(message: string, agent?: string) { return this.post("/api/chat/messages", { message, agent }); }
  chatMessages() { return this.get("/api/messages"); }

  // ═══ NLP ═══
  nlpIntent(text: string) { return this.post("/api/nlp/intent", { text }); }

  // ═══ Safety ═══
  safetyBackups() { return this.get("/api/safety/backups"); }
  safetyVerifications(taskId: string) { return this.get(`/api/safety/verifications/${taskId}`); }

  // ═══ Improvements ═══
  improvements() { return this.get("/api/improvements"); }
  improvement(id: string) { return this.get(`/api/improvements/${id}`); }
  suggestImprovement(suggestion: unknown) { return this.post("/api/improvements", suggestion); }

  // ═══ Context ═══
  currentContext() { return this.get("/api/context/current"); }

  // ═══ Records ═══
  allRecords() { return this.get("/api/records/all"); }

  // ═══ Events (SSE) ═══
  eventsStream(): EventSource { return new EventSource(`${this.base}/api/events/stream`); }

  // ═══ Sync Status ═══
  syncStatus() { return this.get("/api/features/sync"); }
}
