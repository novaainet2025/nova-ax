/**
 * Baseline capture (read-only) of the knowledge surfaces owned by
 * team_gov-evolution-memory, taken BEFORE any stewardship remediation.
 */
import Database from "better-sqlite3";
import { writeFileSync } from "fs";

const AX = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const one = sql => AX.prepare(sql).get();

const docs = one("SELECT COUNT(*) total, COUNT(DISTINCT content) uniq FROM documents");
const mem = one("SELECT COUNT(*) total, COUNT(DISTINCT content) uniq FROM memories");
const baseline = {
  capturedAt: new Date().toISOString(),
  documents: { rows: docs.total, distinctContent: docs.uniq, redundantRows: docs.total - docs.uniq,
    redundancyPct: +(100 * (docs.total - docs.uniq) / docs.total).toFixed(2) },
  memories: { rows: mem.total, distinctContent: mem.uniq, redundantRows: mem.total - mem.uniq },
  docsFtsRows: one("SELECT COUNT(*) n FROM docs_fts").n,
  ftsJoinable: one("SELECT COUNT(*) n FROM docs_fts f JOIN documents d ON f.id=d.id").n,
  provenance: {
    documentsMissingSource: one("SELECT COUNT(*) n FROM documents WHERE source IS NULL OR trim(source)=''").n,
    memoriesMissingSource: one("SELECT COUNT(*) n FROM memories WHERE source IS NULL OR trim(source)=''").n,
  },
  duplicateGroups: AX.prepare(`
    SELECT source, COUNT(*) copies, MIN(created_at) firstSeen, MAX(created_at) lastSeen
    FROM documents GROUP BY content HAVING COUNT(*) > 1 ORDER BY copies DESC`).all(),
};
writeFileSync(new URL("./baseline.json", import.meta.url), JSON.stringify(baseline, null, 2) + "\n");
console.log(JSON.stringify(baseline, null, 2));
