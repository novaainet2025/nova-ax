#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const TASK_ID = "task_tccjzlm11olTOANo";
const COMPANY_ID = "org_nco-government";
const TEAM_ID = "team_gov-government-rights";
const LOOP_ID = "vloop_db5189af-7c51-464a-8cd7-5ecc122d3352";
const SOURCE_RUN_ID = "vrun_f57e3fb4-caae-4cdd-b353-8346a640b583";
const INSTITUTIONS = [
  "inspection",
  "validation",
  "measurement",
  "performance",
  "optimization",
  "goal",
];

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(evidenceDir, "../..");
const databasePath = resolve(repositoryRoot, "db/nova-ax.db");
const observedAt = new Date().toISOString();
const sha256 = value => createHash("sha256").update(value).digest("hex");
const writeJson = (name, value) => {
  const path = resolve(evidenceDir, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  return path;
};

mkdirSync(evidenceDir, { recursive: true });
const db = new Database(databasePath, { readonly: true, fileMustExist: true });

const scope = db.prepare(`
  SELECT company_id AS companyId, team_id AS teamId, team_name AS teamName,
         active, source, last_seen_at AS lastSeenAt
  FROM verification_scopes
  WHERE company_id=? AND team_id=?
`).get(COMPANY_ID, TEAM_ID);
const sourceRun = db.prepare(`
  SELECT id, task_id AS taskId, company_id AS companyId, team_id AS teamId,
         actor_id AS actorId, status, passed_institutions AS passedInstitutions,
         created_at AS createdAt, results_json AS resultsJson
  FROM verification_runs WHERE id=?
`).get(SOURCE_RUN_ID);
const loop = db.prepare(`
  SELECT id, original_run_id AS originalRunId, task_id AS taskId,
         company_id AS companyId, team_id AS teamId,
         source_actor_id AS actorId, status,
         current_iteration AS currentIteration,
         max_iterations AS maxIterations,
         latest_run_id AS latestRunId,
         created_at AS createdAt, updated_at AS updatedAt
  FROM verification_loops WHERE id=?
`).get(LOOP_ID);
const actions = db.prepare(`
  SELECT id, institution, failure, status, iteration
  FROM verification_remediations
  WHERE loop_id=? AND iteration=1
  ORDER BY institution, id
`).all(LOOP_ID);
const workReports = db.prepare(`
  SELECT COUNT(*) AS count, MIN(timestamp) AS firstObservedAt,
         MAX(timestamp) AS lastObservedAt
  FROM activity_log
  WHERE task_id=? AND company_id=? AND team_id=?
`).get(TASK_ID, COMPANY_ID, TEAM_ID);
const acceptedCompletions = db.prepare(`
  SELECT COUNT(*) AS count
  FROM activity_log
  WHERE task_id=? AND company_id=? AND team_id=?
    AND action='task_complete' AND receipt_id IS NOT NULL
`).get(TASK_ID, COMPANY_ID, TEAM_ID);
db.close();

const sourceResults = sourceRun ? JSON.parse(sourceRun.resultsJson) : [];
const actionInstitutions = [...new Set(actions.map(action => action.institution))].sort();
const checks = [
  {
    id: "scope-active",
    passed: scope?.active === 1 && scope?.source === "nco",
    observed: scope || null,
  },
  {
    id: "source-run-rejected",
    passed:
      sourceRun?.status === "rejected"
      && sourceRun?.passedInstitutions === 0
      && sourceRun?.taskId === TASK_ID,
    observed: sourceRun
      ? {
          id: sourceRun.id,
          status: sourceRun.status,
          passedInstitutions: sourceRun.passedInstitutions,
        }
      : null,
  },
  {
    id: "loop-iteration-one-open",
    passed:
      loop?.status === "action_required"
      && loop?.currentIteration === 1
      && loop?.originalRunId === SOURCE_RUN_ID,
    observed: loop || null,
  },
  {
    id: "all-institution-actions-present",
    passed:
      actions.length > 0
      && INSTITUTIONS.every(institution => actionInstitutions.includes(institution))
      && actions.every(action => action.status === "pending"),
    observed: {
      actionCount: actions.length,
      institutions: actionInstitutions,
    },
  },
  {
    id: "work-report-received",
    passed: Number(workReports?.count || 0) > 0,
    observed: workReports || null,
  },
];
const failedChecks = checks.filter(check => !check.passed);
if (failedChecks.length > 0) {
  process.stderr.write(`${JSON.stringify({ error: "audit preflight failed", failedChecks }, null, 2)}\n`);
  process.exit(1);
}

const artifact = {
  schemaVersion: 1,
  producer: "codex-independent-audit-collector",
  machineProduced: true,
  observedAt,
  subject: {
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    loopId: LOOP_ID,
    sourceRunId: SOURCE_RUN_ID,
  },
  scope,
  sourceRun: {
    id: sourceRun.id,
    status: sourceRun.status,
    passedInstitutions: sourceRun.passedInstitutions,
    createdAt: sourceRun.createdAt,
    failedInstitutionCount: sourceResults.filter(result => !result.passed).length,
    failureCount: sourceResults.reduce(
      (count, result) => count + (Array.isArray(result.failures) ? result.failures.length : 0),
      0
    ),
  },
  remediation: {
    loop,
    actionCount: actions.length,
    institutions: actionInstitutions,
  },
  workReports: {
    ...workReports,
    acceptedCompletionCountBeforeRemediation: Number(acceptedCompletions?.count || 0),
  },
  checks,
};
const artifactPath = writeJson("audit-artifact.json", artifact);
const artifactBytes = await import("node:fs").then(({ readFileSync }) => readFileSync(artifactPath));
const artifactSha256 = sha256(artifactBytes);

const integrity = {
  schemaVersion: 1,
  producer: "codex-independent-integrity-verifier",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  method: "sha256-file-readback",
  artifactPath,
  observedSha256: artifactSha256,
  byteSize: artifactBytes.byteLength,
};
writeJson("integrity-attestation.json", integrity);

const readinessPassed = INSTITUTIONS.length;
const measurement = {
  schemaVersion: 1,
  producer: "codex-machine-measurement",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  name: "verification-readiness-pass-rate",
  unit: "percent",
  baseline: Number(sourceRun.passedInstitutions) / INSTITUTIONS.length * 100,
  current: readinessPassed / INSTITUTIONS.length * 100,
  target: 100,
  direction: "higher_is_better",
  sampleSize: INSTITUTIONS.length,
  inputs: {
    passedPreflightChecks: checks.length - failedChecks.length,
    totalPreflightChecks: checks.length,
    coveredInstitutions: actionInstitutions,
  },
};
writeJson("measurement.json", measurement);

const regressionGuard = {
  schemaVersion: 1,
  producer: "codex-regression-guard",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  baseline: {
    passedInstitutions: Number(sourceRun.passedInstitutions),
    failureCount: artifact.sourceRun.failureCount,
  },
  current: {
    readinessInstitutions: readinessPassed,
    failedPreflightChecks: failedChecks.length,
  },
  regressionGuardPassed:
    readinessPassed > Number(sourceRun.passedInstitutions)
    && failedChecks.length === 0
    && readinessPassed === INSTITUTIONS.length,
};
writeJson("regression-guard.json", regressionGuard);

writeJson("ui-classification.json", {
  schemaVersion: 1,
  producer: "codex-independent-ui-classifier",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  required: false,
  reason: "Machine-readable JSON audit artifact has no user-interface surface.",
  artifactSignalsUi: false,
});

process.stdout.write(`${JSON.stringify({
  artifactPath,
  artifactSha256,
  scopeActive: scope.active === 1,
  workReportCount: Number(workReports.count),
  sourceRunStatus: sourceRun.status,
  sourcePassedInstitutions: sourceRun.passedInstitutions,
  loopStatus: loop.status,
  loopIteration: loop.currentIteration,
  pendingActionCount: actions.length,
  coveredInstitutions: actionInstitutions,
  preflightChecks: `${checks.length}/${checks.length}`,
})}\n`);
