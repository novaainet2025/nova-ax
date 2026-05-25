/**
 * Observability — trackError/trackSuccess → SmartRouter 자동 피드백 루프
 * errors → incidents INSERT + router.penalize 자동 연동 (영역 ④ 5/5 핵심)
 */

import Database from "better-sqlite3";
import { SmartRouter } from "./smart-router.js";

export interface ErrorRecord {
  agentId: string;
  service: string;
  severity?: "low" | "medium" | "high" | "critical";
  description: string;
  rootCause?: string;
}

export interface SuccessRecord {
  agentId: string;
  action?: string;
  taskId?: string;
  durationMs?: number;
}

export class Observability {
  private db: Database.Database;
  private router: SmartRouter;

  constructor(db: Database.Database, router: SmartRouter) {
    this.db = db;
    this.router = router;
  }

  /** error → incidents INSERT + router.penalize 자동 호출 */
  trackError(rec: ErrorRecord): { incidentId: string; penaltyApplied: boolean; newRate?: number } {
    const id = `inc_obs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      this.db.prepare(`INSERT INTO incidents (id, service, severity, description, started_at, root_cause, status)
        VALUES (?, ?, ?, ?, datetime('now'), ?, 'open')`)
        .run(id, rec.service, rec.severity || "medium", rec.description, rec.rootCause || null);
    } catch { /* incidents 없으면 무시 */ }

    let penaltyApplied = false;
    let newRate: number | undefined;
    if (rec.agentId) {
      const r = this.router.penalize(rec.agentId, `${rec.severity || "medium"}: ${rec.description.slice(0, 80)}`);
      penaltyApplied = r.changes > 0;
      newRate = r.newRate;
    }
    return { incidentId: id, penaltyApplied, newRate };
  }

  /** success → activity_log INSERT + router.reward 자동 호출 */
  trackSuccess(rec: SuccessRecord): { rewarded: boolean; newRate?: number } {
    try {
      const id = `act_obs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      this.db.prepare(`INSERT INTO activity_log (id, timestamp, agent_id, agent_name, action, description, result, duration, created_at)
        VALUES (?, datetime('now'), ?, ?, ?, ?, 'success', ?, datetime('now'))`)
        .run(id, rec.agentId, rec.agentId, rec.action || "task_success",
          rec.taskId ? `task=${rec.taskId}` : "(no task id)", rec.durationMs || null);
    } catch { /* activity_log 없으면 무시 */ }

    const r = this.router.reward(rec.agentId);
    return { rewarded: r.changes > 0, newRate: r.newRate };
  }

  /** 사고 자동 해결 표시 */
  resolveIncident(incidentId: string, resolution?: string): boolean {
    try {
      const r = this.db.prepare(`UPDATE incidents SET status='resolved', resolved_at=datetime('now'),
        root_cause = COALESCE(?, root_cause) WHERE id = ? AND status != 'resolved'`)
        .run(resolution || null, incidentId);
      return r.changes > 0;
    } catch { return false; }
  }

  /** 통계: 오픈 incidents + 누적 페널티 + 최근 실패 agent */
  getStats() {
    const openInc = (this.db.prepare("SELECT COUNT(*) as c FROM incidents WHERE status='open'").get() as any)?.c || 0;
    const resolved = (this.db.prepare("SELECT COUNT(*) as c FROM incidents WHERE status='resolved'").get() as any)?.c || 0;
    const penalties = (this.db.prepare("SELECT COUNT(*) as c FROM audit_trail WHERE actor='smart-router' AND action='penalize'").get() as any)?.c || 0;
    const rewards = (this.db.prepare("SELECT COUNT(*) as c FROM audit_trail WHERE actor='smart-router' AND action='reward'").get() as any)?.c || 0;
    const recentErrors = this.db.prepare(`SELECT service, severity, description, started_at FROM incidents
      WHERE status='open' ORDER BY started_at DESC LIMIT 5`).all() as any[];
    return { openIncidents: openInc, resolvedIncidents: resolved, totalPenalties: penalties, totalRewards: rewards, recentErrors };
  }
}
