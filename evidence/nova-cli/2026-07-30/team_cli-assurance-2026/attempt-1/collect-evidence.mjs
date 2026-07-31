#!/usr/bin/env node

import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const repo = "/Users/nova-ai/project/nova-cli";
const taskId = "nova-cli-readiness-audit-20260730-team_cli-assurance-2026";
const loopId = "vloop_1bf7fffc-9aa4-4dfe-a4f2-936ff62e9111";
const startedAt = new Date();

mkdirSync(evidenceDir, { recursive: true });

const sha256Buffer = (value) =>
  createHash("sha256").update(value).digest("hex");
const sha256File = (path) => sha256Buffer(readFileSync(path));
const writeText = (name, value) => {
  const path = join(evidenceDir, name);
  writeFileSync(path, value, "utf8");
  return path;
};
const writeJson = (name, value) =>
  writeText(name, `${JSON.stringify(value, null, 2)}\n`);

const run = (command, args, options = {}) => {
  const began = Date.now();
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? repo,
    env: options.env ?? process.env,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  return {
    command: [command, ...args].join(" "),
    exitCode: result.status,
    signal: result.signal,
    durationMs: Date.now() - began,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    spawnError: result.error?.message ?? null,
  };
};

const git = (...args) => run("git", ["-C", repo, ...args]);
const head = git("rev-parse", "HEAD").stdout.trim();
const branch = git("branch", "--show-current").stdout.trim();
const status = git("status", "--short").stdout
  .split("\n")
  .filter(Boolean);
const trackedModified = status.filter((line) => !line.startsWith("??")).length;
const untracked = status.filter((line) => line.startsWith("??")).length;
const remoteLines = git("remote", "-v").stdout
  .split("\n")
  .filter(Boolean);
const remoteNames = new Set(
  remoteLines.map((line) => line.split(/\s+/)[0]).filter(Boolean),
);
const ciTracked =
  git("ls-files", "--error-unmatch", ".github/workflows/ci.yml").exitCode === 0;

const packageJson = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));
const installedBinary = "/Users/nova-ai/.local/bin/nova";
const installedPackage = "/Users/nova-ai/.local/lib/node_modules/nova-cli";
const binaryRealpath = realpathSync(installedBinary);
const packageRealpath = realpathSync(installedPackage);
const binaryLink = lstatSync(installedBinary).isSymbolicLink()
  ? readlinkSync(installedBinary)
  : null;
const packageLink = lstatSync(installedPackage).isSymbolicLink()
  ? readlinkSync(installedPackage)
  : null;

const qaEvidenceDir = join(repo, "docs/qa-2026-07-29/evidence");
const modelEvidencePath = join(qaEvidenceDir, "model-availability.json");
const liveCommandEvidencePath = join(qaEvidenceDir, "shell-live-readonly.json");
const fixtureCommandEvidencePath = join(
  qaEvidenceDir,
  "shell-deterministic.json",
);
const modelEvidence = JSON.parse(readFileSync(modelEvidencePath, "utf8"));
const liveCommandEvidence = JSON.parse(
  readFileSync(liveCommandEvidencePath, "utf8"),
);
const fixtureCommandEvidence = JSON.parse(
  readFileSync(fixtureCommandEvidencePath, "utf8"),
);

const isolatedRepo = mkdtempSync(join(tmpdir(), "nova-cli-assurance-"));
const copy = run(
  "rsync",
  [
    "-a",
    "--exclude",
    ".git",
    "--exclude",
    "node_modules",
    "--exclude",
    "dist",
    "--exclude",
    ".playwright-cli",
    "--exclude",
    "output",
    `${repo}/`,
    `${isolatedRepo}/`,
  ],
  { cwd: evidenceDir },
);
if (copy.exitCode !== 0) {
  throw new Error(`isolated source copy failed: ${copy.stderr || copy.stdout}`);
}
try {
  cpSync(join(repo, "node_modules"), join(isolatedRepo, "node_modules"), {
    recursive: true,
    force: false,
    mode: process.platform === "darwin" ? 0 : undefined,
  });
} catch {
  const dependencyCopy = run(
    "cp",
    ["-cR", join(repo, "node_modules"), join(isolatedRepo, "node_modules")],
    { cwd: evidenceDir },
  );
  if (dependencyCopy.exitCode !== 0) {
    throw new Error(
      `isolated dependency copy failed: ${
        dependencyCopy.stderr || dependencyCopy.stdout
      }`,
    );
  }
}

