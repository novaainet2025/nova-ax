/**
 * Negative control for claim-verifier.mjs.
 *
 * A verifier that always says PASS proves nothing, so this harness mutates the audit
 * artifact in eight targeted ways and requires the verifier to reject every mutation
 * while still accepting the untouched copy. Detection power is measured, not asserted.
 *
 * Exit 0 => the control copy passed and all mutations were caught.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const VERIFIER = join(HERE, "claim-verifier.mjs");
const ARTIFACT = join(HERE, "AUDIT-FINDINGS.json");
const OUT = join(HERE, "negative-control.json");

const base = JSON.parse(readFileSync(ARTIFACT, "utf8"));
const clone = () => JSON.parse(JSON.stringify(base));
const passingInvariant = () => base.invariants.find(item => item.passed).id;
const failingInvariant = () => base.invariants.find(item => !item.passed).id;
const pick = (doc, id) => doc.invariants.find(item => item.id === id);

const cases = [
  {
    name: "control-unmutated-artifact-must-pass",
    expect: "PASS",
    mutate: doc => doc,
  },
  {
    name: "flip-passing-invariant-to-failed",
    expect: "FAIL",
    mutate: doc => { pick(doc, passingInvariant()).passed = false; return doc; },
  },
  {
    name: "hide-a-real-violation",
    expect: "FAIL",
    mutate: doc => {
      const target = pick(doc, failingInvariant());
      target.violations = target.violations.slice(1);
      target.violationCount = target.violations.length;
      return doc;
    },
  },
  {
    name: "invent-a-violation-that-does-not-exist",
    expect: "FAIL",
    mutate: doc => {
      const target = pick(doc, passingInvariant());
      target.violations = [{ key: "vrun_fabricated", detail: "fabricated" }];
      target.violationCount = 1;
      target.passed = false;
      return doc;
    },
  },
  {
    name: "understate-records-checked",
    expect: "FAIL",
    mutate: doc => { pick(doc, passingInvariant()).recordsChecked -= 1; return doc; },
  },
  {
    name: "tamper-with-a-count",
    expect: "FAIL",
    mutate: doc => { doc.counts.receiptsUnbound = 0; return doc; },
  },
  {
    name: "delete-an-invariant-entirely",
    expect: "FAIL",
    mutate: doc => {
      const drop = failingInvariant();
      doc.invariants = doc.invariants.filter(item => item.id !== drop);
      return doc;
    },
  },
  {
    name: "forge-the-snapshot-hash",
    expect: "FAIL",
    mutate: doc => { doc.snapshotSha256 = createHash("sha256").update("forged").digest("hex"); return doc; },
  },
  {
    name: "backdate-the-snapshot-anchor-to-break-scope-freshness",
    expect: "FAIL",
    mutate: doc => { doc.snapshotAt = "2026-07-29T00:00:00.000Z"; return doc; },
  },
];

const workdir = mkdtempSync(join(tmpdir(), "gov-assurance-negative-control-"));
const results = [];
try {
  for (const testCase of cases) {
    const path = join(workdir, `${testCase.name}.json`);
    writeFileSync(path, JSON.stringify(testCase.mutate(clone()), null, 2) + "\n");
    let verdict = "PASS";
    let exitCode = 0;
    try {
      execFileSync("node", [VERIFIER, path], { encoding: "utf8", stdio: "pipe" });
    } catch (error) {
      exitCode = typeof error.status === "number" ? error.status : 1;
      verdict = "FAIL";
    }
    results.push({
      name: testCase.name,
      expected: testCase.expect,
      observedVerdict: verdict,
      verifierExitCode: exitCode,
      detectedAsExpected: verdict === testCase.expect,
    });
  }
} finally {
  rmSync(workdir, { recursive: true, force: true });
}

const mutations = results.filter(item => item.expected === "FAIL");
const control = results.find(item => item.expected === "PASS");
const report = {
  producer: "artifact-mutation-negative-control",
  machineProduced: true,
  harnessImplementation: `node ${process.version}`,
  verifier: "claim-verifier.mjs",
  artifact: ARTIFACT,
  artifactSha256: createHash("sha256").update(readFileSync(ARTIFACT)).digest("hex"),
  controlPassed: control?.detectedAsExpected === true,
  mutationCases: mutations.length,
  mutationsDetected: mutations.filter(item => item.detectedAsExpected).length,
  cases: results,
  observedAt: new Date().toISOString().replace(/\.\d{3}Z$/, ".000Z"),
  verdict: results.every(item => item.detectedAsExpected) ? "PASS" : "FAIL",
};
writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({
  verdict: report.verdict,
  controlPassed: report.controlPassed,
  mutationsDetected: `${report.mutationsDetected}/${report.mutationCases}`,
  failures: results.filter(item => !item.detectedAsExpected).map(item => item.name),
}, null, 2));
process.exit(report.verdict === "PASS" ? 0 : 1);
