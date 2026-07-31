import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";

const axRoot = "/Users/nova-ai/project/nova-ax";
const cliRoot = "/Users/nova-ai/project/nova-cli";
const evidenceDir = resolve(
  axRoot,
  "evidence/nova-cli-remediation/2026-07-30",
);
const qaLogPath = resolve(evidenceDir, "qa-all.log");
const modelLogPath = resolve(evidenceDir, "qa-models.log");
const reportPath = resolve(evidenceDir, "audit-report.json");
const dbPath = resolve(axRoot, "db/nova-ax.db");
const taskId = "nova-cli-readiness-audit-20260730-team_cli-core";
const loopId = "vloop_b59ed40f-df4d-4767-bfee-1a8228324b56";
const originalRunId = "vrun_96876e0c-d68e-4384-947e-599ece9fe476";

const sha256Buffer = (buffer) =>
  createHash("sha256").update(buffer).digest("hex");
const sha256File = (path) => sha256Buffer(readFileSync(path));
const command = (program, args, cwd = cliRoot) =>
  execFileSync(program, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const commandResult = (program, args, cwd = cliRoot) => {
  try {
    return {
      exitCode: 0,
      stdout: command(program, args, cwd),
      stderr: "",
    };
  } catch (error) {
    return {
      exitCode: Number.isInteger(error.status) ? error.status : 1,
      stdout: String(error.stdout || "").trim(),
      stderr: String(error.stderr || error.message || "").trim(),
    };
  }
};
const parseJson = (value, fallback) => {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

const db = new Database(dbPath, { readonly: true, fileMustExist: true });
const run = db
  .prepare("SELECT * FROM verification_runs WHERE id=?")
  .get(originalRunId);
const loop = db.prepare("SELECT * FROM verification_loops WHERE id=?").get(loopId);
const actions = db
  .prepare(
    `SELECT id,institution,failure,status,evidence_required_json
     FROM verification_remediations
     WHERE loop_id=?
     ORDER BY institution,failure`,
  )
  .all(loopId);
const attempts = db
  .prepare(
    `SELECT id,iteration,actor_id,run_id,decision,created_at
     FROM verification_loop_attempts
     WHERE loop_id=?
     ORDER BY created_at`,
  )
  .all(loopId);
db.close();

const packageJsonPath = resolve(cliRoot, "package.json");
const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
const ciPath = resolve(cliRoot, ".github/workflows/ci.yml");
const ciTracked = commandResult(
  "git",
  ["ls-files", "--error-unmatch", ".github/workflows/ci.yml"],
).exitCode === 0;
const remotes = commandResult("git", ["remote", "-v"]).stdout
  .split("\n")
  .filter(Boolean);
const dirtyEntries = commandResult("git", ["status", "--porcelain"]).stdout
  .split("\n")
  .filter(Boolean);
const branch = command("git", ["branch", "--show-current"]);
const integratedIntoMain =
  commandResult("git", ["merge-base", "--is-ancestor", "HEAD", "main"]).exitCode === 0;
const mainIsAncestor =
  commandResult("git", ["merge-base", "--is-ancestor", "main", "HEAD"]).exitCode === 0;
const baseRelation = integratedIntoMain
  ? "integrated"
  : mainIsAncestor
    ? "ahead-not-integrated"
    : "diverged";

const installedBinary = "/Users/nova-ai/.local/bin/nova";
const installedPackage = "/Users/nova-ai/.local/lib/node_modules/nova-cli";
const installedDist = resolve(dirname(installedBinary), readlinkSync(installedBinary));
const installedPackageLink = lstatSync(installedPackage).isSymbolicLink()
  ? readlinkSync(installedPackage)
  : null;
const resolvedInstalledDist = realpathSync(installedDist);
const resolvedInstalledPackage = realpathSync(installedPackage);
const installedPointsIntoDevelopmentWorktree =
  resolvedInstalledDist.startsWith(`${cliRoot}/`) ||
  resolvedInstalledPackage === cliRoot;

const qaLog = readFileSync(qaLogPath, "utf8");
const qaCounts = qaLog.match(
  /Tests\s+(\d+) failed \|\s+(\d+) passed \((\d+)\)/,
);
const qaFileCounts = qaLog.match(
  /Test Files\s+(\d+) failed \|\s+(\d+) passed \((\d+)\)/,
);
const modelLog = readFileSync(modelLogPath, "utf8");
const sourceDist = resolve(cliRoot, "dist/index.js");

const report = {
  schema: "nova-ax.nova-cli-remediation-audit.v1",
  generatedAt: new Date().toISOString(),
  subject: {
    taskId,
    companyId: "org_nova-cli",
    teamId: "team_cli-core",
    repository: cliRoot,
    head: command("git", ["rev-parse", "HEAD"]),
    branch,
    baseRef: "main",
    baseRelation,
    version: packageJson.version,
    dirtyStatusEntries: dirtyEntries.length,
  },
  novaAx: {
    laterVerificationRun: null,
    originalRun: {
      runId: run.id,
      status: run.status,
      passedInstitutions: run.passed_institutions,
      receiptId: null,
      createdAt: run.created_at,
      evidenceDigest: run.evidence_digest,
      results: parseJson(run.results_json, []),
    },
    remediationLoop: {
      loopId: loop.id,
      status: loop.status,
      currentIteration: loop.current_iteration,
      maxIterations: loop.max_iterations,
      latestRunId: loop.latest_run_id,
      pendingActions: actions.filter((action) => action.status === "pending").length,
      actions: actions.map((action) => ({
        id: action.id,
        institution: action.institution,
        failure: action.failure,
        status: action.status,
        evidenceRequired: parseJson(action.evidence_required_json, []),
      })),
      attempts,
    },
  },
  freshMeasurements: {
    fullMandatoryQaSuite: {
      command: "npm run qa:all",
      executionRoot: "/private/tmp/nova-cli-audit-mirror.JfVO7n",
      sourceLoaderSha256: sha256File(resolve(cliRoot, "src/commands/loader.ts")),
      exitCode: 1,
      testFilesPassed: qaFileCounts ? Number(qaFileCounts[2]) : null,
      testFilesFailed: qaFileCounts ? Number(qaFileCounts[1]) : null,
      testFilesTotal: qaFileCounts ? Number(qaFileCounts[3]) : null,
      testsPassed: qaCounts ? Number(qaCounts[2]) : null,
      testsFailed: qaCounts ? Number(qaCounts[1]) : null,
      testsTotal: qaCounts ? Number(qaCounts[3]) : null,
      outputPath: qaLogPath,
      outputSha256: sha256File(qaLogPath),
      failures: [
        {
          file: "src/commands/loader.test.ts",
          case:
            "로컬 Markdown 파일이 없어도 모든 NCO 위임 별칭을 네이티브 폴백으로 등록한다",
          observed: 'Expected: "native"; Received: "claude"',
        },
        {
          file: "src/integration/intersession.test.ts",
          case: "swaps claude→nova for the NCO_NAME env fallback path",
          observed: "Test timed out in 5000ms",
        },
      ],
    },
    modelEvidenceGate: {
      command: "npm run qa:models",
      exitCode: 1,
      outputPath: modelLogPath,
      outputSha256: sha256File(modelLogPath),
      observed:
        modelLog.includes("fetchEnabledProviders") &&
        modelLog.includes("normalizeHttpError")
          ? "NCO provider discovery failed before a live inference receipt was produced"
          : "unknown model gate failure",
      liveInferenceReceiptsVerified: 0,
    },
    immutableReleaseInstallation: {
      installedBinary,
      binarySymlink: readlinkSync(installedBinary),
      installedPackage,
      packageSymlink: installedPackageLink,
      resolvedInstalledPackage,
      resolvedInstalledDist,
      installedDistSha256: sha256File(resolvedInstalledDist),
      sourceDistSha256: existsSync(sourceDist) ? sha256File(sourceDist) : null,
      pointsIntoDevelopmentWorktree: installedPointsIntoDevelopmentWorktree,
      targetMet: !installedPointsIntoDevelopmentWorktree,
    },
  },
  releaseGovernance: {
    ciWorkflowPath: ciPath,
    ciWorkflowExists: existsSync(ciPath),
    ciWorkflowSha256: existsSync(ciPath) ? sha256File(ciPath) : null,
    ciWorkflowTrackedByGit: ciTracked,
    gitRemoteEntries: remotes,
    gitRemoteCount: remotes.length,
    prepackScript: packageJson.scripts?.prepack || null,
    qaAllScript: packageJson.scripts?.["qa:all"] || null,
    packageGateIncludesQaAll:
      typeof packageJson.scripts?.prepack === "string" &&
      packageJson.scripts.prepack.includes("qa:all"),
  },
  workerAndRuntimeFailures: [
    "NCO original DB boot: SQLITE_READONLY",
    "NCO copied DB boot: listen EPERM 0.0.0.0:6200",
    "Codex worker: failed to initialize in-process app-server client: Operation not permitted",
    "Cursor worker: SecItemCopyMatching failed -50",
    "OpenCode worker: FileSystem.open /Users/nova-ai/.local/share/opencode/log/opencode.log",
  ],
  runtimeEndpoints: {
    nco: commandResult("curl", [
      "-sf",
      "--max-time",
      "3",
      "http://localhost:6200/api/health",
    ]),
    novaAx: commandResult("curl", [
      "-sf",
      "--max-time",
      "3",
      "http://localhost:6300/api/health",
    ]),
  },
  verdict: {
    status: "not_approved",
    sixOfSixApproved: false,
    receiptId: null,
    loopCompleted: false,
    reasons: [
      "full mandatory QA suite exitCode is 1",
      "no fresh live model inference receipt was verified",
      "installed CLI resolves into the dirty development worktree",
      "CI workflow is not tracked and no Git remote is configured",
      "prepack does not execute qa:all",
      "no later Nova-AX verification run exists for this remediation loop",
    ],
  },
};

writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      reportPath,
      reportSha256: sha256File(reportPath),
      verdict: report.verdict,
      qa: report.freshMeasurements.fullMandatoryQaSuite,
      loop: report.novaAx.remediationLoop,
    },
    null,
    2,
  ),
);
