import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const NCO = "http://127.0.0.1:6200";
const AX = "http://127.0.0.1:6300";
const COMPANY = "org_knowledge-diet";
const TEAM = "team_kd-quality-hygiene";
const ORIGINAL = "task_d0UZtvEoyuTQX4UO";
const SUCCESSOR = "task_9MKojVJD0RatyDNE";
const WORK_REPORT = "wr_Y26GXs28fmPwv0d5";
const LOOP = "vloop_81e5ff4d-e192-4e4c-9036-51e896f6501d";
const FINAL_ACTOR = "codex-remediation-auditor-20260812-finalizer";

const request = async (base, path, options = {}) => {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers ?? {}) },
    signal: AbortSignal.timeout(120_000),
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
};
const get = (base, path) => request(base, path);
const post = (base, path, body) => request(base, path, {
  method: "POST",
  body: JSON.stringify(body),
});

const successor = (await get(NCO, `/api/tasks/${SUCCESSOR}`)).body?.task;
if (!successor || successor.status !== "completed" || !successor.response?.trim()) {
  throw new Error("completed successor response is required");
}
const successorMetadata = JSON.parse(successor.metadata_json || "{}");
if (successorMetadata.verificationStatus !== "approved") {
  throw new Error("successor must already have an approved verification binding");
}

const workReportSubmission = await post(NCO, `/api/work-reports/${WORK_REPORT}/submit`, {
  title: "2026-08-07 오후 업무보고",
  bodyMd: successor.response,
  summaryJson: {
    sourceTaskId: SUCCESSOR,
    retryOfTaskId: ORIGINAL,
    verificationReceiptId: successorMetadata.verificationReceiptId,
    remediationLoopId: LOOP,
    recovery: "official replacement retry followed by 6-of-6 verification",
  },
  submitterKind: "team",
  submitterId: TEAM,
});
writeFileSync(join(DIR, "work-report-submission.json"), JSON.stringify(workReportSubmission, null, 2));
if (workReportSubmission.status !== 200 || workReportSubmission.body?.report?.status !== "submitted") {
  throw new Error(`work report submission failed: ${JSON.stringify(workReportSubmission)}`);
}

const baseSubmission = JSON.parse(readFileSync(join(DIR, "submission-successor.json"), "utf8"));
const finalSubmission = { ...baseSubmission, actorId: FINAL_ACTOR };
writeFileSync(join(DIR, "submission-finalizer.json"), JSON.stringify(finalSubmission, null, 2));
const verification = await post(AX, "/api/verification/runs", finalSubmission);
writeFileSync(join(DIR, "verification-finalizer.json"), JSON.stringify(verification, null, 2));
if (
  verification.status !== 200
  || verification.body?.status !== "approved"
  || verification.body?.passedInstitutions !== 6
) {
  throw new Error(`finalizer verification was not approved 6/6: ${JSON.stringify(verification)}`);
}
const receiptId = verification.body?.receipt?.id ?? verification.body?.receiptId;
if (!receiptId) throw new Error("approved finalizer verification omitted receiptId");

// Consume through Nova-AX directly. Calling NCO's already-completed task binding
// would emit a second generic task_completed projection whose worker actor does
// not match this independent verifier's signed receipt.
const directiveCompletion = await post(AX, "/api/activity", {
  id: `remediation-finalizer:${SUCCESSOR}:${verification.body.runId}`,
  timestamp: new Date().toISOString(),
  agentId: FINAL_ACTOR,
  agentName: FINAL_ACTOR,
  action: "task_complete",
  description: `교체 작업 ${SUCCESSOR}의 후속 감사 지시를 승인 영수증으로 종결한다.`,
  result: successor.response,
  taskId: SUCCESSOR,
  companyId: COMPANY,
  teamId: TEAM,
  receiptId,
});
writeFileSync(join(DIR, "directive-completion.json"), JSON.stringify(directiveCompletion, null, 2));
if (directiveCompletion.status !== 200 || directiveCompletion.body?.status !== "task_complete") {
  throw new Error(`directive receipt consumption failed: ${JSON.stringify(directiveCompletion)}`);
}

const finalizationLog = {
  finalizedAt: new Date().toISOString(),
  successorTaskId: SUCCESSOR,
  workReportId: WORK_REPORT,
  finalizerRunId: verification.body.runId,
  finalizerReceiptId: receiptId,
  finalizerActivityId: directiveCompletion.body.id,
  workReportStatus: workReportSubmission.body.report.status,
};
writeFileSync(join(DIR, "finalization-log.json"), JSON.stringify(finalizationLog, null, 2));
console.log(JSON.stringify(finalizationLog, null, 2));
