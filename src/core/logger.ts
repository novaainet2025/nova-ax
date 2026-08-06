/**
 * 구조화 로깅 엔진 — Pino 스타일 JSON 로그 + Correlation ID
 */

import crypto from "crypto";

export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";

interface LogEntry {
  level: LogLevel;
  timestamp: string;
  correlationId?: string;
  service: string;
  module: string;
  message: string;
  data?: Record<string, unknown>;
  durationMs?: number;
  error?: { message: string; stack?: string };
}

const LEVEL_PRIORITY: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, fatal: 50 };

export class Logger {
  private minLevel: LogLevel;
  private service: string;
  private buffer: LogEntry[] = [];
  private maxBuffer = 500;
  private correlationStore = new Map<string, string>();
  /** requestId → 만료 시각(ms). 타이머 없이 게으른 스윕으로 정리한다. */
  private correlationExpiry: Map<string, number> = new Map();
  private static readonly CORRELATION_TTL_MS = 300_000;

  constructor(service = "nova-ax", minLevel: LogLevel = "info") {
    this.service = service;
    this.minLevel = minLevel;
  }

  /** 리퀘스트별 Correlation ID 생성 */
  createCorrelationId(): string {
    return `cor_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
  }

  /** 리퀘스트에 Correlation ID 바인딩 */
  bindCorrelation(requestId: string, correlationId: string) {
    // 만료 시각만 기록하고 타이머는 만들지 않는다. 예전에는 바인딩마다
    // setTimeout(300_000) 을 걸었는데 unref 가 없어 두 가지 문제가 났다.
    // (1) 요청 하나가 이벤트 루프를 5분간 붙잡아 프로세스가 종료하지 못한다
    //     — kangNote 실측: logger 테스트가 60초 타임아웃, 내 실행은 duration_ms 300105.
    // (2) 요청마다 타이머가 하나씩 쌓여 트래픽이 많을수록 누적된다.
    // 만료는 조회·기록 시점의 게으른 스윕으로 처리한다.
    this.sweepExpiredCorrelations();
    this.correlationStore.set(requestId, correlationId);
    this.correlationExpiry.set(requestId, Date.now() + Logger.CORRELATION_TTL_MS);
  }

  getCorrelation(requestId: string): string | undefined {
    const expiresAt = this.correlationExpiry.get(requestId);
    if (expiresAt !== undefined && Date.now() >= expiresAt) {
      this.correlationStore.delete(requestId);
      this.correlationExpiry.delete(requestId);
      return undefined;
    }
    return this.correlationStore.get(requestId);
  }

  private sweepExpiredCorrelations(): void {
    const now = Date.now();
    for (const [requestId, expiresAt] of this.correlationExpiry) {
      if (now < expiresAt) continue;
      this.correlationExpiry.delete(requestId);
      this.correlationStore.delete(requestId);
    }
  }

  /** 모듈별 child logger 생성 */
  child(module: string): ModuleLogger {
    return new ModuleLogger(this, module);
  }

  /** 로그 기록 */
  log(level: LogLevel, module: string, message: string, data?: Record<string, unknown>, correlationId?: string) {
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[this.minLevel]) return;

    const entry: LogEntry = {
      level,
      timestamp: new Date().toISOString(),
      correlationId,
      service: this.service,
      module,
      message,
      data,
    };

    // 콘솔 출력 (JSON)
    const prefix = level === "error" || level === "fatal" ? "\x1b[31m" : level === "warn" ? "\x1b[33m" : "\x1b[90m";
    const corStr = correlationId ? ` [${correlationId}]` : "";
    if (level === "error" || level === "fatal") {
      console.error(`${prefix}[${level.toUpperCase()}]\x1b[0m [${module}]${corStr} ${message}`, data ? JSON.stringify(data) : "");
    } else if (level === "warn") {
      console.warn(`${prefix}[${level.toUpperCase()}]\x1b[0m [${module}]${corStr} ${message}`);
    }

    // 버퍼 저장
    this.buffer.push(entry);
    if (this.buffer.length > this.maxBuffer) this.buffer = this.buffer.slice(-this.maxBuffer);
  }

  /** 최근 로그 조회 */
  getRecent(limit = 50, level?: LogLevel, module?: string): LogEntry[] {
    let logs = this.buffer;
    if (level) logs = logs.filter(l => l.level === level);
    if (module) logs = logs.filter(l => l.module === module);
    return logs.slice(-limit);
  }

  getStats() {
    return {
      totalLogs: this.buffer.length,
      byLevel: {
        debug: this.buffer.filter(l => l.level === "debug").length,
        info: this.buffer.filter(l => l.level === "info").length,
        warn: this.buffer.filter(l => l.level === "warn").length,
        error: this.buffer.filter(l => l.level === "error").length,
        fatal: this.buffer.filter(l => l.level === "fatal").length,
      },
      activeCorrelations: this.correlationStore.size,
    };
  }
}

export class ModuleLogger {
  constructor(private parent: Logger, private module: string) {}
  debug(msg: string, data?: Record<string, unknown>, corId?: string) { this.parent.log("debug", this.module, msg, data, corId); }
  info(msg: string, data?: Record<string, unknown>, corId?: string) { this.parent.log("info", this.module, msg, data, corId); }
  warn(msg: string, data?: Record<string, unknown>, corId?: string) { this.parent.log("warn", this.module, msg, data, corId); }
  error(msg: string, data?: Record<string, unknown>, corId?: string) { this.parent.log("error", this.module, msg, data, corId); }
  fatal(msg: string, data?: Record<string, unknown>, corId?: string) { this.parent.log("fatal", this.module, msg, data, corId); }
}
