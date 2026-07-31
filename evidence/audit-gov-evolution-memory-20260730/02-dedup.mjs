/**
 * Chartered stewardship work for team_gov-evolution-memory:
 * "공용 지식의 단일 출처 ... 중복제거 ... 검색성과".
 *
 * Collapses byte-identical document chunks to a single canonical row (the earliest
 * ingested one) and keeps the manually-maintained docs_fts index in sync.
 * Transactional; aborts and rolls back if any invariant fails.
 */
import Database from "better-sqlite3";
import { writeFileSync } from "fs";

const DB = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";
const db = new Database(DB);
const startedAt = new Date().toISOString();

const before = db.prepare("SELECT COUNT(*) total, COUNT(DISTINCT content) uniq FROM documents").get();

// Losers = every copy except the earliest-ingested row of each identical-content group.
const losers = db.prepare(`
  SELECT id, source, created_at FROM documents
  WHERE rowid NOT IN (SELECT MIN(rowid) FROM documents GROUP BY content)`).all();

const delDoc = db.prepare("DELETE FROM documents WHERE id = ?");
const delFts = db.prepare("DELETE FROM docs_fts WHERE id = ?");

const result = db.transaction(() => {
  let docsDeleted = 0, ftsDeleted = 0;
  for (const row of losers) {
    docsDeleted += delDoc.run(row.id).changes;
    ftsDeleted += delFts.run(row.id).changes;
  }
  const after = db.prepare("SELECT COUNT(*) total, COUNT(DISTINCT content) uniq FROM documents").get();
  const fts = db.prepare("SELECT COUNT(*) n FROM docs_fts").get().n;
  const joinable = db.prepare("SELECT COUNT(*) n FROM docs_fts f JOIN documents d ON f.id=d.id").get().n;

  // Invariants: no knowledge lost, no duplicates left, index exactly in sync.
  const invariants = [
    ["distinct content preserved", after.uniq === before.uniq],
    ["no duplicate rows remain", after.total === after.uniq],
    ["row count equals distinct baseline", after.total === before.uniq],
    ["fts row count matches documents", fts === after.total],
    ["every fts row joins a document", joinable === after.total],
  ];
  const broken = invariants.filter(([, ok]) => !ok).map(([label]) => label);
  if (broken.length) throw new Error("ROLLBACK - invariant violated: " + broken.join("; "));

  return { docsDeleted, ftsDeleted, after, fts, joinable, invariants };
})();

const report = {
  startedAt, finishedAt: new Date().toISOString(),
  before, plannedDeletions: losers.length,
  docsDeleted: result.docsDeleted, ftsDeleted: result.ftsDeleted,
  after: result.after, docsFtsRows: result.fts, ftsJoinable: result.joinable,
  invariants: Object.fromEntries(result.invariants),
  deletedIds: losers.map(r => r.id),
  integrityCheck: db.prepare("PRAGMA integrity_check").get().integrity_check,
};
writeFileSync(new URL("./dedup-run.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ ...report, deletedIds: `${losers.length} ids (see dedup-run.json)` }, null, 2));
