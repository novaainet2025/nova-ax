#!/usr/bin/env node

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const submissionPath = resolve(evidenceDir, "verification-submission.json");
const resultPath = resolve(evidenceDir, "audit-result.json");
const axBaseUrl = process.env.AX_BASE_URL || "http://127.0.0.1:6300";
const ncoBaseUrl = process.env.NCO_BASE_URL || "http://127.0.0.1:6200";
const submission = JSON.parse(await readFile(submissionPath, "utf8"));
const auditResult = {
  schemaVersion: 1,
  startedAt: new Date().toISOString(),
  subject: {
    taskId: submission.taskId,
    companyId: submission.companyId,
    teamId: submission.teamId,
    actorId: submission.actorId,
  },
  endpoints: {
    verificationRun: `${axBaseUrl}/api/verification/runs`,
    remediationLoops: `${axBaseUrl}/api/verification/loops`,
    ncoVerification: `${ncoBaseUrl}/api/tasks/${submission.taskId}/verification`,
  },
};

function errorDetail(error) {
  return {
    name: error?.name || "Error",
    message: error?.message || String(error),
    cause: error?.cause
      ? {
          name: error.cause.name,
          message: error.cause.message,
          code: error.cause.code,
        }
      : undefined,
  };
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: response.status, ok: response.ok, body };
}

function loopItems(body) {
  if (Array.isArray(body)) return body;
  if (Array.isArray(body?.loops)) return body.loops;
  return [];
}

try {
  const loopQuery = new URLSearchParams({
    companyId: submission.companyId,
    teamId: submission.teamId,
  });
  auditResult.preSubmissionLoops = await requestJson(
    `${axBaseUrl}/api/verification/loops?${loopQuery}`
  );

  auditResult.runSubmission = await requestJson(`${axBaseUrl}/api/verification/runs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(submission),
  });
  const run = auditResult.runSubmission.body;
  if (!auditResult.runSubmission.ok || run?.status !== "approved"
    || run?.passedInstitutions !== 6 || !run?.receiptId || !run?.runId) {
    throw new Error(`verification run was not 6/6 approved (HTTP ${auditResult.runSubmission.status})`);
  }

  const postRunLoops = await requestJson(
    `${axBaseUrl}/api/verification/loops?${loopQuery}`
  );
  auditResult.postRunLoops = postRunLoops;
  const activeLoop = loopItems(postRunLoops.body).find((loop) =>
    loop.taskId === submission.taskId
      && loop.actorId === submission.actorId
      && ["action_required", "resubmitted"].includes(loop.status)
  );

  if (activeLoop) {
    const loopId = activeLoop.loopId || activeLoop.id;
    const loopDetail = await requestJson(`${axBaseUrl}/api/verification/loops/${loopId}`);
    auditResult.activeLoopBeforeAttempt = loopDetail;
    const refsByInstitution = new Map(
      (run.results || []).map((result) => [result.institution, result.evidenceRefs || []])
    );
    const actions = (loopDetail.body?.actions || []).filter((action) =>
      action.status === "pending"
        && action.iteration === loopDetail.body.currentIteration
    );
    const criteria = actions.map((action) => ({
      actionId: action.id,
      evidenceHashes: refsByInstitution.get(action.institution) || [],
    }));
    auditResult.loopAttempt = await requestJson(
      `${axBaseUrl}/api/verification/loops/${loopId}/attempts`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          actorId: submission.actorId,
          runId: run.runId,
          criteria,
        }),
      }
    );
    auditResult.activeLoopAfterAttempt = await requestJson(
      `${axBaseUrl}/api/verification/loops/${loopId}`
    );
    if (!auditResult.loopAttempt.ok
      || auditResult.activeLoopAfterAttempt.body?.status !== "completed") {
      throw new Error(`remediation loop ${loopId} was not completed`);
    }
  }

  auditResult.ncoBinding = await requestJson(
    `${ncoBaseUrl}/api/tasks/${submission.taskId}/verification`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        receiptId: run.receiptId,
        actorId: submission.actorId,
      }),
    }
  );
  if (!auditResult.ncoBinding.ok
    || auditResult.ncoBinding.body?.status !== "completed"
    || auditResult.ncoBinding.body?.verificationStatus !== "approved") {
    throw new Error(`NCO receipt binding failed (HTTP ${auditResult.ncoBinding.status})`);
  }

  auditResult.verifiedRun = await requestJson(
    `${axBaseUrl}/api/verification/runs/${run.runId}`
  );
  auditResult.verifiedTask = await requestJson(
    `${ncoBaseUrl}/api/tasks/${submission.taskId}`
  );
  auditResult.finalLoops = await requestJson(
    `${axBaseUrl}/api/verification/loops?${loopQuery}`
  );
  auditResult.completedAt = new Date().toISOString();
  auditResult.ok = true;
  await writeFile(resultPath, `${JSON.stringify(auditResult, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(auditResult, null, 2));
} catch (error) {
  auditResult.failedAt = new Date().toISOString();
  auditResult.ok = false;
  auditResult.error = errorDetail(error);
  await writeFile(resultPath, `${JSON.stringify(auditResult, null, 2)}\n`, "utf8");
  console.error(JSON.stringify(auditResult, null, 2));
  process.exitCode = 1;
}
