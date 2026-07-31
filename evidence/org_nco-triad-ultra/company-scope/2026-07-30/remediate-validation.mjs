#!/usr/bin/env node
/**
 * Close the company-scope validation remediation through Nova-AX's real
 * Fastify handlers without opening a second TCP listener.
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";

const HERE = import.meta.dirname;
const REPO = resolve(HERE, "../../../..");
const AX_DB = join(REPO, "db/nova-ax.db");
const TASK_ID = "task_wizYO7_5W_d8W6Gs";
const COMPANY_ID = "org_nco-triad-ultra";
const TEAM_ID = "company-scope";
const ACTOR_ID = "cursor-agent";
const LOOP_ID = "vloop_71312c12-ed2b-4406-acec-d4e5fde0f2f3";

const writeJson = (name, value) => {
  const path = join(HERE, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
};
const submission = JSON.parse(
  readFileSync(join(HERE, "verification-submission.json"), "utf8"),
);

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = AX_DB;
process.env.AX_API_TOKEN ||= "local-audit-inject-token";
process.env.AX_VERIFICATION_SECRET ||= "local-audit-verification-secret";

const { app } = await import(
  `${pathToFileURL(join(REPO, "dist/index.js")).href}?triad-remediation=${Date.now()}`
);

const injectJson = async (options) => {
  const response = await app.inject(options);
  let body;
  try {
    body = JSON.parse(response.body);
  } catch {
    body = response.body;
  }
  return { statusCode: response.statusCode, body };
};

let decision;
let loopAttempt = null;
let completionEvent = null;
try {
  decision = await injectJson({
    method: "POST",
    url: "/api/verification/runs",
    payload: submission,
  });
  writeJson("verification-decision-remediation.json", decision);

  if (
    decision.statusCode === 200
    && decision.body?.status === "approved"
    && decision.body?.passedInstitutions === 6
    && decision.body?.receiptId
  ) {
    const loopBefore = await injectJson({
      method: "GET",
      url: `/api/verification/loops/${LOOP_ID}`,
    });
    const pending = (loopBefore.body?.actions || []).filter(
      (action) =>
        action.iteration === loopBefore.body?.currentIteration
        && action.status === "pending",
    );
    const validationResult = decision.body.results?.find(
      (result) => result.institution === "validation",
    );
    const validationEvidenceRef = validationResult?.evidenceRefs?.[0];
    if (!validationResult?.passed || !/^[a-f0-9]{64}$/i.test(validationEvidenceRef || "")) {
      throw new Error("new validation result lacks a passing SHA-256 evidence reference");
    }
    loopAttempt = await injectJson({
      method: "POST",
      url: `/api/verification/loops/${LOOP_ID}/attempts`,
      payload: {
        actorId: ACTOR_ID,
        runId: decision.body.runId,
        criteria: pending.map((action) => ({
          actionId: action.id,
          evidenceHashes: [validationEvidenceRef],
        })),
      },
    });
    writeJson("loop-attempt-response.json", loopAttempt);

    if (loopAttempt.statusCode === 200 && loopAttempt.body?.status === "completed") {
      completionEvent = await injectJson({
        method: "POST",
        url: "/api/activity",
        payload: {
          id: `triad-company-audit-complete-${randomUUID()}`,
          agentId: ACTOR_ID,
          agentName: "Supreme Verification Commander (cursor-agent)",
          action: "task_complete",
          description:
            "org_nco-triad-ultra company-scope audit: validation remediated and 6/6 approved",
          taskId: TASK_ID,
          companyId: COMPANY_ID,
          teamId: TEAM_ID,
          receiptId: decision.body.receiptId,
          result: "success",
          metadata: {
            verificationRunId: decision.body.runId,
            remediationLoopId: LOOP_ID,
            integrityAttestationSha256:
              submission.integrityAttestation.provenance.evidenceHash,
            uiInspectionClassificationSha256:
              submission.uiInspection.provenance.evidenceHash,
            evidenceDir: HERE,
          },
        },
      });
      writeJson("completion-event-remediation.json", completionEvent);
    }
  }
} finally {
  await app.close();
}

const db = new Database(AX_DB, { readonly: true, fileMustExist: true });
const persistedRun = decision?.body?.runId
  ? db.prepare(`
      SELECT v.id, v.task_id, v.company_id, v.team_id, v.actor_id, v.status,
        v.passed_institutions, v.evidence_digest, v.results_json, v.created_at,
        r.id receipt_id, r.issued_at
      FROM verification_runs v
      LEFT JOIN verification_receipts r ON r.run_id=v.id
      WHERE v.id=?
    `).get(decision.body.runId)
  : null;
const persistedLoop = db.prepare(`
  SELECT id, original_run_id, latest_run_id, task_id, company_id, team_id,
    source_actor_id, status, current_iteration, max_iterations, created_at, updated_at
  FROM verification_loops WHERE id=?
`).get(LOOP_ID);
const persistedActions = db.prepare(`
  SELECT id, loop_id, iteration, institution, failure, status, updated_at
  FROM verification_remediations WHERE loop_id=? ORDER BY iteration, institution, id
`).all(LOOP_ID);
const persistedAttempts = db.prepare(`
  SELECT id, loop_id, iteration, actor_id, run_id, criteria_json, decision, created_at
  FROM verification_loop_attempts WHERE loop_id=? ORDER BY iteration
`).all(LOOP_ID);
const receiptConsumption = decision?.body?.receiptId
  ? db.prepare(`
      SELECT id, receipt_id, event_id, consumed_at
      FROM verification_receipt_consumptions WHERE receipt_id=?
    `).get(decision.body.receiptId)
  : null;
const activityEvent = receiptConsumption?.event_id
  ? db.prepare(`
      SELECT id, timestamp, agent_id, action, task_id, company_id, team_id,
        receipt_id, result, metadata_json
      FROM activity_log WHERE id=?
    `).get(receiptConsumption.event_id)
  : null;
db.close();

const completed =
  decision?.statusCode === 200
  && decision.body?.status === "approved"
  && decision.body?.passedInstitutions === 6
  && decision.body?.receiptId
  && loopAttempt?.statusCode === 200
  && loopAttempt.body?.status === "completed"
  && completionEvent?.statusCode === 200
  && completionEvent.body?.ok === true
  && persistedRun?.status === "approved"
  && persistedRun?.passed_institutions === 6
  && persistedRun?.receipt_id === decision.body.receiptId
  && persistedLoop?.status === "completed"
  && receiptConsumption?.event_id
  && activityEvent?.receipt_id === decision.body.receiptId;

const auditReport = {
  schema: "nova-ax.validation-remediation-audit.v1",
  generatedAt: new Date().toISOString(),
  status: completed ? "completed" : "incomplete",
  scope: {
    taskId: TASK_ID,
    companyId: COMPANY_ID,
    teamId: TEAM_ID,
    actorId: ACTOR_ID,
  },
  evidence: {
    artifactSha256: submission.artifact.expectedSha256,
    integrityAttestationSha256:
      submission.integrityAttestation.provenance.evidenceHash,
    uiInspectionClassificationSha256:
      submission.uiInspection.provenance.evidenceHash,
    evidenceDir: HERE,
  },
  verification: {
    runId: decision?.body?.runId ?? null,
    decision: decision?.body?.status ?? null,
    passedInstitutions: decision?.body?.passedInstitutions ?? null,
    requiredInstitutions: 6,
    receiptId: decision?.body?.receiptId ?? null,
    institutions: decision?.body?.results ?? [],
    persistedRun,
  },
  remediation: {
    loopId: LOOP_ID,
    loopAttempt,
    persistedLoop,
    actions: persistedActions,
    attempts: persistedAttempts,
  },
  completionBinding: {
    response: completionEvent,
    receiptConsumption,
    activityEvent,
  },
  remainingFailures: completed
    ? []
    : [
        "Validation remediation did not reach persisted 6/6 approval, completed loop, and bound completion event.",
      ],
};
const auditReportPath = writeJson("audit-report-remediation.json", auditReport);

console.log(JSON.stringify({
  status: auditReport.status,
  runId: auditReport.verification.runId,
  decision: auditReport.verification.decision,
  passedInstitutions: auditReport.verification.passedInstitutions,
  receiptId: auditReport.verification.receiptId,
  loopStatus: persistedLoop?.status ?? null,
  completionEventId: receiptConsumption?.event_id ?? null,
  auditReportPath,
}, null, 2));

process.exit(completed ? 0 : 3);
