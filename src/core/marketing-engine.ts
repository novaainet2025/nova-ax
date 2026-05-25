/**
 * Marketing Engine — 캠페인, 콘텐츠 캘린더, SEO
 */
import Database from "better-sqlite3";

export class MarketingEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS campaigns (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT DEFAULT 'awareness', channel TEXT DEFAULT 'multi',
        target_audience TEXT, status TEXT DEFAULT 'draft', budget REAL DEFAULT 0, spent REAL DEFAULT 0,
        impressions INTEGER DEFAULT 0, clicks INTEGER DEFAULT 0, conversions INTEGER DEFAULT 0,
        start_date TEXT, end_date TEXT, created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS content_calendar (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, content_type TEXT DEFAULT 'blog', channel TEXT DEFAULT 'website',
        scheduled_date TEXT, status TEXT DEFAULT 'planned', campaign_id TEXT, author TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS seo_keywords (
        id TEXT PRIMARY KEY, keyword TEXT NOT NULL UNIQUE, search_volume INTEGER DEFAULT 0,
        difficulty REAL DEFAULT 0, current_rank INTEGER, target_rank INTEGER DEFAULT 1,
        page_url TEXT, updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_campaign_status ON campaigns(status);
      CREATE INDEX IF NOT EXISTS idx_content_date ON content_calendar(scheduled_date);
    `);
  }

  createCampaign(name: string, type: string, channel: string, audience: string, budget: number, startDate: string, endDate: string): string {
    const id = `cmp_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO campaigns (id,name,type,channel,target_audience,budget,start_date,end_date) VALUES (?,?,?,?,?,?,?,?)").run(id, name, type, channel, audience, budget, startDate, endDate);
    return id;
  }

  launchCampaign(id: string): void { this.db.prepare("UPDATE campaigns SET status='active' WHERE id=?").run(id); }

  updateMetrics(id: string, impressions: number, clicks: number, conversions: number, spent: number): void {
    this.db.prepare("UPDATE campaigns SET impressions=impressions+?, clicks=clicks+?, conversions=conversions+?, spent=spent+? WHERE id=?").run(impressions, clicks, conversions, spent, id);
  }

  scheduleContent(title: string, type: string, channel: string, date: string, campaignId?: string, author?: string): string {
    const id = `cnt_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO content_calendar (id,title,content_type,channel,scheduled_date,campaign_id,author) VALUES (?,?,?,?,?,?,?)").run(id, title, type, channel, date, campaignId || null, author || null);
    return id;
  }

  publishContent(id: string): void { this.db.prepare("UPDATE content_calendar SET status='published' WHERE id=?").run(id); }

  trackKeyword(keyword: string, volume: number, difficulty: number, rank?: number, url?: string): void {
    this.db.prepare("INSERT INTO seo_keywords (id,keyword,search_volume,difficulty,current_rank,page_url) VALUES (?,?,?,?,?,?) ON CONFLICT(keyword) DO UPDATE SET search_volume=?,difficulty=?,current_rank=?,updated_at=datetime('now')").run(`seo_${Date.now().toString(36)}`, keyword, volume, difficulty, rank || null, url || null, volume, difficulty, rank || null);
  }

  calculateCAC(): number {
    const r = this.db.prepare("SELECT SUM(spent) as s, SUM(conversions) as c FROM campaigns WHERE status IN ('active','completed')").get() as any;
    return r.c > 0 ? r.s / r.c : 0;
  }

  getUpcomingContent(days = 7): any[] {
    return this.db.prepare("SELECT * FROM content_calendar WHERE scheduled_date BETWEEN date('now') AND date('now','+'||?||' days') AND status='planned' ORDER BY scheduled_date").all(days);
  }

  getStats(): { campaigns: number; activeCampaigns: number; contentPieces: number; keywords: number; totalImpressions: number } {
    const c = this.db.prepare("SELECT COUNT(*) as t, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as a, SUM(impressions) as i FROM campaigns").get() as any;
    const cnt = (this.db.prepare("SELECT COUNT(*) as c FROM content_calendar").get() as any).c;
    const kw = (this.db.prepare("SELECT COUNT(*) as c FROM seo_keywords").get() as any).c;
    return { campaigns: c.t, activeCampaigns: c.a || 0, contentPieces: cnt, keywords: kw, totalImpressions: c.i || 0 };
  }
}
