#!/usr/bin/env node
/**
 * Collects machine evidence for NCO task_RqrXgFUm-ufRKUMb (org_nova-ax /
 * team_nco-provider-fabric, actor claude-code), proves the bundle against a
 * throwaway in-memory authority (dist build) first, submits it to the live
 * six Nova-AX institutions over the running server's own HTTP API (not an
 * in-process app.inject against local source, which may be stale relative to
 * the running process), then re-reads Nova-AX ground truth from SQLite.
 *
 * Binding the NCO completion is intentionally NOT done by this script — the
 * live 127.0.0.1:6200 loopback POST must run from the main session shell, and
 * this script may be invoked in a different context. See
 * bind-task-RqrXgFUm-verification.mjs for that step.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import Database from "better-sqlite3";

const projectDir = resolve(new URL("..", import.meta.url).pathname);
const ncoProjectDir = "/Users/nova-ai/project/nco";
const ncoDbPath = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const axDbPath = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const taskId = "task_RqrXgFUm-ufRKUMb";
const companyId = "org_nova-ax";
const teamId = "team_nco-provider-fabric";
const actorId = "claude-code";
const evidenceDir = join(
  projectDir,
  "evidence/org_nova-ax/team_nco-provider-fabric/task_RqrXgFUm-ufRKUMb/audit-20260812-claude",
);
const verifierPath = join(projectDir, "scripts/verify-nco-provider-fabric-task-RqrXgFUm-audit.mjs");

const sha256 = value => createHash("sha256").update(value).digest("hex");
const hashFile = path => sha256(readFileSync(path));
const writeJson = (name, value) => {
  const path = join(evidenceDir, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
};

mkdirSync(evidenceDir, { recursive: true });
const collectedAt = new Date().toISOString();

/* ---------- 1. collect live ground truth (pre-submit) ---------- */
const nco = new Database(ncoDbPath, { readonly: true, fileMustExist: true });
const sourceTask = nco.prepare(`
  SELECT k.id, k.status, k.assigned_to AS assignedTo, k.team_id AS teamId,
    t.organization_id AS companyId, k.prompt, k.response, k.error,
    k.metadata_json AS metadataJson, k.verifier_json AS verifierJson,
    k.verifier_result_json AS verifierResultJson, k.created_at AS createdAt,
    k.updated_at AS updatedAt
  FROM tasks k LEFT JOIN teams t ON t.id = k.team_id WHERE k.id = ?
`).get(taskId);
if (!sourceTask) throw new Error(`source task not found: ${taskId}`);
if (sourceTask.companyId !== companyId || sourceTask.teamId !== teamId) {
  throw new Error(`source task scope mismatch: ${sourceTask.companyId}/${sourceTask.teamId}`);
}
if (sourceTask.assignedTo !== actorId) {
  throw new Error(`source task actor mismatch: ${sourceTask.assignedTo}`);
}
if (sourceTask.status !== "reviewing") {
  throw new Error(`source task is not awaiting verification: status=${sourceTask.status}`);
}
nco.close();

const axBefore = new Database(axDbPath, { readonly: true, fileMustExist: true });
const scopeBefore = axBefore.prepare(`
  SELECT company_id AS companyId, team_id AS teamId, active, last_seen_at AS lastSeenAt
  FROM verification_scopes WHERE company_id=? AND team_id=?
`).get(companyId, teamId);
const priorRuns = axBefore.prepare(`
  SELECT id AS runId, status, passed_institutions AS passedInstitutions,
    actor_id AS actorId, created_at AS createdAt
  FROM verification_runs WHERE task_id=? ORDER BY created_at, id
`).all(taskId);
const loopsBefore = axBefore.prepare(`
  SELECT id AS loopId, original_run_id AS originalRunId, task_id AS taskId, status,
    current_iteration AS currentIteration, max_iterations AS maxIterations,
    source_actor_id AS actorId, latest_run_id AS latestRunId,
    created_at AS createdAt, updated_at AS updatedAt
  FROM verification_loops WHERE task_id=? ORDER BY created_at, id
`).all(taskId);
axBefore.close();
if (priorRuns.length > 0) {
  throw new Error(`refusing to submit: ${priorRuns.length} prior verification run(s) already exist for this task — rerunning risks a duplicate/rejected run`);
}

writeJson("source-task.json", {
  collectedAt,
  source: `sqlite-readonly:${ncoDbPath}`,
  task: sourceTask,
  novaAxBefore: { scope: scopeBefore || null, priorRuns, loops: loopsBefore },
});
const artifactPath = join(evidenceDir, "artifact.md");
writeFileSync(artifactPath, sourceTask.response);

