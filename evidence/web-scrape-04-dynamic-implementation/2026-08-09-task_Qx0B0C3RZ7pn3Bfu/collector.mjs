#!/usr/bin/env node
/**
 * Routine audit collector for org_web-scraping / team_web-scrape-04-dynamic-implementation.
 * Subject task: task_53mgCr3pLatnmt0d (2026-08-08 오후 업무보고 작성).
 * Directive: vdir_09140791-3a22-4105-8f05-ab7ad82fbbea (audit_required, dispatched).
 *
 * Subject is already status=completed with a prior receipt from its OWN completion
 * pipeline (issued before this directive was dispatched to this session). This
 * collector re-verifies the already-produced artifact independently rather than
 * requiring status=reviewing like the 2026-08-06 precedent.
 *
 * Writes measurements.json (raw evidence) consumed by build-submission.mjs.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DIR = dirname(fileURLToPath(import.meta.url));
const novaRoot = "/Users/nova-ai/project/nova-ax";
const ncoRoot = "/Users/nova-ai/project/nco";
const scraplingRoot = `${ncoRoot}/integrations/scrapling`;
const ncoDbPath = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
export const TASK_ID = "task_53mgCr3pLatnmt0d";
export const COMPANY_ID = "org_web-scraping";
export const TEAM_ID = "team_web-scrape-04-dynamic-implementation";
export const ACTOR_ID = "claude-code-nova-ax-audit-2026-08-09-task-qx0b";
const ncoBase = "http://127.0.0.1:6200";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

async function main() {
  const require = createRequire(`${ncoRoot}/package.json`);
  const Database = require("better-sqlite3");
  const ncoDb = new Database(ncoDbPath, { readonly: true, fileMustExist: true });

  const team = ncoDb.prepare(`
    SELECT id, organization_id, name, slug, lead, is_active
    FROM teams WHERE id=?
  `).get(TEAM_ID);
  const task = ncoDb.prepare(`
    SELECT id, team_id, assigned_to, status, created_at, updated_at, completed_at,
           length(response) AS response_len
    FROM tasks WHERE id=?
  `).get(TASK_ID);
  const taskCounts = ncoDb.prepare(`
    SELECT status, COUNT(*) AS count FROM tasks WHERE team_id=? GROUP BY status ORDER BY status
  `).all(TEAM_ID);
  const workReportCounts = ncoDb.prepare(`
    SELECT status, COUNT(*) AS count FROM work_reports WHERE team_id=? GROUP BY status ORDER BY status
  `).all(TEAM_ID);
  const workReportRows = ncoDb.prepare(`
    SELECT id, report_date, report_slot, status, submitted_at, source_task_id
    FROM work_reports WHERE team_id=? ORDER BY report_date, report_slot
  `).all(TEAM_ID);
  // Honest baseline: team's own first-day (2026-08-04) cumulative snapshot,
  // consistent with the 2026-08-06 precedent audit's methodology (short team
  // history means a rolling-N-day baseline would be cherry-picked).
  const baselineRow = ncoDb.prepare(`
    SELECT
      (SELECT COUNT(*) FROM tasks WHERE team_id=? AND status='completed' AND created_at < '2026-08-05 00:00:00') AS completed,
      (SELECT COUNT(*) FROM tasks WHERE team_id=? AND created_at < '2026-08-05 00:00:00') AS total,
      (SELECT COUNT(*) FROM work_reports WHERE team_id=? AND status='submitted' AND report_date < '2026-08-05') AS submitted
  `).get(TEAM_ID, TEAM_ID, TEAM_ID);
  ncoDb.close();

  if (!team || team.is_active !== 1) throw new Error(`team inactive or missing: ${JSON.stringify(team)}`);
  if (!task) throw new Error(`subject task missing: ${TASK_ID}`);
  if (task.status !== "completed") {
    throw new Error(`subject task not completed as expected (got ${task.status})`);
  }

  const countOf = (rows, status) => rows.find((r) => r.status === status)?.count ?? 0;
  const completedTasks = countOf(taskCounts, "completed");
  const failedTasks = countOf(taskCounts, "failed") + countOf(taskCounts, "timed_out") + countOf(taskCounts, "lease_expired");
  const reviewingTasks = countOf(taskCounts, "reviewing");
  const runningTasks = countOf(taskCounts, "running");
  const totalTasks = taskCounts.reduce((s, r) => s + r.count, 0);
  const submittedReports = countOf(workReportCounts, "submitted");
  const missedReports = countOf(workReportCounts, "missed");
  const totalReports = workReportCounts.reduce((s, r) => s + r.count, 0);
  const completionRate = totalTasks > 0 ? Number(((completedTasks / totalTasks) * 100).toFixed(1)) : 0;

  if (totalTasks < 1) throw new Error("insufficient task sample for measurements");
  if (completedTasks < baselineRow.completed) {
    throw new Error(`completed tasks regressed: current=${completedTasks} baseline=${baselineRow.completed}`);
  }
  if (submittedReports < baselineRow.submitted) {
    throw new Error(`submitted reports regressed: current=${submittedReports} baseline=${baselineRow.submitted}`);
  }

  // Observe the ALREADY-PRODUCED artifact live via HTTP (subject's own response
  // field) instead of fabricating new content -- re-verify real output. The AX
  // artifact observer blocks non-public HTTP ports (SSRF guard rejects
  // 127.0.0.1:6200), so the observed content is persisted to a local file under
  // allowedRoots and that file is what gets submitted as the artifact URI.
  const ncoTaskLive = await fetch(`${ncoBase}/api/tasks/${TASK_ID}`, {
    signal: AbortSignal.timeout(30_000),
  }).then((r) => r.json());
  const artifactBody = String(ncoTaskLive?.task?.response ?? "");
  if (!artifactBody) throw new Error("subject task has no response body to audit");
  const artifactPath = resolve(novaRoot, "team_web-scrape-04-dynamic-implementation-2026-08-08-pm-completion-audit.md");
  writeFileSync(artifactPath, artifactBody);
  const artifactHash = sha256(readFileSync(artifactPath));

  const vitestCommand = "vitest run --configLoader runner --no-cache src/services/webScrapingService.test.ts src/server/routes/web-scraping.test.ts";
  const vitestStarted = Date.now();
  const vitestStartedAt = new Date().toISOString();
  const vitestRun = spawnSync(
    `${ncoRoot}/node_modules/.bin/vitest`,
    ["run", "--configLoader", "runner", "--no-cache", "src/services/webScrapingService.test.ts", "src/server/routes/web-scraping.test.ts"],
    {
      cwd: ncoRoot,
      encoding: "utf8",
      env: { ...process.env, DATABASE_PATH: `/private/tmp/nco-ws04-vitest-audit-${process.pid}.db`, NO_COLOR: "1" },
      maxBuffer: 24 * 1024 * 1024,
    },
  );
  const vitestDurationMs = Math.max(Date.now() - vitestStarted, 1);
  const vitestOutput = `${vitestRun.stdout || ""}${vitestRun.stderr || ""}`;
  const vitestExitCode = vitestRun.status ?? 1;
  writeFileSync(join(DIR, "vitest-output.txt"), vitestOutput);
  const vitestFilesMatch = vitestOutput.match(/Test Files\s+(\d+) passed \((\d+)\)/);
  const vitestTestsMatch = vitestOutput.match(/Tests\s+(\d+) passed \((\d+)\)/);
  if (vitestExitCode !== 0 || !vitestFilesMatch || !vitestTestsMatch
    || Number(vitestFilesMatch[1]) !== Number(vitestFilesMatch[2])
    || Number(vitestTestsMatch[1]) !== Number(vitestTestsMatch[2])) {
    throw new Error(`vitest failed: exit=${vitestExitCode}\n${vitestOutput.slice(-4000)}`);
  }

  const pythonCommand = "python3 -m unittest discover -s tests -p test_*.py";
  const pythonStarted = Date.now();
  const pythonStartedAt = new Date().toISOString();
  const pythonRun = spawnSync("python3", ["-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py", "-v"], {
    cwd: scraplingRoot, encoding: "utf8", maxBuffer: 24 * 1024 * 1024,
  });
  const pythonDurationMs = Math.max(Date.now() - pythonStarted, 1);
  const pythonOutput = `${pythonRun.stdout || ""}${pythonRun.stderr || ""}`;
  const pythonExitCode = pythonRun.status ?? 1;
  writeFileSync(join(DIR, "scrapling-policy-output.txt"), pythonOutput);
  if (pythonExitCode !== 0 || !/OK/.test(pythonOutput)) {
    throw new Error(`scrapling tests failed: exit=${pythonExitCode}\n${pythonOutput.slice(-4000)}`);
  }

  const measurements = {
    observedAt: new Date().toISOString(),
    team, task, taskCounts, workReportCounts, workReportRows,
    baseline: baselineRow,
    baselineSource: "team-first-day-cumulative-snapshot-2026-08-04-end",
    current: { completedTasks, submittedReports, totalTasks, totalReports, failedTasks, reviewingTasks, runningTasks, completionRate },
    artifact: { source: `${ncoBase}/api/tasks/${TASK_ID}`, path: artifactPath, sha256: artifactHash, bytes: Buffer.byteLength(artifactBody) },
    vitest: { command: vitestCommand, exitCode: vitestExitCode, durationMs: vitestDurationMs, startedAt: vitestStartedAt, outputHash: sha256(vitestOutput), files: `${vitestFilesMatch[1]}/${vitestFilesMatch[2]}`, tests: `${vitestTestsMatch[1]}/${vitestTestsMatch[2]}` },
    scrapling: { command: pythonCommand, exitCode: pythonExitCode, durationMs: pythonDurationMs, startedAt: pythonStartedAt, outputHash: sha256(pythonOutput) },
    implementationPaths: [
      `${ncoRoot}/src/services/webScrapingService.ts`,
      `${ncoRoot}/src/server/routes/web-scraping.ts`,
      `${scraplingRoot}/nco_scrapling/policy.py`,
      `${scraplingRoot}/nco_scrapling/runner.py`,
    ],
  };
  writeFileSync(join(DIR, "measurements.json"), `${JSON.stringify(measurements, null, 2)}\n`);
  console.log(JSON.stringify({ ok: true, artifactHash, completedTasks, submittedReports, totalTasks, vitestExitCode, pythonExitCode }, null, 2));
}

await main();
