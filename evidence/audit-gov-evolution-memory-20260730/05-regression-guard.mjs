/**
 * Regression guard. The dedup only counts as an improvement if nothing regressed:
 * every distinct piece of knowledge must survive, provenance coverage must not drop,
 * the search index must stay in sync, and live retrieval must still answer.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "fs";

const here = n => new URL(`./${n}`, import.meta.url).pathname;
const AX = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const baseline = JSON.parse(readFileSync(here("baseline.json"), "utf8"));

const docs = AX.prepare("SELECT COUNT(*) total, COUNT(DISTINCT content) uniq FROM documents").get();
const fts = AX.prepare("SELECT COUNT(*) n FROM docs_fts").get().n;
const joinable = AX.prepare("SELECT COUNT(*) n FROM docs_fts f JOIN documents d ON f.id=d.id").get().n;
const noSource = AX.prepare("SELECT COUNT(*) n FROM documents WHERE source IS NULL OR trim(source)=''").get().n;
const sources = AX.prepare("SELECT COUNT(DISTINCT source) n FROM documents").get().n;
const integrity = AX.prepare("PRAGMA integrity_check").get().integrity_check;
const memories = AX.prepare("SELECT COUNT(*) n FROM memories").get().n;

// Live retrieval through the running server, not just the file on disk.
let liveHits = 0, liveError = null;
try {
  const res = await fetch("http://localhost:6300/api/engines/rag/search?q=company&limit=5",
    { signal: AbortSignal.timeout(8000) });
  liveHits = (await res.json()).length;
} catch (e) { liveError = String(e); }

const checks = [
  ["no distinct knowledge lost", docs.uniq === baseline.documents.distinctContent],
  ["duplicate rows eliminated", docs.total - docs.uniq === 0],
  ["provenance coverage did not regress", noSource <= baseline.provenance.documentsMissingSource],
  ["all sources still represented", sources === 7],
  ["search index in sync with documents", fts === docs.total && joinable === docs.total],
  ["memories table untouched", memories === baseline.memories.rows],
  ["database integrity ok", integrity === "ok"],
  ["live retrieval still returns results", liveHits > 0],
];
const broken = checks.filter(([, ok]) => !ok).map(([n]) => n);

const out = {
  monitor: "optimization-regression-monitor",
  observedAt: new Date().toISOString(),
  regressionGuardPassed: broken.length === 0,
  baselineCapturedAt: baseline.capturedAt,
  observed: { documentRows: docs.total, distinctContent: docs.uniq, ftsRows: fts, ftsJoinable: joinable,
    documentsMissingSource: noSource, distinctSources: sources, memories, integrity, liveRetrievalHits: liveHits, liveError },
  checks: Object.fromEntries(checks),
  regressions: broken,
};
writeFileSync(here("regression-guard.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
process.exit(broken.length === 0 ? 0 : 1);
