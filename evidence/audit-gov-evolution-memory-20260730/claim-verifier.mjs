/**
 * Independent claim verifier. Re-parses work-report.md and re-derives every figure
 * from the NCO and Nova-AX databases. It never reads the generator's intermediate
 * JSON for the "current" side, so agreement means the report matches ground truth.
 * Exit 0 = PASS, 1 = FAIL. Takes an optional report path (used by the negative control).
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "fs";

const reportPath = process.argv[2] || new URL("./work-report.md", import.meta.url).pathname;
const outPath = process.argv[3] || new URL("./claim-verification.json", import.meta.url).pathname;
const md = readFileSync(reportPath, "utf8");

const NCO = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });
const AX = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const T = "team_gov-evolution-memory";

// --- ground truth, queried fresh -------------------------------------------
const taskTotal = NCO.prepare("SELECT COUNT(*) n FROM tasks WHERE team_id=?").get(T).n;
const failed = NCO.prepare("SELECT COUNT(*) n FROM tasks WHERE team_id=? AND status='failed'").get(T).n;
const completed = NCO.prepare("SELECT COUNT(*) n FROM tasks WHERE team_id=? AND status='completed'").get(T).n;
const reportRows = NCO.prepare("SELECT COUNT(*) n FROM work_reports WHERE team_id=?").get(T).n;
const submitted = NCO.prepare("SELECT COUNT(*) n FROM work_reports WHERE team_id=? AND status='submitted'").get(T).n;
const lateRows = NCO.prepare("SELECT COUNT(*) n FROM work_reports WHERE team_id=? AND COALESCE(lateness_minutes,0)>0").get(T).n;
const docs = AX.prepare("SELECT COUNT(*) total, COUNT(DISTINCT content) uniq FROM documents").get();
const fts = AX.prepare("SELECT COUNT(*) n FROM docs_fts").get().n;
const joinable = AX.prepare("SELECT COUNT(*) n FROM docs_fts f JOIN documents d ON f.id=d.id").get().n;
const noSource = AX.prepare("SELECT COUNT(*) n FROM documents WHERE source IS NULL OR trim(source)=''").get().n;
const integrity = AX.prepare("PRAGMA integrity_check").get().integrity_check;

// --- claims parsed back out of the artifact --------------------------------
const cell = (label, col) => {
  const row = md.split("\n").find(l => l.trim().startsWith(`| ${label} |`));
  if (!row) return null;
  const parts = row.split("|").map(s => s.trim()).filter(Boolean);
  const v = parts[col];
  return v == null ? null : Number(String(v).replace(/\*\*/g, "").replace("%", ""));
};
const num = re => { const m = md.match(re); return m ? Number(m[1].replace(/,/g, "")) : null; };

const checks = [
  ["task total row matches tasks table", cell("**합계**", 1), taskTotal],
  ["failed task count matches", cell("failed", 1), failed],
  ["completed task count matches", cell("completed", 1), completed],
  ["submitted report count matches", num(/제출 완료: \*\*(\d+)건\*\*/), submitted],
  ["total report count matches", num(/전체 \*\*(\d+)건\*\*/), reportRows],
  ["late report count matches", num(/지연 제출\(lateness > 0\): \*\*(\d+)건\*\*/), lateRows],
  ["post-state documents rows match", cell("documents 행 수", 2), docs.total],
  ["post-state distinct content matches", cell("고유 content 수", 2), docs.uniq],
  ["post-state redundant rows match", cell("중복 잉여 행", 2), docs.total - docs.uniq],
  ["post-state fts rows match", cell("docs_fts 행 수", 2), fts],
  ["post-state fts join matches", cell("fts↔documents 조인 성립 행", 2), joinable],
  ["missing-source count matches", cell("source 누락 문서", 1), noSource],
  ["deleted row count matches actual reduction", num(/삭제된 잉여 행: \*\*(\d+)건\*\*/), cell("documents 행 수", 1) - docs.total],
];

const results = checks.map(([name, claimed, actual]) => ({
  name, claimed, actual, pass: claimed !== null && claimed === actual,
}));
const extra = [
  { name: "integrity_check is ok", claimed: "ok", actual: integrity, pass: integrity === "ok" },
  { name: "no duplicate content remains", claimed: 0, actual: docs.total - docs.uniq, pass: docs.total === docs.uniq },
  { name: "fts index exactly in sync", claimed: docs.total, actual: joinable, pass: joinable === docs.total && fts === docs.total },
];
const all = [...results, ...extra];
const failures = all.filter(c => !c.pass);

const out = {
  verifier: "independent-claim-verifier",
  reportPath, observedAt: new Date().toISOString(),
  verdict: failures.length === 0 ? "PASS" : "FAIL",
  checksTotal: all.length, checksPassed: all.length - failures.length,
  checks: all,
};
writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n");
console.log(`${out.verdict} ${out.checksPassed}/${out.checksTotal}`);
for (const f of failures) console.log(`  FAIL ${f.name}: claimed=${f.claimed} actual=${f.actual}`);
process.exit(failures.length === 0 ? 0 : 1);
