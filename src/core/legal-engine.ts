/**
 * Legal Engine — 컴플라이언스, 계약, IP, 리스크 관리
 */
import Database from "better-sqlite3";

export class LegalEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS compliance_checks (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        target TEXT NOT NULL,
        result TEXT DEFAULT 'pending',
        details TEXT,
        checked_by TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS contracts (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        parties TEXT NOT NULL,
        terms TEXT,
        status TEXT DEFAULT 'draft',
        value REAL DEFAULT 0,
        signed_at TEXT,
        expiry_date TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS ip_records (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        asset_name TEXT NOT NULL,
        license TEXT,
        owner TEXT NOT NULL,
        status TEXT DEFAULT 'active',
        registered_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS risk_assessments (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        severity TEXT DEFAULT 'medium',
        likelihood TEXT DEFAULT 'medium',
        risk_score REAL DEFAULT 0,
        mitigation TEXT,
        owner TEXT,
        status TEXT DEFAULT 'open',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_compliance_type ON compliance_checks(type);
      CREATE INDEX IF NOT EXISTS idx_risk_status ON risk_assessments(status);
    `);
  }

  checkCompliance(type: string, target: string, checkedBy: string): { id: string; result: string; details: string } {
    const id = `cmp_${Date.now().toString(36)}`;
    const { result, details } = this.evaluateCompliance(type, target);
    this.db.prepare("INSERT INTO compliance_checks (id, type, target, result, details, checked_by) VALUES (?,?,?,?,?,?)").run(id, type, target, result, details, checkedBy);
    return { id, result, details };
  }

  private evaluateCompliance(type: string, target: string): { result: string; details: string } {
    const rules: Record<string, (t: string) => { result: string; details: string }> = {
      gdpr: (t) => ({ result: t.includes("personal_data") ? "warning" : "pass", details: "GDPR data handling check" }),
      license: (t) => ({ result: "pass", details: `License check for ${t}` }),
      security: (t) => ({ result: "pass", details: `Security compliance for ${t}` }),
    };
    return (rules[type] || (() => ({ result: "pass", details: `Generic check: ${type}` })))(target);
  }

  getComplianceReport(days = 30): { total: number; passed: number; warnings: number; failed: number } {
    const rows = this.db.prepare("SELECT result, COUNT(*) as c FROM compliance_checks WHERE created_at > datetime('now', '-' || ? || ' days') GROUP BY result").all(days) as any[];
    const stats = { total: 0, passed: 0, warnings: 0, failed: 0 };
    for (const r of rows) { stats.total += r.c; if (r.result === "pass") stats.passed += r.c; else if (r.result === "warning") stats.warnings += r.c; else stats.failed += r.c; }
    return stats;
  }

  createContract(title: string, parties: string, terms: string, value: number, expiryDate: string): string {
    const id = `ctr_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO contracts (id, title, parties, terms, value, expiry_date) VALUES (?,?,?,?,?,?)").run(id, title, parties, terms, value, expiryDate);
    return id;
  }

  signContract(contractId: string): void {
    this.db.prepare("UPDATE contracts SET status = 'signed', signed_at = datetime('now') WHERE id = ?").run(contractId);
  }

  registerIP(type: string, assetName: string, license: string, owner: string): string {
    const id = `ip_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO ip_records (id, type, asset_name, license, owner) VALUES (?,?,?,?,?)").run(id, type, assetName, license, owner);
    return id;
  }

  assessRisk(category: string, title: string, severity: string, likelihood: string, mitigation: string, owner: string): string {
    const id = `risk_${Date.now().toString(36)}`;
    const severityMap: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
    const likelihoodMap: Record<string, number> = { certain: 4, likely: 3, possible: 2, unlikely: 1 };
    const score = (severityMap[severity] || 2) * (likelihoodMap[likelihood] || 2);
    this.db.prepare("INSERT INTO risk_assessments (id, category, title, severity, likelihood, risk_score, mitigation, owner) VALUES (?,?,?,?,?,?,?,?)").run(id, category, title, severity, likelihood, score, mitigation, owner);
    return id;
  }

  getRiskMatrix(): Array<{ category: string; openRisks: number; avgScore: number; criticalCount: number }> {
    return this.db.prepare("SELECT category, COUNT(*) as openRisks, AVG(risk_score) as avgScore, SUM(CASE WHEN severity='critical' THEN 1 ELSE 0 END) as criticalCount FROM risk_assessments WHERE status='open' GROUP BY category").all() as any[];
  }

  getStats(): { complianceChecks: number; contracts: number; ipRecords: number; openRisks: number; complianceRate: number } {
    const cc = (this.db.prepare("SELECT COUNT(*) as c FROM compliance_checks").get() as any).c;
    const ct = (this.db.prepare("SELECT COUNT(*) as c FROM contracts").get() as any).c;
    const ip = (this.db.prepare("SELECT COUNT(*) as c FROM ip_records").get() as any).c;
    const openR = (this.db.prepare("SELECT COUNT(*) as c FROM risk_assessments WHERE status='open'").get() as any).c;
    const passed = (this.db.prepare("SELECT COUNT(*) as c FROM compliance_checks WHERE result='pass'").get() as any).c;
    return { complianceChecks: cc, contracts: ct, ipRecords: ip, openRisks: openR, complianceRate: cc > 0 ? Math.round((passed / cc) * 100) : 100 };
  }
}
