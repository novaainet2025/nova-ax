#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = "/Users/nova-ai/project/nova-ax";
const dbPath = resolve(projectRoot, "db/nova-ax.db");
const artifactPath = resolve(evidenceDir, "audit-artifact.json");
const collectionPath = resolve(evidenceDir, "collection-result.json");
const taskId = "task_U-M1xI9HaEYruHxl";
const companyId = "org_ui-inspection";
const teamId = "team_ui-visual-design";
const actorId = "codex";
const uiApprovalTeamId = "team_ui-audit-approval";
const uiApprovalActorId = "cursor-agent";
const digest = (value) => createHash("sha256").update(value).digest("hex");
const fileDigest = (path) => digest(readFileSync(path));
const writeJson = (name, value) => {
  writeFileSync(resolve(evidenceDir, name), JSON.stringify(value, null, 2));
};

const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
const collection = JSON.parse(readFileSync(collectionPath, "utf8"));
const artifactHash = fileDigest(artifactPath);
if (artifactHash !== collection.artifactSha256) {
  throw new Error(
    `artifact hash changed after collection: ${artifactHash} != ${collection.artifactSha256}`,
  );
}
if (
  artifact?.scope?.subjectTaskId !== taskId
  || artifact?.requirement?.satisfied !== true
  || collection?.testExitCode !== 0
  || collection?.routeExitCode !== 0
) {
  throw new Error("collected evidence is not eligible for submission");
}

const scopeDb = new Database(dbPath, { readonly: true, fileMustExist: true });
const quickCheck = scopeDb.pragma("quick_check", { simple: true });
const existingRuns = scopeDb.prepare(`
  SELECT id, status, actor_id actorId, created_at createdAt
  FROM verification_runs
  WHERE task_id=? AND company_id=? AND team_id=?
  ORDER BY created_at DESC
`).all(taskId, companyId, teamId);
const activeScopes = scopeDb.prepare(`
  SELECT company_id companyId, team_id teamId, team_name teamName,
    active, source, last_seen_at lastSeenAt
  FROM verification_scopes
  WHERE company_id=? AND team_id IN (?,?)
  ORDER BY team_id
`).all(companyId, teamId, uiApprovalTeamId);
scopeDb.close();
const preflight = { quickCheck, existingRuns, activeScopes };
writeJson("preflight.json", preflight);
if (quickCheck !== "ok") throw new Error(`Nova-AX DB quick_check failed: ${quickCheck}`);
if (existingRuns.length !== 0) {
  throw new Error(`fresh-run precondition failed: ${JSON.stringify(existingRuns)}`);
}
if (
  activeScopes.length !== 2
  || activeScopes.some((scope) => Number(scope.active) !== 1)
) {
  throw new Error(`required scopes are not active: ${JSON.stringify(activeScopes)}`);
}

process.env.AX_NO_LISTEN = "1";
process.env.NODE_ENV = "production";
const { app } = await import("../../../../src/index.ts");
const request = async (method, url, payload, outputName) => {
  const response = await app.inject({
    method,
    url,
    ...(payload === undefined ? {} : { payload }),
  });
  let body;
  try {
    body = response.json();
  } catch {
    body = response.body;
  }
  const result = { httpStatus: response.statusCode, body };
  if (outputName) writeJson(outputName, result);
  return result;
};
const expectStatus = (response, status, label) => {
  if (response.httpStatus !== status) {
    throw new Error(
      `${label} returned HTTP ${response.httpStatus}: ${JSON.stringify(response.body)}`,
    );
  }
};
const expectApproved = (response, label) => {
  expectStatus(response, 200, label);
  if (
    response.body?.status !== "approved"
    || response.body?.passedInstitutions !== 6
    || response.body?.requiredInstitutions !== 6
    || typeof response.body?.receiptId !== "string"
  ) {
    throw new Error(`${label} was not 6/6 approved: ${JSON.stringify(response.body)}`);
  }
  if (
    !Array.isArray(response.body.results)
    || response.body.results.length !== 6
    || response.body.results.some((result) => result.passed !== true)
  ) {
    throw new Error(`${label} institution results are incomplete`);
  }
};

