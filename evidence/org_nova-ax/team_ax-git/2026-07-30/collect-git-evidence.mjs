#!/usr/bin/env node
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, resolve, basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = "/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_ax-git/2026-07-30";
mkdirSync(EVIDENCE_DIR, { recursive: true });
const require = createRequire(import.meta.url);
const Database = require("/Users/nova-ai/project/nco/node_modules/better-sqlite3");

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const NOVA_AX_ROOT = "/Users/nova-ai/project/nova-ax";
const NCO_ROOT = "/Users/nova-ai/project/nco";
const TEAM_RUNNER_DIR = join(NCO_ROOT, "data/team-runner");
const COMPANY_ID = "org_nova-ax";
const TEAM_ID = "team_ax-git";
const TASK_ID = "task_KfXlqhioqNP3Om1-";
const PRODUCER = "nova-ax-git-evidence-collector";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const observedAt = new Date().toISOString();
const since7d = "datetime('now', '-7 days')";

function fingerprintFile(path, type = "git-artifact") {
  if (!existsSync(path)) {
    return { type, path, name: basename(path), exists: false, sha256: null, byteSize: 0, modifiedAt: null, evidenceTier: "missing" };
  }
  const buf = readFileSync(path);
  const stat = statSync(path);
  return {
    type,
    path,
    name: basename(path),
    exists: true,
    sha256: sha256(buf),
    byteSize: buf.byteLength,
    modifiedAt: stat.mtime.toISOString(),
    evidenceTier: "T1",
  };
}

function runGit(repo, args) {
  try {
    return execSync(`git -C ${repo} ${args}`, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (error) {
    return `${error.stdout || ""}\n${error.stderr || ""}\n${error.message || ""}`.trim();
  }
}

function collectRepoSnapshot(repo, label) {
  const branch = runGit(repo, "rev-parse --abbrev-ref HEAD");
  const head = runGit(repo, "rev-parse HEAD");
  const status = runGit(repo, "status --porcelain");
  const recent = runGit(repo, "log -5 --oneline --no-decorate");
  const snapshot = {
    label,
    repo,
    branch,
    head,
    dirtyFileCount: status ? status.split("\n").filter(Boolean).length : 0,
    statusPorcelain: status,
    recentCommits: recent.split("\n").filter(Boolean),
    observedAt,
  };
  const snapshotPath = resolve(EVIDENCE_DIR, `${label}-git-snapshot.json`);
  writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2));
  return { snapshot, snapshotPath };
}

function listTeamRunnerFiles() {
  const files = readdirSync(TEAM_RUNNER_DIR)
    .filter((name) => name.startsWith("team_ax-git") && name.endsWith(".md"))
    .sort()
    .slice(-7);
  return files.map((name) => join(TEAM_RUNNER_DIR, name));
}

function queryNcoDb() {
  const evidence = { source: NCO_DB, readonly: true, observedAt, errors: [] };
  let db;
  try {
    db = new Database(NCO_DB, { readonly: true, fileMustExist: true });
    try {
      evidence.taskStats7d = db.prepare(`
        SELECT COUNT(*) AS total,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status IN ('failed','timed_out','lease_expired') THEN 1 ELSE 0 END) AS failed
        FROM tasks WHERE team_id = ? AND created_at > ${since7d}
      `).get(TEAM_ID);
    } catch (error) {
      evidence.errors.push({ query: "taskStats7d", message: String(error) });
    }
    try {
      evidence.workReports7d = db.prepare(`
        SELECT COUNT(*) AS total,
          SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted,
          SUM(CASE WHEN status = 'missed' THEN 1 ELSE 0 END) AS missed
        FROM work_reports WHERE team_id = ? AND report_date > date('now', '-7 days')
      `).get(TEAM_ID);
    } catch (error) {
      evidence.errors.push({ query: "workReports7d", message: String(error) });
    }
    try {
      evidence.teamRow = db.prepare(`
        SELECT id, name, organization_id, is_active, lead FROM teams WHERE id = ?
      `).get(TEAM_ID) ?? null;
    } catch (error) {
      evidence.errors.push({ query: "teamRow", message: String(error) });
    }
  } catch (error) {
    evidence.errors.push({ query: "open", message: String(error) });
  } finally {
    try { db?.close(); } catch { /* ignore */ }
  }
  return evidence;
}

const runnerFiles = listTeamRunnerFiles();
const deliverables = [
  ...runnerFiles.map((path) => fingerprintFile(path, "team-runner-report")),
  fingerprintFile(join(TEAM_RUNNER_DIR, "team_ax-git.last"), "team-runner-pointer"),
];
const novaAxRepo = collectRepoSnapshot(NOVA_AX_ROOT, "nova-ax");
const ncoRepo = collectRepoSnapshot(NCO_ROOT, "nco");
deliverables.push(
  fingerprintFile(novaAxRepo.snapshotPath, "git-snapshot"),
  fingerprintFile(ncoRepo.snapshotPath, "git-snapshot"),
);

