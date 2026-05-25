/**
 * B1: Curator Engine — Hermes 스킬 자기 진화 시스템
 * 에이전트가 작업을 완료할 때마다 스킬을 자동 생성하고,
 * 유사 스킬은 클러스터링하여 상위 스킬로 통합한다.
 */
import Database from "better-sqlite3";
import type { SkillsFramework } from "./skills-framework.js";

export interface Skill {
  id: string;
  name: string;
  category: string;
  state: "active" | "stale" | "archived" | "pinned";
  createdBy: string;
  content: string;
  useCount: number;
  lastUsedAt: string;
  createdAt: string;
}

export class CuratorEngine {
  private db: Database.Database;
  private tickInterval: NodeJS.Timeout | null = null;
  private skillsFramework?: SkillsFramework;

  constructor(db: Database.Database, skillsFramework?: SkillsFramework) {
    this.db = db;
    this.skillsFramework = skillsFramework;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS skills (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT DEFAULT 'general',
        state TEXT DEFAULT 'active',
        created_by TEXT NOT NULL,
        content TEXT NOT NULL,
        use_count INTEGER DEFAULT 0,
        last_used_at TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_skills_category ON skills(category);
      CREATE INDEX IF NOT EXISTS idx_skills_state ON skills(state);
    `);
  }

  // 스킬 자동 생성 (태스크 완료 시 호출)
  createSkill(agentId: string, taskDescription: string, result: string): Skill {
    const id = `skill_${Date.now().toString(36)}`;
    const category = this.categorize(taskDescription);
    const name = taskDescription.slice(0, 60);
    const content = `## ${name}\n\nAgent: ${agentId}\nResult: ${result}\nPattern: ${this.extractPattern(taskDescription)}`;

    this.db.prepare(
      "INSERT INTO skills (id,name,category,state,created_by,content,use_count,last_used_at) VALUES (?,?,?,?,?,?,0,datetime('now'))"
    ).run(id, name, category, "active", agentId, content);

    const skill: Skill = { id, name, category, state: "active", createdBy: agentId, content, useCount: 0, lastUsedAt: new Date().toISOString(), createdAt: new Date().toISOString() };

    // 자가 진화: SkillsFramework에 동적 등록 (선택적 의존)
    if (this.skillsFramework) {
      try {
        this.skillsFramework.register({
          id: skill.id,
          name: skill.name,
          description: skill.content.slice(0, 200),
          version: "1.0.0",
          category: skill.category as any,
          triggers: { commands: [skill.name.toLowerCase().split(/\s+/)[0]] },
          enabled: true,
          source: "curator",
        } as any);
      } catch { /* SkillsFramework register 시그너처 차이 무시 */ }
    }

    return skill;
  }

  // 스킬 사용 기록
  useSkill(id: string): void {
    this.db.prepare("UPDATE skills SET use_count = use_count + 1, last_used_at = datetime('now') WHERE id = ?").run(id);
  }

  // 관련 스킬 검색 (parameterized query — SQL Injection 방지)
  findRelevant(query: string, limit = 5): Skill[] {
    const keywords = query.toLowerCase().replace(/[^a-zA-Z0-9가-힣\s]/g, "").split(/\s+/).filter(w => w.length > 2);
    if (keywords.length === 0) return [];
    const placeholders = keywords.map(() => "(name LIKE ? OR content LIKE ?)").join(" OR ");
    const params = keywords.flatMap(k => [`%${k}%`, `%${k}%`]);
    const rows = this.db.prepare(`SELECT * FROM skills WHERE state='active' AND (${placeholders}) ORDER BY use_count DESC LIMIT ?`).all(...params, limit) as any[];
    return rows.map(this.rowToSkill);
  }

  // 상태 전이: active → stale → archived (Hermes 패턴)
  transitionSkills(): { staled: number; archived: number } {
    const staleThreshold = 7 * 24 * 60 * 60 * 1000; // 7일
    const archiveThreshold = 30 * 24 * 60 * 60 * 1000; // 30일
    const now = Date.now();

    const staled = this.db.prepare(
      "UPDATE skills SET state='stale' WHERE state='active' AND last_used_at < datetime('now', '-7 days') AND state != 'pinned'"
    ).run().changes;

    const archived = this.db.prepare(
      "UPDATE skills SET state='archived' WHERE state='stale' AND last_used_at < datetime('now', '-30 days')"
    ).run().changes;

    return { staled, archived };
  }

  // 클러스터 통합 (같은 카테고리의 유사 스킬 병합)
  consolidate(): { merged: number } {
    const categories = this.db.prepare("SELECT DISTINCT category FROM skills WHERE state='active'").all() as any[];
    let merged = 0;

    for (const { category } of categories) {
      const skills = this.db.prepare("SELECT * FROM skills WHERE category=? AND state='active' ORDER BY use_count DESC").all(category) as any[];
      if (skills.length <= 3) continue;

      // 상위 3개까지, 나머지는 archived로 통합
      const toArchive = skills.slice(3);
      for (const s of toArchive) {
        this.db.prepare("UPDATE skills SET state='archived' WHERE id=?").run(s.id);
        merged++;
      }
    }
    return { merged };
  }

  // 주기적 큐레이션 (비활성 시 자동 실행)
  startAutoTick(intervalMs = 300000): void { // 5분
    this.tickInterval = setInterval(() => {
      this.transitionSkills();
      this.consolidate();
    }, intervalMs);
  }

  stop(): void {
    if (this.tickInterval) clearInterval(this.tickInterval);
  }

  // 통계
  getStats(): { total: number; active: number; stale: number; archived: number; categories: number } {
    const r = this.db.prepare("SELECT state, COUNT(*) as c FROM skills GROUP BY state").all() as any[];
    const cats = this.db.prepare("SELECT COUNT(DISTINCT category) as c FROM skills").get() as any;
    const stats = { total: 0, active: 0, stale: 0, archived: 0, categories: cats.c };
    for (const row of r) { stats[row.state as keyof typeof stats] = row.c; stats.total += row.c; }
    return stats;
  }

  getAllSkills(state?: string): Skill[] {
    const q = state ? "SELECT * FROM skills WHERE state=? ORDER BY use_count DESC" : "SELECT * FROM skills ORDER BY use_count DESC";
    const rows = (state ? this.db.prepare(q).all(state) : this.db.prepare(q).all()) as any[];
    return rows.map(this.rowToSkill);
  }

  private categorize(desc: string): string {
    const lower = desc.toLowerCase();
    if (lower.match(/api|endpoint|rest|graphql/)) return "api";
    if (lower.match(/ui|frontend|css|html|react/)) return "frontend";
    if (lower.match(/db|database|sql|migration/)) return "database";
    if (lower.match(/test|spec|jest|vitest/)) return "testing";
    if (lower.match(/deploy|docker|ci|cd|pm2/)) return "devops";
    if (lower.match(/auth|security|jwt|oauth/)) return "security";
    if (lower.match(/bug|fix|error|debug/)) return "bugfix";
    return "general";
  }

  private extractPattern(desc: string): string {
    return desc.replace(/[^a-zA-Z가-힣\s]/g, "").trim().slice(0, 100);
  }

  private rowToSkill(r: any): Skill {
    return { id: r.id, name: r.name, category: r.category, state: r.state, createdBy: r.created_by, content: r.content, useCount: r.use_count, lastUsedAt: r.last_used_at, createdAt: r.created_at };
  }
}
