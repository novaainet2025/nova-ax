/**
 * Sales Engine — 리드, 파이프라인, 제안서, 매출 예측
 */
import Database from "better-sqlite3";

export class SalesEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS leads (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, source TEXT, score INTEGER DEFAULT 0,
        status TEXT DEFAULT 'new', assigned_to TEXT, contact_info TEXT,
        created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS deals (
        id TEXT PRIMARY KEY, lead_id TEXT, title TEXT NOT NULL, value REAL DEFAULT 0,
        stage TEXT DEFAULT 'qualification', probability REAL DEFAULT 10,
        close_date TEXT, owner TEXT, notes TEXT,
        created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS proposals (
        id TEXT PRIMARY KEY, deal_id TEXT NOT NULL, content TEXT NOT NULL,
        version INTEGER DEFAULT 1, status TEXT DEFAULT 'draft', sent_at TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS revenue_forecasts (
        id TEXT PRIMARY KEY, period TEXT NOT NULL, predicted REAL DEFAULT 0,
        actual REAL DEFAULT 0, confidence REAL DEFAULT 0.5,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_lead_status ON leads(status);
      CREATE INDEX IF NOT EXISTS idx_deal_stage ON deals(stage);
    `);
  }

  createLead(name: string, source: string, contactInfo?: string): string {
    const id = `lead_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO leads (id,name,source,contact_info) VALUES (?,?,?,?)").run(id, name, source, contactInfo || null);
    return id;
  }

  scoreLead(leadId: string, score: number): void {
    this.db.prepare("UPDATE leads SET score=?, status=CASE WHEN ?>=80 THEN 'hot' WHEN ?>=50 THEN 'warm' ELSE 'cold' END, updated_at=datetime('now') WHERE id=?").run(score, score, score, leadId);
  }

  createDeal(leadId: string, title: string, value: number, owner: string, closeDate: string): string {
    const id = `deal_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO deals (id,lead_id,title,value,owner,close_date) VALUES (?,?,?,?,?,?)").run(id, leadId, title, value, owner, closeDate);
    this.db.prepare("UPDATE leads SET status='converted', updated_at=datetime('now') WHERE id=?").run(leadId);
    return id;
  }

  advanceStage(dealId: string): void {
    const stages = ["qualification", "discovery", "proposal", "negotiation", "closed_won"];
    const probabilities = [10, 30, 50, 75, 100];
    const deal = this.db.prepare("SELECT stage FROM deals WHERE id=?").get(dealId) as any;
    if (!deal) return;
    const idx = stages.indexOf(deal.stage);
    if (idx < stages.length - 1) {
      this.db.prepare("UPDATE deals SET stage=?, probability=?, updated_at=datetime('now') WHERE id=?").run(stages[idx + 1], probabilities[idx + 1], dealId);
    }
  }

  loseDeal(dealId: string): void {
    this.db.prepare("UPDATE deals SET stage='closed_lost', probability=0, updated_at=datetime('now') WHERE id=?").run(dealId);
  }

  generateProposal(dealId: string, content: string): string {
    const id = `prop_${Date.now().toString(36)}`;
    const ver = ((this.db.prepare("SELECT MAX(version) as v FROM proposals WHERE deal_id=?").get(dealId) as any)?.v || 0) + 1;
    this.db.prepare("INSERT INTO proposals (id,deal_id,content,version) VALUES (?,?,?,?)").run(id, dealId, content, ver);
    return id;
  }

  sendProposal(proposalId: string): void {
    this.db.prepare("UPDATE proposals SET status='sent', sent_at=datetime('now') WHERE id=?").run(proposalId);
  }

  getPipelineValue(): { total: number; byStage: Record<string, number>; weighted: number } {
    const rows = this.db.prepare("SELECT stage, SUM(value) as v, SUM(value*probability/100) as w FROM deals WHERE stage NOT IN ('closed_won','closed_lost') GROUP BY stage").all() as any[];
    const total = rows.reduce((s, r) => s + r.v, 0);
    const weighted = rows.reduce((s, r) => s + r.w, 0);
    return { total, byStage: Object.fromEntries(rows.map(r => [r.stage, r.v])), weighted };
  }

  getWinRate(): number {
    const won = (this.db.prepare("SELECT COUNT(*) as c FROM deals WHERE stage='closed_won'").get() as any).c;
    const closed = (this.db.prepare("SELECT COUNT(*) as c FROM deals WHERE stage IN ('closed_won','closed_lost')").get() as any).c;
    return closed > 0 ? Math.round((won / closed) * 100) : 0;
  }

  forecastRevenue(period: string): { predicted: number; confidence: number } {
    const hist = this.db.prepare("SELECT SUM(value) as v FROM deals WHERE stage='closed_won' AND close_date LIKE ?").get(`${period}%`) as any;
    const pipeline = this.db.prepare("SELECT SUM(value*probability/100) as w FROM deals WHERE stage NOT IN ('closed_won','closed_lost') AND close_date LIKE ?").get(`${period}%`) as any;
    const predicted = (hist?.v || 0) + (pipeline?.w || 0);
    const id = `fc_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO revenue_forecasts (id,period,predicted,confidence) VALUES (?,?,?,0.7)").run(id, period, predicted);
    return { predicted, confidence: 0.7 };
  }

  getStats(): { leads: number; deals: number; proposals: number; pipelineValue: number; winRate: number } {
    const l = (this.db.prepare("SELECT COUNT(*) as c FROM leads").get() as any).c;
    const d = (this.db.prepare("SELECT COUNT(*) as c FROM deals").get() as any).c;
    const p = (this.db.prepare("SELECT COUNT(*) as c FROM proposals").get() as any).c;
    const pv = this.getPipelineValue().total;
    return { leads: l, deals: d, proposals: p, pipelineValue: pv, winRate: this.getWinRate() };
  }
}
