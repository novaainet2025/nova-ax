import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.AX_API_TOKEN = "verification-readiness-http-test-token";
process.env.AX_VERIFICATION_SECRET = "verification-readiness-http-test-secret-32-bytes";
process.env.AX_DB_PATH = ":memory:";
process.env.AX_NO_LISTEN = "1";
process.env.AX_TEST_SCOPE_REGISTRY_UNREADY = "1";

const { app } = await import("./index.js");

const oversight = await app.inject({
  method: "GET",
  url: "/api/verification/oversight",
});
assert.equal(oversight.statusCode, 200);
assert.equal(JSON.parse(oversight.body).runtime.scopeRegistryReady, false);

const completion = await app.inject({
  method: "POST",
  url: "/api/activity",
  payload: {
    agentId: "codex",
    agentName: "Codex",
    action: "task_complete",
    taskId: "scope-not-ready-task",
    companyId: "scope-not-ready-company",
    teamId: "scope-not-ready-team",
    receiptId: "scope-not-ready-receipt",
    description: "scope registry readiness must fail closed",
  },
});
const completionBody = JSON.parse(completion.body);
assert.equal(completion.statusCode, 409);
assert.equal(completionBody.status, "verification_rejected");
assert.equal(completionBody.error, "verification scope registry is not ready");

console.log("verification-readiness-http: scopeRegistryReady=false, completion=409");
await app.close();
