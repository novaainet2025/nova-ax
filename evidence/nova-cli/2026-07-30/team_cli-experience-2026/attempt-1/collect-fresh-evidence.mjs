#!/usr/bin/env node

import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const taskId =
  "nova-cli-readiness-audit-20260730-team_cli-experience-2026";
const companyId = "org_nova-cli";
const teamId = "team_cli-experience-2026";
const actorId = "nova-ax-cli-auditor";
const loopId = "vloop_898eeda0-6f08-425c-bf06-32aafb3039f0";
const sourceRunId = "vrun_49a70380-4184-4ba1-8090-b70fb277da3d";
const repo = "/Users/nova-ai/project/nova-cli";
const novaAxRepo = "/Users/nova-ai/project/nova-ax";
const evidenceRoot = dirname(fileURLToPath(import.meta.url));
const startedAt = new Date();
const stamp = startedAt
  .toISOString()
  .replaceAll(":", "")
  .replaceAll("-", "")
  .replace(/\.\d{3}Z$/, "Z");
const runDir = join(evidenceRoot, `fresh-${stamp}`);

mkdirSync(runDir, { recursive: false });

const sha256Buffer = (value) =>
  createHash("sha256").update(value).digest("hex");
const sha256File = (path) => sha256Buffer(readFileSync(path));
const writeText = (name, value) => {
  const path = join(runDir, name);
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
    maxBuffer: 64 * 1024 * 1024,
    timeout: options.timeout ?? 10 * 60_000,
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
const writeRunLog = (name, result) =>
  writeText(
    name,
    [
      `command=${result.command}`,
      `exitCode=${String(result.exitCode)}`,
      `signal=${String(result.signal)}`,
      `durationMs=${result.durationMs}`,
      `spawnError=${String(result.spawnError)}`,
      "",
      result.stdout,
      result.stderr,
    ].join("\n"),
  );
const git = (...args) => run("git", ["-C", repo, ...args]);

const head = git("rev-parse", "HEAD").stdout.trim();
const branch = git("branch", "--show-current").stdout.trim();
const statusLines = git("status", "--short").stdout
  .split("\n")
  .filter(Boolean);
const trackedModified = statusLines.filter(
  (line) => !line.startsWith("??"),
).length;
const untracked = statusLines.filter((line) => line.startsWith("??")).length;
const remoteNames = new Set(
  git("remote")
    .stdout.split("\n")
    .map((line) => line.trim())
    .filter(Boolean),
);
const ciWorkflow = join(repo, ".github/workflows/ci.yml");
const ciWorkflowExists = existsSync(ciWorkflow);
const ciWorkflowTracked =
  git("ls-files", "--error-unmatch", ".github/workflows/ci.yml").exitCode === 0;
const packageJson = JSON.parse(
  readFileSync(join(repo, "package.json"), "utf8"),
);

const isolatedRepo = mkdtempSync(join(tmpdir(), "nova-cli-experience-"));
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
  { cwd: runDir },
);
if (copy.exitCode !== 0) {
  throw new Error(`isolated source copy failed: ${copy.stderr || copy.stdout}`);
}
const dependencyCopy = run(
  "cp",
  ["-cR", join(repo, "node_modules"), join(isolatedRepo, "node_modules")],
  { cwd: runDir },
);
if (dependencyCopy.exitCode !== 0) {
  throw new Error(
    `isolated dependency copy failed: ${
      dependencyCopy.stderr || dependencyCopy.stdout
    }`,
  );
}

const mandatory = run("npm", ["test"], { cwd: isolatedRepo });
const typecheck = run("npm", ["run", "typecheck"], { cwd: isolatedRepo });
const qaAll = run("npm", ["run", "qa:all"], {
  cwd: isolatedRepo,
  timeout: 20 * 60_000,
});
const modelQa = run("npm", ["run", "qa:models"], {
  cwd: isolatedRepo,
  timeout: 5 * 60_000,
});
const mandatoryLog = writeRunLog("mandatory-tests.log", mandatory);
const typecheckLog = writeRunLog("typecheck.log", typecheck);
const qaAllLog = writeRunLog("qa-all.log", qaAll);
const modelQaLog = writeRunLog("model-qa.log", modelQa);

