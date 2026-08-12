import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const NCO = "http://127.0.0.1:6200";
const AX = "http://127.0.0.1:6300";
const NCO_DB = "/Users/nova-ai/.nova/nova-suite/data/nco/nco.db";
const AX_DB = "/Users/nova-ai/.nova/nova-suite/data/nova-ax/nova-ax.db";
const ORIGINAL = "task_d0UZtvEoyuTQX4UO";
const SUCCESSOR = "task_9MKojVJD0RatyDNE";
const WORK_REPORT = "wr_Y26GXs28fmPwv0d5";
const LOOP = "vloop_81e5ff4d-e192-4e4c-9036-51e896f6501d";
const DIRECTIVE = "vdir_d0b14430-700f-44e5-918f-91399c702b8b";
const ORIGINAL_RUN = "vrun_b2372920-99c0-462b-a17d-b53df384c743";
const SUCCESSOR_RUN = "vrun_7f8951a7-84da-4c96-8a0b-529f14fcfec9";
const RECEIPT = "vrcpt_649b0bdb-ed2f-478b-a241-584dfae786f0";
const TEAM = "team_kd-quality-hygiene";

const sha = (value) => createHash("sha256").update(value).digest("hex");
const q = (db, sql) => {
  const text = execFileSync("sqlite3", ["-readonly", "-json", db, sql], { encoding: "utf8" }).trim();
  return text ? JSON.parse(text) : [];
};
const json = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  return { status: response.status, body: await response.json().catch(() => null) };
};

const [originalHttp, successorHttp, originalRunHttp, successorRunHttp, oversightHttp] = await Promise.all([
  json(`${NCO}/api/tasks/${ORIGINAL}`),
  json(`${NCO}/api/tasks/${SUCCESSOR}`),
  json(`${AX}/api/verification/runs/${ORIGINAL_RUN}`),
  json(`${AX}/api/verification/runs/${SUCCESSOR_RUN}`),
  json(`${AX}/api/verification/oversight?companyId=org_knowledge-diet&teamId=team_kd-quality-hygiene`),
]);
const workReport = q(NCO_DB, `SELECT id,status,submitted_at,body_md,summary_json,source_task_id,submitter_kind,submitter_id FROM work_reports WHERE id='${WORK_REPORT}'`)[0];
const loop = q(AX_DB, `SELECT id,status,current_iteration,latest_run_id FROM verification_loops WHERE id='${LOOP}'`)[0];
const attempt = q(AX_DB, `SELECT id,loop_id,iteration,run_id,decision FROM verification_loop_attempts WHERE loop_id='${LOOP}'`)[0];
const receiptUse = q(AX_DB, `SELECT id,receipt_id,event_id,consumed_at FROM verification_receipt_consumptions WHERE receipt_id='${RECEIPT}'`)[0];
const directive = q(AX_DB, `SELECT id,status,subject_task_id,task_id,last_error FROM verification_directives WHERE id='${DIRECTIVE}'`)[0];
let workReportSummary = {};
try { workReportSummary = JSON.parse(workReport?.summary_json || "{}"); } catch { /* fail closed below */ }
const bundleFiles = [
  "audit-report.md", "evidence.json", "bundle-selfcheck.json", "submission-original.json",
  "submission-successor.json", "verification-original.json", "loop-attempt.json",
  "verification-successor.json", "submit-log.json", "run.mjs", "verify.mjs",
  "finalize.mjs", "work-report-submission.json", "submission-finalizer.json",
  "verification-finalizer.json", "directive-completion.json", "finalization-log.json",
];
const fileHashes = Object.fromEntries(bundleFiles.map((name) => [name, sha(readFileSync(join(DIR, name)))]));

const checks = {
  originalReplacedFailClosed: originalHttp.status === 200
    && originalHttp.body?.task?.status === "failed"
    && originalHttp.body?.task?.error === "replaced by explicit active-task recovery retry",
  successorCompleted: successorHttp.status === 200
    && successorHttp.body?.task?.status === "completed"
    && JSON.parse(successorHttp.body.task.metadata_json).verificationStatus === "approved"
    && JSON.parse(successorHttp.body.task.metadata_json).verificationReceiptId === RECEIPT,
  originalRunApproved6of6: originalRunHttp.status === 200
    && originalRunHttp.body?.status === "approved"
    && originalRunHttp.body?.passedInstitutions === 6,
  successorRunApproved6of6: successorRunHttp.status === 200
    && successorRunHttp.body?.status === "approved"
    && successorRunHttp.body?.passedInstitutions === 6,
  loopCompleted: loop?.status === "completed" && loop?.latest_run_id === ORIGINAL_RUN,
  loopAttemptApproved: attempt?.run_id === ORIGINAL_RUN && attempt?.decision === "approved",
  receiptConsumedForSuccessor: receiptUse?.receipt_id === RECEIPT
    && receiptUse?.event_id?.includes(SUCCESSOR),
  workReportSubmitted: workReport?.status === "submitted"
    && workReport?.body_md === successorHttp.body?.task?.response
    && workReportSummary?.sourceTaskId === SUCCESSOR
    && workReport?.submitter_kind === "team"
    && workReport?.submitter_id === TEAM,
  directiveCompleted: directive?.status === "completed"
    && directive?.subject_task_id === SUCCESSOR
    && directive?.last_error === null,
  scopeNoLongerCountsThisLoopActive: !oversightHttp.body?.remediationLoops?.some(
    (row) => row.loopId === LOOP && row.status !== "completed",
  ),
};
const result = {
  verifiedAt: new Date().toISOString(), ok: Object.values(checks).every(Boolean), checks,
  groundTruth: {
    originalTask: originalHttp.body?.task,
    successorTask: successorHttp.body?.task,
    originalRun: originalRunHttp.body,
    successorRun: successorRunHttp.body,
    loop, attempt, receiptUse, workReport, directive,
    scopeTotals: oversightHttp.body?.totals,
  },
  fileHashes,
};
writeFileSync(join(DIR, "final-verification.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ok: result.ok, checks, fileHashes }, null, 2));
if (!result.ok) process.exit(1);
