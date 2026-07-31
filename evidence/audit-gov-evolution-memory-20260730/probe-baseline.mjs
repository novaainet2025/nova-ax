/**
 * Read-only ground-truth probe of team_gov-evolution-memory work in the NCO store
 * and of the knowledge/memory surfaces this team is chartered to steward.
 * Prints raw counts only -- no judgement, no targets.
 */
import Database from "better-sqlite3";

const NCO = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });
const AX = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const T = "team_gov-evolution-memory";
const out = {};

out.dbNow = NCO.prepare("SELECT datetime('now') AS n").get().n;

out.taskWindows = NCO.prepare(`
  SELECT CASE
           WHEN created_at >= datetime('now','-7 days')  THEN 'current_7d'
           WHEN created_at >= datetime('now','-14 days') THEN 'prior_7d'
           ELSE 'older' END AS win,
         status, COUNT(*) AS n
  FROM tasks WHERE team_id = ? GROUP BY 1,2 ORDER BY 1,2`).all(T);

out.reports = NCO.prepare(`
  SELECT report_date, report_slot, status, lateness_minutes, length(body_md) AS blen
  FROM work_reports WHERE team_id = ? ORDER BY report_date, report_slot`).all(T);

out.knowledge = {
  documents: AX.prepare("SELECT COUNT(*) n, COUNT(DISTINCT content) uniq FROM documents").get(),
  docsFts: AX.prepare("SELECT COUNT(*) n FROM docs_fts").get(),
  memories: AX.prepare("SELECT COUNT(*) n, COUNT(DISTINCT content) uniq FROM memories").get(),
  memoryFts: AX.prepare("SELECT COUNT(*) n FROM memory_fts").get(),
  docsNoSource: AX.prepare("SELECT COUNT(*) n FROM documents WHERE source IS NULL OR trim(source)=''").get(),
  memNoSource: AX.prepare("SELECT COUNT(*) n FROM memories WHERE source IS NULL OR trim(source)=''").get(),
};

console.log(JSON.stringify(out, null, 2));
