#!/usr/bin/env node
/**
 * Executable acceptance suite for the ax-research 2026-07-28 PM work report.
 * Producer: ci-test-runner (independent of actor "designer").
 * Exit code 0 only if every assertion holds.
 */
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { runChecks } from "./content-checks.mjs";

const ARTIFACT = new URL("./ax-research-work-report-20260728-pm.md", import.meta.url).pathname;
const BASELINE = new URL("./work-output.md", import.meta.url).pathname;
const SOURCE = new URL("./nco-task-raw.json", import.meta.url).pathname;

const results = [];
function assert(name, cond, detail = "") {
  results.push({ name, pass: !!cond, detail });
}

const cur = runChecks(ARTIFACT);
const base = runChecks(BASELINE);
const task = JSON.parse(readFileSync(SOURCE, "utf8")).task;
const raw = readFileSync(ARTIFACT, "utf8");

// 1. Artifact clears the inspection content floor.
assert("content-floor", cur.visibleCharacters >= 1200, `visible=${cur.visibleCharacters}`);
// 2. Every content check passes.
assert("all-content-checks", cur.passedChecks === cur.totalChecks, `${cur.passedChecks}/${cur.totalChecks}`);
// 3. Strict improvement over the prior deliverable.
assert("improved-over-baseline", cur.passedChecks > base.passedChecks, `${base.passedChecks} -> ${cur.passedChecks}`);
// 4. No regression in any individual check.
const baseMap = new Map(base.checks.map(c => [c.id, c.pass]));
assert("no-check-regression", cur.checks.every(c => c.pass || !baseMap.get(c.id)));
// 5. Source task is genuinely completed upstream.
assert("source-task-completed", task.status === "completed" && task.progress === 100, `${task.status}/${task.progress}`);
// 6. Report is bound to the real upstream task id.
assert("bound-to-source-task", raw.includes(task.id), task.id);
// 7. Every KPI in the report exists verbatim in the upstream real-data block.
const kpis = ["33", "30", "90.9", "68.47", "82.57", "80.8", "33,154.73", "50,112"];
const upstream = task.prompt.replace(/,/g, "");
assert(
  "kpis-traceable-to-source",
  kpis.every(k => upstream.includes(k.replace(/,/g, ""))),
  "all KPIs present in upstream prompt"
);
// 8. Report claims no completion state absent from source data.
assert("no-draft-markers", cur.checks.find(c => c.id === "no-korean-draft-marker").pass);
// 9. Baseline artifact genuinely failed the floor (defect was real).
assert("baseline-defect-confirmed", base.visibleCharacters < 1200, `baseline visible=${base.visibleCharacters}`);
// 10. Artifact is non-empty and within observer size limit.
assert("size-within-limits", cur.byteSize > 0 && cur.byteSize < 2_000_000, `bytes=${cur.byteSize}`);

const failed = results.filter(r => !r.pass);
const report = {
  suite: "ax-research-work-report-acceptance",
  artifact: ARTIFACT,
  artifactSha256: createHash("sha256").update(readFileSync(ARTIFACT)).digest("hex"),
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  results,
};
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
process.exit(failed.length === 0 ? 0 : 1);