const testOutput = `${mandatory.stdout}\n${mandatory.stderr}`;
const testFilesMatch = testOutput.match(
  /Test Files\s+(\d+) passed \((\d+)\)/,
);
const testsMatch = testOutput.match(/Tests\s+(\d+) passed \((\d+)\)/);
const passedTestFiles = testFilesMatch ? Number(testFilesMatch[1]) : null;
const totalTestFiles = testFilesMatch ? Number(testFilesMatch[2]) : null;
const passedTests = testsMatch ? Number(testsMatch[1]) : null;
const totalTests = testsMatch ? Number(testsMatch[2]) : null;

const pack = run(
  "npm",
  ["pack", "--pack-destination", runDir],
  {
    cwd: isolatedRepo,
    env: {
      ...process.env,
      NPM_CONFIG_CACHE: mkdtempSync(join(tmpdir(), "nova-cli-npm-cache-")),
    },
  },
);
const packLog = writeRunLog("npm-pack.log", pack);
const tarballName = readdirSync(runDir).find((name) => name.endsWith(".tgz"));
const tarballPath = tarballName ? join(runDir, tarballName) : null;
const installRoot = mkdtempSync(join(tmpdir(), "nova-cli-release-install-"));
const install = tarballPath && existsSync(tarballPath)
  ? run(
      "npm",
      ["install", "--prefix", installRoot, "--ignore-scripts", tarballPath],
      {
        cwd: runDir,
        env: {
          ...process.env,
          NPM_CONFIG_CACHE: mkdtempSync(
            join(tmpdir(), "nova-cli-npm-cache-"),
          ),
        },
      },
    )
  : {
      command: "npm install",
      exitCode: null,
      signal: null,
      durationMs: 0,
      stdout: "",
      stderr: "tarball missing",
      spawnError: "tarball missing",
    };
const installLog = writeRunLog("release-install.log", install);
const packedDist = join(isolatedRepo, "dist/index.js");
const installedDist = join(
  installRoot,
  "node_modules/nova-cli/dist/index.js",
);
const releaseCandidateImmutable =
  pack.exitCode === 0 &&
  install.exitCode === 0 &&
  Boolean(tarballPath) &&
  existsSync(tarballPath) &&
  existsSync(packedDist) &&
  existsSync(installedDist) &&
  sha256File(packedDist) === sha256File(installedDist);

const installedBinary = "/Users/nova-ai/.local/bin/nova";
const installedPackage = "/Users/nova-ai/.local/lib/node_modules/nova-cli";
const binaryRealpath = existsSync(installedBinary)
  ? realpathSync(installedBinary)
  : null;
const packageRealpath = existsSync(installedPackage)
  ? realpathSync(installedPackage)
  : null;
const binaryLink =
  existsSync(installedBinary) && lstatSync(installedBinary).isSymbolicLink()
    ? readlinkSync(installedBinary)
    : null;
const packageLink =
  existsSync(installedPackage) && lstatSync(installedPackage).isSymbolicLink()
    ? readlinkSync(installedPackage)
    : null;
const installedCliIsImmutableRelease =
  Boolean(binaryRealpath) &&
  Boolean(packageRealpath) &&
  !binaryRealpath.startsWith(`${repo}/`) &&
  packageRealpath !== repo &&
  !lstatSync(installedPackage).isSymbolicLink();

const qaEvidenceDir = join(repo, "docs/qa-2026-07-29/evidence");
const modelEvidencePath = join(qaEvidenceDir, "model-availability.json");
const liveCommandEvidencePath = join(
  qaEvidenceDir,
  "shell-live-readonly.json",
);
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
const observedAt = new Date().toISOString();
const modelEvidenceAgeHours =
  (Date.parse(observedAt) - Date.parse(modelEvidence.generatedAt)) / 3_600_000;
const modelCounts = modelEvidence.counts ?? {};
const liveModelInferenceReceipts =
  modelEvidenceAgeHours <= 24 &&
  modelCounts.verified === modelEvidence.total &&
  modelCounts.unavailable === 0 &&
  modelCounts["catalog-only"] === 0;