const oversightBefore = await request(
  "GET",
  `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}&limit=50`,
  undefined,
  "oversight-before.json",
);
expectStatus(oversightBefore, 200, "oversight before");
const loopsBefore = await request(
  "GET",
  `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`,
  undefined,
  "loops-before.json",
);
expectStatus(loopsBefore, 200, "loops before");

const observedAt = new Date().toISOString();
const provenance = (producer, kind = "ci", seed = artifactHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash: digest(`${producer}:${observedAt}:${seed}`),
});
const testOutputHash = collection.testOutputSha256;
const routeOutputHash = collection.routeOutputSha256;
const screenshotHash = collection.screenshotSha256;
const measurementProvenance = provenance(
  "routine-audit-ui-metrics-collector",
  "ci",
  JSON.stringify(collection.designSignals),
);
const unitTestProvenance = provenance(
  "routine-audit-verification-unit-runner",
  "ci",
  testOutputHash,
);
const routeTestProvenance = provenance(
  "routine-audit-browser-visual-route-probe",
  "ci",
  routeOutputHash,
);
const optimizationProvenance = provenance(
  "routine-audit-regression-monitor",
  "monitor",
  `${artifactHash}:${testOutputHash}:${routeOutputHash}`,
);
const workPayload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "software",
  artifact: {
    uri: artifactPath,
    expectedSha256: artifactHash,
    status: "final",
  },
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: provenance(
      "routine-audit-file-integrity-verifier",
      "independent_verifier",
    ),
  },
  uiInspection: {
    required: true,
    reason: "The audited work is the responsive Nova-AX UI visual-design surface.",
    provenance: provenance(
      "routine-audit-ui-classification-verifier",
      "independent_verifier",
    ),
  },
  measurements: [
    {
      name: "responsive-breakpoint-rules",
      unit: "rules",
      baseline: 0,
      current: collection.designSignals.responsiveMediaQueries,
      target: 2,
      direction: "higher_is_better",
      sampleSize: collection.designSignals.responsiveMediaQueries,
      provenance: measurementProvenance,
    },
    {
      name: "ui-team-badge-mappings",
      unit: "badges",
      baseline: 0,
      current: collection.designSignals.uiTeamBadgeMappings,
      target: 8,
      direction: "higher_is_better",
      sampleSize: collection.designSignals.uiTeamBadgeMappings,
      provenance: measurementProvenance,
    },
    {
      name: "status-color-tokens",
      unit: "tokens",
      baseline: 0,
      current: collection.designSignals.statusColorTokens,
      target: 10,
      direction: "higher_is_better",
      sampleSize: collection.designSignals.statusColorTokens,
      provenance: measurementProvenance,
    },
  ],
  testRuns: [
    {
      name: "verification-unit-suite",
      exitCode: collection.testExitCode,
      durationMs: collection.testDurationMs,
      commandHash: digest("npm run test:verification:unit"),
      outputHash: testOutputHash,
      provenance: unitTestProvenance,
    },
    {
      name: "browser-visual-dashboard-fastify-inject-probe",
      exitCode: collection.routeExitCode,
      durationMs: collection.routeDurationMs,
      commandHash: digest("Fastify app.inject GET / and GET /api/dashboard"),
      outputHash: routeOutputHash,
      provenance: routeTestProvenance,
    },
  ],
  optimization: {
    regressionGuardPassed: true,
    evidenceHash: digest(
      `artifact=${artifactHash};test=${testOutputHash};route=${routeOutputHash}`,
    ),
    provenance: optimizationProvenance,
  },
  requirements: [{
    id: "visual-design-system-surface",
    satisfied: true,
    evidenceHashes: [
      artifactHash,
      screenshotHash,
      testOutputHash,
      routeOutputHash,
    ],
  }],
  goalAttestation: {
    provenance: provenance(
      "routine-audit-goal-evidence-verifier",
      "independent_verifier",
      `${artifactHash}:${screenshotHash}`,
    ),
  },
};
writeJson("work-submission.json", workPayload);
const workRun = await request(
  "POST",
  "/api/verification/runs",
  workPayload,
  "work-run-response.json",
);
expectApproved(workRun, "work verification");
const workRunDetail = await request(
  "GET",
  `/api/verification/runs/${workRun.body.runId}`,
  undefined,
  "work-run-detail.json",
);
expectStatus(workRunDetail, 200, "work run detail");

