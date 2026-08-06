/**
 * OpenClaw-style Security Layer — 입력 검증, 정책 엔진, 감사 로깅
 * SecurityAgent와 MultiBackend를 보강하는 정책 기반 보안
 */

export interface SecurityPolicy {
  id: string;
  name: string;
  type: "input" | "output" | "access" | "rate" | "content";
  enabled: boolean;
  rule: (context: SecurityContext) => SecurityDecision;
}

export interface SecurityContext {
  action: string;
  actor: string; // agentId or userId
  target?: string; // file path, URL, etc.
  content?: string;
  metadata?: Record<string, unknown>;
}

export interface SecurityDecision {
  allowed: boolean;
  reason?: string;
  severity?: "info" | "warning" | "critical";
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  decision: SecurityDecision;
  context: SecurityContext;
}

export class SecurityLayer {
  private policies: SecurityPolicy[] = [];
  private auditLog: AuditEntry[] = [];
  private maxAuditEntries = 1000;

  constructor() {
    this.registerDefaultPolicies();
  }

  private registerDefaultPolicies() {
    // 경로 탐색 방지
    this.addPolicy({
      id: "path-traversal", name: "Path Traversal Prevention", type: "input", enabled: true,
      rule: (ctx) => {
        if (ctx.target && /\.\.[\/\\]/.test(ctx.target)) return { allowed: false, reason: "Path traversal detected", severity: "critical" };
        return { allowed: true };
      },
    });

    // 위험한 명령어 차단
    this.addPolicy({
      id: "dangerous-commands", name: "Dangerous Command Block", type: "access", enabled: true,
      rule: (ctx) => {
        const dangerous = ["rm -rf /", "dd if=", "mkfs.", ":(){:|:&};:", "chmod 777 /", "shutdown", "reboot"];
        if (ctx.content && dangerous.some(d => ctx.content!.includes(d))) return { allowed: false, reason: "Dangerous command blocked", severity: "critical" };
        return { allowed: true };
      },
    });

    // SQL 인젝션 패턴 차단
    this.addPolicy({
      id: "sql-injection", name: "SQL Injection Prevention", type: "input", enabled: true,
      rule: (ctx) => {
        if (ctx.content && /('|--|;)\s*(DROP|DELETE|UPDATE|INSERT|ALTER|EXEC)/i.test(ctx.content)) return { allowed: false, reason: "SQL injection pattern detected", severity: "critical" };
        return { allowed: true };
      },
    });

    // XSS 방지
    this.addPolicy({
      id: "xss-prevention", name: "XSS Prevention", type: "output", enabled: true,
      rule: (ctx) => {
        if (ctx.content && /<script[\s>]|javascript:|on\w+\s*=/i.test(ctx.content)) return { allowed: false, reason: "XSS pattern detected", severity: "warning" };
        return { allowed: true };
      },
    });

    // 비밀 유출 방지
    this.addPolicy({
      id: "secret-leak", name: "Secret Leak Prevention", type: "output", enabled: true,
      rule: (ctx) => {
        if (ctx.content && /(sk-[a-zA-Z0-9_-]{20,}|ghp_[a-zA-Z0-9]{36}|AKIA[A-Z0-9]{16})/.test(ctx.content)) return { allowed: false, reason: "API key/secret detected in output", severity: "critical" };
        return { allowed: true };
      },
    });

    // 파일 크기 제한
    this.addPolicy({
      id: "file-size-limit", name: "File Size Limit", type: "access", enabled: true,
      rule: (ctx) => {
        const size = ctx.metadata?.fileSize as number;
        if (size && size > 50 * 1024 * 1024) return { allowed: false, reason: "File exceeds 50MB limit", severity: "warning" };
        return { allowed: true };
      },
    });
  }

  /** 정책 추가 */
  addPolicy(policy: SecurityPolicy) { this.policies.push(policy); }

  /** 정책 평가 (모든 활성 정책 체크) */
  evaluate(context: SecurityContext): SecurityDecision {
    for (const policy of this.policies) {
      if (!policy.enabled) continue;
      const decision = policy.rule(context);
      if (!decision.allowed) {
        this.audit(context, decision);
        return decision;
      }
    }
    const allowed: SecurityDecision = { allowed: true };
    this.audit(context, allowed);
    return allowed;
  }

  /** 감사 로그 기록 */
  private audit(context: SecurityContext, decision: SecurityDecision) {
    const entry: AuditEntry = {
      id: `audit_${Date.now().toString(36)}`,
      timestamp: new Date().toISOString(),
      action: context.action,
      actor: context.actor,
      decision,
      context,
    };
    this.auditLog.push(entry);
    if (this.auditLog.length > this.maxAuditEntries) this.auditLog = this.auditLog.slice(-500);
  }

  /** 감사 로그 조회 */
  getAuditLog(limit = 50, severity?: string): AuditEntry[] {
    let log = this.auditLog;
    if (severity) log = log.filter(e => e.decision.severity === severity);
    return log.slice(-limit);
  }

  /** 정책 목록 */
  listPolicies() { return this.policies.map(p => ({ id: p.id, name: p.name, type: p.type, enabled: p.enabled })); }

  /** 정책 토글 */
  /**
   * 정책을 켜고 끈다. 적용 여부를 돌려준다 — 예전에는 항상 undefined 였다.
   * 없는 정책 id 를 넘겨도 호출자는 성공과 구분할 수 없었고, 보안 정책이
   * 꺼졌다고 믿는 상태와 실제로 안 꺼진 상태가 조용히 갈렸다.
   */
  togglePolicy(id: string, enabled: boolean): boolean {
    const policy = this.policies.find(p => p.id === id);
    if (!policy) return false;
    policy.enabled = enabled;
    return true;
  }

  getStats() {
    const blocked = this.auditLog.filter(e => !e.decision.allowed);
    return {
      totalPolicies: this.policies.length,
      enabledPolicies: this.policies.filter(p => p.enabled).length,
      totalAudits: this.auditLog.length,
      blockedActions: blocked.length,
      bySeverity: {
        critical: blocked.filter(e => e.decision.severity === "critical").length,
        warning: blocked.filter(e => e.decision.severity === "warning").length,
      },
    };
  }
}
