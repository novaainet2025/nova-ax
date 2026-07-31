import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const outputDir = dirname(fileURLToPath(import.meta.url));
const payloadPath = join(outputDir, "verification-payload.json");
const taskId = "task_audit_2026";
const companyId = "org_nco-assurance";
const teamId = "company-scope";
const loopId = "vloop_245d8719-dc16-467e-a817-b66ec52e906a";

process.env.AX_NO_LISTEN = "1";
process.env.AX_DB_PATH = "/Users/nova-ai/project/nova-ax/db/nova-ax.db";

const { app } = await import(
  "/Users/nova-ai/project/nova-ax/src/index.ts"
);

const writeResponse = (name, response) => {
  const path = join(outputDir, name);
  const record = {
    statusCode: response.statusCode,
    headers: response.headers,
    body: response.json(),
  };
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return {
    path,
    sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
    ...record,
  };
};

try {
  const payload = JSON.parse(readFileSync(payloadPath, "utf8"));
  const verificationResponse = await app.inject({
    method: "POST",
    url: "/api/verification/runs",
    payload,
  });
  const verificationRecord = writeResponse(
    "verification-response.json",
    verificationResponse
  );
  const decision = verificationRecord.body;

  if (
    verificationResponse.statusCode !== 200
    || decision.status !== "approved"
    || decision.passedInstitutions !== 6
    || decision.requiredInstitutions !== 6
    || typeof decision.receiptId !== "string"
  ) {
    throw new Error(
      `verification was not approved 6/6: HTTP ${verificationResponse.statusCode} ${verificationResponse.body}`
    );
  }

  const completionEventId = `audit-completion-${decision.runId}`;
  const completionResponse = await app.inject({
    method: "POST",
    url: "/api/activity",
    payload: {
      id: completionEventId,
      timestamp: new Date().toISOString(),
      agentId: payload.actorId,
      agentName: "Codex",
      action: "task_complete",
      description:
        "org_nco-assurance company-scope audit: fresh independent machine evidence approved 6/6",
      result:
        "Nova-AX six-institution decision approved and receipt consumed",
      taskId,
      companyId,
      teamId,
      receiptId: decision.receiptId,
      metadata: {
        evidenceDigest: decision.evidenceDigest,
        source: "fresh-machine-audit-evidence",
        loopId,
      },
    },
  });
  const completionRecord = writeResponse(
    "completion-response.json",
    completionResponse
  );
  if (
    completionResponse.statusCode !== 200
    || completionRecord.body.ok !== true
    || completionRecord.body.status !== "task_complete"
  ) {
    throw new Error(
      `completion receipt was not consumed: HTTP ${completionResponse.statusCode} ${completionResponse.body}`
    );
  }

  const [runResponse, loopResponse, oversightResponse, activityResponse] =
    await Promise.all([
      app.inject({
        method: "GET",
        url: `/api/verification/runs/${decision.runId}`,
      }),
      app.inject({
        method: "GET",
        url: `/api/verification/loops/${loopId}`,
      }),
      app.inject({
        method: "GET",
        url: `/api/verification/oversight?companyId=${companyId}&limit=500`,
      }),
      app.inject({
        method: "GET",
        url: "/api/activity?limit=500",
      }),
    ]);

  const runRecord = writeResponse("verification-run-final.json", runResponse);
  const loopRecord = writeResponse("loop-final.json", loopResponse);
  const oversightRecord = writeResponse("oversight-final.json", oversightResponse);
  const activityRecord = writeResponse("activity-final.json", activityResponse);

  const completionActivity = activityRecord.body.find(
    (activity) => activity.id === completionEventId
  );
  const result = {
    ok:
      runRecord.statusCode === 200
      && runRecord.body.status === "approved"
      && runRecord.body.passedInstitutions === 6
      && loopRecord.statusCode === 200
      && loopRecord.body.status === "completed"
      && completionActivity?.action === "task_complete"
      && completionActivity?.receiptId === decision.receiptId,
    runId: decision.runId,
    status: decision.status,
    passedInstitutions: decision.passedInstitutions,
    requiredInstitutions: decision.requiredInstitutions,
    receiptId: decision.receiptId,
    evidenceDigest: decision.evidenceDigest,
    institutionResults: decision.results,
    completionEventId,
    completionStatusCode: completionRecord.statusCode,
    loopId,
    loopStatus: loopRecord.body.status,
    loopCurrentIteration: loopRecord.body.currentIteration,
    artifacts: {
      verificationResponse: {
        path: verificationRecord.path,
        sha256: verificationRecord.sha256,
      },
      completionResponse: {
        path: completionRecord.path,
        sha256: completionRecord.sha256,
      },
      verificationRunFinal: {
        path: runRecord.path,
        sha256: runRecord.sha256,
      },
      loopFinal: {
        path: loopRecord.path,
        sha256: loopRecord.sha256,
      },
      oversightFinal: {
        path: oversightRecord.path,
        sha256: oversightRecord.sha256,
      },
      activityFinal: {
        path: activityRecord.path,
        sha256: activityRecord.sha256,
      },
    },
  };
  const resultPath = join(outputDir, "submission-summary.json");
  writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!result.ok) process.exitCode = 1;
} finally {
  await app.close();
}