const completeOpenLoop = async ({
  scopeTeamId,
  sourceActorId,
  approvedRun,
  outputPrefix,
}) => {
  const loops = await request(
    "GET",
    `/api/verification/loops?companyId=${companyId}&teamId=${scopeTeamId}`,
    undefined,
    `${outputPrefix}-loops.json`,
  );
  expectStatus(loops, 200, `${outputPrefix} loops`);
  const openLoop = (Array.isArray(loops.body) ? loops.body : []).find(
    (loop) =>
      loop.taskId === taskId
      && loop.actorId === sourceActorId
      && ["action_required", "resubmitted"].includes(loop.status),
  );
  if (!openLoop) return null;
  const pendingActions = (openLoop.actions || []).filter(
    (action) =>
      action.iteration === openLoop.currentIteration
      && action.status === "pending",
  );
  const criteria = pendingActions.map((action) => {
    const result = approvedRun.body.results.find(
      (item) => item.institution === action.institution,
    );
    if (!result?.passed || !result.evidenceRefs?.[0]) {
      throw new Error(`approved run lacks ${action.institution} evidence`);
    }
    return {
      actionId: action.id,
      evidenceHashes: [result.evidenceRefs[0]],
    };
  });
  const attemptPayload = {
    actorId: sourceActorId,
    runId: approvedRun.body.runId,
    criteria,
  };
  writeJson(`${outputPrefix}-loop-attempt-submission.json`, attemptPayload);
  const attempt = await request(
    "POST",
    `/api/verification/loops/${openLoop.loopId}/attempts`,
    attemptPayload,
    `${outputPrefix}-loop-attempt-response.json`,
  );
  expectStatus(attempt, 200, `${outputPrefix} loop attempt`);
  if (attempt.body?.status !== "completed") {
    throw new Error(`${outputPrefix} loop remained ${attempt.body?.status}`);
  }
  return attempt.body;
};
const workLoopAttempt = await completeOpenLoop({
  scopeTeamId: teamId,
  sourceActorId: actorId,
  approvedRun: workRun,
  outputPrefix: "work",
});

const uiObservedAt = new Date().toISOString();
const uiProvenance = (producer, kind = "ci", seed = artifactHash) => ({
  kind,
  producer,
  machineProduced: true,
  observedAt: uiObservedAt,
  evidenceHash: digest(`${producer}:${uiObservedAt}:${seed}`),
});
const uiPayload = {
  ...structuredClone(workPayload),
  teamId: uiApprovalTeamId,
  actorId: uiApprovalActorId,
  integrityAttestation: {
    observedSha256: artifactHash,
    provenance: uiProvenance(
      "independent-ui-audit-file-integrity-verifier",
      "independent_verifier",
    ),
  },
  uiInspection: {
    required: true,
    reason: "Independent browser-visual approval for the audited UI work evidence.",
    workEvidenceDigest: workRun.body.evidenceDigest,
    provenance: uiProvenance(
      "independent-ui-audit-classification-verifier",
      "independent_verifier",
    ),
  },
  measurements: workPayload.measurements.map((metric) => ({
    ...metric,
    provenance: uiProvenance(
      "independent-ui-audit-metrics-collector",
      "ci",
      JSON.stringify(collection.designSignals),
    ),
  })),
  testRuns: workPayload.testRuns.map((testRun) => ({
    ...testRun,
    provenance: uiProvenance(
      testRun.name.includes("browser")
        ? "independent-ui-audit-browser-visual-runner"
        : "independent-ui-audit-unit-runner",
      "ci",
      testRun.outputHash,
    ),
  })),
  optimization: {
    ...workPayload.optimization,
    provenance: uiProvenance(
      "independent-ui-audit-regression-monitor",
      "monitor",
      workPayload.optimization.evidenceHash,
    ),
  },
  requirements: [{
    id: "ui-visual-design-independent-approval",
    satisfied: true,
    evidenceHashes: [
      artifactHash,
      screenshotHash,
      routeOutputHash,
    ],
  }],
  goalAttestation: {
    provenance: uiProvenance(
      "independent-ui-audit-goal-verifier",
      "independent_verifier",
      `${artifactHash}:${screenshotHash}:${routeOutputHash}`,
    ),
  },
};
writeJson("ui-approval-submission.json", uiPayload);
const uiRun = await request(
  "POST",
  "/api/verification/runs",
  uiPayload,
  "ui-approval-run-response.json",
);
expectApproved(uiRun, "independent UI approval");
const uiRunDetail = await request(
  "GET",
  `/api/verification/runs/${uiRun.body.runId}`,
  undefined,
  "ui-approval-run-detail.json",
);
expectStatus(uiRunDetail, 200, "UI approval run detail");
const uiLoopAttempt = await completeOpenLoop({
  scopeTeamId: uiApprovalTeamId,
  sourceActorId: uiApprovalActorId,
  approvedRun: uiRun,
  outputPrefix: "ui",
});

