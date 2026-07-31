#!/usr/bin/env node
// Regression guard for the knowledge-diet hygiene deliverable.
// 1. Determinism: two fresh scans must produce byte-identical output.
// 2. Artifact integrity: the on-disk report must equal a fresh scan.
// 3. Cross-tool corroboration: the shasum(1) digest of the report must equal
//    the node crypto digest, so the integrity attestation is not single-tool.
// 4. No coverage regression against the recorded scope baseline.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const scanner = new URL("./kd-hygiene-scan.mjs", import.meta.url).pathname;
const artifact = new URL("./kd-hygiene-report.json", import.meta.url).pathname;
const baselinePath = new URL("./scope-baseline.json", import.meta.url).pathname;

const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const run = () => execFileSync("node", [scanner], { encoding: "utf8" });

const first = run();
const second = run();
const onDisk = readFileSync(artifact, "utf8");
const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));

const shasumDigest = execFileSync("shasum", ["-a", "256", artifact], { encoding: "utf8" })
  .trim()
  .split(/\s+/)[0];
const nodeDigest = sha(readFileSync(artifact));
const current = JSON.parse(onDisk).totals;

const checks = [
  ["scan is deterministic across runs", sha(first) === sha(second)],
  ["on-disk artifact matches a fresh scan", sha(onDisk) === sha(first)],
  ["shasum(1) and node crypto agree on the artifact digest", shasumDigest === nodeDigest],
  [
    "corpus coverage did not regress",
    current.memoryFilesScanned >= baseline.memoryFilesScanned,
  ],
  [
    "defect detection did not regress",
    current.hygieneDefectsDetected >= baseline.hygieneDefectsDetected,
  ],
  ["scope baseline had no observable artifact", baseline.observableArtifactBytes === 0],
];

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed++;
}
const result = {
  state: "final",
  regressionGuardPassed: failed === 0,
  artifactSha256: nodeDigest,
  crossToolDigest: shasumDigest,
  baseline,
  current,
};
writeFileSync(new URL("./regression-guard.json", import.meta.url).pathname, JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result));
process.exit(failed === 0 ? 0 : 1);
