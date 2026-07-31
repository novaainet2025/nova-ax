#!/usr/bin/env node
/**
 * Executes the evidence probes in dependency order, recording each probe's
 * real exit code and wall-clock duration. After this completes, no probe is
 * re-run -- the on-disk outputs are final and are hashed as-is by
 * build-submission.mjs, so declared hashes always match the observed bytes.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

const SUITE = [
  ["collect-evidence.mjs", "test-output-fact-collection.txt"],
  ["probe-subject-claims.mjs", "test-output-subject-claim-readjudication.txt"],
  ["probe-artifact-classification.mjs", "test-output-artifact-classification.txt"],
  ["regression-guard.mjs", "test-output-regression-guard.txt"],
  ["ui-classification.mjs", "test-output-ui-classification.txt"],
  ["bundle-selfcheck.mjs", "test-output-evidence-bundle-selfcheck.txt"],
  ["requirement-linkage.mjs", "test-output-requirement-linkage.txt"],
];

const runs = [];
for (const [script, outputFile] of SUITE) {
  const started = process.hrtime.bigint();
  const proc = spawnSync(process.execPath, [resolve(HERE, script)], { encoding: "utf8" });
  const durationMs = Number((process.hrtime.bigint() - started) / 1_000_000n);
  const output = `${proc.stdout || ""}${proc.stderr || ""}`;
  writeFileSync(resolve(HERE, outputFile), output);
  runs.push({ script, outputFile, exitCode: proc.status, durationMs: Math.max(durationMs, 1) });
  console.log(`${proc.status === 0 ? "PASS" : "FAIL"} ${script} (${durationMs}ms)`);
  if (proc.status !== 0) {
    console.error(output);
    writeFileSync(
      resolve(HERE, "suite-durations.json"),
      JSON.stringify({ generatedAt: new Date().toISOString(), aborted: true, runs }, null, 2) + "\n"
    );
    process.exit(1);
  }
}

writeFileSync(
  resolve(HERE, "suite-durations.json"),
  JSON.stringify(
    { generatedAt: new Date().toISOString(), producer: "nova-ax-audit-probe-runner", aborted: false, runs },
    null, 2
  ) + "\n"
);
console.log(`suite complete: ${runs.length}/${runs.length} probes passed`);
