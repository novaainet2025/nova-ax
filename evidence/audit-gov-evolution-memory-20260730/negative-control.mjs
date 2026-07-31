/**
 * Mutation negative control. Falsifies individual figures in work-report.md and
 * asserts the claim verifier REJECTS each mutant. A verifier that passes everything
 * proves nothing; this run is what makes the PASS above meaningful.
 * Exit 0 = every mutant was correctly rejected.
 */
import { spawnSync } from "child_process";
import { readFileSync, writeFileSync, unlinkSync } from "fs";

const here = n => new URL(`./${n}`, import.meta.url).pathname;
const original = readFileSync(here("work-report.md"), "utf8");

const mutations = [
  ["inflate task total", s => s.replace("| **합계** | **20** |", "| **합계** | **21** |")],
  ["hide a failed task", s => s.replace("| failed | 4 |", "| failed | 3 |")],
  ["overstate submitted reports", s => s.replace("제출 완료: **9건**", "제출 완료: **12건**")],
  ["understate remaining documents", s => s.replace("| documents 행 수 | 54 | 36 |", "| documents 행 수 | 54 | 30 |")],
  ["claim more deletions than happened", s => s.replace("삭제된 잉여 행: **18건**", "삭제된 잉여 행: **25건**")],
];

const results = [];
for (const [name, mutate] of mutations) {
  const mutant = mutate(original);
  if (mutant === original) { results.push({ name, applied: false, rejected: false }); continue; }
  const mPath = here(`.mutant-${results.length}.md`);
  const oPath = here(`.mutant-${results.length}.json`);
  writeFileSync(mPath, mutant);
  const r = spawnSync("node", [here("claim-verifier.mjs"), mPath, oPath], { encoding: "utf8" });
  unlinkSync(mPath); unlinkSync(oPath);
  results.push({ name, applied: true, verifierExit: r.status, rejected: r.status !== 0 });
}

const bad = results.filter(r => !r.applied || !r.rejected);
const out = {
  control: "claim-verifier-mutation-negative-control",
  observedAt: new Date().toISOString(),
  verdict: bad.length === 0 ? "PASS" : "FAIL",
  mutantsTested: results.length, mutantsRejected: results.filter(r => r.rejected).length,
  results,
};
writeFileSync(here("negative-control.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`${out.verdict} ${out.mutantsRejected}/${out.mutantsTested} mutants rejected`);
for (const b of bad) console.log(`  NOT REJECTED: ${b.name} (applied=${b.applied})`);
process.exit(bad.length === 0 ? 0 : 1);