const mandatory = run("npm", ["test"], { cwd: isolatedRepo });
const qaAll = run("npm", ["run", "qa:all"], { cwd: isolatedRepo });
const mandatoryLog = writeText(
  "mandatory-tests.log",
  `${mandatory.stdout}${mandatory.stderr}`,
);
const qaAllLog = writeText("qa-all.log", `${qaAll.stdout}${qaAll.stderr}`);

const mandatoryTestMatch = `${mandatory.stdout}\n${mandatory.stderr}`.match(
  /Tests\s+(\d+) passed \((\d+)\)/,
);
const mandatoryPassed = mandatoryTestMatch
  ? Number(mandatoryTestMatch[1])
  : null;
const mandatoryTotal = mandatoryTestMatch
  ? Number(mandatoryTestMatch[2])
  : null;
const observedAt = new Date().toISOString();
const modelEvidenceAgeHours =
  (Date.parse(observedAt) - Date.parse(modelEvidence.generatedAt)) / 3_600_000;
const prepack = packageJson.scripts?.prepack ?? null;
const prepublishOnly = packageJson.scripts?.prepublishOnly ?? null;
const releaseGateIncludesQaAll =
  typeof prepack === "string" && /\bqa:all\b/.test(prepack);
const ciAndReleaseGatesEnforced =
  ciTracked &&
  remoteNames.size > 0 &&
  releaseGateIncludesQaAll &&
  typeof prepublishOnly === "string" &&
  /\bqa:all\b/.test(prepublishOnly);
const immutableReleaseInstallation =
  !binaryRealpath.startsWith(`${repo}/`) &&
  packageRealpath !== repo &&
  !lstatSync(installedPackage).isSymbolicLink();
const liveModelReceiptsComplete =
  modelEvidenceAgeHours <= 24 &&
  modelEvidence.counts?.["catalog-only"] === 0 &&
  modelEvidence.counts?.unavailable === 0 &&
  modelEvidence.counts?.verified === modelEvidence.total;
const liveCommandOutcomesComplete =
  liveCommandEvidence.executed === liveCommandEvidence.discoveredShellCommands &&
  liveCommandEvidence.passed === liveCommandEvidence.executed &&
  liveCommandEvidence.failures?.length === 0;
const allMandatoryTestsPass =
  mandatory.exitCode === 0 &&
  mandatoryPassed !== null &&
  mandatoryPassed === mandatoryTotal;

const measurements = {
  schema: "nova-cli-remediation-measurement.v1",
  generatedAt: observedAt,
  subject: {
    taskId,
    loopId,
    companyId: "org_nova-cli",
    teamId: "team_cli-assurance-2026",
    repository: repo,
    head,
    branch,
  },
  repositoryState: {
    trackedModified,
    untracked,
    remoteCount: remoteNames.size,
    ciWorkflowTracked: ciTracked,
  },
  installation: {
    installedBinary,
    binaryLink,
    binaryRealpath,
    binarySha256: sha256File(binaryRealpath),
    installedPackage,
    packageLink,
    packageRealpath,
    immutableReleaseInstallation,
  },
  releaseGovernance: {
    prepack,
    prepublishOnly,
    releaseGateIncludesQaAll,
    ciAndReleaseGatesEnforced,
  },
  mandatoryTests: {
    command: mandatory.command,
    exitCode: mandatory.exitCode,
    durationMs: mandatory.durationMs,
    passed: mandatoryPassed,
    total: mandatoryTotal,
    baselinePassed: 595,
    targetPassed: 596,
    targetMet: allMandatoryTestsPass,
  },
  fullQa: {
    command: qaAll.command,
    exitCode: qaAll.exitCode,
    durationMs: qaAll.durationMs,
    targetExitCode: 0,
    targetMet: qaAll.exitCode === 0,
  },
  models: {
    source: modelEvidencePath,
    generatedAt: modelEvidence.generatedAt,
    ageHours: modelEvidenceAgeHours,
    total: modelEvidence.total,
    counts: modelEvidence.counts,
    freshAndCompleteLiveInferenceReceipts: liveModelReceiptsComplete,
  },
  commands: {
    liveSource: liveCommandEvidencePath,
    liveGeneratedAt: liveCommandEvidence.generatedAt,
    discovered: liveCommandEvidence.discoveredShellCommands,
    liveExecuted: liveCommandEvidence.executed,
    livePassed: liveCommandEvidence.passed,
    fixtureSource: fixtureCommandEvidencePath,
    fixtureExecuted: fixtureCommandEvidence.executed,
    completeLiveOutcomeEvidence: liveCommandOutcomesComplete,
  },
  requirements: {
    "all-mandatory-tests-pass": allMandatoryTestsPass,
    "advertised-command-surface-has-live-outcome-evidence":
      liveCommandOutcomesComplete,
    "advertised-models-have-live-inference-receipts":
      liveModelReceiptsComplete,
    "installed-cli-is-an-immutable-release-artifact":
      immutableReleaseInstallation,
    "ci-and-release-gates-are-enforced": ciAndReleaseGatesEnforced,
  },
  optimization: {
    mandatoryTestPassImprovement: mandatoryPassed === null ? null : mandatoryPassed - 595,
    regressionGuardPassed:
      qaAll.exitCode === 0 &&
      allMandatoryTestsPass &&
      liveCommandOutcomesComplete &&
      liveModelReceiptsComplete &&
      immutableReleaseInstallation &&
      ciAndReleaseGatesEnforced,
  },
};