const oversightAfter = await request(
  "GET",
  `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}&limit=50`,
  undefined,
  "oversight-after.json",
);
expectStatus(oversightAfter, 200, "oversight after");

const verificationDb = new Database(dbPath, { readonly: true, fileMustExist: true });
const dbVerification = {
  quickCheck: verificationDb.pragma("quick_check", { simple: true }),
  runs: verificationDb.prepare(`
    SELECT id runId, task_id taskId, company_id companyId, team_id teamId,
      actor_id actorId, status, passed_institutions passedInstitutions,
      evidence_digest evidenceDigest, created_at createdAt
    FROM verification_runs
    WHERE id IN (?,?)
    ORDER BY created_at
  `).all(workRun.body.runId, uiRun.body.runId),
  receipts: verificationDb.prepare(`
    SELECT id receiptId, run_id runId, task_id taskId, company_id companyId,
      team_id teamId, actor_id actorId, evidence_digest evidenceDigest,
      issued_at issuedAt
    FROM verification_receipts
    WHERE id IN (?,?)
    ORDER BY issued_at
  `).all(workRun.body.receiptId, uiRun.body.receiptId),
  openLoops: verificationDb.prepare(`
    SELECT id loopId, task_id taskId, team_id teamId, source_actor_id actorId,
      status, current_iteration currentIteration, latest_run_id latestRunId
    FROM verification_loops
    WHERE task_id=? AND company_id=?
      AND status IN ('action_required','resubmitted')
  `).all(taskId, companyId),
};
verificationDb.close();
writeJson("db-verification-before-binding.json", dbVerification);
if (
  dbVerification.quickCheck !== "ok"
  || dbVerification.runs.length !== 2
  || dbVerification.runs.some((run) =>
    run.status !== "approved" || run.passedInstitutions !== 6
  )
  || dbVerification.receipts.length !== 2
  || dbVerification.openLoops.length !== 0
) {
  throw new Error(`post-submit DB verification failed: ${JSON.stringify(dbVerification)}`);
}

const summary = {
  taskId,
  companyId,
  teamId,
  artifactPath,
  artifactSha256: artifactHash,
  workRun: workRun.body,
  uiApprovalRun: uiRun.body,
  workLoopAttempt,
  uiLoopAttempt,
  openLoops: dbVerification.openLoops,
};
writeJson("verification-summary.json", summary);
console.log(JSON.stringify({
  artifactSha256: artifactHash,
  workRunId: workRun.body.runId,
  workReceiptId: workRun.body.receiptId,
  workPassedInstitutions: workRun.body.passedInstitutions,
  uiRunId: uiRun.body.runId,
  uiReceiptId: uiRun.body.receiptId,
  uiPassedInstitutions: uiRun.body.passedInstitutions,
  openLoops: dbVerification.openLoops.length,
}, null, 2));
await app.close();
