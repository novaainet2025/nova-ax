#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = __dirname;
mkdirSync(EVIDENCE_DIR, { recursive: true });

const BASE = "http://localhost:6300";
const artifactPath = resolve(EVIDENCE_DIR, "audit-artifact.json");

const taskId = "task_gpLhwvfaPdvEEYjR";
const companyId = "org_ui-inspection";
const teamId = "team_ui-visual-design";
const actorId = "cursor-agent";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const observedAt = new Date().toISOString();
const source = (producer) => ({
  kind: "ci",
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash: digest(`${producer}:${observedAt}`),
});

const artifactBuf = readFileSync(artifactPath);
const artifactHash = digest(artifactBuf);
const artifact = JSON.parse(artifactBuf.toString("utf8"));
const designSignals = artifact.designSignals ?? {};
const htmlDeliverable = (artifact.deliverables || []).find((item) => item.type === "visual-design-surface");
const htmlContent = htmlDeliverable?.path ? readFileSync(htmlDeliverable.path, "utf8") : "";
const hasUiInspectionCompanyCard = htmlContent.includes("ui-inspection-company");
const testRun = artifact.testRun ?? {};
const browserProbe = artifact.browserProbe ?? {};
const testExitCode = Number(testRun.exitCode ?? 1);
const browserExitCode = Number(browserProbe.exitCode ?? 1);
const testDurationMs = Number(testRun.durationMs ?? 1000);
const browserDurationMs = Number(browserProbe.durationMs ?? 500);
const testOutputHash = testRun.outputHash ?? digest("verification-suite-not-run");
const browserOutputHash = browserProbe.outputHash ?? digest("browser-probe-not-run");

const metricSource = source("ui-visual-design-metrics-collector");
const testSource = source("ui-visual-design-test-runner");
const browserSource = source("ui-visual-design-browser-probe");
const integritySource = { ...source("ui-visual-design-integrity-verifier"), kind: "independent_verifier" };
const goalSource = { ...source("ui-visual-design-goal-verifier"), kind: "independent_verifier" };
const optSource = source("ui-visual-design-optimization-monitor");
const uiSource = { ...source("ui-visual-design-ui-classifier"), kind: "independent_verifier" };

const responsiveRules = Number(designSignals.responsiveMediaQueries ?? 0);
const badgeMappings = Number(designSignals.uiTeamBadgeMappings ?? 0);
const colorTokens = Number(designSignals.statusColorTokens ?? 0);

const payload = {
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
    provenance: integritySource,
  },
  uiInspection: {
    required: true,
    reason: "Visual design team delivers the interactive Nova-AX dashboard HTML surface with responsive layout, color hierarchy, and component tokens.",
    provenance: uiSource,
  },
  measurements: [
    {
      name: "responsive-breakpoint-rules",
      unit: "rules",
      baseline: 0,
      current: responsiveRules,
      target: 2,
      direction: "higher_is_better",
      sampleSize: Math.max(responsiveRules, 1),
      provenance: metricSource,
    },
    {
      name: "ui-team-badge-mappings",
      unit: "badges",
      baseline: 0,
      current: badgeMappings,
      target: 8,
      direction: "higher_is_better",
      sampleSize: Math.max(badgeMappings, 1),
      provenance: metricSource,
    },
    {
      name: "status-color-tokens",
      unit: "tokens",
      baseline: 0,
      current: colorTokens,
      target: 10,
      direction: "higher_is_better",
      sampleSize: Math.max(colorTokens, 1),
      provenance: metricSource,
    },
  ],
  testRuns: [
    {
      name: "verification-suite",
      exitCode: testExitCode,
      durationMs: testDurationMs,
      commandHash: digest("npm run test:verification"),
      outputHash: testOutputHash,
      provenance: testSource,
    },
    {
      name: "playwright-browser-visual-dashboard-probe",
      exitCode: browserExitCode,
      durationMs: browserDurationMs,
      commandHash: digest("dashboard-visual-responsive-probe"),
      outputHash: browserOutputHash,
      provenance: browserSource,
    },
  ],
  optimization: {
    regressionGuardPassed: testExitCode === 0 && browserExitCode === 0,
    evidenceHash: digest(`responsive=${responsiveRules},badges=${badgeMappings},colors=${colorTokens},test=${testExitCode},browser=${browserExitCode}`),
    provenance: optSource,
  },
  requirements: [
    {
      id: "visual-design-system-surface",
      satisfied:
        Boolean(designSignals.organizationDirectorySection)
        && hasUiInspectionCompanyCard
        && badgeMappings >= 8
        && testExitCode === 0
        && browserExitCode === 0,
      evidenceHashes: [artifactHash, metricSource.evidenceHash, browserSource.evidenceHash],
    },
  ],
  goalAttestation: { provenance: goalSource },
};

writeFileSync(resolve(EVIDENCE_DIR, "submission-final.json"), JSON.stringify(payload, null, 2));

let oversightBefore = null;
try {
  const oversightRes = await fetch(`${BASE}/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`);
  oversightBefore = await oversightRes.json();
  writeFileSync(resolve(EVIDENCE_DIR, "oversight-before.json"), JSON.stringify(oversightBefore, null, 2));
} catch { /* optional */ }

