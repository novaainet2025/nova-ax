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
    this.correlationStore.set(requestId, correlationId);
    // 5분 후 자동 정리
    setTimeout(() => this.correlationStore.delete(requestId), 300_000);
  }

  getCorrelation(requestId: string): string | undefined {
    return this.correlationStore.get(requestId);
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
