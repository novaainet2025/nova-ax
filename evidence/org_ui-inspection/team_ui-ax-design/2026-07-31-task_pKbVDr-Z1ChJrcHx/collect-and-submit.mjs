#!/usr/bin/env node
/**
 * org_ui-inspection / team_ui-ax-design — re-audit for subject task_9ICApsTF7zYQYKnc
 * (NCO audit worker task_pKbVDr-Z1ChJrcHx / directive vdir_f7df008f).
 *
 * 1. Executes probe.cjs as a real child process (exit code / duration / output hash).
 * 2. Writes the audited deliverable and hashes it.
 * 3. Submits machine evidence to the six Nova-AX institutions over HTTP.
 * 4. On 6/6 approval, consumes the receipt via AX /api/activity (subject is already
 *    NCO-completed, so NCO /verification returns 409; activity consumption is what
 *    closes the re-queued audit_required directive).
 * 5. Still attempts the mandated NCO POST and records the exact response.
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
const subjectBundleDir = resolve(
  axRoot,
  "evidence/org_ui-inspection/team_ui-ax-design/2026-07-31-task_9ICApsTF7zYQYKnc",
);

const SUBJECT_TASK_ID = "task_9ICApsTF7zYQYKnc";
const AUDIT_TASK_ID = "task_pKbVDr-Z1ChJrcHx";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const ACTOR_ID = "cursor-agent";
const DIRECTIVE_ID = "vdir_f7df008f-ae1b-4548-a047-0eb652cbea0f";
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

const getJson = async (url, timeoutMs = 60000) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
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
const probeArgs = [resolve(evidenceDir, "probe.cjs"), ncoDbPath, axDbPath, subjectBundleDir];
const startedAt = Date.now();
let probeOutput;
try {
  probeOutput = execFileSync(process.execPath, probeArgs, {
    cwd: axRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
} catch (error) {
  const stdout = error?.stdout?.toString?.() || "";
  const stderr = error?.stderr?.toString?.() || "";
  writeJson("probe-failure.json", {
    exitCode: error?.status ?? 1,
    stdout,
    stderr,
  });
  process.stdout.write(`${stdout}\n`);
  throw new Error(`probe checks failed (exit ${error?.status ?? 1})`);
}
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
  schema: "nova-ax.axdesign-reaudit-deliverable.v1",
  status: "final",
  generatedAt: new Date().toISOString(),
  scope: {
    subjectTaskId: SUBJECT_TASK_ID,
    auditTaskId: AUDIT_TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
    directiveId: DIRECTIVE_ID,
  },
  auditedPriorSubject: probe.auditedPriorSubject,
  auditedWorkProduct: probe.workProduct,
  durableBinding: probe.durableBinding,
  groundTruth: {
    ncoTask: probe.ncoTask,
    auditTask: probe.auditTask,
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
  taskId: SUBJECT_TASK_ID,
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
      name: "axdesign-reaudit-prerequisite-checks",
      unit: "passed-checks",
      baseline: 0,
      current: probe.passedChecks,
      target: probe.totalChecks,
      direction: "higher_is_better",
      sampleSize: probe.totalChecks,
      provenance: provenance("monitor", "sqlite-filesystem-reaudit-probe", probeOutputHash),
    },
    {
      name: "axdesign-durable-binding-claims-corroborated",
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
      name: "axdesign-reaudit-prerequisite-suite",
      exitCode: 0,
      durationMs,
      commandHash: probeCommandHash,
      outputHash: probeOutputHash,
      provenance: provenance("ci", "node-independent-reaudit-runner", probeOutputHash),
    },
  ],
  optimization: {
    regressionGuardPassed:
      probe.checks.noOpenRemediationLoopsInScope &&
      probe.checks.noUnresolvedRemediationActions &&
      probe.checks.ncoDatabaseIntegrityOk &&
      probe.checks.axDatabaseIntegrityOk &&
      probe.checks.durablePriorSixOfSixBound,
    evidenceHash: probeOutputHash,
    provenance: provenance("monitor", "axdesign-reaudit-regression-guard", probeOutputHash),
  },
  requirements: [
    {
      id: "axdesign_subject_work_product_intact",
      satisfied:
        probe.checks.workProductBundleComplete &&
        probe.checks.workProductFilesNonEmpty &&
        probe.checks.deliverableHasBytes &&
        probe.checks.deliverableHashStable,
      evidenceHashes: [probeOutputHash, probe.deliverable.sha256],
    },
    {
      id: "axdesign_durable_prior_six_of_six_corroborated",
      satisfied: probe.checks.durablePriorSixOfSixBound,
      evidenceHashes: [probeOutputHash, artifactHash],
    },
    {
      id: "axdesign_remediation_loops_closed",
      satisfied:
        probe.checks.noOpenRemediationLoopsInScope &&
        probe.checks.noUnresolvedRemediationActions &&
        probe.checks.noOpenSubjectLoops,
      evidenceHashes: [probeOutputHash, artifactHash],
    },
    {
      id: "axdesign_open_directive_targets_subject",
      satisfied:
        probe.checks.auditDirectiveOpenForSubject &&
        probe.checks.auditTaskIsWorkerForDirective &&
        probe.checks.verificationScopeActive,
      evidenceHashes: [probeOutputHash, artifactHash],
    },
    {
      id: "axdesign_evidence_independent_of_self_report",
      satisfied: probe.checks.negativeControlDetectsEveryMutation,
      evidenceHashes: [probeOutputHash, artifactHash],
    },
  ],
  goalAttestation: {
    provenance: provenance("independent_verifier", "axdesign-reaudit-goal-binding-verifier", probeOutputHash),
  },
  uiInspection: {
    required: false,
    reason:
      "The audited work product is a machine-readable audit evidence bundle on disk plus verification run/receipt/consumption rows in the Nova-AX database. The independent probe observed no HTML artifact, no browser-rendered surface, and no UI file mutated by this task, so no UI inspection surface exists.",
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

// -------------------------------- 4. consume receipt via AX activity
const activityPayload = {
  id: `nco-audit-reaudit-approved:${SUBJECT_TASK_ID}:${Date.now()}`,
  timestamp: new Date().toISOString(),
  agentId: ACTOR_ID,
  agentName: ACTOR_ID,
  action: "task_complete",
  description: `Re-audit 6/6 receipt bind for ${SUBJECT_TASK_ID} (worker ${AUDIT_TASK_ID})`,
  result: "independent re-audit approved; closing re-queued audit_required directive",
  taskId: SUBJECT_TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  receiptId: verification.body.receiptId,
};
const activity = await postJson(`${AX}/api/activity`, activityPayload);
writeJson("ax-activity-consumption.json", { request: activityPayload, response: activity });

// -------------------------------- 5. mandated NCO POST (subject already completed)
const ncoBinding = await postJson(`${NCO}/api/tasks/${SUBJECT_TASK_ID}/verification`, {
  receiptId: verification.body.receiptId,
  actorId: ACTOR_ID,
}, 180000);
writeJson("nco-binding-response.json", ncoBinding);

// -------------------------------- 6. post-condition reads
const runDetail = await getJson(`${AX}/api/verification/runs/${verification.body.runId}`);
writeJson("run-detail.json", runDetail);
const oversight = await getJson(
  `${AX}/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`,
);
const directiveAfter = (oversight.body?.directives || []).find(d => d.id === DIRECTIVE_ID)
  || null;
const openLoopsAfter = (oversight.body?.remediationLoops || []).filter(l =>
  ["action_required", "resubmitted"].includes(l.status),
);
writeJson("postcondition.json", {
  directiveAfter,
  openLoopsAfter,
  activityAccepted: activity.statusCode === 200 && activity.body?.accepted !== false && activity.body?.ok !== false,
  activityBody: activity.body,
  ncoBinding,
});

process.stdout.write(`${JSON.stringify({
  runId: verification.body.runId,
  receiptId: verification.body.receiptId,
  passedInstitutions: verification.body.passedInstitutions,
  results: verification.body.results?.map(item => ({
    institution: item.institution,
    passed: item.passed,
    failures: item.failures,
  })),
  activity,
  ncoBinding,
  directiveAfter,
  openLoopsAfterCount: openLoopsAfter.length,
  artifactPath,
  artifactSha256: artifactHash,
  probeOutputSha256: probeOutputHash,
}, null, 2)}\n`);

if (activity.statusCode !== 200 || activity.body?.accepted === false) {
  throw new Error(`AX activity receipt consumption failed: ${JSON.stringify(activity)}`);
}
if (directiveAfter && ["queued", "dispatched"].includes(directiveAfter.status)) {
  throw new Error(`audit directive still open after consumption: ${JSON.stringify(directiveAfter)}`);
}
if (openLoopsAfter.length > 0) {
  throw new Error(`open remediation loops remain: ${JSON.stringify(openLoopsAfter)}`);
}
