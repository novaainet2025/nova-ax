import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.AX_API_TOKEN = "ordinary-bearer-token-cannot-sign-receipts";
process.env.AX_NCO_SECRET = "dedicated-nco-authority-secret-for-test";
delete process.env.AX_VERIFICATION_SECRET;
delete process.env.AX_ORCHESTRATION_GOVERNANCE_SECRET;
process.env.DOTENV_CONFIG_PATH = "/dev/null";
process.env.AX_DB_PATH = ":memory:";
process.env.AX_NO_LISTEN = "1";

const { app } = await import("./index.js");

const response = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/decisions",
  payload: {
    idempotencyKey: "missing-signing-secret",
    runId: "missing-signing-secret-run",
    taskId: "missing-signing-secret-task",
    capabilityProfileId: "profile-default",
    profileHash: "2".repeat(64),
    operation: "build",
  },
});
assert.equal(response.statusCode, 503);
assert.equal(JSON.parse(response.body).code, "GOVERNANCE_SIGNING_SECRET_REQUIRED");

console.log("orchestration-governance-signing-boundary-http: API token cannot sign receipts");
await app.close();
