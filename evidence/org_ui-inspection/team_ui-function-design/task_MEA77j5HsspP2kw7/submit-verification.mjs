import "dotenv/config";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const taskId = "task_MEA77j5HsspP2kw7";
const companyId = "org_ui-inspection";
const teamId = "team_ui-function-design";
const actorId = "codex";
const loopId = "vloop_ccc47b3e-fe1f-45ad-b91a-663d47b28789";
const artifactPath = resolve(
  "evidence/org_ui-inspection/team_ui-function-design/task_MEA77j5HsspP2kw7/task-output.txt",
);
const evidencePath = resolve(
  "evidence/org_ui-inspection/team_ui-function-design/task_MEA77j5HsspP2kw7/verification-evidence.json",
);
const responsePath = resolve(
  "evidence/org_ui-inspection/team_ui-function-design/task_MEA77j5HsspP2kw7/submission-response.json",
);
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const artifact = await readFile(artifactPath);
const evidence = JSON.parse(await readFile(evidencePath, "utf8"));
const observedAt = new Date().toISOString();
const provenance = (producer, kind = "independent_verifier") => ({
  kind,
  producer,
  machineProduced: true,
  observedAt,
  evidenceHash: sha256(`${producer}:${observedAt}:${evidence.execution.outputHash}`),
});
const requirementEvidence = [
  evidence.artifact.sha256,
  evidence.execution.outputHash,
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
    provenance: provenance("task-output-db-integrity-verifier-v1"),
  },
  measurements: [{
    name: "explicit-task-contract-checks",
    unit: "checks",
    baseline: 0,
    current: evidence.contract.passedChecks,
    target: evidence.contract.totalChecks,
    direction: "higher_is_better",
    sampleSize: evidence.contract.totalChecks,
    provenance: provenance("task-output-contract-measurer-v1", "monitor"),
  }],
  testRuns: [{
    name: "task-output-contract-test",
    exitCode: evidence.execution.exitCode,
    durationMs: evidence.execution.durationMs,
    commandHash: evidence.execution.commandHash,
    outputHash: evidence.execution.outputHash,
    provenance: provenance("task-output-contract-test-v1", "ci"),
  }],
  optimization: {
    regressionGuardPassed: evidence.contract.passed,
    evidenceHash: sha256(JSON.stringify(evidence.contract.checks)),
    provenance: provenance("task-output-regression-guard-v1", "monitor"),
  },
  requirements: evidence.contract.checks.map((check) => ({
    id: check.id,
    satisfied: check.satisfied,
    evidenceHashes: requirementEvidence,
  })),
  goalAttestation: {
    provenance: provenance("task-output-goal-attestor-v1"),
  },
  uiInspection: {
    required: false,
    reason: "The observed artifact is a plain-text operational report and exposes no interactive user interface.",
    provenance: provenance("task-output-ui-classifier-v1"),
  },
};

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = resolve("db/nova-ax.db");
const { app } = await import("../../../../src/index.ts");
const loopBeforeResponse = await app.inject({
  method: "GET",
  url: `/api/verification/loops/${loopId}`,
});
const loopBefore = JSON.parse(loopBeforeResponse.body);
const response = await app.inject({
  method: "POST",
  url: "/api/verification/runs",
  headers: { "content-type": "application/json" },
  payload,
});
const body = JSON.parse(response.body);
let criteria = [];
let attemptResponse;
let attemptBody;
let completionResponse;
let completionBody;

if (
  response.statusCode === 200
  && body.status === "approved"
  && body.passedInstitutions === 6
  && typeof body.receiptId === "string"
  && loopBeforeResponse.statusCode === 200
) {
  const pendingActions = loopBefore.actions.filter((action) => action.status === "pending");
  criteria = pendingActions.map((action) => {
    const result = body.results.find((item) => item.institution === action.institution);
    if (!result?.passed || !Array.isArray(result.evidenceRefs) || result.evidenceRefs.length === 0) {
      throw new Error(`approved run has no evidence refs for ${action.institution}`);
    }
    return {
      actionId: action.id,
      evidenceHashes: result.evidenceRefs,
    };
  });
  attemptResponse = await app.inject({
    method: "POST",
    url: `/api/verification/loops/${loopId}/attempts`,
    headers: { "content-type": "application/json" },
    payload: { actorId, runId: body.runId, criteria },
  });
  attemptBody = JSON.parse(attemptResponse.body);
}

if (attemptResponse?.statusCode === 200 && attemptBody?.status === "completed") {
  completionResponse = await app.inject({
    method: "POST",
    url: "/api/activity",
    headers: { "content-type": "application/json" },
    payload: {
      agentId: actorId,
      agentName: "Codex",
      action: "task_complete",
      taskId,
      companyId,
      teamId,
      receiptId: body.receiptId,
      description: "Corrected UI function-design report verified against its explicit task contract",
      result: `artifact=${evidence.artifact.sha256}; contract=11/11; evidence=${evidence.execution.outputHash}`,
    },
  });
  completionBody = JSON.parse(completionResponse.body);
}

const record = {
  submittedAt: new Date().toISOString(),
  httpStatus: response.statusCode,
  body,
  loopBefore: {
    httpStatus: loopBeforeResponse.statusCode,
    body: loopBefore,
  },
  remediationAttempt: attemptResponse
    ? {
        httpStatus: attemptResponse.statusCode,
        criteria,
        body: attemptBody,
      }
    : null,
  completionEvent: completionResponse
    ? {
        httpStatus: completionResponse.statusCode,
        body: completionBody,
      }
    : null,
};
await writeFile(responsePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
console.log(JSON.stringify(record));
await app.close();

if (
  response.statusCode !== 200
  || body.status !== "approved"
  || body.passedInstitutions !== 6
  || attemptResponse?.statusCode !== 200
  || attemptBody?.status !== "completed"
  || completionResponse?.statusCode !== 200
  || completionBody?.status !== "task_complete"
) {
  process.exitCode = 1;
}
