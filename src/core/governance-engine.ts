/**
 * Governance Engine — 정책, 감사, 리스크, 이사회 보고
 */
import Database from "better-sqlite3";

export class GovernanceEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS policies (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT DEFAULT 'general',
        rules_json TEXT DEFAULT '[]', enforced INTEGER DEFAULT 1, version INTEGER DEFAULT 1,
        created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS audit_trail (
        id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL,
        resource TEXT, result TEXT DEFAULT 'allowed', metadata_json TEXT DEFAULT '{}',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS risk_registry (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT, likelihood INTEGER DEFAULT 2,
        impact INTEGER DEFAULT 2, score INTEGER DEFAULT 4, mitigation TEXT,
        owner TEXT, status TEXT DEFAULT 'open',
        created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS board_reports (
        id TEXT PRIMARY KEY, period TEXT NOT NULL, sections_json TEXT DEFAULT '{}',
        generated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_trail(actor);
      CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_trail(created_at);
      CREATE INDEX IF NOT EXISTS idx_risk_status ON risk_registry(status);
    `);
  }

  createPolicy(name: string, category: string, rules: any[]): string {
    const id = `pol_${Date.now().toString(36)}`;
    this.db.prepare("INSERT INTO policies (id,name,category,rules_json) VALUES (?,?,?,?)").run(id, name, category, JSON.stringify(rules));
    return id;
  }

  evaluatePolicy(policyId: string, context: Record<string, any>): { allowed: boolean; violations: string[] } {
    const pol = this.db.prepare("SELECT rules_json, enforced FROM policies WHERE id=?").get(policyId) as any;
    if (!pol || !pol.enforced) return { allowed: true, violations: [] };
    const rules = JSON.parse(pol.rules_json);
    const violations: string[] = [];
    for (const rule of rules) {
      if (rule.type === "max" && context[rule.field] > rule.value) violations.push(`${rule.field} exceeds max ${rule.value}`);
      if (rule.type === "required" && !context[rule.field]) violations.push(`${rule.field} is required`);
      if (rule.type === "deny" && context[rule.field] === rule.value) violations.push(`${rule.field} value '${rule.value}' is denied`);
    }
    return { allowed: violations.length === 0, violations };
  }

  logAudit(actor: string, action: string, resource: string, result: string, metadata?: Record<string, any>): void {
    const id = `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.db.prepare("INSERT INTO audit_trail (id,actor,action,resource,result,metadata_json) VALUES (?,?,?,?,?,?)").run(id, actor, action, resource, result, JSON.stringify(metadata || {}));
  }

  getAuditTrail(filters?: { actor?: string; action?: string; days?: number }): any[] {
    let q = "SELECT * FROM audit_trail WHERE 1=1";
    const params: any[] = [];
    if (filters?.actor) { q += " AND actor=?"; params.push(filters.actor); }
    if (filters?.action) { q += " AND action=?"; params.push(filters.action); }
    if (filters?.days) { q += " AND created_at > datetime('now','-'||?||' days')"; params.push(filters.days); }
    q += " ORDER BY created_at DESC LIMIT 100";
    return this.db.prepare(q).all(...params);
  }

  registerRisk(title: string, category: string, likelihood: number, impact: number, mitigation: string, owner: string): string {
    const id = `risk_${Date.now().toString(36)}`;
    const score = likelihood * impact;
    this.db.prepare("INSERT INTO risk_registry (id,title,category,likelihood,impact,score,mitigation,owner) VALUES (?,?,?,?,?,?,?,?)").run(id, title, category, likelihood, impact, score, mitigation, owner);
    return id;
  }

  mitigateRisk(riskId: string): void {
    this.db.prepare("UPDATE risk_registry SET status='mitigated', updated_at=datetime('now') WHERE id=?").run(riskId);
  }

  getRiskMatrix(): { total: number; critical: number; high: number; medium: number; low: number } {
    const rows = this.db.prepare("SELECT CASE WHEN score>=12 THEN 'critical' WHEN score>=8 THEN 'high' WHEN score>=4 THEN 'medium' ELSE 'low' END as level, COUNT(*) as c FROM risk_registry WHERE status='open' GROUP BY level").all() as any[];
    const result = { total: 0, critical: 0, high: 0, medium: 0, low: 0 };
    for (const r of rows) { result[r.level as keyof typeof result] += r.c; result.total += r.c; }
    return result;
  }

  generateBoardReport(period: string): string {
    const id = `board_${Date.now().toString(36)}`;
    const risks = this.getRiskMatrix();
    const auditCount = (this.db.prepare("SELECT COUNT(*) as c FROM audit_trail WHERE created_at LIKE ?").get(`${period}%`) as any).c;
    const policyCount = (this.db.prepare("SELECT COUNT(*) as c FROM policies WHERE enforced=1").get() as any).c;
    const violations = (this.db.prepare("SELECT COUNT(*) as c FROM audit_trail WHERE result='denied' AND created_at LIKE ?").get(`${period}%`) as any).c;
    const sections = JSON.stringify({ risks, auditEvents: auditCount, activePolicies: policyCount, violations, generatedAt: new Date().toISOString() });
    this.db.prepare("INSERT INTO board_reports (id,period,sections_json) VALUES (?,?,?)").run(id, period, sections);
    return id;
  }

  getComplianceScore(): number {
    const verificationTable = this.db.prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='verification_runs'"
    ).get();
    if (verificationTable) {
      const scopeTable = this.db.prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='verification_scopes'"
      ).get();
      if (scopeTable) {
        const scoped = this.db.prepare(`
          WITH task_latest AS (
            SELECT company_id, team_id, task_id, status,
              ROW_NUMBER() OVER (
                PARTITION BY company_id, team_id, task_id ORDER BY created_at DESC, rowid DESC
              ) AS position
            FROM verification_runs
            WHERE created_at > datetime('now','-30 days')
          ),
          resolved AS (
            SELECT company_id, team_id, COUNT(*) as verified_tasks,
              SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) as unresolved_failures
            FROM task_latest
            WHERE position=1
            GROUP BY company_id, team_id
          )
          SELECT COUNT(*) AS total,
            SUM(CASE
              WHEN resolved.verified_tasks > 0 AND resolved.unresolved_failures = 0
              THEN 1 ELSE 0 END
            ) AS approved
          FROM verification_scopes scopes
          LEFT JOIN resolved
            ON resolved.company_id=scopes.company_id
            AND resolved.team_id=scopes.team_id
          WHERE scopes.active=1
        `).get() as any;
        return scoped.total > 0
          ? Math.round(((scoped.approved || 0) / scoped.total) * 100)
          : 0;
      }
      const verified = this.db.prepare(`
        WITH task_latest AS (
          SELECT company_id, team_id, task_id, status,
            ROW_NUMBER() OVER (
              PARTITION BY company_id, team_id, task_id ORDER BY created_at DESC, rowid DESC
            ) AS position
          FROM verification_runs
          WHERE created_at > datetime('now','-30 days')
        ),
        resolved AS (
          SELECT company_id, team_id, COUNT(*) as verified_tasks,
            SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) as unresolved_failures
          FROM task_latest
          WHERE position=1
          GROUP BY company_id, team_id
        )
        SELECT COUNT(*) AS total,
          SUM(CASE WHEN unresolved_failures = 0 THEN 1 ELSE 0 END) AS approved
        FROM resolved
      `).get() as any;
      // No inspected work means no evidence of compliance. Fail closed.
      if (!verified.total) return 0;
      return Math.round(((verified.approved || 0) / verified.total) * 100);
    }
    const total = (this.db.prepare("SELECT COUNT(*) as c FROM audit_trail WHERE created_at > datetime('now','-30 days')").get() as any).c;
    const allowed = (this.db.prepare("SELECT COUNT(*) as c FROM audit_trail WHERE result='allowed' AND created_at > datetime('now','-30 days')").get() as any).c;
    return total > 0 ? Math.round((allowed / total) * 100) : 0;
  }

  getStats(): { policies: number; auditEvents: number; openRisks: number; boardReports: number; complianceScore: number } {
    const p = (this.db.prepare("SELECT COUNT(*) as c FROM policies").get() as any).c;
    const a = (this.db.prepare("SELECT COUNT(*) as c FROM audit_trail").get() as any).c;
    const r = (this.db.prepare("SELECT COUNT(*) as c FROM risk_registry WHERE status='open'").get() as any).c;
    const b = (this.db.prepare("SELECT COUNT(*) as c FROM board_reports").get() as any).c;
    return { policies: p, auditEvents: a, openRisks: r, boardReports: b, complianceScore: this.getComplianceScore() };
  }
}
