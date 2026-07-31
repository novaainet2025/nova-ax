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
        expires_at TEXT,
        embedding BLOB,
        embedding_model TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_memory_type ON memories(type);
      CREATE INDEX IF NOT EXISTS idx_memory_importance ON memories(importance DESC);

      CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(
        content, tags, source, id UNINDEXED
      );
    `);

    // CREATE TABLE IF NOT EXISTS does not evolve databases created by older
    // versions. Add embedding storage in place while preserving every row.
    const columns = new Set(
      (this.db.prepare("PRAGMA table_info(memories)").all() as Array<{ name: string }>)
        .map(column => column.name)
    );
    if (!columns.has("embedding")) {
      this.db.exec("ALTER TABLE memories ADD COLUMN embedding BLOB");
    }
    if (!columns.has("embedding_model")) {
      this.db.exec("ALTER TABLE memories ADD COLUMN embedding_model TEXT");
    }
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
    const withEmb = (this.db.prepare("SELECT COUNT(*) as c FROM memories WHERE embedding IS NOT NULL").get() as any)?.c || 0;
    return {
      totalMemories: total,
      byType: Object.fromEntries(byType.map(r => [r.type, r.c])),
      withEmbedding: withEmb,
    };
  }

  // ─── Embedding (자체 TF 벡터 — 외부 API 의존 없음) ──────────────
  /** 한국어/영어 혼합: 단어 + 음절 ngram(2~3) 합성으로 다국어 fuzzy 매칭 강화 */
  private tokenize(text: string): string[] {
    const norm = text.toLowerCase().replace(/[^\w\sㄱ-ㅎ가-힣]/g, " ");
    const words = norm.split(/\s+/).filter(w => w.length >= 2);
    const ngrams: string[] = [];
    for (const w of words) {
      // 한국어 음절 또는 영어 문자열에서 2-gram / 3-gram 생성
      if (w.length <= 6) ngrams.push(w);
      for (let i = 0; i < w.length - 1; i++) ngrams.push("_" + w.slice(i, i + 2));
      if (w.length >= 4) for (let i = 0; i < w.length - 2; i++) ngrams.push("__" + w.slice(i, i + 3));
    }
    return [...words, ...ngrams];
  }

  private termFreq(tokens: string[]): Record<string, number> {
    const tf: Record<string, number> = {};
    for (const t of tokens) tf[t] = (tf[t] || 0) + 1;
    const total = tokens.length || 1;
    for (const k in tf) tf[k] = tf[k] / total;
    return tf;
  }

  private cosine(a: Record<string, number>, b: Record<string, number>): number {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    let dot = 0, magA = 0, magB = 0;
    for (const k of keys) {
      const va = a[k] || 0, vb = b[k] || 0;
      dot += va * vb;
      magA += va * va;
      magB += vb * vb;
    }
    return magA && magB ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0;
  }

  private parseStoredTermFreq(raw: Buffer | string, content: string): Record<string, number> {
    try {
      const parsed = JSON.parse(raw.toString());
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

      const source =
        parsed.tf && typeof parsed.tf === "object" && !Array.isArray(parsed.tf)
          ? parsed.tf
          : Array.isArray(parsed.vector)
            ? this.termFreq(this.tokenize(content))
            : parsed;

      return Object.fromEntries(
        Object.entries(source).filter((entry): entry is [string, number] =>
          typeof entry[1] === "number" && Number.isFinite(entry[1])
        )
      );
    } catch {
      return {};
    }
  }

  /** OpenAI text-embedding-3-small (1536 dim) — env OPENAI_API_KEY 필요 */
  private async fetchOpenAIEmbedding(text: string): Promise<number[] | null> {
    const key = process.env.OPENAI_API_KEY;
    if (!key) return null;
    try {
      const res = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
        body: JSON.stringify({ model: "text-embedding-3-small", input: text.slice(0, 8000) }),
      });
      if (!res.ok) return null;
      const data = await res.json() as any;
      return data?.data?.[0]?.embedding || null;
    } catch { return null; }
  }

  /** memory 저장 시 embedding 계산 + BLOB 저장 (OpenAI 우선, fallback TF) */
  async computeAndStoreEmbeddingAsync(id: string, content: string): Promise<{ model: string; dim: number }> {
    const openai = await this.fetchOpenAIEmbedding(content);
    if (openai) {
      const tf = this.termFreq(this.tokenize(content));
      const blob = Buffer.from(JSON.stringify({ vector: openai, tf }));
      try {
        this.db.prepare("UPDATE memories SET embedding = ?, embedding_model = ? WHERE id = ?")
          .run(blob, "openai-text-embedding-3-small", id);
      } catch {}
      return { model: "openai-text-embedding-3-small", dim: openai.length };
    }
    // fallback to TF
    const tf = this.termFreq(this.tokenize(content));
    const blob = Buffer.from(JSON.stringify(tf));
    try {
      this.db.prepare("UPDATE memories SET embedding = ?, embedding_model = ? WHERE id = ?").run(blob, "tf-v2-ngram", id);
    } catch {}
    return { model: "tf-v2-ngram", dim: Object.keys(tf).length };
  }

  /** Sync 버전 (호환): TF 벡터만 사용 */
  computeAndStoreEmbedding(id: string, content: string, model = "tf-v2-ngram"): void {
    const tf = this.termFreq(this.tokenize(content));
    const blob = Buffer.from(JSON.stringify(tf));
    try {
      this.db.prepare("UPDATE memories SET embedding = ?, embedding_model = ? WHERE id = ?").run(blob, model, id);
    } catch { /* embedding 컬럼 없으면 무시 */ }
  }

  /** embedding 기반 recall (cosine 유사도) — 기존 recall()과 hybrid */
  recallWithEmbedding(query: string, limit = 10): Array<MemoryEntry & { similarity: number }> {
    const qTf = this.termFreq(this.tokenize(query));
    let rows: any[];
    try {
      rows = this.db.prepare("SELECT * FROM memories WHERE embedding IS NOT NULL").all() as any[];
    } catch { rows = []; }

    if (rows.length === 0) {
      // embedding 데이터 없으면 일반 recall로 fallback
      return this.recall({ query, limit }).map(m => ({ ...m, similarity: 0 }));
    }

    const scored = rows.map(r => {
      const memTf = this.parseStoredTermFreq(r.embedding, r.content);
      return { row: r, similarity: this.cosine(qTf, memTf) };
    }).filter(s => s.similarity > 0)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);

    // 접근 카운터 증가
    for (const s of scored) {
      this.db.prepare("UPDATE memories SET access_count = access_count + 1, last_accessed_at = datetime('now') WHERE id = ?").run(s.row.id);
    }

    return scored.map(s => ({
      id: s.row.id, type: s.row.type, content: s.row.content, source: s.row.source,
      tags: JSON.parse(s.row.tags), importance: s.row.importance, accessCount: s.row.access_count,
      createdAt: s.row.created_at, lastAccessedAt: s.row.last_accessed_at, expiresAt: s.row.expires_at,
      similarity: Number(s.similarity.toFixed(4)),
    }));
  }

  /** 모든 memory에 embedding 일괄 계산 (기존 데이터 활성화) */
  reindexEmbeddings(): { processed: number } {
    let rows: any[];
    try { rows = this.db.prepare("SELECT id, content FROM memories WHERE embedding IS NULL").all() as any[]; }
    catch { return { processed: 0 }; }
    let n = 0;
    for (const r of rows) {
      this.computeAndStoreEmbedding(r.id, r.content);
      n++;
    }
    return { processed: n };
  }
}
