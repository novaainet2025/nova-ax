/**
 * Nova-AX ↔ NCO 상태 동기화 엔진
 *
 * - NCO에서 에이전트 상태, 태스크, 이벤트를 주기적으로 풀링
 * - WebSocket 실시간 이벤트로 즉시 동기화 (primary)
 * - HTTP 폴링으로 누락분 복구 (fallback, 매 10초)
 * - 시퀀스 번호 기반 중복 제거
 */

import { AuthBridge } from "./auth-bridge.js";

export interface SyncState {
  lastEventSeq: number;
  lastSyncAt: number;
  ncoConnected: boolean;
  syncErrors: number;
  totalSynced: number;
}

export interface SyncConfig {
  ncoBaseUrl: string;
  ncoWsUrl: string;
  pollIntervalMs: number;
  auth: AuthBridge;
  onAgentUpdate: (agents: any[]) => void;
  onTaskEvent: (event: any) => void;
  onConnectionChange: (connected: boolean) => void;
}

export class StateSyncEngine {
  private state: SyncState = {
    lastEventSeq: 0,
    lastSyncAt: 0,
    ncoConnected: false,
    syncErrors: 0,
    totalSynced: 0,
  };

  private ws: any = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly config: SyncConfig;
  private stopped = false;

  constructor(config: SyncConfig) {
    this.config = config;
  }

  async start() {
    this.stopped = false;
    await this.connectWebSocket();
    this.startPolling();
    // 즉시 1회 full sync
    await this.fullSync();
  }

  stop() {
    this.stopped = true;
    if (this.ws) { try { this.ws.close(); } catch {} }
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
  }

  getState(): SyncState {
    return { ...this.state };
  }

  /** WebSocket 실시간 연결 */
  private async connectWebSocket() {
    if (this.stopped) return;

    try {
      const { WebSocket } = await import("ws");
      const ws = new WebSocket(this.config.ncoWsUrl);

      ws.on("open", () => {
        this.state.ncoConnected = true;
        this.state.syncErrors = 0;
        this.config.onConnectionChange(true);

        // 마지막 시퀀스 이후 이벤트 요청 (replay)
        if (this.state.lastEventSeq > 0) {
          ws.send(JSON.stringify({ type: "replay", fromSeq: this.state.lastEventSeq }));
        }
      });

      ws.on("message", (data: any) => {
        try {
          const event = JSON.parse(data.toString());
          this.handleEvent(event);
        } catch {}
      });

      ws.on("error", () => {});

      ws.on("close", () => {
        this.state.ncoConnected = false;
        this.config.onConnectionChange(false);
        this.ws = null;
        // 지수 백오프 재연결 (최대 30초)
        if (!this.stopped) {
          const delay = Math.min(30000, 2000 * Math.pow(1.5, Math.min(this.state.syncErrors, 10)));
          this.reconnectTimer = setTimeout(() => this.connectWebSocket(), delay);
          this.state.syncErrors++;
        }
      });

      this.ws = ws;
    } catch {
      this.state.ncoConnected = false;
      if (!this.stopped) {
        this.reconnectTimer = setTimeout(() => this.connectWebSocket(), 5000);
      }
    }
  }

  /** HTTP 폴링 (누락분 복구) */
  private startPolling() {
    this.pollTimer = setInterval(async () => {
      if (this.stopped) return;
      // WS 연결이 정상이면 폴링 빈도 줄임 (30초)
      // WS 끊어졌으면 10초마다 풀 싱크
      if (!this.state.ncoConnected) {
        await this.fullSync();
      }
    }, this.config.pollIntervalMs);
  }

  /** 전체 상태 동기화 (HTTP) */
  private async fullSync() {
    try {
      const body = "";
      const headers = {
        ...this.config.auth.signHeaders("GET", "/api/ai-providers", body),
        "Content-Type": "application/json",
      };

      const [providersRes, tasksRes, eventsRes] = await Promise.allSettled([
        fetch(`${this.config.ncoBaseUrl}/api/ai-providers`, { headers }),
        fetch(`${this.config.ncoBaseUrl}/api/tasks?limit=20`, { headers: this.config.auth.signHeaders("GET", "/api/tasks?limit=20") }),
        fetch(`${this.config.ncoBaseUrl}/api/events`, { headers: this.config.auth.signHeaders("GET", "/api/events") }),
      ]);

      // 프로바이더 → 에이전트 상태 동기화
      if (providersRes.status === "fulfilled" && providersRes.value.ok) {
        const data = await providersRes.value.json() as any;
        const agents = data.providers || data;
        if (Array.isArray(agents)) {
          this.config.onAgentUpdate(agents);
          this.state.totalSynced++;
        }
      }

      // 이벤트 시퀀스 추적
      if (eventsRes.status === "fulfilled" && eventsRes.value.ok) {
        const data = await eventsRes.value.json() as any;
        const events = data.events || data;
        if (Array.isArray(events) && events.length > 0) {
          for (const evt of events) {
            this.handleEvent(evt);
          }
        }
      }

      this.state.lastSyncAt = Date.now();
      this.state.ncoConnected = true;
    } catch {
      // NCO 미응답 — 연결 끊김 상태 유지
      if (this.state.ncoConnected) {
        this.state.ncoConnected = false;
        this.config.onConnectionChange(false);
      }
    }
  }

  /** 단일 이벤트 처리 + 중복 제거 */
  private handleEvent(event: any) {
    // 시퀀스 기반 중복 제거
    const seq = event.seq || event.id;
    if (seq && typeof seq === "number" && seq <= this.state.lastEventSeq) return;
    if (seq && typeof seq === "number") this.state.lastEventSeq = seq;

    // 태스크 관련 이벤트 전달
    if (event.type?.startsWith("task:") || event.type?.startsWith("agent:")) {
      this.config.onTaskEvent(event);
      this.state.totalSynced++;
    }
  }
}
