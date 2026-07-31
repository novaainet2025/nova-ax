#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const axBase = process.env.NOVA_AX_URL || "http://127.0.0.1:6300";
const ncoBase = process.env.NCO_URL || "http://127.0.0.1:6200";
const payload = JSON.parse(
  readFileSync(resolve(evidenceDir, "submission-final.json"), "utf8")
);
const resultPath = resolve(evidenceDir, "live-submission-result.json");

const request = async (url, init = {}) => {
  const startedAt = new Date().toISOString();
  try {
    const response = await fetch(url, {
      ...init,
      headers: {
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.headers || {}),
      },
      signal: AbortSignal.timeout(15_000),
    });
    const bodyText = await response.text();
    let body = bodyText;
    try {
      body = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      // Preserve the exact non-JSON response body.
    }
    return {
      ok: response.ok,
      status: response.status,
      startedAt,
      finishedAt: new Date().toISOString(),
      body,
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      startedAt,
      finishedAt: new Date().toISOString(),
      error: {
        name: error instanceof Error ? error.name : "Error",
        message: error instanceof Error ? error.message : String(error),
        cause: error instanceof Error && error.cause
          ? {
              code: error.cause.code ?? null,
              message: error.cause.message ?? String(error.cause),
            }
          : null,
      },
    };
  }
};

const auditResult = {
  attemptedAt: new Date().toISOString(),
  scope: {
    taskId: payload.taskId,
    companyId: payload.companyId,
    teamId: payload.teamId,
    actorId: payload.actorId,
  },
  verificationRunPost: null,
  remediationLoop: null,
  ncoVerificationPost: null,
  verificationRunAfter: null,
  loopsAfter: null,
  oversightAfter: null,
  ncoTaskAfter: null,
  authoritativeComplete: false,
};

const runResponse = await request(`${axBase}/api/verification/runs`, {
  method: "POST",
  body: JSON.stringify(payload),
});
auditResult.verificationRunPost = runResponse;
writeFileSync(resultPath, `${JSON.stringify(auditResult, null, 2)}\n`);

if (
  !runResponse.ok
  || runResponse.body?.status !== "approved"
  || runResponse.body?.passedInstitutions !== 6
  || !runResponse.body?.receiptId
) {
  console.log(JSON.stringify(auditResult, null, 2));
  process.exit(1);
}

const loopsResponse = await request(
  `${axBase}/api/verification/loops?companyId=${encodeURIComponent(payload.companyId)}`
    + `&teamId=${encodeURIComponent(payload.teamId)}`
);
const activeLoop = Array.isArray(loopsResponse.body)
  ? loopsResponse.body.find((loop) =>
      loop.taskId === payload.taskId
      && loop.actorId === payload.actorId
      && ["action_required", "resubmitted"].includes(loop.status)
    )
  : null;

if (activeLoop) {
  const pendingActions = (activeLoop.actions || []).filter(
    (action) =>
      action.iteration === activeLoop.currentIteration
      && action.status === "pending"
  );
  const criteria = pendingActions.map((action) => {
    const institution = runResponse.body.results.find(
      (item) => item.institution === action.institution
    );
    if (!institution?.passed || institution.evidenceRefs.length === 0) {
      throw new Error(`approved evidence missing for ${action.institution}`);
    }
    return {
      actionId: action.id,
      evidenceHashes: institution.evidenceRefs,
    };
  });
  auditResult.remediationLoop = await request(
    `${axBase}/api/verification/loops/${encodeURIComponent(activeLoop.loopId)}/attempts`,
    {
      method: "POST",
      body: JSON.stringify({
        actorId: payload.actorId,
        runId: runResponse.body.runId,
        criteria,
      }),
    }
  );
  writeFileSync(resultPath, `${JSON.stringify(auditResult, null, 2)}\n`);
  if (
    !auditResult.remediationLoop.ok
    || auditResult.remediationLoop.body?.status !== "completed"
  ) {
    console.log(JSON.stringify(auditResult, null, 2));
    process.exit(2);
  }
}

auditResult.ncoVerificationPost = await request(
  `${ncoBase}/api/tasks/${encodeURIComponent(payload.taskId)}/verification`,
  {
    method: "POST",
    body: JSON.stringify({
      receiptId: runResponse.body.receiptId,
      actorId: payload.actorId,
    }),
  }
);
writeFileSync(resultPath, `${JSON.stringify(auditResult, null, 2)}\n`);
if (
  !auditResult.ncoVerificationPost.ok
  || auditResult.ncoVerificationPost.body?.status !== "completed"
) {
  console.log(JSON.stringify(auditResult, null, 2));
  process.exit(3);
}

[
  auditResult.verificationRunAfter,
  auditResult.loopsAfter,
  auditResult.oversightAfter,
  auditResult.ncoTaskAfter,
] = await Promise.all([
  request(`${axBase}/api/verification/runs/${encodeURIComponent(runResponse.body.runId)}`),
  request(
    `${axBase}/api/verification/loops?companyId=${encodeURIComponent(payload.companyId)}`
      + `&teamId=${encodeURIComponent(payload.teamId)}`
  ),
  request(
    `${axBase}/api/verification/oversight?companyId=${encodeURIComponent(payload.companyId)}`
      + `&teamId=${encodeURIComponent(payload.teamId)}`
  ),
  request(`${ncoBase}/api/tasks/${encodeURIComponent(payload.taskId)}`),
]);

const targetLoops = Array.isArray(auditResult.loopsAfter.body)
  ? auditResult.loopsAfter.body.filter((loop) =>
      loop.taskId === payload.taskId && loop.actorId === payload.actorId
    )
  : [];
const noOpenTargetLoop = targetLoops.every(
  (loop) => !["action_required", "resubmitted"].includes(loop.status)
);
auditResult.authoritativeComplete = Boolean(
  auditResult.verificationRunAfter.ok
  && auditResult.verificationRunAfter.body?.status === "approved"
  && auditResult.verificationRunAfter.body?.passedInstitutions === 6
  && noOpenTargetLoop
  && auditResult.ncoTaskAfter.ok
  && auditResult.ncoTaskAfter.body?.task?.status === "completed"
  && auditResult.ncoTaskAfter.body?.task?.metadata_json?.includes(
    runResponse.body.receiptId
  )
);
writeFileSync(resultPath, `${JSON.stringify(auditResult, null, 2)}\n`);
console.log(JSON.stringify(auditResult, null, 2));
if (!auditResult.authoritativeComplete) process.exitCode = 4;