const advertisedCommandLiveOutcomes =
  liveCommandEvidence.executed ===
    liveCommandEvidence.discoveredShellCommands &&
  liveCommandEvidence.passed === liveCommandEvidence.executed &&
  (liveCommandEvidence.failures?.length ?? 0) === 0;
const allMandatoryTestsPass =
  mandatory.exitCode === 0 &&
  passedTests !== null &&
  passedTests === totalTests;
const prepack = packageJson.scripts?.prepack ?? null;
const prepublishOnly = packageJson.scripts?.prepublishOnly ?? null;
const releaseGateIncludesQaAll =
  typeof prepack === "string" && /\bqa:all\b/.test(prepack);
const ciAndReleaseGatesEnforced =
  ciWorkflowTracked &&
  remoteNames.size > 0 &&
  releaseGateIncludesQaAll &&
  typeof prepublishOnly === "string" &&
  /\bqa:all\b/.test(prepublishOnly);
const fullMandatoryQaPasses = qaAll.exitCode === 0;
const requirements = {
  "all-mandatory-tests-pass": allMandatoryTestsPass,
  "advertised-command-surface-has-live-outcome-evidence":
    advertisedCommandLiveOutcomes,
  "advertised-models-have-live-inference-receipts":
    liveModelInferenceReceipts,
  "installed-cli-is-an-immutable-release-artifact":
    installedCliIsImmutableRelease,
  "ci-and-release-gates-are-enforced": ciAndReleaseGatesEnforced,
};
const regressionGuardPassed =
  fullMandatoryQaPasses && Object.values(requirements).every(Boolean);

const db = new Database(join(novaAxRepo, "db/nova-ax.db"), {
  readonly: true,
});
const sourceRun = db
  .prepare(
    `SELECT id,task_id,company_id,team_id,actor_id,task_type,status,
      passed_institutions,evidence_digest,results_json,created_at
     FROM verification_runs WHERE id=?`,
  )
  .get(sourceRunId);
const loop = db
  .prepare("SELECT * FROM verification_loops WHERE id=?")
  .get(loopId);
const actions = db
  .prepare(
    `SELECT id,iteration,institution,failure,status,evidence_required_json
     FROM verification_remediations
     WHERE loop_id=? ORDER BY iteration,institution,failure`,
  )
  .all(loopId);
const attempts = db
  .prepare(
    "SELECT * FROM verification_loop_attempts WHERE loop_id=? ORDER BY created_at",
  )
  .all(loopId);
const receipts = db
  .prepare(
    `SELECT id,run_id,task_id,company_id,team_id,actor_id,issued_at
     FROM verification_receipts WHERE task_id=? ORDER BY issued_at`,
  )
  .all(taskId);
db.close();
const ledgerPath = writeJson("nova-ax-ledger.json", {
  observedAt,
  sourceRun: sourceRun
    ? {
        ...sourceRun,
        results: JSON.parse(sourceRun.results_json),
        results_json: undefined,
      }
    : null,
  loop,
  actions: actions.map((action) => ({
    ...action,
    evidenceRequired: JSON.parse(action.evidence_required_json),
    evidence_required_json: undefined,
  })),
  attempts,
  receipts,
});