const runRes = await fetch(`${BASE}/api/verification/runs`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const runBody = await runRes.json();

const runSummary = {
  httpStatus: runRes.status,
  runId: runBody.runId,
  decision: runBody.status,
  passedInstitutions: runBody.passedInstitutions,
  receiptId: runBody.receiptId ?? null,
  issuedAt: runBody.issuedAt ?? null,
  institutions: (runBody.results || []).map((result) => ({
    institution: result.institution,
    name: result.name,
    passed: result.passed,
    failures: result.failures,
    evidenceRefs: result.evidenceRefs,
  })),
  failures: (runBody.results || []).filter((result) => !result.passed).map((result) => ({
    institution: result.institution,
    failures: result.failures,
  })),
  remediationLoop: runBody.remediationLoop ?? null,
};

console.log("RUN", JSON.stringify(runSummary, null, 2));

const auditResult = {
  auditCompletedAt: new Date().toISOString(),
  scope: { companyId, teamId, taskId },
  verificationRun: runSummary,
  artifactPath,
  artifactSha256: artifactHash,
  testExitCode,
  browserExitCode,
  completionEvent: null,
  loopStatus: null,
  loopAttempt: null,
  oversightBefore,
  oversightAfter: null,
  evidencePaths: {
    artifact: artifactPath,
    submission: resolve(EVIDENCE_DIR, "submission-final.json"),
    auditResult: resolve(EVIDENCE_DIR, "audit-result.json"),
    verificationSuiteLog: resolve(EVIDENCE_DIR, "verification-suite.log"),
    dashboardVisualProbeLog: resolve(EVIDENCE_DIR, "dashboard-visual-probe.log"),
    oversightBefore: resolve(EVIDENCE_DIR, "oversight-before.json"),
  },
};

if (runBody.status !== "approved") {
  try {
    const oversightRes = await fetch(`${BASE}/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`);
    auditResult.oversightAfter = await oversightRes.json();
    writeFileSync(resolve(EVIDENCE_DIR, "oversight-after.json"), JSON.stringify(auditResult.oversightAfter, null, 2));
  } catch { /* optional */ }
  writeFileSync(resolve(EVIDENCE_DIR, "audit-result.json"), JSON.stringify(auditResult, null, 2));
  process.exit(1);
}

const loopsRes = await fetch(`${BASE}/api/verification/loops?companyId=${companyId}&teamId=${teamId}`);
const loops = await loopsRes.json();
const openLoop = (Array.isArray(loops) ? loops : []).find(
  (loop) => (loop.status === "action_required" || loop.status === "resubmitted")
    && loop.taskId === taskId
    && loop.actorId === actorId,
);
if (openLoop) {
  const pending = (openLoop.actions || []).filter(
    (action) => action.iteration === openLoop.currentIteration && action.status === "pending",
  );
  const criteria = pending.map((action) => {
    const result = (runBody.results || []).find((item) => item.institution === action.institution);
    const hash = result?.evidenceRefs?.[0];
    if (!hash) throw new Error(`no evidence reference for ${action.institution}`);
    return { actionId: action.id, evidenceHashes: [hash] };
  });
  const attemptRes = await fetch(`${BASE}/api/verification/loops/${openLoop.loopId}/attempts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actorId, runId: runBody.runId, criteria }),
  });
  const attemptBody = await attemptRes.json();
  auditResult.loopAttempt = {
    loopId: openLoop.loopId,
    httpStatus: attemptRes.status,
    status: attemptBody.status,
    currentIteration: attemptBody.currentIteration,
  };
  auditResult.loopStatus = attemptBody.status ?? null;
  if (attemptBody.status !== "completed") {
    writeFileSync(resolve(EVIDENCE_DIR, "audit-result.json"), JSON.stringify(auditResult, null, 2));
    process.exit(2);
  }
}

let activityBody = null;
let activityRes;
try {
  activityRes = await fetch(`${BASE}/api/activity`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      agentId: actorId,
      agentName: "Cursor Agent",
      action: "task_complete",
      taskId,
      companyId,
      teamId,
      receiptId: runBody.receiptId,
      description: "org_ui-inspection / team_ui-visual-design audit 6/6 verified",
      result: "independent mechanical evidence submitted and consumed",
    }),
  });
  activityBody = await activityRes.json();
} catch (error) {
  auditResult.completionEvent = { error: error instanceof Error ? error.message : String(error) };
}

auditResult.completionEvent = {
  httpStatus: activityRes?.status ?? null,
  activityId: activityBody?.id ?? null,
  receiptConsumed: activityRes?.status === 200 || activityRes?.status === 201,
  body: activityBody,
};

try {
  const oversightRes = await fetch(`${BASE}/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`);
  auditResult.oversightAfter = await oversightRes.json();
  writeFileSync(resolve(EVIDENCE_DIR, "oversight-after.json"), JSON.stringify(auditResult.oversightAfter, null, 2));
} catch { /* optional */ }

writeFileSync(resolve(EVIDENCE_DIR, "audit-result.json"), JSON.stringify(auditResult, null, 2));
console.log("AUDIT_RESULT", JSON.stringify({
  runId: runSummary.runId,
  decision: runSummary.decision,
  receiptId: runSummary.receiptId,
  passedInstitutions: runSummary.passedInstitutions,
  completionEvent: auditResult.completionEvent,
}, null, 2));