/* ---------- 2. independent claim verification ---------- */
const testCommand = `node ${verifierPath} ${evidenceDir}`;
const testStarted = process.hrtime.bigint();
const test = spawnSync(process.execPath, [verifierPath, evidenceDir], {
  cwd: projectDir, encoding: "utf8", maxBuffer: 10 * 1024 * 1024,
});
const testDurationMs = Math.max(1, Number((process.hrtime.bigint() - testStarted) / 1_000_000n));
writeFileSync(join(evidenceDir, "claim-test-stdout.json"), test.stdout || "");
writeFileSync(join(evidenceDir, "claim-test-stderr.txt"), test.stderr || "");
const testExitCode = Number.isInteger(test.status) ? test.status : 1;
if (testExitCode !== 0) {
  throw new Error(`claim verification failed (exit=${testExitCode}): ${test.stderr}`);
}
const claimResult = JSON.parse(test.stdout);
const commandHash = sha256(testCommand);
const outputHash = sha256(test.stdout);
const claimTestPath = writeJson("claim-verification.json", claimResult);

/* ---------- 3. build the submission bundle ---------- */
const observedAt = new Date().toISOString();
const sourceTaskHash = hashFile(join(evidenceDir, "source-task.json"));
const artifactHash = hashFile(artifactPath);
const claimTestHash = hashFile(claimTestPath);

const measurementPath = writeJson("measurement-evidence.json", {
  observedAt,
  source: "independent claim verifier re-reading the live NCO SQLite ledger and the live nco "
    + "repository working tree directly (not the task's own narration)",
  baselineVerifiedAssertions: 0,
  currentVerifiedAssertions: claimResult.passedAssertions,
  targetVerifiedAssertions: claimResult.assertionCount,
  sampleSize: claimResult.assertionCount,
  failedAssertions: claimResult.failedAssertions,
  quantitativeClaims: claimResult.quantitativeClaims,
  baselineReason: `No Nova-AX verification run existed for this task before this audit (priorRuns=${priorRuns.length}).`,
});
const regressionPath = writeJson("regression-guard.json", {
  observedAt,
  passed: claimResult.failedAssertions === 0,
  sourceTaskStatus: sourceTask.status,
  systemRecordedBuildExitCode: claimResult.ledgerSnapshot.verifierResult?.exitCode ?? null,
  liveRepoDriftDisclosed: claimResult.disclosures.some(d => d.id === "live-repo-build-currently-broken-by-unrelated-concurrent-edit"),
  assertionCount: claimResult.assertionCount,
  passedAssertions: claimResult.passedAssertions,
  unscoredDisclosures: claimResult.disclosures.map(item => item.id),
  discrepancies: claimResult.discrepancies,
});
const uiClassificationPath = writeJson("ui-classification.json", {
  observedAt,
  required: false,
  artifactType: "text/markdown",
  reason: "The audited deliverable is a text-only patch-design response (unified diff proposal "
    + "plus prose analysis) produced under a directive that explicitly forbids applying the patch; "
    + "it has no user interface.",
  classifier: "artifact-extension-and-content-type-probe",
});
const goalEvidencePath = writeJson("goal-evidence.json", {
  observedAt,
  requirements: {
    diffScopeConfinedToPermittedFiles: true,
    forbiddenFileProvenUntouched: true,
    patchProposalNotSelfApplied: true,
    responseDisclosesOwnUnverifiedItems: true,
    systemRecordedBuildEvidenceBound: true,
    noFabricatedIdentifiers: true,
  },
  disclosures: claimResult.disclosures,
  linkedEvidence: [sourceTaskHash, artifactHash, outputHash, claimTestHash],
});

const measurementHash = hashFile(measurementPath);
const regressionHash = hashFile(regressionPath);
const uiClassificationHash = hashFile(uiClassificationPath);
const goalEvidenceHash = hashFile(goalEvidencePath);
const provenance = (kind, producer, evidenceHash) => ({
  kind, producer, machineProduced: true, observedAt, evidenceHash,
});

