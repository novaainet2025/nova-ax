/**
 * Finance Engine — API 비용 추적, 예산 관리, ROI 분석
 */
import Database from "better-sqlite3";

export class FinanceEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cost_records (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        model TEXT NOT NULL,
        tokens_input INTEGER DEFAULT 0,
        tokens_output INTEGER DEFAULT 0,
        cost_usd REAL NOT NULL,
        task_id TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS budgets (
        id TEXT PRIMARY KEY,
        department TEXT NOT NULL,
        period TEXT NOT NULL,
        allocated REAL NOT NULL,
        spent REAL DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now')),
        UNIQUE(department, period)
      );
      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        vendor TEXT NOT NULL,
        description TEXT,
        amount REAL NOT NULL,
        status TEXT DEFAULT 'pending',
        due_date TEXT,
        paid_at TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS roi_analysis (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        period TEXT NOT NULL,
        total_cost REAL DEFAULT 0,
        tasks_completed INTEGER DEFAULT 0,
        value_generated REAL DEFAULT 0,
        roi_ratio REAL DEFAULT 0,
        calculated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_cost_agent ON cost_records(agent_id);
      CREATE INDEX IF NOT EXISTS idx_cost_date ON cost_records(created_at);
      CREATE INDEX IF NOT EXISTS idx_budget_dept ON budgets(department);
    `);
  }

  recordCost(agentId: string, model: string, tokensInput: number, tokensOutput: number, costUsd: number, taskId?: string): string {
    const id = `cost_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO cost_records (id, agent_id, model, tokens_input, tokens_output, cost_usd, task_id) VALUES (?,?,?,?,?,?,?)").run(id, agentId, model, tokensInput, tokensOutput, costUsd, taskId || null);
    this.updateBudgetSpent(agentId, costUsd);
    return id;
  }

  private updateBudgetSpent(agentId: string, cost: number): void {
    const period = new Date().toISOString().slice(0, 7);
    this.db.prepare("UPDATE budgets SET spent = spent + ? WHERE period = ?").run(cost, period);
  }

  getCostByAgent(agentId: string, days = 30): { total: number; records: number; avgPerTask: number } {
    const r = this.db.prepare("SELECT SUM(cost_usd) as total, COUNT(*) as cnt FROM cost_records WHERE agent_id = ? AND created_at > datetime('now', '-' || ? || ' days')").get(agentId, days) as any;
    return { total: r.total || 0, records: r.cnt, avgPerTask: r.cnt > 0 ? (r.total || 0) / r.cnt : 0 };
  }

  getCostByModel(days = 30): Array<{ model: string; total: number; count: number }> {
    return this.db.prepare("SELECT model, SUM(cost_usd) as total, COUNT(*) as count FROM cost_records WHERE created_at > datetime('now', '-' || ? || ' days') GROUP BY model ORDER BY total DESC").all(days) as any[];
  }

  setBudget(department: string, period: string, allocated: number): void {
    this.db.prepare("INSERT INTO budgets (id, department, period, allocated) VALUES (?, ?, ?, ?) ON CONFLICT(department, period) DO UPDATE SET allocated = ?").run(`bgt_${Date.now().toString(36)}`, department, period, allocated, allocated);
  }

  checkBudget(department: string): { allocated: number; spent: number; remaining: number; utilizationPct: number; overBudget: boolean } {
    const period = new Date().toISOString().slice(0, 7);
    const b = this.db.prepare("SELECT allocated, spent FROM budgets WHERE department = ? AND period = ?").get(department, period) as any;
    if (!b) return { allocated: 0, spent: 0, remaining: 0, utilizationPct: 0, overBudget: false };
    const remaining = b.allocated - b.spent;
    return { allocated: b.allocated, spent: b.spent, remaining, utilizationPct: b.allocated > 0 ? (b.spent / b.allocated) * 100 : 0, overBudget: remaining < 0 };
  }

  createInvoice(vendor: string, amount: number, description: string, dueDate: string): string {
    const id = `inv_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO invoices (id, vendor, amount, description, due_date) VALUES (?,?,?,?,?)").run(id, vendor, amount, description, dueDate);
    return id;
  }

  payInvoice(invoiceId: string): void {
    this.db.prepare("UPDATE invoices SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(invoiceId);
  }

  calculateROI(agentId: string, period: string, valueGenerated: number): { cost: number; value: number; roi: number } {
    const costs = this.db.prepare("SELECT SUM(cost_usd) as total FROM cost_records WHERE agent_id = ? AND created_at LIKE ?").get(agentId, `${period}%`) as any;
    const totalCost = costs.total || 0;
    const roi = totalCost > 0 ? ((valueGenerated - totalCost) / totalCost) * 100 : 0;
    const id = `roi_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO roi_analysis (id, agent_id, period, total_cost, value_generated, roi_ratio) VALUES (?,?,?,?,?,?)").run(id, agentId, period, totalCost, valueGenerated, Math.round(roi * 10) / 10);
    return { cost: totalCost, value: valueGenerated, roi: Math.round(roi * 10) / 10 };
  }

  generateFinancialReport(period?: string): { totalSpend: number; topAgents: any[]; topModels: any[]; budgetStatus: any[]; pendingInvoices: number } {
    const p = period || new Date().toISOString().slice(0, 7);
    const totalSpend = (this.db.prepare("SELECT SUM(cost_usd) as t FROM cost_records WHERE created_at LIKE ?").get(`${p}%`) as any)?.t || 0;
    const topAgents = this.db.prepare("SELECT agent_id, SUM(cost_usd) as total FROM cost_records WHERE created_at LIKE ? GROUP BY agent_id ORDER BY total DESC LIMIT 5").all(`${p}%`);
    const topModels = this.db.prepare("SELECT model, SUM(cost_usd) as total, SUM(tokens_input+tokens_output) as tokens FROM cost_records WHERE created_at LIKE ? GROUP BY model ORDER BY total DESC").all(`${p}%`);
    const budgets = this.db.prepare("SELECT department, allocated, spent FROM budgets WHERE period = ?").all(p);
    const pending = (this.db.prepare("SELECT COUNT(*) as c FROM invoices WHERE status = 'pending'").get() as any).c;
    return { totalSpend, topAgents: topAgents as any[], topModels: topModels as any[], budgetStatus: budgets as any[], pendingInvoices: pending };
  }

  getStats(): { totalSpend: number; records: number; budgets: number; invoices: number; avgCostPerTask: number } {
    const spend = (this.db.prepare("SELECT SUM(cost_usd) as t, COUNT(*) as c FROM cost_records").get() as any);
    const b = (this.db.prepare("SELECT COUNT(*) as c FROM budgets").get() as any).c;
    const i = (this.db.prepare("SELECT COUNT(*) as c FROM invoices").get() as any).c;
    return { totalSpend: spend.t || 0, records: spend.c, budgets: b, invoices: i, avgCostPerTask: spend.c > 0 ? (spend.t || 0) / spend.c : 0 };
  }
}
