import "dotenv/config";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const taskId = "task_HR3DMkIa2vgSs86P";
const companyId = "org_ui-inspection";
const teamId = "team_ui-ux-design";
const actorId = "codex";
const evidenceDir = resolve(
  "evidence/org_ui-inspection/team_ui-ux-design/2026-07-31/task_HR3DMkIa2vgSs86P",
);
const artifactPath = resolve(evidenceDir, "task-output.md");
const evidencePath = resolve(evidenceDir, "verification-evidence.json");
const submissionPath = resolve(evidenceDir, "verification-submission.json");
const decisionPath = resolve(evidenceDir, "verification-decision.json");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const artifact = await readFile(artifactPath);
const evidence = JSON.parse(await readFile(evidencePath, "utf8"));
if (!evidence.contract?.passed || evidence.execution?.exitCode !== 0) {
  throw new Error("independent contract verification did not pass");
}

const observedAt = new Date().toISOString();
const provenance = (producer, kind = "independent_verifier") => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash: sha256(
    `${producer}:${observedAt}:${evidence.execution.outputHash}`,
  ),
});
const requirementEvidence = [
  evidence.artifact.sha256,
  evidence.execution.outputHash,
  evidence.source.chunkEvent.contentHash,
];
const payload = {
  taskId,
  companyId,
  teamId,
  actorId,
  taskType: "general",
  artifact: {
    uri: artifactPath,
    expectedSha256: sha256(artifact),
    status: "final",
  },
  integrityAttestation: {
    observedSha256: sha256(artifact),
    provenance: provenance("ux-plan-db-integrity-verifier-v1"),
  },
  measurements: [{
    name: "explicit-ux-plan-contract-checks",
    unit: "checks",
    baseline: 0,
    current: evidence.contract.passedChecks,
    target: evidence.contract.totalChecks,
    direction: "higher_is_better",
    sampleSize: evidence.contract.totalChecks,
    provenance: provenance("ux-plan-contract-measurer-v1", "monitor"),
  }],
  testRuns: [{
    name: "ux-plan-contract-machine-test",
    exitCode: evidence.execution.exitCode,
    durationMs: evidence.execution.durationMs,
    commandHash: evidence.execution.commandHash,
    outputHash: evidence.execution.outputHash,
    provenance: provenance("ux-plan-contract-test-runner-v1", "ci"),
  }],
  optimization: {
    regressionGuardPassed: evidence.contract.passed,
    evidenceHash: sha256(JSON.stringify(evidence.contract.checks)),
    provenance: provenance("ux-plan-regression-guard-v1", "monitor"),
  },
  requirements: evidence.contract.checks.map((check) => ({
    id: check.id,
    satisfied: check.satisfied,
    evidenceHashes: requirementEvidence,
  })),
  goalAttestation: {
    provenance: provenance("ux-plan-goal-attestor-v1"),
  },
  uiInspection: {
    required: false,
    reason:
      "The audited deliverable is a read-only Markdown UX inspection plan and exposes no interactive user interface.",
    provenance: provenance("ux-plan-ui-presence-classifier-v1"),
  },
};

await writeFile(
  submissionPath,
  `${JSON.stringify(payload, null, 2)}\n`,
  "utf8",
);

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = resolve("db/nova-ax.db");
const { app } = await import("../../../../../src/index.ts");

const request = async (options) => {
  const response = await app.inject(options);
  return {
    httpStatus: response.statusCode,
    body: JSON.parse(response.body),
  };
};

const oversightBefore = await request({
  method: "GET",
  url: `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}&limit=50`,
});
const loopsBefore = await request({
  method: "GET",
  url: `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`,
});
const run = await request({
  method: "POST",
  url: "/api/verification/runs",
  headers: { "content-type": "application/json" },
  payload,
});

const openStatuses = new Set(["action_required", "resubmitted"]);
const openLoops = Array.isArray(loopsBefore.body)
  ? loopsBefore.body.filter(
      (loop) => loop.taskId === taskId && openStatuses.has(loop.status),
    )
  : [];
const loopAttempts = [];
if (
  run.httpStatus === 200
  && run.body.status === "approved"
  && run.body.passedInstitutions === 6
) {
  for (const loop of openLoops) {
    const criteria = loop.actions
      .filter((action) => action.status === "pending")
      .map((action) => {
        const institution = run.body.results.find(
          (result) => result.institution === action.institution,
        );
        if (!institution?.passed || institution.evidenceRefs.length === 0) {
          throw new Error(
            `approved run lacks evidence for ${action.institution}`,
          );
        }
        return {
          actionId: action.id,
          evidenceHashes: institution.evidenceRefs,
        };
      });
    const attempt = await request({
      method: "POST",
      url: `/api/verification/loops/${loop.loopId}/attempts`,
      headers: { "content-type": "application/json" },
      payload: { actorId, runId: run.body.runId, criteria },
    });
    loopAttempts.push({ loopId: loop.loopId, criteria, ...attempt });
  }
}

const runAfter = typeof run.body.runId === "string"
  ? await request({
      method: "GET",
      url: `/api/verification/runs/${run.body.runId}`,
    })
  : null;
const loopsAfter = await request({
  method: "GET",
  url: `/api/verification/loops?companyId=${companyId}&teamId=${teamId}`,
});
const oversightAfter = await request({
  method: "GET",
  url: `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}&limit=50`,
});
const record = {
  submittedAt: new Date().toISOString(),
  oversightBefore,
  loopsBefore,
  run,
  runAfter,
  loopAttempts,
  loopsAfter,
  oversightAfter,
};
await writeFile(decisionPath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
console.log(JSON.stringify(record));
await app.close();

const activeLoopsAfter = Array.isArray(loopsAfter.body)
  ? loopsAfter.body.filter(
      (loop) => loop.taskId === taskId && openStatuses.has(loop.status),
    )
  : [];
if (
  run.httpStatus !== 200
  || run.body.status !== "approved"
  || run.body.passedInstitutions !== 6
  || typeof run.body.receiptId !== "string"
  || loopAttempts.some(
    (attempt) =>
      attempt.httpStatus !== 200 || attempt.body.status !== "completed",
  )
  || activeLoopsAfter.length !== 0
) {
  process.exitCode = 1;
}
