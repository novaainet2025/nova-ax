#!/usr/bin/env node
/**
 * Negative control — proves the claim verifier can actually fail.
 *
 * Each mutation falsifies one dimension of the evidence artifact in a way an
 * over-reporting agent would plausibly produce. The verifier must reject every
 * one of them. Exit 0 = all mutations caught (checker is falsifiable).
 * Exit 1 = at least one falsified artifact slipped through.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ARTIFACT = join(HERE, "company-scope-evidence.json");
const VERIFIER = join(HERE, "claim-verifier.mjs");
const scratch = mkdtempSync(join(tmpdir(), "research-company-negctl-"));

const MUTATIONS = [
  {
    id: "inflate-work-report-submission-rate",
    apply: (a) => {
      a.workReportCompliance.allUnits.current.submissionRatePct = 100;
      a.metrics.workReportSubmissionRatePct.current = 100;
    },
  },
  {
    id: "hide-missed-work-reports",
    apply: (a) => {
      a.workReportCompliance.allUnits.current.missed = 0;
      a.metrics.missedWorkReportCount.current = 0;
    },
  },
  {
    id: "erase-work-product-task-failures-baseline",
    apply: (a) => {
      a.taskOutcomes.workProduct.prior.failed = 99;
      a.metrics.workProductTaskFailureCount.baseline = 99;
    },
  },
  {
    id: "overstate-completed-volume",
    apply: (a) => {
      a.taskOutcomes.workProduct.current.completed += 25;
      a.metrics.completedTaskVolume.current += 25;
    },
  },
  {
    id: "forge-deliverable-hash",
    apply: (a) => {
      if (a.deliverables.length > 0) {
        a.deliverables[0].sha256 = "0".repeat(64);
      }
    },
  },
  {
    id: "invent-nonexistent-deliverable",
    apply: (a) => {
      a.deliverables.push({
        id: "wr_THIS_ROW_DOES_NOT_EXIST",
        reportDate: "2026-07-30",
        slot: "am",
        sourceTaskId: null,
        bytes: 1234,
        sha256: "f".repeat(64),
      });
    },
  },
  {
    id: "fabricate-disclosure-evidence-row",
    apply: (a) => {
      a.disclosures[0].evidence.push({ id: "task_NOT_A_REAL_TASK", team_id: "team_research-visualization" });
    },
  },
];

const base = readFileSync(ARTIFACT, "utf8");
const results = [];
for (const mutation of MUTATIONS) {
  const mutated = JSON.parse(base);
  mutation.apply(mutated);
  const path = join(scratch, `${mutation.id}.json`);
  writeFileSync(path, JSON.stringify(mutated, null, 2));
  const proc = spawnSync("node", [VERIFIER, path], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const caught = proc.status !== 0;
  let mismatchCount = null;
  try {
    mismatchCount = JSON.parse(proc.stdout).mismatchCount;
  } catch {
    mismatchCount = null;
  }
  results.push({ mutation: mutation.id, verifierExitCode: proc.status, caught, mismatchCount });
}

// Control arm: the untouched artifact must still pass, otherwise the verifier
// rejects everything and catching mutations proves nothing.
const controlProc = spawnSync("node", [VERIFIER, ARTIFACT], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
const controlPassed = controlProc.status === 0;

const allCaught = results.every((r) => r.caught);
console.log(JSON.stringify({
  scratch,
  mutationsTested: results.length,
  allCaught,
  controlPassed,
  results,
  verdict: allCaught && controlPassed ? "VERIFIER_IS_FALSIFIABLE" : "VERIFIER_IS_NOT_TRUSTWORTHY",
}, null, 2));
process.exit(allCaught && controlPassed ? 0 : 1);
