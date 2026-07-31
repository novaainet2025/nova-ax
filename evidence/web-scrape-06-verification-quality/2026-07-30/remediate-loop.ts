#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const __dirname = dirname(fileURLToPath(import.meta.url));
const novaRoot = resolve(__dirname, "../../..");
const novaDbPath = resolve(novaRoot, "db/nova-ax.db");
const LOOP_ID = "vloop_b2e11f0d-1cc2-4ecd-a621-29bd791552ab";
const RUN_ID = "vrun_04c72116-bbcc-44b2-8968-ef6e8a5671c6";
const RECEIPT_ID = "vrcpt_f25e5a6c-e9f0-4c61-9cf7-1b3f08ec31a0";
const ACTION_ID = "vaction_d34f4538425d9049774593b417a53784";
const VALIDATION_HASH = "df5a65c308e2c2eaeea33406d7fbd26fc8aa7e1c7e97dcfe1ddf2efa6414e88a";
const taskId = "task_ClPopi8Dip7KkWKc";
const companyId = "org_web-scraping";
const teamId = "team_web-scrape-06-verification-quality";
const actorId = "cursor-agent";

process.env.AX_NO_LISTEN = "1";
process.env.AX_API_TOKEN = "local-audit-route-token";
process.env.AX_VERIFICATION_SECRET = "local-audit-receipt-secret";
process.env.AX_DB_PATH = novaDbPath;
process.env.AX_REMEDIATION_AUTO_START = "1";

const ncoRequire = createRequire(`${novaRoot}/package.json`);
const Database = ncoRequire("better-sqlite3");
const novaDb = new Database(novaDbPath, { readonly: true, fileMustExist: true });

const { app } = await import(pathToFileURL(`${novaRoot}/src/index.ts`).href);
const injectJson = async (
  method: "GET" | "POST",
  url: string,
  body?: unknown,
) => {
  const response = await app.inject({ method, url, payload: body });
  let parsed: unknown;
  try {
    parsed = response.json();
  } catch {
    parsed = response.body;
  }
  return { statusCode: response.statusCode, body: parsed };
};

const loopAttempt = await injectJson(
  "POST",
  `/api/verification/loops/${LOOP_ID}/attempts`,
  {
    actorId,
    runId: RUN_ID,
    criteria: [{
      actionId: ACTION_ID,
      evidenceHashes: [VALIDATION_HASH],
    }],
  },
);
writeFileSync(
  resolve(__dirname, "loop-attempt-response.json"),
  JSON.stringify(loopAttempt, null, 2),
);

const completion = await injectJson("POST", "/api/activity", {
  agentId: actorId,
  agentName: "Cursor Agent",
  action: "task_complete",
  description: "Routine audit completed with Nova-AX 6/6 verification receipt",
  result: "verified",
  taskId,
  companyId,
  teamId,
  receiptId: RECEIPT_ID,
});
writeFileSync(
  resolve(__dirname, "completion-event.json"),
  JSON.stringify(completion, null, 2),
);

const postOversight = await injectJson(
  "GET",
  `/api/verification/oversight?companyId=${companyId}&teamId=${teamId}`,
);
writeFileSync(
  resolve(__dirname, "oversight-after.json"),
  JSON.stringify(postOversight.body, null, 2),
);

const dbConsumption = novaDb.prepare(`
  SELECT id, receipt_id, event_id, consumed_at
  FROM verification_receipt_consumptions
  WHERE receipt_id = ?
`).get(RECEIPT_ID);
const dbLoops = novaDb.prepare(`
  SELECT id, status, current_iteration FROM verification_loops
  WHERE company_id = ? AND team_id = ?
`).all(companyId, teamId);

const auditResult = JSON.parse(
  readFileSync(resolve(__dirname, "audit-result.json"), "utf8"),
);
auditResult.outcome = completion.statusCode === 200 && dbConsumption
  ? "approved_and_receipt_consumed"
  : "approved_but_completion_unverified";
auditResult.loopAttempt = loopAttempt;
auditResult.completion = completion;
auditResult.postOversight = postOversight;
auditResult.database.consumption = dbConsumption;
auditResult.database.loops = dbLoops;
writeFileSync(
  resolve(__dirname, "audit-result.json"),
  JSON.stringify(auditResult, null, 2),
);

console.log(JSON.stringify({
  loopAttempt,
  completion,
  dbConsumption,
  dbLoops,
  outcome: auditResult.outcome,
}, null, 2));

await app.close();
novaDb.close();
process.exit(auditResult.outcome === "approved_and_receipt_consumed" ? 0 : 3);