const catalogedCount = deliverables.filter((d) => d.exists).length;

let testOutput = "";
let testExitCode = 1;
const testStarted = Date.now();
try {
  testOutput = execSync("npm run test:verification", {
    cwd: NOVA_AX_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 32 * 1024 * 1024,
  });
  testExitCode = 0;
} catch (error) {
  testOutput = `${error.stdout || ""}\n${error.stderr || ""}\n${error.message || ""}`;
  testExitCode = typeof error.status === "number" ? error.status : 1;
}
const testDurationMs = Math.max(1, Date.now() - testStarted);
writeFileSync(resolve(EVIDENCE_DIR, "verification-suite.log"), testOutput);

const ncoDbEvidence = queryNcoDb();
const gitSnapshots = { novaAx: novaAxRepo.snapshot, nco: ncoRepo.snapshot };
const testRun = {
  name: "verification-suite",
  command: "npm run test:verification",
  cwd: NOVA_AX_ROOT,
  exitCode: testExitCode,
  durationMs: testDurationMs,
  outputLog: resolve(EVIDENCE_DIR, "verification-suite.log"),
  outputHash: sha256(testOutput.slice(0, 50000)),
  observedAt,
};

const independentEvidence = [
  {
    producer: PRODUCER,
    kind: "ci",
    source: "read-only NCO SQLite queries",
    output: "audit-artifact.json#ncoDbEvidence",
    sha256: sha256(JSON.stringify(ncoDbEvidence)),
  },
  {
    producer: PRODUCER,
    kind: "ci",
    source: "filesystem SHA-256 of git team deliverables",
    output: "audit-artifact.json#deliverables",
    sha256: sha256(JSON.stringify(deliverables)),
    catalogedCount,
  },
  {
    producer: PRODUCER,
    kind: "ci",
    source: "git rev-parse/status/log snapshots",
    output: "audit-artifact.json#gitSnapshots",
    sha256: sha256(JSON.stringify(gitSnapshots)),
  },
  {
    producer: PRODUCER,
    kind: "ci",
    command: "npm run test:verification",
    output: "verification-suite.log",
    sha256: sha256(readFileSync(resolve(EVIDENCE_DIR, "verification-suite.log"))),
    exitCode: testExitCode,
  },
];

const metricEvidenceHashes = {
  "git-deliverables-cataloged": sha256(JSON.stringify({ current: catalogedCount, target: 5 })),
  "git-runner-reports-7d": sha256(JSON.stringify({ count: runnerFiles.length })),
  "nco-task-stats-7d": sha256(JSON.stringify(ncoDbEvidence.taskStats7d ?? {})),
  "nco-work-reports-7d": sha256(JSON.stringify(ncoDbEvidence.workReports7d ?? {})),
};

const artifact = {
  schema: "nova-ax.ax-git-audit.v1",
  status: "final",
  generatedAt: observedAt,
  producer: PRODUCER,
  scope: {
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    teamName: ncoDbEvidence.teamRow?.name ?? "Git 형상관리팀",
    directiveTaskId: TASK_ID,
  },
  deliverables,
  gitSnapshots,
  ncoDbEvidence,
  testRun,
  independentEvidence,
  metricEvidenceHashes,
};

const artifactPath = resolve(EVIDENCE_DIR, "audit-artifact.json");
const artifactBody = JSON.stringify(artifact, null, 2);
writeFileSync(artifactPath, artifactBody);
const artifactSha256 = sha256(readFileSync(artifactPath));

writeFileSync(resolve(EVIDENCE_DIR, "evidence-index.json"), JSON.stringify({
  producer: PRODUCER,
  observedAt,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  taskId: TASK_ID,
  artifact: { path: artifactPath, sha256: artifactSha256, byteSize: Buffer.byteLength(artifactBody, "utf8") },
  catalogedCount,
  runnerFileCount: runnerFiles.length,
  testRun: { exitCode: testExitCode, durationMs: testDurationMs },
  metricEvidenceHashes,
  independentEvidence,
}, null, 2));

console.log("COLLECT_DONE");
console.log("ARTIFACT_PATH", artifactPath);
console.log("ARTIFACT_SHA256", artifactSha256);
console.log("CATALOGED_COUNT", catalogedCount);
console.log("RUNNER_FILES", runnerFiles.length);
console.log("TEST_EXIT", testExitCode);
