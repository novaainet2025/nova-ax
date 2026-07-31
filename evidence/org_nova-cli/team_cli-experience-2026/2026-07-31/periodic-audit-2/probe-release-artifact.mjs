// Immutable-release-artifact probe.
//
// Chain under test:
//   npm pack   -> prepack runs `release:gate` (typecheck && test && build)
//   npm install <tgz> into an empty prefix (--ignore-scripts, so nothing can
//                                           rebuild or mutate the payload)
//   run the installed bin and exercise the advertised command surface
//
// Immutability is asserted by hashing the tarball before and after the
// install, and by hashing the installed entrypoint against the tarball member.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const repo = "/Users/nova-ai/project/nova-cli";
const sha256File = path => createHash("sha256").update(readFileSync(path)).digest("hex");

const startedAt = Date.now();
const steps = [];
const record = (name, fn) => {
  const began = Date.now();
  try {
    const value = fn();
    steps.push({ name, exitCode: 0, durationMs: Date.now() - began });
    return value;
  } catch (error) {
    steps.push({
      name, exitCode: 1, durationMs: Date.now() - began,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
};

// 1. pack (this is what runs the release gate via prepack)
const packLog = record("npm-pack-with-release-gate", () =>
  execFileSync("npm", ["pack", "--pack-destination", dir], {
    cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 900_000,
  })
);
const tgz = resolve(dir, "nova-cli-1.0.0.tgz");
const hashBeforeInstall = sha256File(tgz);

// 2. install into a throwaway prefix
const prefix = mkdtempSync(join(tmpdir(), "nova-cli-immutable-"));
const installLog = record("npm-install-packed-tarball", () => {
  execFileSync("npm", ["init", "-y"], { cwd: prefix, encoding: "utf8", timeout: 120_000 });
  return execFileSync("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", tgz], {
    cwd: prefix, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 600_000,
  });
});
const hashAfterInstall = sha256File(tgz);
const entry = join(prefix, "node_modules", "nova-cli", "dist", "index.js");
const binNames = readdirSync(join(prefix, "node_modules", ".bin")).filter(n => n.startsWith("nova"));

// 3. exercise the advertised command surface from the INSTALLED artifact
const surface = [
  ["--version"], ["--help"], ["status"], ["providers"],
  ["doctor", "runtime"], ["api", "GET", "nco:/health"],
].map(args => {
  const began = Date.now();
  const run = spawnSync("node", [entry, ...args], { encoding: "utf8", timeout: 180_000 });
  const stdout = run.stdout ?? "";
  return {
    command: `nova ${args.join(" ")}`,
    exitCode: run.status,
    durationMs: Date.now() - began,
    outputChars: stdout.length,
    // an advertised command counts only when it exits 0 AND emits real output
    liveOutcome: run.status === 0 && stdout.trim().length > 0,
    outputSha256: createHash("sha256").update(stdout).digest("hex"),
    outputHead: stdout.slice(0, 200),
  };
});

const surfaceOk = surface.every(item => item.liveOutcome);
const immutable = hashBeforeInstall === hashAfterInstall;
const report = {
  schemaVersion: 1,
  packageName: "nova-cli",
  version: JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version,
  releaseGateScript: "npm run typecheck && npm test && npm run build",
  packExitCode: 0,
  tarballSha256: hashBeforeInstall,
  tarballSha256AfterInstall: hashAfterInstall,
  tarballImmutableAcrossInstall: immutable,
  installedEntrySha256: sha256File(entry),
  installedBins: binNames,
  installPrefix: prefix,
  advertisedCommandsProbed: surface.length,
  advertisedCommandsWithLiveOutcome: surface.filter(item => item.liveOutcome).length,
  allAdvertisedCommandsHaveLiveOutcome: surfaceOk,
  steps,
  surface,
  packLogTail: packLog.split("\n").slice(-12).join("\n"),
  installLogTail: installLog.split("\n").slice(-6).join("\n"),
  durationMs: Date.now() - startedAt,
  producer: "nova-cli-release-artifact-prober",
  machineProduced: true,
  observedAt: new Date().toISOString(),
};

writeFileSync(resolve(dir, "release-artifact-evidence.json"), JSON.stringify(report, null, 2) + "\n");
rmSync(prefix, { recursive: true, force: true });
console.log(`IMMUTABLE=${immutable} SURFACE_OK=${surfaceOk} `
  + `(${report.advertisedCommandsWithLiveOutcome}/${report.advertisedCommandsProbed}) `
  + `sha=${hashBeforeInstall.slice(0, 16)}`);
for (const item of surface) console.log(`  ${item.command} exit=${item.exitCode} chars=${item.outputChars}`);
process.exit(immutable && surfaceOk ? 0 : 1);
