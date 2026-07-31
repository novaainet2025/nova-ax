#!/usr/bin/env node
// Collects independent machine evidence for the team_gov-engineering-experts audit.
// Every field is read from a ground-truth source (NCO sqlite rows, AX sqlite rows,
// a freshly executed test suite) — nothing is self-reported or LLM-authored.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(__dirname, "../../../../..");

const COMPANY_ID = "org_nco-engineering";
const TEAM_ID = "team_gov-engineering-experts";
const TEAM_NAME = "Expert Council and Research";
const TASK_ID = "task_Sn5uRUjFRQ6jQwUr";

const sha256 = (v) => createHash("sha256").update(v).digest("hex");

// ---- 1. NCO ground truth: what this team actually produced -------------------
const nco = new Database("/Users/nova-ai/project/nco/db/nco.db", { readonly: true });

const deliverableRows = nco
  .prepare(
    `SELECT id, status, assigned_to, created_at, completed_at, response, prompt
       FROM tasks
      WHERE team_id = ? AND status = 'completed' AND response IS NOT NULL AND length(response) > 0
      ORDER BY completed_at`
  )
  .all(TEAM_ID);

const deliverables = deliverableRows.map((r) => ({
  taskId: r.id,
  actor: r.assigned_to,
  completedAt: r.completed_at,
  responseBytes: r.response.length,
  responseSha256: sha256(r.response),
  promptSha256: sha256(r.prompt || ""),
  kind: /업무보고/.test(r.prompt || "")
    ? "work-report"
    : /상시 임무/.test(r.prompt || "")
      ? "standing-mission"
      : "audit-directive-response",
  evidenceTier: "T1",
}));

const statusCounts = nco
  .prepare(`SELECT status, COUNT(*) n FROM tasks WHERE team_id = ? GROUP BY status`)
  .all(TEAM_ID)
  .reduce((acc, r) => ({ ...acc, [r.status]: r.n }), {});

const subjectTask = nco
  .prepare(`SELECT id, status, assigned_to, team_id, created_at, updated_at FROM tasks WHERE id = ?`)
  .get(TASK_ID);

nco.close();

// ---- 2. AX ground truth: current verification state of this scope ------------
const ax = new Database(resolve(REPO, "db/nova-ax.db"), { readonly: true });
const axState = {
  source: "db/nova-ax.db (direct sqlite read)",
  scopeRegistered: !!ax
    .prepare(`SELECT 1 FROM verification_scopes WHERE company_id=? AND team_id=? AND active=1`)
    .get(COMPANY_ID, TEAM_ID),
  priorRuns: ax
    .prepare(`SELECT COUNT(*) n FROM verification_runs WHERE company_id=? AND team_id=?`)
    .get(COMPANY_ID, TEAM_ID).n,
  openLoops: ax
    .prepare(
      `SELECT COUNT(*) n FROM verification_loops
        WHERE company_id=? AND team_id=? AND status IN ('action_required','resubmitted')`
    )
    .get(COMPANY_ID, TEAM_ID).n,
  consumedReceipts: ax
    .prepare(
      `SELECT COUNT(*) n FROM verification_receipt_consumptions c
         JOIN verification_receipts r ON r.id = c.receipt_id
        WHERE r.company_id=? AND r.team_id=?`
    )
    .get(COMPANY_ID, TEAM_ID).n,
};
ax.close();

// ---- 3. Freshly executed test suite (independent machine measurement) --------
const TEST_CMD = "npm run test:verification";
let testOutput = "";
let testExitCode = 1;
let testDurationMs = 0;
const testStart = Date.now();
try {
  testOutput = execSync(TEST_CMD, { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  testDurationMs = Date.now() - testStart;
  testExitCode = 0;
} catch (error) {
  testDurationMs = Date.now() - testStart;
  testOutput = `${error.stdout || ""}\n${error.stderr || ""}\n${error.message}`;
  testExitCode = error.status ?? 1;
}
writeFileSync(resolve(__dirname, "verification-suite.log"), testOutput);

const passMatch = testOutput.match(/^ℹ pass (\d+)$/m);
const failMatch = testOutput.match(/^ℹ fail (\d+)$/m);
const testsPassed = passMatch ? Number(passMatch[1]) : 0;
const testsFailed = failMatch ? Number(failMatch[1]) : 0;

// ---- 4. Artifact -------------------------------------------------------------
const artifact = {
  schema: "nova-ax.gov-engineering-experts-audit.v1",
  status: "final",
  generatedAt: new Date().toISOString(),
  scope: {
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    teamName: TEAM_NAME,
    directiveTaskId: TASK_ID,
    directiveId: "vdir_9cbf0d4c-1de0-4d11-80f5-bc0f64d48c0d",
    workReportId: "audit_req_org_nco-engineering_team_gov-engineering-experts",
  },
  subjectTask,
  evidenceSources: [
    {
      id: "nco-task-store",
      uri: "/Users/nova-ai/project/nco/db/nco.db",
      access: "readonly sqlite",
      tier: "T1",
      note: "Team deliverables read as committed rows, independent of any agent's self-report",
    },
    {
      id: "ax-verification-store",
      uri: resolve(REPO, "db/nova-ax.db"),
      access: "readonly sqlite",
      tier: "T1",
      note: "Verification scope/run/loop state of the audited scope",
    },
    {
      id: "verification-suite",
      uri: `${REPO} :: ${TEST_CMD}`,
      access: "process execution",
      tier: "T1",
      note: "Exit code and duration measured by this collector, not reported by an agent",
    },
  ],
  workReportCompliance: {
    teamTaskStatusCounts: statusCounts,
    completedDeliverables: deliverables.length,
    totalResponseBytes: deliverables.reduce((s, d) => s + d.responseBytes, 0),
    workReportsFiled: deliverables.filter((d) => d.kind === "work-report").length,
    standingMissionsFiled: deliverables.filter((d) => d.kind === "standing-mission").length,
    reportingObligationMet: deliverables.length > 0,
  },
  deliverables,
  axScopeState: axState,
  testEvidence: {
    command: TEST_CMD,
    commandSha256: sha256(TEST_CMD),
    exitCode: testExitCode,
    durationMs: testDurationMs,
    testsPassed,
    testsFailed,
    outputSha256: sha256(testOutput),
    outputBytes: testOutput.length,
    logPath: resolve(__dirname, "verification-suite.log"),
  },
};

const artifactPath = resolve(__dirname, "audit-artifact.json");
writeFileSync(artifactPath, JSON.stringify(artifact, null, 2));
console.log(
  JSON.stringify(
    {
      artifactPath,
      artifactSha256: sha256(JSON.stringify(artifact, null, 2)),
      deliverables: deliverables.length,
      testExitCode,
      testsPassed,
      testsFailed,
      axState,
    },
    null,
    2
  )
);
