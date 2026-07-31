#!/usr/bin/env node
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  existsSync,
  statSync,
  mkdirSync,
  readdirSync,
} from "node:fs";
import { dirname, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = "/Users/nova-ai/project/nova-ax/evidence/org_nova-ax/team_support-lead/2026-07-30";
mkdirSync(EVIDENCE_DIR, { recursive: true });
const require = createRequire(import.meta.url);
const Database = require("/Users/nova-ai/project/nco/node_modules/better-sqlite3");

const NCO_DB = "/Users/nova-ai/project/nco/db/nco.db";
const NOVA_AX_ROOT = "/Users/nova-ai/project/nova-ax";
const NCO_ROOT = "/Users/nova-ai/project/nco";
const COMPANY_ID = "org_nova-ax";
const TEAM_ID = "team_support-lead";
const DIRECTIVE_TASK_ID = "task_xrhG87Y-HuqZZ9YC";
const DIRECTIVE_ID = "vdir_c098ac57-527f-4178-8730-7bb308839697";
const PRODUCER = "nova-ax-support-evidence-collector";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const observedAt = new Date().toISOString();
const since7d = "datetime('now', '-7 days')";

function koreanCharCount(text) {
  return (text.match(/[\uAC00-\uD7A3]/g) ?? []).length;
}

function fingerprintFile(path, type) {
  if (!existsSync(path)) {
    return { type, path, exists: false, sha256: null, byteSize: 0, modifiedAt: null, koreanCharacters: 0, evidenceTier: "missing" };
  }
  const buf = readFileSync(path);
  const text = buf.toString("utf8");
  const stat = statSync(path);
  return {
    type,
    path,
    exists: true,
    sha256: sha256(buf),
    byteSize: buf.byteLength,
    modifiedAt: stat.mtime.toISOString(),
    koreanCharacters: koreanCharCount(text),
    evidenceTier: "T1",
  };
}

function listTeamRunnerReports() {
  const dir = resolve(NCO_ROOT, "data/team-runner");
  return readdirSync(dir)
    .filter((name) => name.startsWith("team_support-lead-") && name.endsWith(".md"))
    .map((name) => resolve(dir, name));
}

function listRoleReports() {
  const dir = resolve(NCO_ROOT, "REPORTS");
  return readdirSync(dir)
    .filter((name) => name.includes("support-lead"))
    .map((name) => resolve(dir, name));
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
      evidence.taskStatsCumulative = db.prepare(`
        SELECT COUNT(*) AS total,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status IN ('failed','timed_out','lease_expired') THEN 1 ELSE 0 END) AS failed
        FROM tasks WHERE team_id = ?
      `).get(TEAM_ID);
    } catch (error) {
      evidence.errors.push({ query: "taskStatsCumulative", message: String(error) });
    }
    try {
      evidence.workReportStats7d = db.prepare(`
        SELECT status, COUNT(*) AS count FROM work_reports
        WHERE team_id = ? AND report_date >= date('now','-7 days')
        GROUP BY status ORDER BY status
      `).all(TEAM_ID);
      evidence.submittedReports7d = evidence.workReportStats7d
        .filter((row) => row.status === "submitted")
        .reduce((sum, row) => sum + row.count, 0);
    } catch (error) {
      evidence.errors.push({ query: "workReportStats7d", message: String(error) });
    }
    try {
      evidence.teamRow = db.prepare(`
        SELECT id, name, organization_id, is_active, lead FROM teams WHERE id = ?
      `).get(TEAM_ID) ?? null;
    } catch (error) {
      evidence.errors.push({ query: "teamRow", message: String(error) });
    }
    try {
      evidence.directiveTask = db.prepare(`
        SELECT id, team_id, status, created_at FROM tasks WHERE id = ?
      `).get(DIRECTIVE_TASK_ID) ?? null;
    } catch (error) {
      evidence.errors.push({ query: "directiveTask", message: String(error) });
    }
    try {
      evidence.agentStats = db.prepare(`
        SELECT id, name, score, status,
          (SELECT COUNT(*) FROM tasks t WHERE t.agent_id = a.id) AS task_count
        FROM agents a WHERE a.removed_at IS NULL AND a.id IN ('ollama','agy','claude-code','opencode')
        ORDER BY a.id
      `).all();
    } catch (error) {
      evidence.errors.push({ query: "agentStats", message: String(error) });
    }
  } catch (error) {
    evidence.errors.push({ query: "open", message: String(error) });
  } finally {
    try { db?.close(); } catch { /* ignore */ }
  }
  return evidence;
}

