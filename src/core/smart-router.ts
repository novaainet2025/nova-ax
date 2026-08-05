/**
 * Smart Router — capability + success_rate + load + score 가중치 기반 agent 선택
 * errors → SmartRouter 피드백 루프: penalize() / reward()
 */

import Database from "better-sqlite3";
import {
  classifyLocalRoutineTask,
  type LocalRoutineTaskClassification,
} from "./local-task-routing-policy.js";

export interface RouterAgent {
  id: string;
  capabilities: string[];
  score: number;
  successRate: number;
  status: string;
  currentTask: string | null;
  totalTasks: number;
  layer?: string;
  department?: string;
}

export interface RouterSelectOptions {
  capabilities?: string[];
  layer?: string;
  department?: string;
  excludeOffline?: boolean;
  excludeAgents?: string[];
}

export interface RouterSelection {
  agent: RouterAgent;
  confidence: number;
  fallbacks: RouterAgent[];
  reasoning: string;
}

export interface TaskRouterSelection extends RouterSelection {
  inferredDepartment: string | null;
  routingPolicy: LocalRoutineTaskClassification & {
    preferredAgentId: "ollama" | null;
    preferenceApplied: boolean;
  };
}

export class SmartRouter {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  /** load 정규화: activity_log 최근 1시간 active 카운트 / 10 (cap 1.0) */
  private getLoad(agentId: string): number {
    try {
      const row = this.db.prepare(`SELECT COUNT(*) as c FROM activity_log
        WHERE agent_id = ? AND timestamp > datetime('now','-1 hour')`).get(agentId) as any;
      const active = row?.c || 0;
      return Math.min(1.0, active / 10);
    } catch { return agentId ? 0 : 0; }
  }

  private weight(agent: RouterAgent, capabilities: string[]): number {
    const capMatch = capabilities.length > 0
      ? capabilities.filter(c => agent.capabilities.includes(c)).length / capabilities.length
      : 0.5;
    const success = typeof agent.successRate === "number" ? agent.successRate : 0.5;
    const currentTaskLoad = agent.currentTask ? 0.3 : 0;
    const queueLoad = this.getLoad(agent.id);
    const load = Math.min(1.0, currentTaskLoad + queueLoad);
    const score = (agent.score || 75) / 100;
    return capMatch * 0.4 + success * 0.3 + (1 - load) * 0.2 + score * 0.1;
  }