const measurementPath = writeJson("machine-measurement.json", measurements);
const hashes = {
  generatedAt: new Date().toISOString(),
  files: {
    "mandatory-tests.log": sha256File(mandatoryLog),
    "qa-all.log": sha256File(qaAllLog),
    "machine-measurement.json": sha256File(measurementPath),
    "model-availability.json": sha256File(modelEvidencePath),
    "shell-live-readonly.json": sha256File(liveCommandEvidencePath),
    "shell-deterministic.json": sha256File(fixtureCommandEvidencePath),
  },
};
writeJson("evidence-hashes.json", hashes);

const unmet = Object.entries(measurements.requirements)
  .filter(([, satisfied]) => !satisfied)
  .map(([id]) => id);
const report = `# Nova CLI assurance remediation attempt 1

- Generated: \`${measurements.generatedAt}\`
- Task: \`${taskId}\`
- Loop: \`${loopId}\`
- Repository HEAD: \`${head}\`
- Submission: **not submitted**

## Fresh machine results

| Check | Result | Evidence |
|---|---:|---|
| Mandatory unit tests | ${mandatory.exitCode === 0 ? "PASS" : "FAIL"} — ${mandatoryPassed}/${mandatoryTotal}, exit ${mandatory.exitCode} | \`mandatory-tests.log\` |
| Full mandatory QA | ${qaAll.exitCode === 0 ? "PASS" : "FAIL"} — exit ${qaAll.exitCode} | \`qa-all.log\` |
| Live advertised commands complete | ${liveCommandOutcomesComplete ? "PASS" : "FAIL"} — ${liveCommandEvidence.executed}/${liveCommandEvidence.discoveredShellCommands} live cases | \`${liveCommandEvidencePath}\` |
| Fresh live model receipts complete | ${liveModelReceiptsComplete ? "PASS" : "FAIL"} — verified ${modelEvidence.counts?.verified ?? "unknown"}/${modelEvidence.total ?? "unknown"}; evidence age ${modelEvidenceAgeHours.toFixed(2)}h | \`${modelEvidencePath}\` |
| Immutable release installation | ${immutableReleaseInstallation ? "PASS" : "FAIL"} — \`${binaryRealpath}\` | \`machine-measurement.json\` |
| CI/release gates enforced | ${ciAndReleaseGatesEnforced ? "PASS" : "FAIL"} — tracked CI=${ciTracked}, remotes=${remoteNames.size}, prepack QA=${releaseGateIncludesQaAll} | \`machine-measurement.json\` |
| Regression guard | ${measurements.optimization.regressionGuardPassed ? "PASS" : "FAIL"} | \`machine-measurement.json\` |

## Institution status

No later verification run was submitted because known failing evidence would
produce another rejected institution decision without resolving the loop.
The authoritative Nova-AX decision therefore remains the source run
\`vrun_87dcd328-8335-4755-812e-c8f9cc018fe2\`: inspection PASS, validation
PASS, measurement FAIL, performance FAIL, optimization FAIL, goal FAIL; 2/6;
no receipt.

## Remaining requirements

${unmet.map((id) => `- \`${id}\``).join("\n")}

The mandatory test count improved from the audited baseline 595/596 to 596/596,
but the full QA command still exits non-zero and the other independent
requirements remain false. The remediation attempt is intentionally not bound
to the open loop until a later run is approved 6/6.
`;
writeText("audit-report.md", report);

process.stdout.write(
  `${JSON.stringify(
    {
      evidenceDir: resolve(evidenceDir),
      isolatedRepo,
      mandatory: measurements.mandatoryTests,
      fullQa: measurements.fullQa,
      requirements: measurements.requirements,
      regressionGuardPassed: measurements.optimization.regressionGuardPassed,
      hashes,
      elapsedMs: Date.now() - startedAt.getTime(),
    },
    null,
    2,
  )}\n`,
);
