/**
 * Metrics collector. Baseline side comes from baseline.json (captured before the
 * remediation); current side is queried fresh from the live database now.
 */
import Database from "better-sqlite3";
import { readFileSync, writeFileSync } from "fs";

const here = n => new URL(`./${n}`, import.meta.url).pathname;
const AX = new Database("/Users/nova-ai/project/nova-ax/db/nova-ax.db", { readonly: true });
const baseline = JSON.parse(readFileSync(here("baseline.json"), "utf8"));

const docs = AX.prepare("SELECT COUNT(*) total, COUNT(DISTINCT content) uniq FROM documents").get();
const curRedundancy = +(100 * (docs.total - docs.uniq) / docs.total).toFixed(2);
const curCanonical = +(100 * docs.uniq / docs.total).toFixed(2);
const baseCanonical = +(100 * baseline.documents.distinctContent / baseline.documents.rows).toFixed(2);

const metrics = [
  {
    name: "knowledge-store-redundancy",
    unit: "percent-redundant-rows",
    baseline: baseline.documents.redundancyPct,
    current: curRedundancy,
    target: 5,
    direction: "lower_is_better",
    sampleSize: baseline.documents.rows,
  },
  {
    name: "canonical-single-source-ratio",
    unit: "percent-rows-that-are-canonical",
    baseline: baseCanonical,
    current: curCanonical,
    target: 95,
    direction: "higher_is_better",
    sampleSize: baseline.documents.rows,
  },
];

const targetMet = m => m.direction === "higher_is_better" ? m.current >= m.target : m.current <= m.target;
const failures = metrics.filter(m => !targetMet(m)).map(m => m.name);

const out = {
  collector: "nova-ax-knowledge-store-metrics-collector",
  observedAt: new Date().toISOString(),
  verdict: failures.length === 0 ? "PASS" : "FAIL",
  baselineCapturedAt: baseline.capturedAt,
  rawCurrent: { documentRows: docs.total, distinctContent: docs.uniq },
  metrics,
  targetsNotMet: failures,
};
writeFileSync(here("metrics.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
process.exit(failures.length === 0 ? 0 : 1);
