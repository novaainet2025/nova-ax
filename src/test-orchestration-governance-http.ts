import assert from "node:assert/strict";
import crypto from "node:crypto";

process.env.NODE_ENV = "test";
process.env.AX_API_TOKEN = "orchestration-governance-http-test-token";
process.env.AX_NCO_SECRET = "orchestration-governance-http-nco-secret";
process.env.AX_VERIFICATION_SECRET = "orchestration-governance-http-signing-secret";
process.env.AX_DB_PATH = ":memory:";
process.env.AX_NO_LISTEN = "1";

const { orchestrationScopeHash } = await import("./core/orchestration-governance.js");
const { app } = await import("./index.js");

function ncoHeaders(method: string, path: string, body: Record<string, unknown>) {
  const timestamp = Date.now().toString();
  const nonce = crypto.randomBytes(8).toString("hex");
  const payload = `${method}:${path}:${timestamp}:${nonce}:${JSON.stringify(body)}`;
  const signature = crypto
    .createHmac("sha256", process.env.AX_NCO_SECRET!)
    .update(payload)
    .digest("hex");
  return {
    "x-nco-signature": signature,
    "x-nco-timestamp": timestamp,
    "x-nco-nonce": nonce,
  };
}

const profileHash = "d".repeat(64);
const decision = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/decisions",
  payload: {
    idempotencyKey: "http-decision-1",
    runId: "http-run-1",
    taskId: "http-task-1",
    capabilityProfileId: "profile-macos-wsl",
    profileHash,
    operation: "build",
    target: "workspace",
    origin: "nova-use",
  },
});
assert.equal(decision.statusCode, 200);
const decisionBody = JSON.parse(decision.body);
assert.equal(decisionBody.receipt.decision, "allow");
assert.equal(decisionBody.receipt.executionAuthority, "nco-http");
assert.equal(decisionBody.receipt.meshRole, "advisory");
assert.equal(decisionBody.receipt.executionAuthorized, false);

const preauthorizedPayload = {
  idempotencyKey: "http-decision-preauthorized",
  runId: "http-run-preauthorized",
  taskId: "http-task-preauthorized",
  capabilityProfileId: "profile-macos-wsl",
  profileHash,
  operation: "deploy",
  target: "workspace",
  origin: "nova-use",
  preauthorization: {
    grantDigest: "e".repeat(64),
    scopeHash: orchestrationScopeHash("deploy", "workspace", "nova-use"),
    verifiedBy: "nco-http",
  },
};
const unsignedPreauthorization = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/decisions",
  payload: preauthorizedPayload,
});
assert.equal(unsignedPreauthorization.statusCode, 403);
assert.equal(JSON.parse(unsignedPreauthorization.body).code, "NCO_HMAC_REQUIRED");

const signedPreauthorization = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/decisions",
  headers: ncoHeaders(
    "POST",
    "/api/governance/orchestrations/decisions",
    preauthorizedPayload,
  ),
  payload: preauthorizedPayload,
});
assert.equal(signedPreauthorization.statusCode, 200);
const signedPreauthorizationBody = JSON.parse(signedPreauthorization.body);
assert.equal(signedPreauthorizationBody.receipt.decision, "allow");
assert.equal(signedPreauthorizationBody.receipt.executionAuthorized, false);

const meshCancel = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/http-run-1/events",
  payload: {
    idempotencyKey: "http-event-mesh-1",
    taskId: "http-task-1",
    profileHash,
    eventType: "cancelled",
    source: "mesh",
  },
});
assert.equal(meshCancel.statusCode, 200);
assert.equal(JSON.parse(meshCancel.body).authoritative, false);

const advisoryGate = await app.inject({
  method: "GET",
  url: "/api/governance/orchestrations/http-run-1/gate",
});
assert.equal(advisoryGate.statusCode, 200);
assert.equal(JSON.parse(advisoryGate.body).emergencyCancel, null);

const ncoCancelPayload = {
  idempotencyKey: "http-event-nco-1",
  taskId: "http-task-1",
  profileHash,
  eventType: "cancel_requested",
  source: "nco-http",
};
const unsignedNcoCancel = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/http-run-1/events",
  payload: ncoCancelPayload,
});
assert.equal(unsignedNcoCancel.statusCode, 403);
assert.equal(JSON.parse(unsignedNcoCancel.body).code, "NCO_HMAC_REQUIRED");

const ncoCancel = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/http-run-1/events",
  headers: ncoHeaders(
    "POST",
    "/api/governance/orchestrations/http-run-1/events",
    ncoCancelPayload,
  ),
  payload: ncoCancelPayload,
});
assert.equal(ncoCancel.statusCode, 200);
assert.equal(JSON.parse(ncoCancel.body).authoritative, true);

const authoritativeGate = await app.inject({
  method: "GET",
  url: "/api/governance/orchestrations/http-run-1/gate",
});
assert.equal(authoritativeGate.statusCode, 200);
const gateBody = JSON.parse(authoritativeGate.body);
assert.equal(gateBody.emergencyCancel.eventType, "cancel_requested");
assert.equal(gateBody.emergencyCancel.source, "nco-http");
assert.equal(gateBody.executionAuthorized, false);

const invalid = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/decisions",
  payload: { runId: "missing-required-fields" },
});
assert.equal(invalid.statusCode, 400);
assert.equal(JSON.parse(invalid.body).error, "Invalid request body");

const nullPreauthorization = await app.inject({
  method: "POST",
  url: "/api/governance/orchestrations/decisions",
  payload: {
    idempotencyKey: "http-null-preauthorization",
    runId: "http-null-preauthorization-run",
    taskId: "http-null-preauthorization-task",
    capabilityProfileId: "profile-default",
    profileHash,
    operation: "build",
    preauthorization: null,
  },
});
assert.equal(nullPreauthorization.statusCode, 400);
assert.equal(
  JSON.parse(nullPreauthorization.body).code,
  "INVALID_PREAUTH_ATTESTATION",
);

console.log(
  "orchestration-governance-http: decision=allow, mesh=advisory, nco-cancel=authoritative",
);
await app.close();