const measurementPath = writeJson("machine-measurement.json", {
  schema: "nova-cli-remediation-measurement.v2",
  generatedAt: observedAt,
  subject: {
    taskId,
    companyId,
    teamId,
    actorId,
    loopId,
    sourceRunId,
    repository: repo,
    head,
    branch,
  },
  repositoryState: {
    trackedModified,
    untracked,
    remoteCount: remoteNames.size,
    ciWorkflowExists,
    ciWorkflowTracked,
  },
  mandatoryTests: {
    command: mandatory.command,
    exitCode: mandatory.exitCode,
    durationMs: mandatory.durationMs,
    passedTestFiles,
    totalTestFiles,
    passedTests,
    totalTests,
    baselinePassed: 595,
    targetPassed: totalTests,
    targetMet: allMandatoryTestsPass,
  },
  typecheck: {
    command: typecheck.command,
    exitCode: typecheck.exitCode,
    durationMs: typecheck.durationMs,
    targetMet: typecheck.exitCode === 0,
  },
  fullQa: {
    command: qaAll.command,
    exitCode: qaAll.exitCode,
    durationMs: qaAll.durationMs,
    targetExitCode: 0,
    targetMet: fullMandatoryQaPasses,
  },
  models: {
    source: modelEvidencePath,
    generatedAt: modelEvidence.generatedAt,
    ageHours: modelEvidenceAgeHours,
    total: modelEvidence.total,
    counts: modelCounts,
    currentVerified: modelCounts.verified ?? null,
    targetVerified: modelEvidence.total,
    freshAndCompleteLiveInferenceReceipts: liveModelInferenceReceipts,
  },
  commands: {
    liveSource: liveCommandEvidencePath,
    liveGeneratedAt: liveCommandEvidence.generatedAt,
    discovered: liveCommandEvidence.discoveredShellCommands,
    liveExecuted: liveCommandEvidence.executed,
    livePassed: liveCommandEvidence.passed,
    fixtureSource: fixtureCommandEvidencePath,
    fixtureExecuted: fixtureCommandEvidence.executed,
    completeLiveOutcomeEvidence: advertisedCommandLiveOutcomes,
  },
  release: {
    prepack,
    prepublishOnly,
    releaseGateIncludesQaAll,
    ciAndReleaseGatesEnforced,
    tarball: tarballPath
      ? {
          path: resolve(tarballPath),
          sha256: existsSync(tarballPath) ? sha256File(tarballPath) : null,
        }
      : null,
    isolatedInstall: {
      root: installRoot,
      exitCode: install.exitCode,
      packedDistSha256: existsSync(packedDist)
        ? sha256File(packedDist)
        : null,
      installedDistSha256: existsSync(installedDist)
        ? sha256File(installedDist)
        : null,
      immutableReleaseCandidate: releaseCandidateImmutable,
    },
    activeInstallation: {
      binary: installedBinary,
      binaryLink,
      binaryRealpath,
      package: installedPackage,
      packageLink,
      packageRealpath,
      binarySha256:
        binaryRealpath && existsSync(binaryRealpath)
          ? sha256File(binaryRealpath)
          : null,
      immutableReleaseInstallation: installedCliIsImmutableRelease,
    },
  },
  requirements,
  optimization: {
    readinessRequirementsBaselinePassed: 0,
    readinessRequirementsCurrentPassed: Object.values(requirements).filter(
      Boolean,
    ).length,
    readinessRequirementsTargetPassed: Object.keys(requirements).length,
    measuredImprovement:
      Object.values(requirements).filter(Boolean).length > 0,
    regressionGuardPassed,
  },
});

const evidenceFiles = [
  mandatoryLog,
  typecheckLog,
  qaAllLog,
  modelQaLog,
  packLog,
  installLog,
  measurementPath,
  ledgerPath,
  modelEvidencePath,
  liveCommandEvidencePath,
  fixtureCommandEvidencePath,
  ...(tarballPath && existsSync(tarballPath) ? [tarballPath] : []),
];
const hashesPath = writeJson("evidence-hashes.json", {
  generatedAt: new Date().toISOString(),
  files: Object.fromEntries(
    evidenceFiles.map((path) => [basename(path), sha256File(path)]),
  ),
});
const allRequirementsPass =
  fullMandatoryQaPasses &&
  typecheck.exitCode === 0 &&
  regressionGuardPassed &&
  Object.values(requirements).every(Boolean);
const remaining = [
  ...Object.entries(requirements)
    .filter(([, passed]) => !passed)
    .map(([id]) => id),
  ...(!fullMandatoryQaPasses ? ["full-mandatory-qa-suite"] : []),
  ...(!regressionGuardPassed ? ["optimization-regression-guard"] : []),
];
const sourceResults = sourceRun
  ? JSON.parse(sourceRun.results_json ?? "[]")
  : [];
