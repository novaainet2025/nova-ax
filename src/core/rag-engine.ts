import crypto from "crypto";
/**
 * B7: RAG Engine — 문서 인제스트 + 검색
 */
import Database from "better-sqlite3";

export interface DocChunk {
  id: string;
  source: string;
  content: string;
  embedding?: number[];
  metadata: Record<string, string>;
}

export class RAGEngine {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        content TEXT NOT NULL,
        chunk_index INTEGER DEFAULT 0,
        metadata TEXT DEFAULT '{}',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS docs_fts USING fts5(content, source, id UNINDEXED);
    `);
  }

  ingest(source: string, content: string, chunkSize = 500): number {
    const chunks = this.chunk(content, chunkSize);
    const insert = this.db.prepare("INSERT INTO documents (id,source,content,chunk_index,metadata) VALUES (?,?,?,?,?)");
    const insertFts = this.db.prepare("INSERT INTO docs_fts (id,source,content) VALUES (?,?,?)");
    const tx = this.db.transaction(() => {
      for (let i = 0; i < chunks.length; i++) {
        const id = `doc_${crypto.randomUUID()}`;
        insert.run(id, source, chunks[i], i, JSON.stringify({ source }));
        insertFts.run(id, source, chunks[i]);
      }
    });
    tx();
    return chunks.length;
  }

  search(query: string, limit = 5): DocChunk[] {
    const rows = this.db.prepare(
      "SELECT d.* FROM docs_fts f JOIN documents d ON f.id = d.id WHERE docs_fts MATCH ? ORDER BY rank LIMIT ?"
    ).all(query.replace(/[^a-zA-Z0-9가-힣\s]/g, " ").split(/\s+/).filter(w => w.length > 1).map(w => `"${w}"`).join(" OR ") || "empty", limit) as any[];
    return rows.map(r => ({ id: r.id, source: r.source, content: r.content, metadata: JSON.parse(r.metadata) }));
  }

  augment(query: string): string {
    const results = this.search(query, 3);
    if (results.length === 0) return "";
    return `[RAG Context]\n${results.map(r => `Source: ${r.source}\n${r.content}`).join("\n---\n")}`;
  }

  getStats(): { totalDocs: number; totalChunks: number } {
    const r = this.db.prepare("SELECT COUNT(DISTINCT source) as docs, COUNT(*) as chunks FROM documents").get() as any;
    return { totalDocs: r.docs, totalChunks: r.chunks };
  }

  private chunk(text: string, size: number): string[] {
    const chunks: string[] = [];
    const lines = text.split("\n");
    let current = "";
    for (const line of lines) {
      if (current.length + line.length > size && current.length > 0) {
        chunks.push(current.trim());
        current = "";
      }
      current += line + "\n";
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks;
  }
}