  private auditTrail(action: string, resource: string, result: string, meta: any): void {
    try {
      const id = `aud_${action}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      this.db.prepare(`INSERT INTO audit_trail (id, actor, action, resource, result, metadata_json, created_at)
        VALUES (?, 'smart-router', ?, ?, ?, ?, datetime('now'))`)
        .run(id, action, resource, result, JSON.stringify(meta));
    } catch { /* audit_trail 없거나 컬럼 변경 시 무시 */ }
  }

  private selectRanked(opts: RouterSelectOptions = {}, preferredAgentId?: string): RouterSelection | null {
    let query = "SELECT * FROM agents WHERE 1=1";
    const params: any[] = [];
    if (opts.layer) { query += " AND layer=?"; params.push(opts.layer); }
    if (opts.department) { query += " AND department=?"; params.push(opts.department); }
    if (opts.excludeOffline !== false) { query += " AND status != 'offline'"; }
    if (opts.excludeAgents?.length) {
      query += ` AND id NOT IN (${opts.excludeAgents.map(() => "?").join(",")})`;
      params.push(...opts.excludeAgents);
    }

    const rows = this.db.prepare(query).all(...params) as any[];
    if (rows.length === 0) return null;

    const agents: RouterAgent[] = rows.map(r => ({
      id: r.id,
      capabilities: typeof r.capabilities === "string" ? JSON.parse(r.capabilities || "[]") : (r.capabilities || []),
      score: r.score,
      successRate: r.success_rate ?? 0.5,
      status: r.status,
      currentTask: r.current_task,
      totalTasks: r.total_tasks || 0,
      layer: r.layer,
      department: r.department,
    }));

    const caps = opts.capabilities || [];
    const scored = agents.map(a => ({ agent: a, w: this.weight(a, caps) })).sort((a, b) => b.w - a.w);
    const preferred = preferredAgentId
      ? scored.find(candidate => candidate.agent.id === preferredAgentId)
      : undefined;
    const best = preferred || scored[0];
    const fallbacks = scored
      .filter(candidate => candidate.agent.id !== best.agent.id)
      .slice(0, 3)
      .map(candidate => candidate.agent);
    const preferenceApplied = preferred?.agent.id === best.agent.id;

    this.auditTrail("select", best.agent.id, "selected", {
      weight: Number(best.w.toFixed(3)),
      capabilities: caps,
      fallbacks: fallbacks.map(f => f.id),
      preferredAgentId: preferredAgentId || null,
      preferenceApplied,
    });

    return {
      agent: best.agent,
      confidence: Number(best.w.toFixed(3)),
      fallbacks,
      reasoning: preferenceApplied
        ? `local-first routine policy preferred ${best.agent.id}; base weight=${best.w.toFixed(3)}`
        : `${preferredAgentId ? `preferred ${preferredAgentId} unavailable; ` : ""}weight=${best.w.toFixed(3)} = cap_match×0.4 + success_rate×0.3 + (1-load)×0.2 + score×0.1`,
    };
  }

  select(opts: RouterSelectOptions = {}): RouterSelection | null {
    return this.selectRanked(opts);
  }

  /** 비선형 penalty: 낮은 success_rate일수록 더 강한 페널티 (1차 함수 vs 누진세) */
  private nonlinearPenalty(current: number): number {
    // current 1.0 → factor 0.95, 0.5 → 0.85, 0.2 → 0.7 (낮을수록 더 강함)
    return Math.max(0.6, 0.95 - (1 - current) * 0.35);
  }

  private nonlinearReward(current: number): number {
    // current 0.5 → factor 1.05, 0.9 → 1.015 (높을수록 작은 보상으로 사살)
    return 1 + Math.max(0.005, (1 - current) * 0.1);
  }

  /** errors → router 피드백: 실패한 agent의 success_rate 비선형 감소 */
  penalize(agentId: string, reason: string): { changes: number; newRate?: number } {
    // BEGIN IMMEDIATE → select+update 원자성 (race condition 방지)
    const tx = this.db.transaction((id: string) => {
      const cur = (this.db.prepare("SELECT success_rate FROM agents WHERE id=?").get(id) as any)?.success_rate ?? 0.5;
      const factor = this.nonlinearPenalty(cur);
      return this.db.prepare("UPDATE agents SET success_rate = MAX(0.1, success_rate * ?) WHERE id = ?").run(factor, id);
    });
    const r = tx(agentId);
    if (r.changes > 0) {
      const newRate = (this.db.prepare("SELECT success_rate FROM agents WHERE id=?").get(agentId) as any)?.success_rate;
      this.auditTrail("penalize", agentId, "success_rate-10%", { reason, newRate });
      try {
        this.db.prepare(`INSERT INTO incidents (id, service, severity, description, started_at, root_cause, status)
          VALUES (?, ?, 'low', ?, datetime('now'), ?, 'open')`)
          .run(`inc_router_${Date.now().toString(36)}`, agentId, `router penalized: ${reason}`, reason);
      } catch { /* incidents 없거나 컬럼 변경 시 무시 */ }
      return { changes: r.changes, newRate };
    }
    return { changes: 0 };
  }

  /** 성공 시 success_rate 비선형 보상 (낮은 곳에 큰 보상) */
  reward(agentId: string): { changes: number; newRate?: number } {
    const tx = this.db.transaction((id: string) => {
      const cur = (this.db.prepare("SELECT success_rate FROM agents WHERE id=?").get(id) as any)?.success_rate ?? 0.5;
      const factor = this.nonlinearReward(cur);
      return this.db.prepare("UPDATE agents SET success_rate = MIN(1.0, success_rate * ?) WHERE id = ?").run(factor, id);
    });
    const r = tx(agentId);
    if (r.changes > 0) {
      const newRate = (this.db.prepare("SELECT success_rate FROM agents WHERE id=?").get(agentId) as any)?.success_rate;
      return { changes: r.changes, newRate };
    }
    return { changes: 0 };
  }

  /** task 텍스트에서 부서 자동 추론 (키워드 기반) */
  inferDepartment(text: string): string | null {
    const lower = text.toLowerCase();
    const map: Array<[RegExp, string]> = [
      [/예산|재무|비용|회계|invoice|budget|finance|cfo/i, "finance"],
      [/채용|온보딩|인사|hr\b|hiring|recruit|onboard/i, "hr"],
      [/법무|계약|컴플라이언스|legal|contract|compliance|gdpr/i, "legal"],
      [/마케팅|캠페인|광고|seo|marketing|campaign|brand/i, "marketing"],
      [/영업|deal|lead|매출|sales/i, "sales"],
      [/지원|ticket|incident|cs\b|support/i, "support"],
      [/분석|리포트|kpi|analytics|metric|report/i, "analytics"],
      [/거버넌스|정책|policy|governance|audit/i, "governance"],
      [/인프라|배포|deploy|infra|scaling|kubernetes/i, "infra"],
      [/자율|자동화|autonomy|automation|workflow/i, "autonomy"],
      [/공지|broadcast|communication|comms|notify/i, "comms"],
      [/보안|취약점|security|vuln|cve/i, "security"],
      [/리뷰|review|quality|qa\b/i, "quality"],
      [/문서|docs|wiki|guide|readme/i, "docs"],
      [/연구|research|paper|논문/i, "research"],
      [/설계|architecture|design|engineering|구현|coding/i, "engineering"],
    ];
    for (const [re, dept] of map) if (re.test(lower)) return dept;
    return null;
  }

  /** task 텍스트 → 부서 자동 추론 → select (dept_id 기반 워크플로우 라우팅) */
  selectByTaskKeywords(text: string, capabilities?: string[]): TaskRouterSelection {
    const dept = this.inferDepartment(text);
    const routingPolicy = classifyLocalRoutineTask(text, capabilities);

    if (routingPolicy.eligible) {
      // Ignore department affinity only for policy-approved routine work. Keep
      // offline filtering enabled so an unavailable Ollama falls back safely.
      const localFirst = this.selectRanked({ capabilities }, "ollama");
      if (localFirst) {
        return {
          ...localFirst,
          inferredDepartment: dept,
          routingPolicy: {
            ...routingPolicy,
            preferredAgentId: "ollama",
            preferenceApplied: localFirst.agent.id === "ollama",
          },
        };
      }
    }

    const selection = this.select({ department: dept || undefined, capabilities, excludeOffline: false });
    if (!selection) {
      // fallback: dept 무시하고 capability만으로 다시 시도
      const noDept = this.select({ capabilities, excludeOffline: false });
      return {
        ...(noDept as RouterSelection),
        inferredDepartment: dept,
        routingPolicy: {
          ...routingPolicy,
          preferredAgentId: null,
          preferenceApplied: false,
        },
      };
    }
    return {
      ...selection,
      inferredDepartment: dept,
      routingPolicy: {
        ...routingPolicy,
        preferredAgentId: null,
        preferenceApplied: false,
      },
    };
  }

  getStats() {
    const total = (this.db.prepare("SELECT COUNT(*) as c FROM audit_trail WHERE actor='smart-router' AND action='select'").get() as any)?.c || 0;
    const top = this.db.prepare(`SELECT resource as agent_id, COUNT(*) as c FROM audit_trail
      WHERE actor='smart-router' AND action='select' GROUP BY resource ORDER BY c DESC LIMIT 5`).all() as any[];
    const penalties = (this.db.prepare("SELECT COUNT(*) as c FROM audit_trail WHERE actor='smart-router' AND action='penalize'").get() as any)?.c || 0;
    return { totalRoutes: total, topAgents: top, totalPenalties: penalties };
  }
}
