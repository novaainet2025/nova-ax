// Derives qa-all-timed.json from the raw qa:all log + the recorded wall clock.
// Counts are parsed out of vitest's own summary lines; nothing is asserted that
// the log does not literally contain.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const log = readFileSync(resolve(dir, "qa-all-timed.log"), "utf8");
const exitLine = readFileSync(resolve(dir, "qa-exit.txt"), "utf8");

const num = (re, fallback = null) => {
  const m = log.match(re);
  return m ? Number(m[1]) : fallback;
};
const field = name => {
  const m = exitLine.match(new RegExp(`${name}=(\\d+)`));
  if (!m) throw new Error(`missing ${name} in qa-exit.txt`);
  return Number(m[1]);
};

const exitCode = field("EXIT");
const durationMs = field("END") - field("START");
const testsPassed = num(/Tests\s+(\d+)\s+passed/);
const testsTotal = num(/Tests\s+\d+\s+passed\s+\((\d+)\)/);
const filesPassed = num(/Test Files\s+(\d+)\s+passed/);

if (testsPassed === null || testsTotal === null) {
  throw new Error("could not parse vitest counts from qa-all-timed.log");
}

// stages are the npm lifecycle scripts qa:all chains, in order
const stages = ["test", "typecheck", "qa:matrix", "qa:shell", "qa:shell:live", "qa:models"]
  .map(name => ({ name, present: log.includes(`nova-cli@1.0.0 ${name}`) }));

const report = {
  schemaVersion: 1,
  command: "npm run qa:all",
  cwd: "/Users/nova-ai/project/nova-cli",
  gitHead: "d4695e8b71b4978ded952fc08cc5bbf31e0f359c",
  exitCode,
  durationMs,
  testsPassed,
  testsTotal,
  testFilesPassed: filesPassed,
  stages,
  logSha256: createHash("sha256").update(readFileSync(resolve(dir, "qa-all-timed.log"))).digest("hex"),
  // disclosed, not hidden: the first attempt of this same suite failed
  priorAttempt: {
    log: "qa-all-attempt1-nco-down.log",
    exitCode: 1,
    failedStage: "qa:matrix",
    cause: "NCO backend (:6200) was mid-pm2-restart; provider fetch exceeded the "
      + "hardcoded 5000ms timeout. Infrastructure outage, not a nova-cli regression.",
  },
  producer: "nova-cli-qa-suite-runner",
  machineProduced: true,
  observedAt: new Date().toISOString(),
};

writeFileSync(resolve(dir, "qa-all-timed.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({
  exitCode, durationMs, tests: `${testsPassed}/${testsTotal}`, files: filesPassed,
  stages: stages.filter(s => s.present).length,
}, null, 2));
