/**
 * HR Engine — 인재 관리, 성과 평가, 교육, 번아웃 감지
 */
import Database from "better-sqlite3";

export interface Employee {
  id: string;
  agentId: string;
  name: string;
  role: string;
  department: string;
  level: number;
  performanceScore: number;
  status: "active" | "onboarding" | "leave" | "terminated";
  hiredAt: string;
  updatedAt: string;
}

export interface PerformanceReview {
  id: string;
  agentId: string;
  reviewer: string;
  score: number;
  period: string;
  feedback: string;
  createdAt: string;
}

export class HREngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS employees (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        department TEXT DEFAULT 'engineering',
        level INTEGER DEFAULT 1,
        performance_score REAL DEFAULT 70.0,
        status TEXT DEFAULT 'onboarding',
        task_count INTEGER DEFAULT 0,
        error_count INTEGER DEFAULT 0,
        hired_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS performance_reviews (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        reviewer TEXT NOT NULL,
        score REAL NOT NULL,
        period TEXT NOT NULL,
        feedback TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS training_programs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        skill_target TEXT NOT NULL,
        enrolled_agents TEXT DEFAULT '[]',
        completion_rate REAL DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_emp_dept ON employees(department);
      CREATE INDEX IF NOT EXISTS idx_emp_status ON employees(status);
      CREATE INDEX IF NOT EXISTS idx_review_agent ON performance_reviews(agent_id);
    `);
  }

  registerEmployee(agentId: string, name: string, role: string, department: string): Employee {
    const id = `emp_${Date.now().toString(36)}`;
    this.db.prepare(
      "INSERT OR IGNORE INTO employees (id, agent_id, name, role, department, status) VALUES (?,?,?,?,?,'active')"
    ).run(id, agentId, name, role, department);
    return this.getEmployee(agentId)!;
  }

  getEmployee(agentId: string): Employee | null {
    const r = this.db.prepare("SELECT * FROM employees WHERE agent_id = ?").get(agentId) as any;
    if (!r) return null;
    return { id: r.id, agentId: r.agent_id, name: r.name, role: r.role, department: r.department, level: r.level, performanceScore: r.performance_score, status: r.status, hiredAt: r.hired_at, updatedAt: r.updated_at };
  }

  conductReview(agentId: string, reviewer: string, score: number, period: string, feedback: string): PerformanceReview {
    const id = `rev_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO performance_reviews (id, agent_id, reviewer, score, period, feedback) VALUES (?,?,?,?,?,?)").run(id, agentId, reviewer, score, period, feedback);
    this.updatePerformanceScore(agentId);
    return { id, agentId, reviewer, score, period, feedback, createdAt: new Date().toISOString() };
  }

  updatePerformanceScore(agentId: string): void {
    const reviews = this.db.prepare("SELECT score FROM performance_reviews WHERE agent_id = ? ORDER BY created_at DESC LIMIT 5").all(agentId) as any[];
    if (reviews.length === 0) return;
    const avg = reviews.reduce((s, r) => s + r.score, 0) / reviews.length;
    this.db.prepare("UPDATE employees SET performance_score = ?, updated_at = datetime('now') WHERE agent_id = ?").run(Math.round(avg * 10) / 10, agentId);
    this.checkPromotion(agentId, avg);
  }

  private checkPromotion(agentId: string, score: number): void {
    const emp = this.db.prepare("SELECT level FROM employees WHERE agent_id = ?").get(agentId) as any;
    if (!emp) return;
    if (score >= 90 && emp.level < 10) {
      this.db.prepare("UPDATE employees SET level = level + 1, updated_at = datetime('now') WHERE agent_id = ?").run(agentId);
    } else if (score < 40 && emp.level > 1) {
      this.db.prepare("UPDATE employees SET level = level - 1, updated_at = datetime('now') WHERE agent_id = ?").run(agentId);
    }
  }

  detectBurnout(): Array<{ agentId: string; risk: "high" | "medium" | "low"; reason: string }> {
    const agents = this.db.prepare("SELECT agent_id, task_count, error_count, performance_score FROM employees WHERE status = 'active'").all() as any[];
    return agents.filter(a => {
      const errorRate = a.task_count > 0 ? a.error_count / a.task_count : 0;
      return a.task_count > 100 || errorRate > 0.3 || a.performance_score < 50;
    }).map(a => {
      const errorRate = a.task_count > 0 ? a.error_count / a.task_count : 0;
      let risk: "high" | "medium" | "low" = "low";
      let reason = "";
      if (errorRate > 0.5 || a.performance_score < 30) { risk = "high"; reason = `Error rate ${(errorRate * 100).toFixed(0)}%, score ${a.performance_score}`; }
      else if (errorRate > 0.3 || a.task_count > 200) { risk = "medium"; reason = `High load: ${a.task_count} tasks`; }
      else { risk = "low"; reason = "Monitoring"; }
      return { agentId: a.agent_id, risk, reason };
    });
  }

  recordTaskCompletion(agentId: string, success: boolean): void {
    if (success) {
      this.db.prepare("UPDATE employees SET task_count = task_count + 1, updated_at = datetime('now') WHERE agent_id = ?").run(agentId);
    } else {
      this.db.prepare("UPDATE employees SET task_count = task_count + 1, error_count = error_count + 1, updated_at = datetime('now') WHERE agent_id = ?").run(agentId);
    }
  }

  createTrainingProgram(name: string, skillTarget: string): string {
    const id = `trn_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO training_programs (id, name, skill_target) VALUES (?,?,?)").run(id, name, skillTarget);
    return id;
  }

  enrollAgent(programId: string, agentId: string): void {
    const p = this.db.prepare("SELECT enrolled_agents FROM training_programs WHERE id = ?").get(programId) as any;
    if (!p) return;
    const enrolled = JSON.parse(p.enrolled_agents);
    if (!enrolled.includes(agentId)) {
      enrolled.push(agentId);
      this.db.prepare("UPDATE training_programs SET enrolled_agents = ? WHERE id = ?").run(JSON.stringify(enrolled), programId);
    }
  }

  getHeadcount(): { total: number; byDepartment: Record<string, number>; byStatus: Record<string, number> } {
    const total = (this.db.prepare("SELECT COUNT(*) as c FROM employees").get() as any).c;
    const depts = this.db.prepare("SELECT department, COUNT(*) as c FROM employees GROUP BY department").all() as any[];
    const statuses = this.db.prepare("SELECT status, COUNT(*) as c FROM employees GROUP BY status").all() as any[];
    return {
      total,
      byDepartment: Object.fromEntries(depts.map(d => [d.department, d.c])),
      byStatus: Object.fromEntries(statuses.map(s => [s.status, s.c])),
    };
  }

  getStats(): { employees: number; reviews: number; programs: number; avgScore: number; burnoutRisks: number } {
    const e = (this.db.prepare("SELECT COUNT(*) as c FROM employees").get() as any).c;
    const r = (this.db.prepare("SELECT COUNT(*) as c FROM performance_reviews").get() as any).c;
    const p = (this.db.prepare("SELECT COUNT(*) as c FROM training_programs").get() as any).c;
    const avg = (this.db.prepare("SELECT AVG(performance_score) as a FROM employees WHERE status='active'").get() as any)?.a || 0;
    return { employees: e, reviews: r, programs: p, avgScore: Math.round(avg * 10) / 10, burnoutRisks: this.detectBurnout().length };
  }
}
