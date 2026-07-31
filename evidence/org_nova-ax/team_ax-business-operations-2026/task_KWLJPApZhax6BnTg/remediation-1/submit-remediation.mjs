import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectDir = resolve(evidenceDir, "../../../../..");
const dbPath = join(projectDir, "db/nova-ax.db");
const loopId = "vloop_7757e849-10cd-468e-99f4-5e64a9d335c3";
const actorId = "agy";

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = dbPath;
process.env.NODE_ENV = "production";

const writeJson = (name, value) => {
  writeFileSync(join(evidenceDir, name), `${JSON.stringify(value, null, 2)}\n`);
};
const requestJson = async (app, options) => {
  const response = await app.inject(options);
  let body;
  try {
    body = JSON.parse(response.body);
  } catch {
    body = { raw: response.body };
  }
  return {
    statusCode: response.statusCode,
    headers: response.headers,
    body,
  };
};

const submission = JSON.parse(readFileSync(join(evidenceDir, "submission.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(evidenceDir, "manifest.json"), "utf8"));
if (manifest.readyForSubmission !== true) {
  throw new Error("evidence manifest is not ready for submission");
}

const { app } = await import(pathToFileURL(join(projectDir, "src/index.ts")).href);
await app.ready();

try {
  const loopBefore = await requestJson(app, {
    method: "GET",
    url: `/api/verification/loops/${loopId}`,
  });
  writeJson("loop-before-submission.json", loopBefore);
  if (
    loopBefore.statusCode !== 200
    || loopBefore.body.status !== "action_required"
    || loopBefore.body.currentIteration !== 1
  ) {
    throw new Error(`loop is not ready for iteration 1: ${JSON.stringify(loopBefore.body)}`);
  }

  const runResponse = await requestJson(app, {
    method: "POST",
    url: "/api/verification/runs",
    payload: submission,
  });
  writeJson("verification-run-response.json", runResponse);
  if (
    runResponse.statusCode !== 200
    || runResponse.body.status !== "approved"
    || runResponse.body.passedInstitutions !== 6
    || typeof runResponse.body.runId !== "string"
    || typeof runResponse.body.receiptId !== "string"
  ) {
    throw new Error(`verification run was not approved 6/6: ${JSON.stringify(runResponse.body)}`);
  }

  const resultByInstitution = new Map(
    runResponse.body.results.map(result => [result.institution, result])
  );
  const pendingActions = loopBefore.body.actions.filter(
    action => action.iteration === 1 && action.status === "pending"
  );
  const criteria = pendingActions.map(action => {
    const institutionResult = resultByInstitution.get(action.institution);
    const evidenceHash = institutionResult?.evidenceRefs?.[0];
    if (!institutionResult?.passed || typeof evidenceHash !== "string") {
      throw new Error(`approved evidence reference missing for ${action.institution}`);
    }
    return {
      actionId: action.id,
      evidenceHashes: [evidenceHash],
    };
  });
  const attemptPayload = {
    actorId,
    runId: runResponse.body.runId,
    criteria,
  };
  writeJson("loop-attempt-payload.json", attemptPayload);

  const attemptResponse = await requestJson(app, {
    method: "POST",
    url: `/api/verification/loops/${loopId}/attempts`,
    payload: attemptPayload,
  });
  writeJson("loop-attempt-response.json", attemptResponse);
  if (
    attemptResponse.statusCode !== 200
    || attemptResponse.body.status !== "completed"
    || attemptResponse.body.latestRunId !== runResponse.body.runId
  ) {
    throw new Error(`remediation loop was not completed: ${JSON.stringify(attemptResponse.body)}`);
  }

  const observedRun = await requestJson(app, {
    method: "GET",
    url: `/api/verification/runs/${runResponse.body.runId}`,
  });
  const observedLoop = await requestJson(app, {
    method: "GET",
    url: `/api/verification/loops/${loopId}`,
  });
  writeJson("run-observed.json", observedRun);
  writeJson("loop-observed.json", observedLoop);
  if (
    observedRun.statusCode !== 200
    || observedRun.body.status !== "approved"
    || observedRun.body.passedInstitutions !== 6
    || observedLoop.statusCode !== 200
    || observedLoop.body.status !== "completed"
  ) {
    throw new Error("post-submission run or loop observation does not match the approved decision");
  }

  writeJson("submission-outcome.json", {
    observedAt: new Date().toISOString(),
    runId: runResponse.body.runId,
    receiptId: runResponse.body.receiptId,
    runStatus: observedRun.body.status,
    passedInstitutions: observedRun.body.passedInstitutions,
    institutions: observedRun.body.results.map(result => ({
      institution: result.institution,
      passed: result.passed,
      failures: result.failures,
      evidenceRefs: result.evidenceRefs,
    })),
    loopId,
    loopStatus: observedLoop.body.status,
    loopLatestRunId: observedLoop.body.latestRunId,
    attemptCount: observedLoop.body.attempts.length,
  });

  process.stdout.write(`${JSON.stringify({
    runId: runResponse.body.runId,
    receiptId: runResponse.body.receiptId,
    status: observedRun.body.status,
    passedInstitutions: observedRun.body.passedInstitutions,
    loopId,
    loopStatus: observedLoop.body.status,
    attemptCount: observedLoop.body.attempts.length,
  }, null, 2)}\n`);
} finally {
  await app.close();
}
