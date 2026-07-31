#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { spawnSync } from "node:child_process";

const separator = process.argv.indexOf("--");
if (separator < 3 || separator === process.argv.length - 1) {
  process.stderr.write(
    "Usage: node scripts/capture-command-evidence.mjs <output.json> -- <command> [args...]\n"
  );
  process.exit(2);
}

const outputPath = resolve(process.argv[2]);
const [command, ...args] = process.argv.slice(separator + 1);
const commandText = [command, ...args].join(" ");
const observedAt = new Date().toISOString();
const started = performance.now();
const completed = spawnSync(command, args, {
  cwd: process.cwd(),
  encoding: "utf8",
  env: process.env,
  maxBuffer: 100 * 1024 * 1024,
});
const durationMs = Math.max(1, Math.round(performance.now() - started));
const stdout = completed.stdout || "";
const stderr = completed.stderr || "";
const combinedOutput = `${stdout}${stderr}`;
const sha256 = value => createHash("sha256").update(value).digest("hex");
const evidence = {
  schemaVersion: 1,
  producer: "node-command-evidence-capture",
  machineProduced: true,
  observedAt,
  completedAt: new Date().toISOString(),
  cwd: process.cwd(),
  command,
  args,
  commandText,
  commandHash: sha256(commandText),
  exitCode: completed.status,
  signal: completed.signal,
  durationMs,
  outputHash: sha256(combinedOutput),
  stdout,
  stderr,
};

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
process.stdout.write(`${JSON.stringify({
  outputPath,
  commandText,
  commandHash: evidence.commandHash,
  exitCode: evidence.exitCode,
  signal: evidence.signal,
  durationMs,
  outputHash: evidence.outputHash,
})}\n`);
process.exit(completed.status ?? 1);