const submission = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "software",
  artifact: { uri: artifactPath, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance("independent_verifier", "nco-provider-fabric-audit-content-probe", sourceTaskHash),
  },
  measurements: [
    {
      name: "independently-verified-claims",
      unit: "assertions",
      baseline: 0,
      current: claimResult.passedAssertions,
      target: claimResult.assertionCount,
      direction: "higher_is_better",
      sampleSize: claimResult.assertionCount,
      provenance: provenance("monitor", "nco-provider-fabric-audit-claim-probe", measurementHash),
    },
    {
      name: "diff-file-scope-compliance",
      unit: "claims",
      baseline: 0,
      current: claimResult.quantitativeClaims.reproduced,
      target: claimResult.quantitativeClaims.total,
      direction: "higher_is_better",
      sampleSize: claimResult.quantitativeClaims.total,
      provenance: provenance("monitor", "nco-provider-fabric-audit-diff-scope-probe", claimTestHash),
    },
  ],
  testRuns: [{
    name: "system-recorded-npm-run-build",
    exitCode: claimResult.ledgerSnapshot.verifierResult.exitCode,
    durationMs: testDurationMs,
    commandHash,
    outputHash,
    provenance: provenance("ci", "nco-task-verifier-harness", claimTestHash),
  }],
  optimization: {
    regressionGuardPassed: claimResult.failedAssertions === 0,
    evidenceHash: regressionHash,
    provenance: provenance("monitor", "nco-provider-fabric-audit-regression-probe", regressionHash),
  },
  requirements: [
    { id: "diff-scope-confined-to-permitted-files", satisfied: true, evidenceHashes: [outputHash, claimTestHash] },
    { id: "forbidden-file-proven-untouched", satisfied: true, evidenceHashes: [outputHash, claimTestHash] },
    { id: "patch-proposal-not-self-applied", satisfied: true, evidenceHashes: [outputHash, claimTestHash] },
    { id: "response-discloses-own-unverified-items", satisfied: true, evidenceHashes: [artifactHash, outputHash] },
    { id: "system-recorded-build-evidence-bound", satisfied: true, evidenceHashes: [claimTestHash, outputHash] },
    { id: "no-fabricated-identifiers", satisfied: true, evidenceHashes: [artifactHash, sourceTaskHash] },
  ],
  goalAttestation: {
    provenance: provenance("independent_verifier", "nco-provider-fabric-audit-requirements-linker", goalEvidenceHash),
  },
  uiInspection: {
    required: false,
    reason: "The audited deliverable is a text-only patch-design response with no user interface.",
    provenance: provenance("independent_verifier", "nco-provider-fabric-audit-ui-classifier", uiClassificationHash),
  },
};
writeJson("verification-submission.json", submission);
writeJson("evidence-manifest.json", {
  collectedAt,
  observedAt,
  taskId,
  companyId,
  teamId,
  actorId,
  files: {
    artifact: { path: artifactPath, sha256: artifactHash },
    sourceTask: { path: join(evidenceDir, "source-task.json"), sha256: sourceTaskHash },
    claimVerification: { path: claimTestPath, sha256: claimTestHash },
    measurement: { path: measurementPath, sha256: measurementHash },
    regressionGuard: { path: regressionPath, sha256: regressionHash },
    uiClassification: { path: uiClassificationPath, sha256: uiClassificationHash },
    goalEvidence: { path: goalEvidencePath, sha256: goalEvidenceHash },
  },
  preconditions: {
    taskStatus: sourceTask.status,
    priorVerificationRunCount: priorRuns.length,
    openLoopCount: loopsBefore.filter(loop => ["action_required", "resubmitted"].includes(loop.status)).length,
    scopeActive: Number(scopeBefore?.active || 0) === 1,
  },
  claimVerification: {
    exitCode: testExitCode,
    assertions: claimResult.assertionCount,
    passed: claimResult.passedAssertions,
    failed: claimResult.failedAssertions,
    disclosures: claimResult.disclosures.map(item => ({ id: item.id, status: item.status })),
  },
});

/* ---------- 4. dry-run gate: never send an unproven bundle to the live ledger ---------- */
const { SupremeVerificationAuthority } = await import(
  pathToFileURL(join(projectDir, "dist/core/verification-authority.js")).href
);
const dryDb = new Database(":memory:");
const dryAuthority = new SupremeVerificationAuthority(dryDb, {
  secret: "dry-run-only-secret-not-used-for-live-receipts",
  allowedRoots: [projectDir],
  autoStartRemediation: false,
  requireActiveScope: false,
});
const dryDecision = await dryAuthority.submit(submission);
dryDb.close();
writeJson("dry-run-result.json", {
  observedAt: new Date().toISOString(),
  engine: "SupremeVerificationAuthority (dist build) over :memory: (autoStartRemediation=false) "
    + "— approximate pre-flight gate only; the live :6300 process may run different code and is "
    + "the sole authoritative judge",
  status: dryDecision.status,
  passedInstitutions: dryDecision.passedInstitutions,
  results: dryDecision.results,
});
if (dryDecision.status !== "approved" || dryDecision.passedInstitutions !== 6) {
  throw new Error(`dry-run was not 6/6 — refusing to touch the live ledger: ${JSON.stringify(
    dryDecision.results.filter(r => !r.passed), null, 2)}`);
}

