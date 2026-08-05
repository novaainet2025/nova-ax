import assert from "node:assert/strict";
import crypto from "node:crypto";

process.env.NODE_ENV = "test";
process.env.AX_API_TOKEN = "ordinary-bearer-token-cannot-be-nco";
delete process.env.AX_NCO_SECRET;
process.env.DOTENV_CONFIG_PATH = "/dev/null";
process.env.AX_VERIFICATION_SECRET = "governance-secret-boundary-signing-secret";
process.env.AX_DB_PATH = ":memory:";
process.env.AX_NO_LISTEN = "1";

const { orchestrationScopeHash } = await import("./core/orchestration-governance.js");
const { app } = await import("./index.js");

function bearerDerivedHmacHeaders(
  method: string,
  path: string,
  body: Record<string, unknown>,
) {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomBytes(8).toString("hex");
  const payload = `${method}:${path}:${timestamp}:${nonce}:${JSON.stringify(body)}`;
  return {
    "x-nco-signature": crypto
      .createHmac("sha256", process.env.AX_API_TOKEN!)
      .update(payload)
      .digest("hex"),
    "x-nco-timestamp": timestamp,
    "x-nco-nonce": nonce,
  };
}

const profileHash = "f".repeat(64);
const payload = {
  idempotencyKey: "bearer-derived-preauth",
  runId: "bearer-derived-run",
  taskId: "bearer-derived-task",
  capabilityProfileId: "profile-default",
  profileHash,
  operation: "deploy",
  target: "workspace",
  origin: "api-client",
  preauthorization: {
    grantDigest: "1".repeat(64),
    scopeHash: orchestrationScopeHash("deploy", "workspace", "api-client"),
    verifiedBy: "nco-http",
  },
};
const response = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/decisions",
  headers: bearerDerivedHmacHeaders(
    "POST",
    "/api/governance/orchestrations/decisions",
    payload,
  ),
  payload,
});
assert.equal(response.statusCode, 503);
assert.equal(JSON.parse(response.body).code, "NCO_AUTHORITY_SECRET_REQUIRED");

console.log("orchestration-governance-secret-boundary-http: bearer-derived HMAC rejected");
await app.close();
