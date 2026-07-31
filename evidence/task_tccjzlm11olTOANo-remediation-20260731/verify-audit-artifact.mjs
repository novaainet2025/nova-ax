#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const TASK_ID = "task_tccjzlm11olTOANo";
const COMPANY_ID = "org_nco-government";
const TEAM_ID = "team_gov-government-rights";
const LOOP_ID = "vloop_db5189af-7c51-464a-8cd7-5ecc122d3352";
const SOURCE_RUN_ID = "vrun_f57e3fb4-caae-4cdd-b353-8346a640b583";
const evidenceDir = dirname(fileURLToPath(import.meta.url));
const databasePath = resolve(evidenceDir, "../../db/nova-ax.db");
const sha256 = value => createHash("sha256").update(value).digest("hex");
const readJson = name => JSON.parse(readFileSync(resolve(evidenceDir, name), "utf8"));

const artifactBytes = readFileSync(resolve(evidenceDir, "audit-artifact.json"));
const artifact = JSON.parse(artifactBytes.toString("utf8"));
const integrity = readJson("integrity-attestation.json");
const measurement = readJson("measurement.json");
const regressionGuard = readJson("regression-guard.json");
const uiClassification = readJson("ui-classification.json");
const db = new Database(databasePath, { readonly: true, fileMustExist: true });
const scope = db.prepare(`
  SELECT active, source FROM verification_scopes WHERE company_id=? AND team_id=?
`).get(COMPANY_ID, TEAM_ID);
const sourceRun = db.prepare(`
  SELECT status, passed_institutions AS passedInstitutions
  FROM verification_runs WHERE id=? AND task_id=?
`).get(SOURCE_RUN_ID, TASK_ID);
const loop = db.prepare(`
  SELECT status, current_iteration AS currentIteration
  FROM verification_loops WHERE id=? AND task_id=?
`).get(LOOP_ID, TASK_ID);
const pendingActions = db.prepare(`
  SELECT COUNT(*) AS count, COUNT(DISTINCT institution) AS institutionCount
  FROM verification_remediations
  WHERE loop_id=? AND iteration=1 AND status='pending'
`).get(LOOP_ID);
const workReports = db.prepare(`
  SELECT COUNT(*) AS count FROM activity_log
  WHERE task_id=? AND company_id=? AND team_id=?
`).get(TASK_ID, COMPANY_ID, TEAM_ID);
db.close();

const results = [];
const assert = (id, passed, observed) => results.push({ id, passed: Boolean(passed), observed });
const artifactHash = sha256(artifactBytes);
assert("artifact-hash-readback", artifactHash === integrity.observedSha256, artifactHash);
assert("artifact-machine-produced", artifact.machineProduced === true, artifact.producer);
assert("artifact-subject-binding",
  artifact.subject?.taskId === TASK_ID
    && artifact.subject?.companyId === COMPANY_ID
    && artifact.subject?.teamId === TEAM_ID
    && artifact.subject?.loopId === LOOP_ID,
  artifact.subject
);
assert("scope-active", scope?.active === 1 && scope?.source === "nco", scope);
assert("source-run-ground-truth",
  sourceRun?.status === "rejected" && sourceRun?.passedInstitutions === 0,
  sourceRun
);
assert("loop-ground-truth",
  loop?.status === "action_required" && loop?.currentIteration === 1,
  loop
);
assert("pending-actions-ground-truth",
  pendingActions?.count === artifact.remediation.actionCount
    && pendingActions?.institutionCount === 6,
  pendingActions
);
assert("work-report-ground-truth",
  workReports?.count === artifact.workReports.count && workReports?.count > 0,
  workReports
);
assert("measurement-target",
  measurement.machineProduced === true
    && measurement.sampleSize === 6
    && measurement.current >= measurement.target
    && measurement.current > measurement.baseline,
  measurement
);
assert("regression-guard",
  regressionGuard.machineProduced === true
    && regressionGuard.regressionGuardPassed === true,
  regressionGuard
);
assert("non-ui-classification",
  uiClassification.machineProduced === true
    && uiClassification.required === false
    && uiClassification.reason.length >= 4,
  uiClassification
);
assert("embedded-preflight-checks",
  artifact.checks.length > 0 && artifact.checks.every(check => check.passed),
  artifact.checks
);

const failed = results.filter(result => !result.passed);
process.stdout.write(`${JSON.stringify({
  suite: "task-tccjzlm11olTOANo-independent-audit-e2e",
  producer: "codex-independent-test-runner",
  machineProduced: true,
  observedAt: new Date().toISOString(),
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  artifactSha256: artifactHash,
  results,
}, null, 2)}\n`);
process.exit(failed.length === 0 ? 0 : 1);
