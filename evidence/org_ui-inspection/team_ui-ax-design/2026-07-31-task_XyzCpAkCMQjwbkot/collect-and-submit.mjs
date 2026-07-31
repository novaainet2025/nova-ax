#!/usr/bin/env node
/**
 * org_ui-inspection / team_ui-ax-design — periodic audit for task_XyzCpAkCMQjwbkot.
 *
 * 1. Executes probe.cjs as a real child process (exit code / duration / output hash).
 * 2. Writes the audited deliverable and hashes it.
 * 3. Submits machine evidence to the six Nova-AX institutions over HTTP.
 * 4. On 6/6 approval, consumes receipt via AX activity and binds NCO verification.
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
const reportPath = resolve(evidenceDir, "work-report.md");
const promptPath = resolve(evidenceDir, "subject-prompt.txt");

const TASK_ID = "task_XyzCpAkCMQjwbkot";
const AUDIT_TASK_ID = "task_aWgyl51nUU8uQCqs";
const COMPANY_ID = "org_ui-inspection";
const TEAM_ID = "team_ui-ax-design";
const ACTOR_ID = "cursor-agent";
const DIRECTIVE_ID = "vdir_de4f63ee-05e7-4350-aa2f-0bf4fc138422";
const AX = "http://127.0.0.1:6300";
const NCO = "http://127.0.0.1:6200";

const digest = value => createHash("sha256").update(value).digest("hex");
const writeJson = (name, value) =>
  writeFileSync(resolve(evidenceDir, name), `${JSON.stringify(value, null, 2)}\n`);

const postJson = async (url, payload, timeoutMs = 180000) => {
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

const scopeSync = await postJson(`${AX}/api/verification/scopes/sync`, {});
writeJson("scope-sync-response.json", scopeSync);

const probeArgs = [
  resolve(evidenceDir, "probe.cjs"),
  ncoDbPath,
  axDbPath,
  reportPath,
  promptPath,
];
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
  process.stdout.write(`${stdout}\n${stderr}\n`);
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

const deliverable = {
  schema: "nova-ax.axdesign-workreport-audit-deliverable.v1",
  status: "final",
  generatedAt: new Date().toISOString(),
  scope: {
    subjectTaskId: TASK_ID,
    auditTaskId: AUDIT_TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
    directiveId: DIRECTIVE_ID,
  },
  auditedWorkProduct: probe.deliverable,
  groundTruth: {
    ncoTask: probe.ncoTask,
    auditTask: probe.auditTask,
    workReport: probe.workReport,
    databaseIntegrity: probe.databaseIntegrity,
    promptSnapshot: probe.promptSnapshot,
    livePerfRows: probe.livePerfRows,
    claimChecks: probe.claimChecks,
    findings: probe.findings,
    scopeRunTotals: probe.scopeRunTotals,
    subjectRuns: probe.subjectRuns,
    subjectLoops: probe.subjectLoops,
    openRemediationLoops: probe.openRemediationLoops,
    unresolvedRemediationActions: probe.unresolvedRemediationActions,
    auditDirective: probe.auditDirective,
    verificationScopeActive: probe.verificationScopeActive,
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

const observedAt = new Date().toISOString();
const provenance = (kind, producer, evidenceHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash,
});

const claimsVerified = Object.values(probe.claimChecks).filter(Boolean).length;
const claimsTotal = Object.keys(probe.claimChecks).length;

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
      name: "axdesign-workreport-prerequisite-checks",
      unit: "passed-checks",
      baseline: 0,
      current: probe.passedChecks,
      target: probe.totalChecks,
      direction: "higher_is_better",
      sampleSize: probe.totalChecks,
      provenance: provenance("monitor", "sqlite-filesystem-workreport-probe", probeOutputHash),
    },
    {
      name: "axdesign-direct-prompt-claims-corroborated",
      unit: "corroborated-claims",
      baseline: 0,
      current: claimsVerified,
      target: claimsTotal,
      direction: "higher_is_better",
      sampleSize: claimsTotal,
      provenance: provenance("independent_verifier", "prompt-claim-report-crosscheck", probeOutputHash),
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
      name: "axdesign-workreport-prerequisite-suite",
      exitCode: 0,
      durationMs,
      commandHash: probeCommandHash,
      outputHash: probeOutputHash,
      provenance: provenance("ci", "node-independent-workreport-audit-runner", probeOutputHash),
    },
  ],
  optimization: {
    regressionGuardPassed:
      probe.checks.noOpenRemediationLoopsInScope &&
      probe.checks.noUnresolvedRemediationActions &&
      probe.checks.ncoDatabaseIntegrityOk &&
      probe.checks.axDatabaseIntegrityOk &&
      probe.checks.directPromptClaimsPresentInReport &&
      probe.checks.livePerfStillMatchesPromptSnapshot,
    evidenceHash: probeOutputHash,
    provenance: provenance("monitor", "axdesign-workreport-regression-guard", probeOutputHash),
  },
  requirements: [
    {
      id: "axdesign_work_report_artifact_intact",
      satisfied:
        probe.checks.reportHasBytes &&
        probe.checks.reportHashStable &&
        probe.checks.reportMatchesNcoResponse,
      evidenceHashes: [probeOutputHash, probe.deliverable.sha256],
    },
    {
      id: "axdesign_direct_sildata_claims_corroborated",
      satisfied:
        probe.checks.promptSnapshotParsed &&
        probe.checks.directPromptClaimsPresentInReport &&
        probe.checks.livePerfStillMatchesPromptSnapshot,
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
      id: "axdesign_audit_scope_binding",
      satisfied:
        probe.checks.auditDirectiveBoundToSubject &&
        probe.checks.auditWorkerTaskExists &&
        probe.checks.verificationScopeActive &&
        probe.checks.ncoTaskAwaitingVerification,
      evidenceHashes: [probeOutputHash, artifactHash],
    },
    {
      id: "axdesign_evidence_independent_of_self_report",
      satisfied: probe.checks.negativeControlDetectsEveryMutation,
      evidenceHashes: [probeOutputHash, artifactHash],
    },
  ],
  goalAttestation: {
    provenance: provenance(
      "independent_verifier",
      "axdesign-workreport-goal-binding-verifier",
      probeOutputHash
    ),
  },
  uiInspection: {
    required: false,
    reason:
      "The audited work product is a Korean markdown work report stored in the NCO tasks.response column and re-exported to the filesystem. The independent probe observed no HTML artifact, no browser-rendered surface, and no UI file mutated by this task, so no UI inspection surface exists.",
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

const activityPayload = {
  id: `nco-audit-approved:${TASK_ID}:${Date.now()}`,
  timestamp: new Date().toISOString(),
  agentId: ACTOR_ID,
  agentName: ACTOR_ID,
  action: "task_complete",
  description: `Audit 6/6 receipt bind for ${TASK_ID} (worker ${AUDIT_TASK_ID})`,
  result: "independent work-report audit approved; binding completion receipt",
  taskId: TASK_ID,
  companyId: COMPANY_ID,
  teamId: TEAM_ID,
  receiptId: verification.body.receiptId,
};
const activity = await postJson(`${AX}/api/activity`, activityPayload);
writeJson("ax-activity-consumption.json", { request: activityPayload, response: activity });

const ncoBinding = await postJson(`${NCO}/api/tasks/${TASK_ID}/verification`, {
  receiptId: verification.body.receiptId,
  actorId: ACTOR_ID,
});
writeJson("nco-binding-response.json", ncoBinding);

const runDetail = await getJson(`${AX}/api/verification/runs/${verification.body.runId}`);
writeJson("run-detail.json", runDetail);
const oversight = await getJson(
  `${AX}/api/verification/oversight?companyId=${COMPANY_ID}&teamId=${TEAM_ID}`
);
const openLoopsAfter = (oversight.body?.remediationLoops || []).filter(l =>
  ["action_required", "resubmitted"].includes(l.status)
);
writeJson("postcondition.json", {
  openLoopsAfter,
  activityAccepted:
    activity.statusCode === 200 &&
    activity.body?.accepted !== false &&
    activity.body?.ok !== false,
  activityBody: activity.body,
  ncoBinding,
});

const report = {
  runId: verification.body.runId,
  receiptId: verification.body.receiptId,
  passedInstitutions: verification.body.passedInstitutions,
  results: verification.body.results?.map(item => ({
    institution: item.institution,
    name: item.name,
    passed: item.passed,
    failures: item.failures,
  })),
  activity,
  ncoBinding,
  artifactPath,
  artifactSha256: artifactHash,
  probeOutputSha256: probeOutputHash,
  findings: probe.findings,
  openLoopsAfter,
  evidenceDir,
};
writeJson("final-audit-report.json", report);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
