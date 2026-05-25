/**
 * Infrastructure Engine — 서비스 헬스, 리소스, 장애 복구, 백업
 */
import Database from "better-sqlite3";

export class InfraEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS service_health (
        id TEXT PRIMARY KEY, service_name TEXT NOT NULL, port INTEGER,
        status TEXT DEFAULT 'unknown', response_time_ms INTEGER DEFAULT 0,
        checked_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS resource_usage (
        id TEXT PRIMARY KEY, metric TEXT NOT NULL, value REAL NOT NULL,
        unit TEXT DEFAULT '', created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS incidents (
        id TEXT PRIMARY KEY, service TEXT NOT NULL, severity TEXT DEFAULT 'medium',
        description TEXT NOT NULL, started_at TEXT DEFAULT (datetime('now')),
        resolved_at TEXT, root_cause TEXT, status TEXT DEFAULT 'active'
      );
      CREATE TABLE IF NOT EXISTS backups (
        id TEXT PRIMARY KEY, target TEXT NOT NULL, size_mb REAL DEFAULT 0,
        status TEXT DEFAULT 'pending', path TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_health_svc ON service_health(service_name);
      CREATE INDEX IF NOT EXISTS idx_incident_status ON incidents(status);
    `);
  }

  async checkHealth(serviceName: string, url: string, port: number): Promise<{ status: string; responseTime: number }> {
    const id = `hlth_${Date.now().toString(36)}`;
    const start = Date.now();
    let status = "down";
    let responseTime = 0;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      responseTime = Date.now() - start;
      status = res.ok ? "healthy" : "degraded";
    } catch { responseTime = Date.now() - start; status = "down"; }
    this.db.prepare("INSERT INTO service_health (id,service_name,port,status,response_time_ms) VALUES (?,?,?,?,?)").run(id, serviceName, port, status, responseTime);
    return { status, responseTime };
  }

  recordResourceUsage(metric: string, value: number, unit: string): void {
    const id = `res_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    this.db.prepare("INSERT INTO resource_usage (id,metric,value,unit) VALUES (?,?,?,?)").run(id, metric, value, unit);
  }

  reportIncident(service: string, severity: string, description: string): string {
    const id = `inc_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO incidents (id,service,severity,description) VALUES (?,?,?,?)").run(id, service, severity, description);
    return id;
  }

  resolveIncident(incidentId: string, rootCause: string): void {
    this.db.prepare("UPDATE incidents SET status='resolved', resolved_at=datetime('now'), root_cause=? WHERE id=?").run(rootCause, incidentId);
  }

  scheduleBackup(target: string): string {
    const id = `bkp_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO backups (id,target,status) VALUES (?,?,'scheduled')").run(id, target);
    return id;
  }

  completeBackup(backupId: string, sizeMb: number, path: string): void {
    this.db.prepare("UPDATE backups SET status='completed', size_mb=?, path=? WHERE id=?").run(sizeMb, path, backupId);
  }

  getUptimeReport(serviceName: string, days = 7): { checks: number; healthy: number; uptimePct: number; avgResponseMs: number } {
    const r = this.db.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status='healthy' THEN 1 ELSE 0 END) as healthy, AVG(response_time_ms) as avgMs FROM service_health WHERE service_name=? AND checked_at > datetime('now','-'||?||' days')").get(serviceName, days) as any;
    return { checks: r.total, healthy: r.healthy || 0, uptimePct: r.total > 0 ? Math.round((r.healthy / r.total) * 100) : 0, avgResponseMs: Math.round(r.avgMs || 0) };
  }

  getActiveIncidents(): any[] {
    return this.db.prepare("SELECT * FROM incidents WHERE status='active' ORDER BY started_at DESC").all();
  }

  getCostOptimization(): Array<{ metric: string; suggestion: string }> {
    const suggestions: Array<{ metric: string; suggestion: string }> = [];
    const highUsage = this.db.prepare("SELECT metric, AVG(value) as avg FROM resource_usage WHERE created_at > datetime('now','-1 day') GROUP BY metric HAVING avg > 80").all() as any[];
    for (const r of highUsage) {
      suggestions.push({ metric: r.metric, suggestion: `${r.metric} averaging ${Math.round(r.avg)}% — consider scaling or optimization` });
    }
    return suggestions;
  }

  getStats(): { services: number; activeIncidents: number; backups: number; avgUptime: number } {
    const svc = (this.db.prepare("SELECT COUNT(DISTINCT service_name) as c FROM service_health").get() as any).c;
    const inc = (this.db.prepare("SELECT COUNT(*) as c FROM incidents WHERE status='active'").get() as any).c;
    const bkp = (this.db.prepare("SELECT COUNT(*) as c FROM backups WHERE status='completed'").get() as any).c;
    const uptime = (this.db.prepare("SELECT AVG(CASE WHEN status='healthy' THEN 100.0 ELSE 0 END) as u FROM service_health WHERE checked_at > datetime('now','-7 days')").get() as any)?.u || 0;
    return { services: svc, activeIncidents: inc, backups: bkp, avgUptime: Math.round(uptime) };
  }
}
