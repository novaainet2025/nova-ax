/**
 * Support Engine — 티켓, FAQ, 에스컬레이션, SLA
 */
import Database from "better-sqlite3";

export class SupportEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tickets (
        id TEXT PRIMARY KEY, subject TEXT NOT NULL, description TEXT, priority TEXT DEFAULT 'medium',
        status TEXT DEFAULT 'open', assigned_to TEXT, customer_id TEXT,
        sla_deadline TEXT, created_at TEXT DEFAULT (datetime('now')), resolved_at TEXT
      );
      CREATE TABLE IF NOT EXISTS faq_entries (
        id TEXT PRIMARY KEY, question TEXT NOT NULL, answer TEXT NOT NULL,
        category TEXT DEFAULT 'general', views INTEGER DEFAULT 0, helpful_count INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS escalations (
        id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL, from_agent TEXT, to_agent TEXT,
        reason TEXT, created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS satisfaction_scores (
        id TEXT PRIMARY KEY, ticket_id TEXT, score INTEGER NOT NULL,
        feedback TEXT, created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_ticket_status ON tickets(status);
      CREATE INDEX IF NOT EXISTS idx_ticket_priority ON tickets(priority);
      CREATE INDEX IF NOT EXISTS idx_faq_category ON faq_entries(category);
    `);
  }

  createTicket(subject: string, description: string, priority: string, customerId?: string): string {
    const id = `tkt_${Date.now().toString(36)}`;
    const slaHours: Record<string, number> = { critical: 1, high: 4, medium: 8, low: 24 };
    const hours = slaHours[priority] || 8;
    const sla = `datetime('now', '+${hours} hours')`;
    this.db.prepare(`INSERT INTO tickets (id,subject,description,priority,customer_id,sla_deadline) VALUES (?,?,?,?,?,${sla})`).run(id, subject, description, priority, customerId || null);
    return id;
  }

  assignTicket(ticketId: string, agentId: string): void {
    this.db.prepare("UPDATE tickets SET assigned_to=?, status='in_progress' WHERE id=?").run(agentId, ticketId);
  }

  resolveTicket(ticketId: string): void {
    this.db.prepare("UPDATE tickets SET status='resolved', resolved_at=datetime('now') WHERE id=?").run(ticketId);
  }

  escalateTicket(ticketId: string, fromAgent: string, toAgent: string, reason: string): string {
    const id = `esc_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO escalations (id,ticket_id,from_agent,to_agent,reason) VALUES (?,?,?,?,?)").run(id, ticketId, fromAgent, toAgent, reason);
    this.db.prepare("UPDATE tickets SET assigned_to=?, priority=CASE WHEN priority='low' THEN 'medium' WHEN priority='medium' THEN 'high' ELSE priority END WHERE id=?").run(toAgent, ticketId);
    return id;
  }

  addFAQ(question: string, answer: string, category: string): string {
    const id = `faq_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO faq_entries (id,question,answer,category) VALUES (?,?,?,?)").run(id, question, answer, category);
    return id;
  }

  searchFAQ(query: string, limit = 5): any[] {
    const words = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    if (words.length === 0) return [];
    const where = words.map(() => "(question LIKE ? OR answer LIKE ?)").join(" OR ");
    const params = words.flatMap(w => [`%${w}%`, `%${w}%`]);
    return this.db.prepare(`SELECT * FROM faq_entries WHERE ${where} ORDER BY views DESC LIMIT ?`).all(...params, limit);
  }

  trackSatisfaction(ticketId: string, score: number, feedback?: string): void {
    const id = `sat_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO satisfaction_scores (id,ticket_id,score,feedback) VALUES (?,?,?,?)").run(id, ticketId, score, feedback || null);
  }

  checkSLACompliance(): { total: number; onTime: number; breached: number; compliancePct: number } {
    const total = (this.db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status='resolved'").get() as any).c;
    const onTime = (this.db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status='resolved' AND resolved_at <= sla_deadline").get() as any).c;
    const breached = total - onTime;
    return { total, onTime, breached, compliancePct: total > 0 ? Math.round((onTime / total) * 100) : 100 };
  }

  getAverageResolutionTime(): number {
    const r = this.db.prepare("SELECT AVG((julianday(resolved_at) - julianday(created_at)) * 24) as avg_hours FROM tickets WHERE status='resolved' AND resolved_at IS NOT NULL").get() as any;
    return Math.round((r?.avg_hours || 0) * 10) / 10;
  }

  getCSAT(): number {
    const r = this.db.prepare("SELECT AVG(score) as avg FROM satisfaction_scores").get() as any;
    return Math.round((r?.avg || 0) * 10) / 10;
  }

  getStats(): { openTickets: number; resolvedTickets: number; faqEntries: number; escalations: number; avgResolutionHours: number; csat: number; slaCompliance: number } {
    const open = (this.db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status IN ('open','in_progress')").get() as any).c;
    const resolved = (this.db.prepare("SELECT COUNT(*) as c FROM tickets WHERE status='resolved'").get() as any).c;
    const faq = (this.db.prepare("SELECT COUNT(*) as c FROM faq_entries").get() as any).c;
    const esc = (this.db.prepare("SELECT COUNT(*) as c FROM escalations").get() as any).c;
    return { openTickets: open, resolvedTickets: resolved, faqEntries: faq, escalations: esc, avgResolutionHours: this.getAverageResolutionTime(), csat: this.getCSAT(), slaCompliance: this.checkSLACompliance().compliancePct };
  }
}