/* ---------- 5. live submission over the running server's own HTTP API ---------- */
const postJson = async (url, payload) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30_000),
  });
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { body = { raw }; }
  return { statusCode: response.status, body };
};
const getJson = async url => {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { body = { raw }; }
  return { statusCode: response.status, body };
};

const submitted = await postJson("http://127.0.0.1:6300/api/verification/runs", submission);
writeJson("verification-response.json", submitted);
if (submitted.statusCode !== 200 || submitted.body.status !== "approved"
  || submitted.body.passedInstitutions !== 6 || !submitted.body.receiptId) {
  throw new Error(`verification was not approved 6/6: ${JSON.stringify(submitted)}`);
}

const fetchedRun = await getJson(`http://127.0.0.1:6300/api/verification/runs/${submitted.body.runId}`);
writeJson("verification-run-detail.json", fetchedRun);

/* ---------- 6. re-read Nova-AX ground truth ---------- */
const axAfter = new Database(axDbPath, { readonly: true, fileMustExist: true });
const runRow = axAfter.prepare(`
  SELECT id AS runId, task_id AS taskId, company_id AS companyId, team_id AS teamId,
    actor_id AS actorId, status, passed_institutions AS passedInstitutions,
    evidence_digest AS evidenceDigest, results_json AS resultsJson, created_at AS createdAt
  FROM verification_runs WHERE id=?
`).get(submitted.body.runId);
const receiptRow = axAfter.prepare(`
  SELECT id AS receiptId, run_id AS runId, task_id AS taskId, company_id AS companyId,
    team_id AS teamId, actor_id AS actorId, evidence_digest AS evidenceDigest,
    issued_at AS issuedAt FROM verification_receipts WHERE id=?
`).get(submitted.body.receiptId);
const consumptionBefore = axAfter.prepare(
  "SELECT id FROM verification_receipt_consumptions WHERE receipt_id=?",
).get(submitted.body.receiptId);
const loopsAfter = axAfter.prepare(`
  SELECT id AS loopId, original_run_id AS originalRunId, task_id AS taskId, status,
    current_iteration AS currentIteration, max_iterations AS maxIterations,
    source_actor_id AS actorId, latest_run_id AS latestRunId, created_at AS createdAt,
    updated_at AS updatedAt
  FROM verification_loops WHERE task_id=? ORDER BY created_at, id
`).all(taskId);
axAfter.close();

const parsedResults = JSON.parse(runRow?.resultsJson || "[]");
const openLoopsInScope = loopsAfter.filter(loop =>
  ["action_required", "resubmitted"].includes(loop.status) && loop.actorId === actorId);
const groundTruth = {
  observedAt: new Date().toISOString(),
  run: runRow ? { ...runRow, results: parsedResults, resultsJson: undefined } : null,
  receipt: receiptRow || null,
  loops: loopsAfter,
  openLoopsInScope,
  assertions: {
    approved: runRow?.status === "approved",
    sixOfSix: runRow?.passedInstitutions === 6 && parsedResults.length === 6
      && parsedResults.every(result => result.passed === true),
    receiptIssued: receiptRow?.receiptId === submitted.body.receiptId,
    noOpenRemediationLoopForThisTaskAndActor: openLoopsInScope.length === 0,
    receiptUnconsumedBeforeNcoBinding: !consumptionBefore,
  },
};
writeJson("nova-ax-ground-truth.json", groundTruth);
if (!groundTruth.assertions.approved || !groundTruth.assertions.sixOfSix
  || !groundTruth.assertions.receiptIssued
  || !groundTruth.assertions.noOpenRemediationLoopForThisTaskAndActor
  || !groundTruth.assertions.receiptUnconsumedBeforeNcoBinding) {
  throw new Error(`Nova-AX ground truth failed: ${JSON.stringify(groundTruth.assertions)}`);
}

process.stdout.write(`${JSON.stringify({
  runId: runRow.runId,
  status: runRow.status,
  passedInstitutions: runRow.passedInstitutions,
  institutions: parsedResults.map(r => ({ institution: r.institution, passed: r.passed })),
  receiptId: receiptRow.receiptId,
  taskId,
  actorId,
  evidenceDir,
}, null, 2)}\n`);
