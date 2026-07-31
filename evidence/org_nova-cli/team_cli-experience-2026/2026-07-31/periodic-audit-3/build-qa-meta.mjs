// Derives qa-all-timed.json from the raw qa:all log + the recorded wall clock.
// Counts are parsed out of vitest's own summary lines; nothing is asserted that
// the log does not literally contain.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const repo = "/Users/nova-ai/project/nova-cli";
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
  cwd: repo,
  gitHead: execFileSync("git", ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).trim(),
  exitCode,
  durationMs,
  testsPassed,
  testsTotal,
  testFilesPassed: filesPassed,
  stages,
  logSha256: createHash("sha256").update(readFileSync(resolve(dir, "qa-all-timed.log"))).digest("hex"),
  // periodic-audit-3: the suite did NOT pass first try. Attempt 1 exited 1 when
  // the documented qa:matrix flake tripped under concurrent agent load (8 live
  // claude -p / opencode processes). The failing run is preserved verbatim as
  // qa-attempt1-FAILED.log / qa-attempt1-FAILED-exit.txt and is NOT discarded.
  // These counters describe THIS log (attempt 2).
  attemptNumber: 2,
  retriesUsed: 1,
  attempt1: {
    exitCode: 1,
    failedStage: "qa:matrix",
    error: "Error: timeout of 5000ms exceeded (fetchEnabledProviders)",
    logFile: "qa-attempt1-FAILED.log",
    logSha256: createHash("sha256")
      .update(readFileSync(resolve(dir, "qa-attempt1-FAILED.log"))).digest("hex"),
  },
  knownFlake: {
    stage: "qa:matrix",
    cause: "hardcoded 5000ms timeout on the NCO /api/ai-providers/enabled fetch",
    status: "still open — not fixed by this cycle; it DID trip on attempt 1 of this run",
  },
  producer: "nova-cli-qa-suite-runner",
  machineProduced: true,
  observedAt: new Date().toISOString(),
};

writeFileSync(resolve(dir, "qa-all-timed.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({
  exitCode, durationMs, tests: `${testsPassed}/${testsTotal}`, files: filesPassed,
  gitHead: report.gitHead.slice(0, 8),
  stages: stages.filter(s => s.present).length,
}, null, 2));
