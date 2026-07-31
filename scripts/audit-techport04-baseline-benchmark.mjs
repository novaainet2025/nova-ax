#!/usr/bin/env node
// Independent machine collector for the Nova-AX audit of
// org_technology-porting / team_tech-port-04-baseline-benchmark.
//
// It measures only what it can observe itself:
//   - filesystem state + sha256 of the team's shipped deliverables
//   - git-derived baseline for the gateway-down regression test
//   - live execution of the team's regression suite and the TypeScript build
//   - read-only NCO SQLite counts for report compliance and task outcomes
// No number in the output is supplied by a human or an LLM.

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const NCO_ROOT = "/Users/nova-ai/project/nco";
const NCO_DB = `${NCO_ROOT}/db/nco.db`;
const TEAM_ID = "team_tech-port-04-baseline-benchmark";
const COMPANY_ID = "org_technology-porting";
const FIX_COMMIT = "8ed32bf"; // commit that introduced the gateway-down INFRA_EXCLUSION clause
const OUT_DIR =
  `/Users/nova-ai/project/nova-ax/evidence/${COMPANY_ID}/${TEAM_ID}`;

const sha256 = buf => createHash("sha256").update(buf).digest("hex");
const sha256File = path => sha256(readFileSync(path));

function sql(query) {
  return execFileSync("sqlite3", ["-readonly", NCO_DB, query], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
}

function git(args) {
  return execFileSync("git", args, {
    cwd: NCO_ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
}

function runCommand(name, file, args, outPath) {
  const started = performance.now();
  const result = spawnSync(file, args, {
    cwd: NCO_ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const durationMs = Math.max(1, Math.round(performance.now() - started));
  const output = `${result.stdout || ""}${result.stderr || ""}`;
  writeFileSync(outPath, output, "utf8");
  return {
    name,
    command: [file, ...args].join(" "),
    commandHash: sha256([file, ...args].join(" ")),
    exitCode: result.status === null ? 124 : result.status,
    durationMs,
    outputPath: outPath,
    outputHash: sha256(output),
    outputBytes: Buffer.byteLength(output),
  };
}

mkdirSync(OUT_DIR, { recursive: true });
const observedAt = new Date().toISOString();

// ---------------------------------------------------------------- deliverables
const DELIVERABLES = [
  `${NCO_ROOT}/docs/self-improve/tech-port-04-baseline-benchmark-cycle2-2026-07-24.md`,
  `${NCO_ROOT}/src/core/team-scorer.ts`,
  `${NCO_ROOT}/src/core/team-scorer.test.ts`,
];
const deliverables = DELIVERABLES.map(path => {
  const stat = statSync(path);
  return {
    path,
    bytes: stat.size,
    modifiedAt: stat.mtime.toISOString(),
    sha256: sha256File(path),
  };
});

// The audited fix itself, located by content rather than by line number.
const scorerSource = readFileSync(DELIVERABLES[1], "utf8");
const gatewayClausePresent =
  scorerSource.includes("Failed to connect to localhost port 6200") &&
  scorerSource.includes("Failed to connect to 127.0.0.1 port 6200") &&
  scorerSource.includes("unknown: failure pattern in output");

// ------------------------------------------------------- git baseline for tests
const GATEWAY_TEST_MARKER = "excludes only NCO gateway-down failures";
const baselineTestSource = git([
  "show",
  `${FIX_COMMIT}^:src/core/team-scorer.test.ts`,
]);
const currentTestSource = readFileSync(DELIVERABLES[2], "utf8");
const countMarker = (haystack, needle) =>
  haystack.split(needle).length - 1;
const gatewayTests = {
  fixCommit: git(["rev-parse", FIX_COMMIT]).trim(),
  fixCommittedAt: git(["show", "-s", "--format=%cI", FIX_COMMIT]).trim(),
  baselineCount: countMarker(baselineTestSource, GATEWAY_TEST_MARKER),
  currentCount: countMarker(currentTestSource, GATEWAY_TEST_MARKER),
};

// -------------------------------------------------------------- executed tests
const vitestJsonPath = `${OUT_DIR}/vitest-team-scorer.json`;
const suite = runCommand(
  "team-scorer-regression-suite",
  "npx",
  [
    "vitest",
    "run",
    "src/core/team-scorer.test.ts",
    "--reporter=json",
    `--outputFile=${vitestJsonPath}`,
  ],
  `${OUT_DIR}/vitest-team-scorer.log`
);
const vitestReport = JSON.parse(readFileSync(vitestJsonPath, "utf8"));
const suiteStats = {
  total: vitestReport.numTotalTests,
  passed: vitestReport.numPassedTests,
  failed: vitestReport.numFailedTests,
  success: vitestReport.success === true,
  reportSha256: sha256File(vitestJsonPath),
};
const gatewayTestPassed = (vitestReport.testResults || [])
  .flatMap(file => file.assertionResults || [])
  .filter(assertion => String(assertion.title || "").includes(GATEWAY_TEST_MARKER))
  .filter(assertion => assertion.status === "passed").length;

const build = runCommand(
  "typescript-noemit-build",
  "npx",
  ["tsc", "--noEmit"],
  `${OUT_DIR}/tsc-noemit.log`
);
const tscErrorCount = (readFileSync(build.outputPath, "utf8").match(/error TS/g) || [])
  .length;

// ------------------------------------------------------------- NCO scope facts
const reportRows = sql(
  `SELECT id||'|'||report_date||'|'||report_slot||'|'||status||'|'||
     COALESCE(submitted_at,'')||'|'||length(COALESCE(body_md,''))
   FROM work_reports WHERE team_id='${TEAM_ID}' ORDER BY report_date, report_slot;`
)
  .split("\n")
  .filter(Boolean)
  .map(line => {
    const [id, date, slot, status, submittedAt, bodyBytes] = line.split("|");
    return { id, date, slot, status, submittedAt, bodyBytes: Number(bodyBytes) };
  });
const reportCompliance = {
  due: reportRows.length,
  submitted: reportRows.filter(r => r.status === "submitted").length,
  late: reportRows.filter(r => r.status === "late").length,
  missed: reportRows.filter(r => r.status === "missed").length,
  submittedWithBody: reportRows.filter(
    r => (r.status === "submitted" || r.status === "late") && r.bodyBytes > 0
  ).length,
  outstanding: reportRows.filter(r => r.status === "missed" || r.status === "pending"),
};
reportCompliance.receiptRatePercent =
  Math.round(((reportCompliance.submitted + reportCompliance.late) / reportCompliance.due) * 10000) / 100;
reportCompliance.bodyPersistenceRatePercent =
  Math.round((reportCompliance.submittedWithBody / (reportCompliance.submitted + reportCompliance.late)) * 10000) / 100;

const taskRows = sql(
  `SELECT status||'|'||COUNT(*) FROM tasks WHERE team_id='${TEAM_ID}'
   GROUP BY status;`
)
  .split("\n")
  .filter(Boolean)
  .map(line => {
    const [status, count] = line.split("|");
    return { status, count: Number(count) };
  });
const verificationDirectiveTasks = sql(
  `SELECT id||'|'||status FROM tasks WHERE team_id='${TEAM_ID}'
     AND status IN ('failed','timed_out')
     AND prompt LIKE '%Nova-AX 최고 검증 지휘관%';`
)
  .split("\n")
  .filter(Boolean)
  .map(line => {
    const [id, status] = line.split("|");
    return { id, status };
  });
// A failed/timed_out task whose workReportId was completed by a sibling copy is a
// duplicate fan-out loser, not a distinct charter failure.
const duplicateFanoutTasks = sql(
  `SELECT k.id||'|'||k.status||'|'||json_extract(k.metadata_json,'$.workReportId')||'|'||w.id
   FROM tasks k
   JOIN tasks w ON w.team_id=k.team_id AND w.status='completed'
     AND json_extract(w.metadata_json,'$.workReportId')
         = json_extract(k.metadata_json,'$.workReportId')
   WHERE k.team_id='${TEAM_ID}' AND k.status IN ('failed','timed_out')
     AND json_extract(k.metadata_json,'$.workReportId') IS NOT NULL;`
)
  .split("\n")
  .filter(Boolean)
  .map(line => {
    const [id, status, workReportId, completedSiblingTaskId] = line.split("|");
    return { id, status, workReportId, completedSiblingTaskId };
  });

const terminalTasks = taskRows
  .filter(row => ["completed", "failed", "timed_out"].includes(row.status))
  .reduce((sum, row) => sum + row.count, 0);
const completedTasks = taskRows.find(row => row.status === "completed")?.count || 0;
const nonCharterIds = new Set([
  ...verificationDirectiveTasks.map(t => t.id),
  ...duplicateFanoutTasks.map(t => t.id),
]);
const charterTerminalTasks = terminalTasks - nonCharterIds.size;
const taskOutcomes = {
  byStatus: taskRows,
  terminalTasks,
  completedTasks,
  completionRatePercent: Math.round((completedTasks / terminalTasks) * 10000) / 100,
  verificationDirectiveTasks,
  duplicateFanoutTasks,
  charterTerminalTasks,
  charterCompletionRatePercent:
    Math.round((completedTasks / charterTerminalTasks) * 10000) / 100,
};

// -------------------------------------------------------------------- assembly
const evidence = {
  schemaVersion: 1,
  tool: "nova-ax-techport04-baseline-benchmark-audit",
  producer: "node-techport04-audit-collector",
  machineProduced: true,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  observedAt,
  sources: {
    ncoDatabase: NCO_DB,
    ncoRepoHead: git(["rev-parse", "HEAD"]).trim(),
    gitDirty: git(["status", "--porcelain", "src/core/team-scorer.ts", "src/core/team-scorer.test.ts"]).trim(),
  },
  deliverables,
  gatewayDownFix: { clausePresent: gatewayClausePresent, ...gatewayTests, gatewayTestPassed },
  suite: { ...suite, ...suiteStats },
  build: { ...build, errorCount: tscErrorCount },
  reportCompliance,
  taskOutcomes,
};

const evidencePath = `${OUT_DIR}/collector-evidence.json`;
writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
evidence.selfSha256 = sha256File(evidencePath);
process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
process.stdout.write(`\nEVIDENCE_PATH=${evidencePath}\nEVIDENCE_SHA256=${evidence.selfSha256}\n`);
process.exitCode =
  suiteStats.success && build.exitCode === 0 && gatewayClausePresent ? 0 : 1;