const deliverablePaths = [
  ...listTeamRunnerReports(),
  ...listRoleReports(),
  resolve(NCO_ROOT, "data/team-runner/team_support-lead.last"),
];

const deliverables = deliverablePaths.map((path) => {
  const type = path.endsWith(".last")
    ? "team-runner-pointer"
    : path.includes("/REPORTS/")
      ? "dated-role-report"
      : "team-runner-report";
  return fingerprintFile(path, type);
});

const catalogedCount = deliverables.filter((d) => d.exists).length;
const totalBytes = deliverables.reduce((sum, d) => sum + (d.byteSize ?? 0), 0);
const totalKoreanCharacters = deliverables.reduce((sum, d) => sum + (d.koreanCharacters ?? 0), 0);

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
const taskStats7d = ncoDbEvidence.taskStats7d ?? { total: 0, completed: 0, failed: 0 };
const submittedReports7d = ncoDbEvidence.submittedReports7d ?? 0;
const runnerCoverageDates = deliverables
  .filter((d) => d.type === "team-runner-report" && d.exists)
  .length;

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
    output: "support-lead-audit-bundle.json#ncoDbEvidence",
    sha256: sha256(JSON.stringify(ncoDbEvidence)),
  },
  {
    producer: PRODUCER,
    kind: "ci",
    source: "filesystem SHA-256 of support deliverables",
    output: "support-lead-audit-bundle.json#deliverables",
    sha256: sha256(JSON.stringify(deliverables)),
    catalogedCount,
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

const bundle = {
  schema: "nova-ax.support-lead-audit.v1",
  status: "final",
  generatedAt: observedAt,
  observer: {
    id: PRODUCER,
    independentFromTaskActor: true,
    machineProduced: true,
    method: "node:fs stat/read + sha256; better-sqlite3 readonly over nco.db",
  },
  scope: {
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    teamName: ncoDbEvidence.teamRow?.name ?? "지원 운영팀",
    directiveId: DIRECTIVE_ID,
    taskId: DIRECTIVE_TASK_ID,
    auditCycle: 1,
    priorRunId: null,
  },
  artifactInventory: {
    fileCount: catalogedCount,
    totalBytes,
    totalKoreanCharacters,
    byType: deliverables.reduce((acc, d) => {
      acc[d.type] = (acc[d.type] ?? 0) + (d.exists ? 1 : 0);
      return acc;
    }, {}),
  },
  deliverables,
  ncoDbEvidence,
  machineBaselines: {
    tasks7dTotal: Number(taskStats7d.total ?? 0),
    tasks7dCompleted: Number(taskStats7d.completed ?? 0),
    tasks7dFailed: Number(taskStats7d.failed ?? 0),
    workReportsSubmitted7d: submittedReports7d,
    runnerCoverageDates,
  },
  testRun,
  independentEvidence,
};

const bundlePath = resolve(EVIDENCE_DIR, "support-lead-audit-bundle.json");
const bundleBody = JSON.stringify(bundle, null, 2);
writeFileSync(bundlePath, bundleBody);
const bundleSha256 = sha256(readFileSync(bundlePath));

writeFileSync(resolve(EVIDENCE_DIR, "evidence-index.json"), JSON.stringify({
  producer: PRODUCER,
  observedAt,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  taskId: DIRECTIVE_TASK_ID,
  artifact: { path: bundlePath, sha256: bundleSha256, byteSize: Buffer.byteLength(bundleBody, "utf8") },
  catalogedCount,
  submittedReports7d,
  runnerCoverageDates,
  testRun: { exitCode: testExitCode, durationMs: testDurationMs },
  independentEvidence,
}, null, 2));

console.log("COLLECT_DONE");
console.log("BUNDLE_PATH", bundlePath);
console.log("BUNDLE_SHA256", bundleSha256);
console.log("CATALOGED_COUNT", catalogedCount);
console.log("SUBMITTED_REPORTS_7D", submittedReports7d);
console.log("RUNNER_COVERAGE_DATES", runnerCoverageDates);
console.log("TEST_EXIT", testExitCode);
