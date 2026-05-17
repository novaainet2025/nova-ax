/**
 * OpenClaw-style Memory System — 영속적 메모리 (벡터 스토어, Wiki, 세션 메모리)
 * RAGEngine을 확장하여 구조화된 메모리 관리
 */

import Database from "better-sqlite3";

export interface MemoryEntry {
  id: string;
  type: "fact" | "preference" | "context" | "conversation" | "knowledge" | "wiki";
  content: string;
  source: string;
  tags: string[];
  importance: number; // 0-1
  accessCount: number;
  createdAt: string;
  lastAccessedAt: string;
  expiresAt?: string;
}

export interface MemoryQuery {
  query: string;
  types?: MemoryEntry["type"][];
  tags?: string[];
  limit?: number;
  minImportance?: number;
}

export class MemorySystem {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.migrate();
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        content TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'manual',
        tags TEXT NOT NULL DEFAULT '[]',
        importance REAL NOT NULL DEFAULT 0.5,
        access_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_accessed_at TEXT NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_memory_type ON memories(type);
      CREATE INDEX IF NOT EXISTS idx_memory_importance ON memories(importance DESC);

      CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(
        content, tags, source, id UNINDEXED
      );
    `);
  }

  /** 메모리 저장 */
  store(entry: Omit<MemoryEntry, "id" | "accessCount" | "createdAt" | "lastAccessedAt">): string {
    const id = `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.db.prepare(`INSERT INTO memories (id, type, content, source, tags, importance, expires_at) VALUES (?,?,?,?,?,?,?)`)
      .run(id, entry.type, entry.content, entry.source, JSON.stringify(entry.tags), entry.importance, entry.expiresAt || null);
    this.db.prepare(`INSERT INTO memory_fts (content, tags, source, id) VALUES (?,?,?,?)`)
      .run(entry.content, entry.tags.join(" "), entry.source, id);
    return id;
  }

  /** 메모리 ���색 (FTS + 필터) */
  recall(query: MemoryQuery): MemoryEntry[] {
    const limit = query.limit || 10;
    let results: any[];

    if (query.query) {
      const keywords = query.query.replace(/[^\w\s]/g, " ").split(/\s+/).filter(w => w.length > 1);
      if (keywords.length === 0) return [];
      const ftsQuery = keywords.map(k => `"${k}"`).join(" OR ");
      const ftsIds = this.db.prepare(`SELECT id FROM memory_fts WHERE memory_fts MATCH ? LIMIT ?`).all(ftsQuery, limit * 2) as any[];
      if (ftsIds.length === 0) return [];
      const placeholders = ftsIds.map(() => "?").join(",");
      results = this.db.prepare(`SELECT * FROM memories WHERE id IN (${placeholders}) ORDER BY importance DESC LIMIT ?`).all(...ftsIds.map(r => r.id), limit) as any[];
    } else {
      results = this.db.prepare(`SELECT * FROM memories ORDER BY importance DESC, last_accessed_at DESC LIMIT ?`).all(limit) as any[];
    }

    // 필터 적용
    if (query.types) results = results.filter(r => query.types!.includes(r.type));
    if (query.tags) results = results.filter(r => { const t = JSON.parse(r.tags); return query.tags!.some(tag => t.includes(tag)); });
    if (query.minImportance) results = results.filter(r => r.importance >= query.minImportance!);

    // 접근 카운터 증가
    for (const r of results) {
      this.db.prepare(`UPDATE memories SET access_count = access_count + 1, last_accessed_at = datetime('now') WHERE id = ?`).run(r.id);
    }

    return results.map(r => ({
      id: r.id, type: r.type, content: r.content, source: r.source,
      tags: JSON.parse(r.tags), importance: r.importance, accessCount: r.access_count,
      createdAt: r.created_at, lastAccessedAt: r.last_accessed_at, expiresAt: r.expires_at,
    }));
  }

  /** 메모리 삭제 */
  forget(id: string): boolean {
    const r = this.db.prepare(`DELETE FROM memories WHERE id = ?`).run(id);
    this.db.prepare(`DELETE FROM memory_fts WHERE id = ?`).run(id);
    return r.changes > 0;
  }

  /** 만료된 메모리 정리 */
  cleanup(): number {
    const r = this.db.prepare(`DELETE FROM memories WHERE expires_at IS NOT NULL AND expires_at < datetime('now')`).run();
    return r.changes;
  }

  /** 중요도 감쇠 (오래 접근 안 한 메모리) */
  decay(daysThreshold = 30, factor = 0.9): number {
    const r = this.db.prepare(`UPDATE memories SET importance = importance * ? WHERE last_accessed_at < datetime('now', '-' || ? || ' days') AND importance > 0.1`)
      .run(factor, daysThreshold);
    return r.changes;
  }

  getStats() {
    const total = (this.db.prepare("SELECT COUNT(*) as c FROM memories").get() as any).c;
    const byType = this.db.prepare("SELECT type, COUNT(*) as c FROM memories GROUP BY type").all() as any[];
    return {
      totalMemories: total,
      byType: Object.fromEntries(byType.map(r => [r.type, r.c])),
    };
  }
}
