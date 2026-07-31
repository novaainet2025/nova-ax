#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const evidenceDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(evidenceDir, "../../../../..");
const novaDbPath = resolve(projectRoot, "db/nova-ax.db");
const ncoDbPath = "/Users/nova-ai/project/nco/db/nco.db";
const resultPath = resolve(evidenceDir, "live-audit-result.json");
const originalTaskId = "task_UcTeoNlvuMZLj8DH";
const remediationTaskId = "task_audit_6";
const companyId = "org_nco-command";
const teamId = "team_gov-command-routing";

if (existsSync(resultPath)) {
  throw new Error(`refusing duplicate live submission; result already exists: ${resultPath}`);
}
if (process.env.AX_NO_LISTEN !== "1") {
  throw new Error("AX_NO_LISTEN=1 is required for the in-process API request path");
}
if (resolve(process.env.AX_DB_PATH || "") !== novaDbPath) {
  throw new Error(`AX_DB_PATH must resolve to the live workspace DB: ${novaDbPath}`);
}

const originalSubmission = JSON.parse(
  readFileSync(resolve(evidenceDir, "submission-original.json"), "utf8"),
);
const remediationSubmission = JSON.parse(
  readFileSync(resolve(evidenceDir, "submission-remediation.json"), "utf8"),
);
const audit = {
  startedAt: new Date().toISOString(),
  scope: {
    originalTaskId,
    remediationTaskId,
    companyId,
    teamId,
  },
  remediationRunPost: null,
  remediationLoopAttemptPost: null,
  originalRunPost: null,
  novaAfter: null,
  ncoVerificationPost: null,
  databaseAfter: null,
  authoritativeComplete: false,
};
const persist = () =>
  writeFileSync(resultPath, `${JSON.stringify(audit, null, 2)}\n`);
const bodyOf = (response) => {
  const text = response.body;
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
};
const inject = async (app, options) => {
  const response = await app.inject(options);
  return {
    statusCode: response.statusCode,
    body: bodyOf(response),
  };
};
const active = (loop) =>
  ["action_required", "resubmitted"].includes(loop.status);

persist();
const { app } = await import(pathToFileURL(resolve(projectRoot, "src/index.ts")).href);
try {
  audit.remediationRunPost = await inject(app, {
    method: "POST",
    url: "/api/verification/runs",
    payload: remediationSubmission,
  });
  persist();
  const remediationRun = audit.remediationRunPost.body;
  if (
    audit.remediationRunPost.statusCode !== 200
    || remediationRun?.status !== "approved"
    || remediationRun?.passedInstitutions !== 6
    || !remediationRun?.receiptId
  ) {
    throw new Error("remediation verification run did not receive 6/6 approval");
  }

  const loopsBeforeAttempt = await inject(app, {
    method: "GET",
    url: `/api/verification/loops?companyId=${encodeURIComponent(companyId)}`
      + `&teamId=${encodeURIComponent(teamId)}`,
  });
  const remediationLoop = Array.isArray(loopsBeforeAttempt.body)
    ? loopsBeforeAttempt.body.find((loop) =>
        loop.taskId === remediationTaskId
        && loop.actorId === remediationSubmission.actorId
        && active(loop)
      )
    : null;
  if (!remediationLoop) {
    throw new Error("expected active remediation loop was not found");
  }
  const pendingActions = (remediationLoop.actions || []).filter((action) =>
    action.iteration === remediationLoop.currentIteration
    && action.status === "pending"
  );
  const criteria = pendingActions.map((action) => {
    const result = remediationRun.results.find(
      (item) => item.institution === action.institution,
    );
    if (!result?.passed || result.evidenceRefs.length === 0) {
      throw new Error(`approved evidence missing for ${action.institution}`);
    }
    return {
      actionId: action.id,
      evidenceHashes: result.evidenceRefs,
    };
  });
  audit.remediationLoopAttemptPost = await inject(app, {
    method: "POST",
    url: `/api/verification/loops/${encodeURIComponent(remediationLoop.loopId)}/attempts`,
    payload: {
      actorId: remediationSubmission.actorId,
      runId: remediationRun.runId,
      criteria,
    },
  });
  persist();
  if (
    audit.remediationLoopAttemptPost.statusCode !== 200
    || audit.remediationLoopAttemptPost.body?.status !== "completed"
  ) {
    throw new Error("remediation loop attempt did not complete");
  }

  audit.originalRunPost = await inject(app, {
    method: "POST",
    url: "/api/verification/runs",
    payload: originalSubmission,
  });
  persist();
  const originalRun = audit.originalRunPost.body;
  if (
    audit.originalRunPost.statusCode !== 200
    || originalRun?.status !== "approved"
    || originalRun?.passedInstitutions !== 6
    || !originalRun?.receiptId
  ) {
    throw new Error("original-task verification run did not receive 6/6 approval");
  }

  const [runAfter, loopsAfter, oversightAfter] = await Promise.all([
    inject(app, {
      method: "GET",
      url: `/api/verification/runs/${encodeURIComponent(originalRun.runId)}`,
    }),
    inject(app, {
      method: "GET",
      url: `/api/verification/loops?companyId=${encodeURIComponent(companyId)}`
        + `&teamId=${encodeURIComponent(teamId)}`,
    }),
    inject(app, {
      method: "GET",
      url: `/api/verification/oversight?companyId=${encodeURIComponent(companyId)}`
        + `&teamId=${encodeURIComponent(teamId)}`,
    }),
  ]);
  audit.novaAfter = {
    originalRun: runAfter,
    loops: loopsAfter,
    oversight: oversightAfter,
  };
  persist();
} finally {
  await app.close();
}