const reportPath = writeText(
  "audit-report.md",
  `# Nova CLI team_cli-experience-2026 fresh remediation evidence

- Generated: \`${observedAt}\`
- Task: \`${taskId}\`
- Loop: \`${loopId}\`
- Source run: \`${sourceRunId}\`
- Repository HEAD: \`${head}\`
- Submission: **${allRequirementsPass ? "eligible for review" : "not submitted"}**

## Fresh machine results

| Check | Result | Evidence |
|---|---:|---|
| Mandatory tests | ${allMandatoryTestsPass ? "PASS" : "FAIL"} — ${passedTests}/${totalTests}, exit ${mandatory.exitCode} | \`mandatory-tests.log\` |
| Typecheck | ${typecheck.exitCode === 0 ? "PASS" : "FAIL"} — exit ${typecheck.exitCode} | \`typecheck.log\` |
| Full mandatory QA | ${fullMandatoryQaPasses ? "PASS" : "FAIL"} — exit ${qaAll.exitCode} | \`qa-all.log\` |
| Complete live command outcomes | ${advertisedCommandLiveOutcomes ? "PASS" : "FAIL"} — ${liveCommandEvidence.executed}/${liveCommandEvidence.discoveredShellCommands} executed | \`${liveCommandEvidencePath}\` |
| Fresh live model receipts | ${liveModelInferenceReceipts ? "PASS" : "FAIL"} — ${modelCounts.verified}/${modelEvidence.total} verified; age ${modelEvidenceAgeHours.toFixed(2)}h | \`${modelEvidencePath}\` |
| Immutable active installation | ${installedCliIsImmutableRelease ? "PASS" : "FAIL"} — \`${binaryRealpath}\` | \`machine-measurement.json\` |
| Immutable isolated release candidate | ${releaseCandidateImmutable ? "PASS" : "FAIL"} | \`${tarballPath ?? "tarball unavailable"}\` |
| CI and release gates enforced | ${ciAndReleaseGatesEnforced ? "PASS" : "FAIL"} — tracked CI=${ciWorkflowTracked}; remotes=${remoteNames.size}; prepack qa:all=${releaseGateIncludesQaAll} | \`machine-measurement.json\` |
| Regression guard | ${regressionGuardPassed ? "PASS" : "FAIL"} | \`machine-measurement.json\` |

## Authoritative Nova-AX state before any resubmission

| Institution | Decision |
|---|---:|
${sourceResults
  .map(
    (result) =>
      `| ${result.institution} | ${result.passed ? "PASS" : "FAIL"} |`,
  )
  .join("\n")}

- Source result: \`${sourceRun?.status ?? "unknown"}\`, \`${sourceRun?.passed_institutions ?? "unknown"}/6\`
- Receipt ID: ${receipts.length > 0 ? receipts.map((row) => `\`${row.id}\``).join(", ") : "none"}
- Loop status: \`${loop?.status ?? "unknown"}\`, iteration \`${loop?.current_iteration ?? "unknown"}/${loop?.max_iterations ?? "unknown"}\`
- Loop attempts: \`${attempts.length}\`
- Pending actions: \`${actions.filter((action) => action.status === "pending").length}\`

## Submission decision

${
  allRequirementsPass
    ? "All local gates passed. A Nova-AX verification submission may be prepared from this evidence, but no institution decision is claimed by this report."
    : "No new verification run or loop attempt was submitted because the fresh evidence still contains failed targets. Submitting known-failing claims would consume an iteration without resolving the actions."
}

## Remaining failures

${remaining.length > 0 ? remaining.map((item) => `- \`${item}\``).join("\n") : "- none"}

## Evidence integrity

- \`machine-measurement.json\`
- \`nova-ax-ledger.json\`
- \`evidence-hashes.json\`
- SHA-256 manifest: \`${sha256File(hashesPath)}\`
`,
);

process.stdout.write(
  `${JSON.stringify(
    {
      runDir: resolve(runDir),
      isolatedRepo,
      installRoot,
      reportPath,
      measurementPath,
      hashesPath,
      mandatory: {
        exitCode: mandatory.exitCode,
        passedTests,
        totalTests,
      },
      typecheck: { exitCode: typecheck.exitCode },
      qaAll: { exitCode: qaAll.exitCode },
      modelQa: { exitCode: modelQa.exitCode },
      releaseCandidateImmutable,
      requirements,
      regressionGuardPassed,
      allRequirementsPass,
      remaining,
      elapsedMs: Date.now() - startedAt.getTime(),
    },
    null,
    2,
  )}\n`,
);
