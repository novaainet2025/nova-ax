/**
 * Analytics & BI Engine — KPI, 리포트, 이상 감지, 대시보드
 */
import Database from "better-sqlite3";

export class AnalyticsEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS kpi_metrics (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, value REAL NOT NULL, unit TEXT DEFAULT '',
        dimension TEXT DEFAULT 'global', created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, type TEXT DEFAULT 'daily',
        period TEXT NOT NULL, content_json TEXT DEFAULT '{}',
        generated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS anomalies (
        id TEXT PRIMARY KEY, metric_name TEXT NOT NULL, expected REAL, actual REAL,
        deviation REAL, severity TEXT DEFAULT 'low', acknowledged INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS dashboards (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, widgets_json TEXT DEFAULT '[]',
        owner TEXT, created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_kpi_name ON kpi_metrics(name);
      CREATE INDEX IF NOT EXISTS idx_kpi_date ON kpi_metrics(created_at);
      CREATE INDEX IF NOT EXISTS idx_anomaly_sev ON anomalies(severity);
    `);
  }

  recordMetric(name: string, value: number, unit: string = "", dimension: string = "global"): void {
    const id = `kpi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.db.prepare("INSERT INTO kpi_metrics (id,name,value,unit,dimension) VALUES (?,?,?,?,?)").run(id, name, value, unit, dimension);
  }

  getTimeSeries(name: string, days = 30): Array<{ value: number; timestamp: string }> {
    return this.db.prepare("SELECT value, created_at as timestamp FROM kpi_metrics WHERE name=? AND created_at > datetime('now','-'||?||' days') ORDER BY created_at").all(name, days) as any[];
  }

  detectAnomalies(name: string, windowDays = 7): Array<{ expected: number; actual: number; deviation: number; severity: string }> {
    const stats = this.db.prepare("SELECT AVG(value) as mean, AVG(value*value) - AVG(value)*AVG(value) as variance FROM kpi_metrics WHERE name=? AND created_at > datetime('now','-'||?||' days')").get(name, windowDays) as any;
    if (!stats || stats.variance === null) return [];
    const stddev = Math.sqrt(Math.max(stats.variance, 0));
    if (stddev === 0) return [];
    const recent = this.db.prepare("SELECT value FROM kpi_metrics WHERE name=? ORDER BY created_at DESC LIMIT 1").get(name) as any;
    if (!recent) return [];
    const zScore = Math.abs((recent.value - stats.mean) / stddev);
    if (zScore < 2) return [];
    const severity = zScore >= 3 ? "critical" : "warning";
    const id = `anom_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO anomalies (id,metric_name,expected,actual,deviation,severity) VALUES (?,?,?,?,?,?)").run(id, name, stats.mean, recent.value, zScore, severity);
    return [{ expected: stats.mean, actual: recent.value, deviation: zScore, severity }];
  }

  generateReport(type: "daily" | "weekly" | "monthly", period: string): string {
    const id = `rpt_${Date.now().toString(36)}`;
    const metrics = this.db.prepare("SELECT name, AVG(value) as avg, MIN(value) as min, MAX(value) as max, COUNT(*) as samples FROM kpi_metrics WHERE created_at LIKE ? GROUP BY name").all(`${period}%`);
    const anomalyCount = (this.db.prepare("SELECT COUNT(*) as c FROM anomalies WHERE created_at LIKE ?").get(`${period}%`) as any).c;
    const content = JSON.stringify({ metrics, anomalyCount, generatedAt: new Date().toISOString() });
    this.db.prepare("INSERT INTO reports (id,title,type,period,content_json) VALUES (?,?,?,?,?)").run(id, `${type} Report - ${period}`, type, period, content);
    return id;
  }

  createDashboard(name: string, widgets: any[], owner: string): string {
    const id = `dash_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO dashboards (id,name,widgets_json,owner) VALUES (?,?,?,?)").run(id, name, JSON.stringify(widgets), owner);
    return id;
  }

  getKPISummary(): Record<string, { latest: number; avg: number; trend: string }> {
    const names = this.db.prepare("SELECT DISTINCT name FROM kpi_metrics").all() as any[];
    const result: Record<string, any> = {};
    for (const { name } of names) {
      const latest = (this.db.prepare("SELECT value FROM kpi_metrics WHERE name=? ORDER BY created_at DESC LIMIT 1").get(name) as any)?.value || 0;
      const avg = (this.db.prepare("SELECT AVG(value) as a FROM kpi_metrics WHERE name=? AND created_at > datetime('now','-7 days')").get(name) as any)?.a || 0;
      const prev = (this.db.prepare("SELECT AVG(value) as a FROM kpi_metrics WHERE name=? AND created_at BETWEEN datetime('now','-14 days') AND datetime('now','-7 days')").get(name) as any)?.a || 0;
      result[name] = { latest, avg: Math.round(avg * 100) / 100, trend: avg > prev ? "up" : avg < prev ? "down" : "stable" };
    }
    return result;
  }

  getStats(): { metrics: number; reports: number; anomalies: number; dashboards: number; uniqueKPIs: number } {
    const m = (this.db.prepare("SELECT COUNT(*) as c FROM kpi_metrics").get() as any).c;
    const r = (this.db.prepare("SELECT COUNT(*) as c FROM reports").get() as any).c;
    const a = (this.db.prepare("SELECT COUNT(*) as c FROM anomalies").get() as any).c;
    const d = (this.db.prepare("SELECT COUNT(*) as c FROM dashboards").get() as any).c;
    const u = (this.db.prepare("SELECT COUNT(DISTINCT name) as c FROM kpi_metrics").get() as any).c;
    return { metrics: m, reports: r, anomalies: a, dashboards: d, uniqueKPIs: u };
  }
}
