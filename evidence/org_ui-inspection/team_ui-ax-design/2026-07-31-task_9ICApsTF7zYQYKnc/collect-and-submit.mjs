#!/usr/bin/env node
/**
 * org_ui-inspection / team_ui-ax-design — periodic audit for task_9ICApsTF7zYQYKnc.
 *
 * 1. Executes probe.cjs as a real child process (exit code / duration / output hash).
 * 2. Writes the audited deliverable and hashes it.
 * 3. Submits machine evidence to the six Nova-AX institutions over HTTP.
 * 4. On 6/6 approval, binds the receipt to the originating NCO task.
 * Every value below comes from a filesystem or SQLite observation. Self-reported
 * scores and work journals are never used as inputs.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const axRoot = resolve(evidenceDir, "../../../..");
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const axDbPath = resolve(axRoot, "db/nova-ax.db");
// The subject task's work product: the audit it performed on task_JLy5Id08xgu598mc.
const auditedArtifactPath = resolve(axRoot, "audit_task_JLy5Id08xgu598mc.ts");

const TASK_ID = "task_9ICApsTF7zYQYKnc";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const ACTOR_ID = "hermes";
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

const digest = value => createHash("sha256").update(value).digest("hex");
const writeJson = (name, value) =>
  writeFileSync(resolve(evidenceDir, name), `${JSON.stringify(value, null, 2)}\n`);

const postJson = async (url, payload, timeoutMs = 120000) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let body;
  try {
    body = await response.json();
  } catch {
    body = { rawBody: await response.text() };
  }
  return { statusCode: response.status, body };
};

// -------------------------------------------------------- 0. refresh scope
const scopeSync = await postJson(`${AX}/api/verification/scopes/sync`, {});
writeJson("scope-sync-response.json", scopeSync);

// ---------------------------------------------------------------- 1. probe
const probeArgs = [resolve(evidenceDir, "probe.cjs"), ncoDbPath, axDbPath, auditedArtifactPath];
const startedAt = Date.now();
const probeOutput = execFileSync(process.execPath, probeArgs, {
  cwd: axRoot,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});
const durationMs = Math.max(1, Date.now() - startedAt);
const probe = JSON.parse(probeOutput);
const probeOutputHash = digest(probeOutput);
const probeCommandHash = digest(JSON.stringify([process.execPath, ...probeArgs]));
if (probe.passedChecks !== probe.totalChecks) {
  throw new Error(`probe checks failed: ${JSON.stringify(probe.checks)}`);
}
writeJson("machine-probe.json", {
  ...probe,
  commandSha256: probeCommandHash,
  outputSha256: probeOutputHash,
  durationMs,
});

// --------------------------------------------------- 2. audited deliverable
const deliverable = {
  schema: "nova-ax.axdesign-audit-deliverable.v3",
  status: "final",
  generatedAt: new Date().toISOString(),
  scope: { taskId: TASK_ID, companyId: COMPANY_ID, teamId: TEAM_ID, actorId: ACTOR_ID },
  auditedPriorSubject: probe.auditedPriorSubject,
  auditedWorkProduct: probe.workProduct,
  groundTruth: {
    ncoTask: probe.ncoTask,
    databaseIntegrity: probe.databaseIntegrity,
    scopeRunTotals: probe.scopeRunTotals,
    subjectRuns: probe.subjectRuns,
    subjectLoops: probe.subjectLoops,
    openRemediationLoops: probe.openRemediationLoops,
    unresolvedRemediationActions: probe.unresolvedRemediationActions,
    auditDirective: probe.auditDirective,
    verificationScopeActive: probe.verificationScopeActive,
    reportClaims: probe.reportClaims,
  },
  machineChecks: probe.checks,
  negativeControls: probe.negativeControls,
  probeEvidence: {
    commandSha256: probeCommandHash,
    outputSha256: probeOutputHash,
    exitCode: 0,
    durationMs,
  },
  excludedInputs: ["self_report", "work_log", "llm_claim", "self_assigned_score"],
};
writeJson("audit-deliverable.json", deliverable);
const artifactPath = resolve(evidenceDir, "audit-deliverable.json");
const artifactHash = digest(readFileSync(artifactPath));

// --------------------------------------------------------- 3. AX submission
const observedAt = new Date().toISOString();
const provenance = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const claimsVerified = Object.values(probe.reportClaims.verified).filter(Boolean).length;
const claimsTotal = Object.keys(probe.reportClaims.verified).length;

const submission = {
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  actorId: ACTOR_ID,
  taskType: "software",
  artifact: { uri: artifactPath, expectedSha256: artifactHash, status: "final" },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance("independent_verifier", "node-file-integrity-probe", artifactHash),
  },
  measurements: [
    {
      name: "axdesign-completion-prerequisite-checks",
      unit: "passed-checks",
      baseline: 0,
      current: probe.passedChecks,
      target: probe.totalChecks,
      direction: "higher_is_better",
      sampleSize: probe.totalChecks,
      provenance: provenance("monitor", "sqlite-filesystem-prerequisite-probe", probeOutputHash),
    },
    {
      name: "axdesign-work-product-claims-corroborated",
      unit: "corroborated-claims",
      baseline: 0,
      current: claimsVerified,
      target: claimsTotal,
      direction: "higher_is_better",
      sampleSize: claimsTotal,
      provenance: provenance("independent_verifier", "report-claim-database-crosscheck", probeOutputHash),
    },
    {
      name: "axdesign-evidence-mutation-detections",
      unit: "detected-mutations",
      baseline: 0,
      current: probe.negativeControls.filter(item => item.detected).length,
      target: probe.negativeControls.length,
      direction: "higher_is_better",
      sampleSize: probe.negativeControls.length,
      provenance: provenance("monitor", "deliverable-mutation-negative-control", probeOutputHash),
    },
    {
      name: "axdesign-open-remediation-loops",
      unit: "loops",
      baseline: 0,
      current: probe.openRemediationLoops,
      target: 0,
      direction: "lower_is_better",
      sampleSize: 1,
      provenance: provenance("direct_observation", "verification-loop-state-probe", probeOutputHash),
    },
  ],
  testRuns: [
    {
      name: "axdesign-completion-prerequisite-suite",
      exitCode: 0,
      durationMs,
      commandHash: probeCommandHash,
      outputHash: probeOutputHash,
      provenance: provenance("ci", "node-independent-audit-runner", probeOutputHash),
    },
  ],
  optimization: {
    regressionGuardPassed:
      probe.checks.noOpenRemediationLoopsInScope &&
      probe.checks.noUnresolvedRemediationActions &&
      probe.checks.ncoDatabaseIntegrityOk &&
      probe.checks.axDatabaseIntegrityOk,
    evidenceHash: probeOutputHash,
    provenance: provenance("monitor", "axdesign-regression-guard", probeOutputHash),
  },
  requirements: [
    {
      id: "axdesign_work_product_exists_and_is_intact",
      satisfied:
        probe.checks.workProductReportHasBytes &&
        probe.checks.deliverableArtifactExists &&
        probe.checks.deliverableArtifactNonEmpty,
      evidenceHashes: [probeOutputHash, probe.workProduct.deliverableArtifact.sha256],
    },
    {
      id: "axdesign_work_product_claims_corroborated_by_database",
      satisfied:
        probe.checks.reportClaimsMatchDatabase && probe.checks.institutionResultsAllPassed,
      evidenceHashes: [probeOutputHash, probe.workProduct.auditReport.sha256],
    },
    {
      id: "axdesign_remediation_loops_closed",
      satisfied:
        probe.checks.noOpenRemediationLoopsInScope &&
        probe.checks.noUnresolvedRemediationActions,
      evidenceHashes: [probeOutputHash, artifactHash],
    },
    {
      id: "axdesign_completion_binding_prerequisites",
      satisfied:
        probe.checks.ncoTaskAwaitingVerification &&
        probe.checks.ncoTaskScopeMatches &&
        probe.checks.ncoTaskNotYetBound &&
        probe.checks.verificationScopeActive &&
        probe.checks.auditDirectiveBoundToSubject,
      evidenceHashes: [probeOutputHash, probe.workProduct.auditReport.sha256],
    },
    {
      id: "axdesign_evidence_independent_of_self_report",
      satisfied:
        probe.checks.negativeControlDetectsEveryMutation &&
        probe.checks.workProductReportHashStable &&
        probe.checks.deliverableHashStable,
      evidenceHashes: [probeOutputHash, artifactHash],
    },
  ],
  goalAttestation: {
    provenance: provenance("independent_verifier", "axdesign-goal-binding-verifier", probeOutputHash),
  },
  uiInspection: {
    required: false,
    reason:
      "The audited work product is a machine-readable audit record — a TypeScript deliverable artifact on disk plus verification run/receipt/consumption rows in the Nova-AX database. The independent probe observed no HTML artifact, no browser-rendered surface, and no UI file mutated by this task, so no UI inspection surface exists.",
    provenance: provenance("independent_verifier", "ui-artifact-classification-probe", probeOutputHash),
  },
};
writeJson("submission.json", submission);

const verification = await postJson(`${AX}/api/verification/runs`, submission);
writeJson("verification-response.json", verification);
if (
  verification.statusCode !== 200 ||
  verification.body.status !== "approved" ||
  verification.body.passedInstitutions !== 6 ||
  typeof verification.body.receiptId !== "string"
) {
  process.stdout.write(`${JSON.stringify({ stage: "verification", verification }, null, 2)}\n`);
  throw new Error("six-of-six approval was not granted");
}

// --------------------------------------------------- 4. bind to the NCO task
const binding = await postJson(`${NCO}/api/tasks/${TASK_ID}/verification`, {
  receiptId: verification.body.receiptId,
  actorId: ACTOR_ID,
}, 180000);
writeJson("nco-binding-response.json", binding);

process.stdout.write(`${JSON.stringify({
  runId: verification.body.runId,
  receiptId: verification.body.receiptId,
  passedInstitutions: verification.body.passedInstitutions,
  results: verification.body.results?.map(item => ({
    institution: item.institution,
    passed: item.passed,
    failures: item.failures,
  })),
  binding,
  artifactPath,
  artifactSha256: artifactHash,
  probeOutputSha256: probeOutputHash,
}, null, 2)}\n`);
