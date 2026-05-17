/**
 * DB 유지보수 엔진 — 자동 정리, 아카이빙, 최적화
 */

import type Database from "better-sqlite3";

export interface MaintenanceResult {
  archivedActivities: number;
  cleanedMemories: number;
  vacuumDone: boolean;
  integrityOk: boolean;
  dbSizeBytes: number;
  timestamp: string;
}

export class DBMaintenance {
  private db: Database.Database;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastResult: MaintenanceResult | null = null;
  private readonly retentionDays: number;

  constructor(db: Database.Database, retentionDays = 30) {
    this.db = db;
    this.retentionDays = retentionDays;

    // 아카이브 테이블 생성
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS activity_archive (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        action TEXT NOT NULL,
        description TEXT NOT NULL,
        result TEXT,
        duration INTEGER,
        archived_at TEXT DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_archive_timestamp ON activity_archive(timestamp DESC);
    `);
  }

  /** 자동 유지보수 시작 (기본 6시간 간격) */
  startAutoMaintenance(intervalMs = 6 * 3600_000) {
    this.timer = setInterval(() => this.run(), intervalMs);
    // 시작 1분 후 첫 실행
    setTimeout(() => this.run(), 60_000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  /** 전체 유지보수 실행 */
  run(): MaintenanceResult {
    const result: MaintenanceResult = {
      archivedActivities: 0,
      cleanedMemories: 0,
      vacuumDone: false,
      integrityOk: false,
      dbSizeBytes: 0,
      timestamp: new Date().toISOString(),
    };

    try {
      // 1. 오래된 활동 로그 아카이빙
      result.archivedActivities = this.archiveOldActivities();

      // 2. 만료 메모리 정리
      result.cleanedMemories = this.cleanExpiredMemories();

      // 3. DB 무결성 체크
      const integrity = this.db.pragma("integrity_check") as any[];
      result.integrityOk = integrity[0]?.integrity_check === "ok";

      // 4. WAL 체크포인트
      this.db.pragma("wal_checkpoint(TRUNCATE)");

      // 5. DB 크기 조회
      const pageCount = (this.db.pragma("page_count") as any[])[0]?.page_count || 0;
      const pageSize = (this.db.pragma("page_size") as any[])[0]?.page_size || 4096;
      result.dbSizeBytes = pageCount * pageSize;

      result.vacuumDone = true;
    } catch (e: any) {
      console.error(`[DB Maintenance] Error: ${e.message}`);
    }

    this.lastResult = result;
    return result;
  }

  /** 오래된 활동 로그를 아카이브 테이블로 이동 */
  private archiveOldActivities(): number {
    const cutoff = new Date(Date.now() - this.retentionDays * 86400_000).toISOString();

    const moveStmt = this.db.prepare(`
      INSERT OR IGNORE INTO activity_archive (id, timestamp, agent_id, agent_name, action, description, result, duration)
      SELECT id, timestamp, agent_id, agent_name, action, description, result, duration
      FROM activity_log WHERE timestamp < ?
    `);
    const deleteStmt = this.db.prepare("DELETE FROM activity_log WHERE timestamp < ?");

    const tx = this.db.transaction(() => {
      moveStmt.run(cutoff);
      const r = deleteStmt.run(cutoff);
      return r.changes;
    });

    return tx();
  }

  /** 만료 메모리 정리 */
  private cleanExpiredMemories(): number {
    try {
      const r = this.db.prepare("DELETE FROM memories WHERE expires_at IS NOT NULL AND expires_at < datetime('now')").run();
      return r.changes;
    } catch {
      return 0; // memories 테이블이 없을 수 있음
    }
  }

  /** 아카이브 통계 */
  getArchiveStats() {
    try {
      const archived = (this.db.prepare("SELECT COUNT(*) as c FROM activity_archive").get() as any)?.c || 0;
      const active = (this.db.prepare("SELECT COUNT(*) as c FROM activity_log").get() as any)?.c || 0;
      return { activeRecords: active, archivedRecords: archived, retentionDays: this.retentionDays };
    } catch {
      return { activeRecords: 0, archivedRecords: 0, retentionDays: this.retentionDays };
    }
  }

  getLastResult(): MaintenanceResult | null { return this.lastResult; }

  getStats() {
    const archive = this.getArchiveStats();
    return {
      ...archive,
      lastMaintenance: this.lastResult?.timestamp || null,
      integrityOk: this.lastResult?.integrityOk ?? null,
      dbSizeBytes: this.lastResult?.dbSizeBytes ?? 0,
    };
  }
}