const originalReceiptId = audit.originalRunPost?.body?.receiptId;
const ncoPostStartedAt = new Date().toISOString();
try {
  const response = await fetch(
    `http://127.0.0.1:6200/api/tasks/${encodeURIComponent(originalTaskId)}/verification`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        receiptId: originalReceiptId,
        actorId: originalSubmission.actorId,
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  const responseText = await response.text();
  let responseBody = responseText;
  try {
    responseBody = responseText ? JSON.parse(responseText) : null;
  } catch {
    // Keep a non-JSON body exactly as received.
  }
  audit.ncoVerificationPost = {
    startedAt: ncoPostStartedAt,
    finishedAt: new Date().toISOString(),
    statusCode: response.status,
    ok: response.ok,
    body: responseBody,
  };
} catch (error) {
  audit.ncoVerificationPost = {
    startedAt: ncoPostStartedAt,
    finishedAt: new Date().toISOString(),
    statusCode: null,
    ok: false,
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

const nova = new Database(novaDbPath, {
  readonly: true,
  fileMustExist: true,
});
const nco = new Database(ncoDbPath, {
  readonly: true,
  fileMustExist: true,
});
const originalRunRow = nova.prepare(`
  SELECT id,task_id,company_id,team_id,actor_id,status,passed_institutions,
    evidence_digest,created_at
  FROM verification_runs
  WHERE id=?
`).get(audit.originalRunPost?.body?.runId);
const originalReceiptRow = nova.prepare(`
  SELECT id,run_id,task_id,company_id,team_id,actor_id,evidence_digest,issued_at
  FROM verification_receipts
  WHERE id=?
`).get(originalReceiptId);
const loopRows = nova.prepare(`
  SELECT id,original_run_id,task_id,company_id,team_id,source_actor_id,status,
    current_iteration,max_iterations,latest_run_id,created_at,updated_at
  FROM verification_loops
  WHERE company_id=? AND team_id=?
  ORDER BY created_at,id
`).all(companyId, teamId);
const loopAttemptRows = nova.prepare(`
  SELECT id,loop_id,iteration,actor_id,run_id,decision,created_at
  FROM verification_loop_attempts
  WHERE loop_id IN (
    SELECT id FROM verification_loops
    WHERE company_id=? AND team_id=?
  )
  ORDER BY created_at,id
`).all(companyId, teamId);
const consumptionRows = nova.prepare(`
  SELECT id,receipt_id,event_id,consumed_at
  FROM verification_receipt_consumptions
  WHERE receipt_id=?
`).all(originalReceiptId);
const taskRow = nco.prepare(`
  SELECT id,status,metadata_json,completed_at,updated_at
  FROM tasks
  WHERE id=?
`).get(originalTaskId);
nova.close();
nco.close();

let taskMetadata = {};
try {
  taskMetadata = taskRow?.metadata_json
    ? JSON.parse(taskRow.metadata_json)
    : {};
} catch {
  taskMetadata = { parseError: true };
}
audit.databaseAfter = {
  originalRun: originalRunRow ?? null,
  originalReceipt: originalReceiptRow ?? null,
  loops: loopRows,
  loopAttempts: loopAttemptRows,
  receiptConsumptions: consumptionRows,
  ncoTask: taskRow
    ? {
        id: taskRow.id,
        status: taskRow.status,
        completedAt: taskRow.completed_at,
        updatedAt: taskRow.updated_at,
        verificationStatus: taskMetadata.verificationStatus ?? null,
        verificationReceiptId: taskMetadata.verificationReceiptId ?? null,
      }
    : null,
};
const sixOfSix = originalRunRow?.status === "approved"
  && originalRunRow?.passed_institutions === 6
  && audit.originalRunPost?.body?.results?.length === 6
  && audit.originalRunPost.body.results.every((result) => result.passed);
const noOpenScopeLoop = loopRows.every((loop) => !active(loop));
const loopAttemptCompleted =
  audit.remediationLoopAttemptPost?.body?.status === "completed"
  && loopAttemptRows.some((attempt) =>
    attempt.run_id === audit.remediationRunPost?.body?.runId
    && attempt.decision === "approved"
  );
const ncoBound =
  audit.ncoVerificationPost?.ok === true
  && taskRow?.status === "completed"
  && taskMetadata.verificationStatus === "approved"
  && taskMetadata.verificationReceiptId === originalReceiptId
  && consumptionRows.length === 1;
audit.authoritativeComplete = Boolean(
  sixOfSix
  && noOpenScopeLoop
  && loopAttemptCompleted
  && ncoBound
);
audit.finishedAt = new Date().toISOString();
persist();
process.stdout.write(`${JSON.stringify(audit, null, 2)}\n`);
process.exitCode = audit.authoritativeComplete ? 0 : 4;
