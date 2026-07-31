import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectDir = resolve(evidenceDir, "../../../../..");
const loopId = "vloop_c6a30300-d78a-462c-825b-e5afd4fad9e5";
const payload = JSON.parse(
  await readFile(join(evidenceDir, "verification-payload.json"), "utf8")
);
const resultPath =
  process.env.AX_REMEDIATION_RESULT_PATH
  || join(evidenceDir, "audit-submission-result.json");

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH ||= join(projectDir, "db/nova-ax.db");

const { app } = await import(
  new URL("../../../../../src/index.ts", import.meta.url).href
);
const request = async (method, url, body) => {
  const response = await app.inject({
    method,
    url,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    payload: body ? JSON.stringify(body) : undefined,
  });
  let parsed;
  try {
    parsed = JSON.parse(response.body);
  } catch {
    parsed = response.body;
  }
  return {
    statusCode: response.statusCode,
    body: parsed,
  };
};
const writeResult = async (value) => {
  await writeFile(resultPath, `${JSON.stringify(value, null, 2)}\n`);
};

try {
  const loopBefore = await request("GET", `/api/verification/loops/${loopId}`);
  if (
    loopBefore.statusCode !== 200
    || loopBefore.body.status !== "action_required"
    || loopBefore.body.currentIteration !== 1
    || loopBefore.body.attempts.length !== 0
  ) {
    throw new Error(
      `loop is not eligible for attempt 1: ${JSON.stringify(loopBefore)}`
    );
  }

  const verification = await request(
    "POST",
    "/api/verification/runs",
    payload
  );
  if (
    verification.statusCode !== 200
    || verification.body.status !== "approved"
    || verification.body.passedInstitutions !== 6
    || verification.body.requiredInstitutions !== 6
    || !verification.body.receiptId
    || !verification.body.results.every((result) => result.passed)
  ) {
    await writeResult({ verification, loopBefore });
    throw new Error(
      `verification did not return 6/6 approved: ${JSON.stringify(verification)}`
    );
  }

  const institutionEvidence = {
    inspection: payload.artifact.expectedSha256,
    validation: payload.integrityAttestation.observedSha256,
    measurement: payload.measurements[0].provenance.evidenceHash,
    performance: payload.testRuns[0].outputHash,
    optimization: payload.optimization.evidenceHash,
    goal: payload.goalAttestation.provenance.evidenceHash,
  };
  const criteria = loopBefore.body.actions.map((action) => {
    const evidenceHash = institutionEvidence[action.institution];
    const institutionResult = verification.body.results.find(
      (result) => result.institution === action.institution
    );
    if (
      !evidenceHash
      || !institutionResult
      || !institutionResult.evidenceRefs.includes(evidenceHash)
    ) {
      throw new Error(
        `new run did not link evidence for ${action.institution}`
      );
    }
    return {
      actionId: action.id,
      evidenceHashes: [evidenceHash],
    };
  });

  const loopAttempt = await request(
    "POST",
    `/api/verification/loops/${loopId}/attempts`,
    {
      actorId: payload.actorId,
      runId: verification.body.runId,
      criteria,
    }
  );
  if (
    loopAttempt.statusCode !== 200
    || loopAttempt.body.status !== "completed"
    || loopAttempt.body.latestRunId !== verification.body.runId
  ) {
    await writeResult({ verification, loopBefore, criteria, loopAttempt });
    throw new Error(
      `loop attempt did not complete: ${JSON.stringify(loopAttempt)}`
    );
  }

  const completionEvent = await request("POST", "/api/activity", {
    agentId: payload.actorId,
    agentName: "Cursor Agent",
    action: "task_complete",
    taskId: payload.taskId,
    companyId: payload.companyId,
    teamId: payload.teamId,
    receiptId: verification.body.receiptId,
    description: "Nova-AX remediation probe verified by all six institutions",
    result: `run=${verification.body.runId}; loop=${loopId}; decision=6/6 approved`,
    metadata: {
      loopId,
      remediationAttemptId: loopAttempt.body.attempts.at(-1)?.id,
      verificationEvidenceRoot: evidenceDir,
      ncoDirectiveTaskId: "task_5KrfZQ5VdFV8fs2d",
    },
  });
  if (
    completionEvent.statusCode !== 200
    || completionEvent.body.status !== "task_complete"
  ) {
    await writeResult({
      verification,
      loopBefore,
      criteria,
      loopAttempt,
      completionEvent,
    });
    throw new Error(
      `receipt was not bound to a completion event: ${JSON.stringify(completionEvent)}`
    );
  }

  const verifiedRun = await request(
    "GET",
    `/api/verification/runs/${verification.body.runId}`
  );
  const verifiedLoop = await request(
    "GET",
    `/api/verification/loops/${loopId}`
  );
  const result = {
    submittedAt: new Date().toISOString(),
    databasePath: process.env.AX_DB_PATH,
    payloadPath: join(evidenceDir, "verification-payload.json"),
    verification,
    loopAttempt,
    completionEvent,
    verifiedRun,
    verifiedLoop,
  };
  await writeResult(result);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} finally {
  await app.close();
}
