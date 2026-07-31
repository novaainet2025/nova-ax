// 라이브 Nova-AX 서버(:6300)에 직접 제출한다. dry-run이 6/6일 때만 실행된다.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const base = process.env.AX_BASE_URL || "http://localhost:6300";
const loopId = "vloop_ae8d172c-de91-471a-a2e2-e3c7a7c22a1f";
const actorId = "hermes-agent";

const writeJson = (name, value) => {
  writeFileSync(join(evidenceDir, name), `${JSON.stringify(value, null, 2)}\n`);
};
const request = async (method, path, payload) => {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: payload ? { "content-type": "application/json" } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }
  return { statusCode: response.status, body };
};

const submission = JSON.parse(readFileSync(join(evidenceDir, "submission.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(evidenceDir, "manifest.json"), "utf8"));
const dryRun = JSON.parse(readFileSync(join(evidenceDir, "dry-run-result.json"), "utf8"));
if (manifest.readyForSubmission !== true) throw new Error("evidence manifest is not ready");
if (dryRun.honest.passedInstitutions !== 6) throw new Error("dry-run is not 6/6");
if (dryRun.gateHolds !== true) throw new Error("counterfactual gate does not hold");

const loopBefore = await request("GET", `/api/verification/loops/${loopId}`);
writeJson("loop-before-submission.json", loopBefore);
if (
  loopBefore.statusCode !== 200
  || loopBefore.body.status !== "action_required"
  || loopBefore.body.currentIteration !== 1
  || loopBefore.body.actorId !== actorId
) {
  throw new Error(`loop is not ready for iteration 1: ${JSON.stringify(loopBefore.body).slice(0, 400)}`);
}

const runResponse = await request("POST", "/api/verification/runs", submission);
writeJson("verification-run-response.json", runResponse);
if (
  runResponse.statusCode !== 200
  || runResponse.body.status !== "approved"
  || runResponse.body.passedInstitutions !== 6
  || typeof runResponse.body.runId !== "string"
  || typeof runResponse.body.receiptId !== "string"
) {
  throw new Error(`verification run was not approved 6/6: ${JSON.stringify(runResponse.body).slice(0, 600)}`);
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
  return { actionId: action.id, evidenceHashes: [evidenceHash] };
});
const attemptPayload = { actorId, runId: runResponse.body.runId, criteria };
writeJson("loop-attempt-payload.json", attemptPayload);

const attemptResponse = await request("POST", `/api/verification/loops/${loopId}/attempts`, attemptPayload);
writeJson("loop-attempt-response.json", attemptResponse);
if (
  attemptResponse.statusCode !== 200
  || attemptResponse.body.status !== "completed"
  || attemptResponse.body.latestRunId !== runResponse.body.runId
) {
  throw new Error(`remediation loop was not completed: ${JSON.stringify(attemptResponse.body).slice(0, 600)}`);
}

const observedRun = await request("GET", `/api/verification/runs/${runResponse.body.runId}`);
const observedLoop = await request("GET", `/api/verification/loops/${loopId}`);
writeJson("run-observed.json", observedRun);
writeJson("loop-observed.json", observedLoop);
if (
  observedRun.body.status !== "approved"
  || observedRun.body.passedInstitutions !== 6
  || observedLoop.body.status !== "completed"
) {
  throw new Error("post-submission observation does not match the approved decision");
}

writeJson("submission-outcome.json", {
  observedAt: new Date().toISOString(),
  runId: runResponse.body.runId,
  receiptId: runResponse.body.receiptId,
  runStatus: observedRun.body.status,
  passedInstitutions: observedRun.body.passedInstitutions,
  institutions: observedRun.body.results.map(result => ({
    institution: result.institution,
    name: result.name,
    passed: result.passed,
    failures: result.failures,
    evidenceRefs: result.evidenceRefs,
  })),
  loopId,
  loopStatus: observedLoop.body.status,
  loopLatestRunId: observedLoop.body.latestRunId,
  attemptCount: observedLoop.body.attempts.length,
  resolvedActions: observedLoop.body.actions.filter(action => action.status === "resolved").length,
});

process.stdout.write(`${JSON.stringify({
  runId: runResponse.body.runId,
  receiptId: runResponse.body.receiptId,
  status: observedRun.body.status,
  passedInstitutions: observedRun.body.passedInstitutions,
  loopStatus: observedLoop.body.status,
  attemptCount: observedLoop.body.attempts.length,
}, null, 2)}\n`);
