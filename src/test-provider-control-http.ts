import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { createServer } from "node:http";

const calls: Array<{ method: string; path: string; body: any; signed: boolean }> = [];
let responseNonce = 0;

function ncoResponseHeaders(
  method: string,
  path: string,
  status: number,
  rawBody: string,
  options: { timestamp?: string; nonce?: string } = {},
) {
  const timestamp = options.timestamp ?? Date.now().toString();
  const nonce = options.nonce ?? `provider-control-http-${++responseNonce}`;
  const bodyDigest = createHash("sha256").update(rawBody).digest("hex");
  const payload = `${method}:${path}:${status}:${timestamp}:${nonce}:${bodyDigest}`;
  return {
    "x-nco-response-signature": createHmac("sha256", process.env.AX_NCO_SECRET!)
      .update(payload)
      .digest("hex"),
    "x-nco-response-timestamp": timestamp,
    "x-nco-response-nonce": nonce,
    "x-nco-service": "nco",
  };
}
const providerSnapshot = {
  schema: "nova-provider-control/v1",
  authority: "nco",
  revision: "provider-revision-http-1",
  generatedAt: new Date().toISOString(),
  providers: [{
    id: "codex",
    name: "Codex",
    enabled: true,
    runtimeScope: "host",
    desiredInstallState: "managed",
    install: { status: "installed", version: "0.146.0" },
    auth: { status: "ready", profileCount: 1 },
    health: { status: "ready", observedAt: new Date().toISOString() },
    usage: { kind: "quota", dayTasks: 1 },
    workflow: { running: 0, queued: 0 },
  }],
};

const assigned = {
  assignment: {
    assignmentId: "assignment-org-1",
    scopeType: "organization",
    scopeId: "org_nova-ax",
    registryRevision: "registry-1",
    status: "assigned",
    primaryProviderId: "codex",
    providerIds: ["codex"],
    policyFingerprint: "policy-fingerprint",
    providerConfigFingerprint: "provider-config-fingerprint",
    availabilityFingerprint: "availability-fingerprint",
    reason: "selected_1_of_1_eligible",
    candidates: [{ id: "codex", eligible: true, reasons: [] }],
    createdAt: new Date().toISOString(),
    validUntil: new Date(Date.now() + 300_000).toISOString(),
  },
  stale: false,
};

const unavailable = {
  error: "provider_assignment_unavailable",
  scopeType: "team",
  scopeId: "team-capacity",
  assignment: {
    assignmentId: "assignment-team-1",
    scopeType: "team",
    scopeId: "team-capacity",
    registryRevision: "registry-1",
    status: "unassigned",
    primaryProviderId: null,
    providerIds: [],
    policyFingerprint: "policy-fingerprint",
    providerConfigFingerprint: "provider-config-fingerprint",
    availabilityFingerprint: "availability-fingerprint",
    reason: "eligible_candidates_0_below_minimum_1",
    candidates: [
      { id: "codex", eligible: false, reasons: ["capacity_full"] },
      { id: "claude-code", eligible: false, reasons: ["circuit_open"] },
    ],
    createdAt: new Date().toISOString(),
    validUntil: new Date(Date.now() + 300_000).toISOString(),
  },
  stale: false,
};

const ncoStub = createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://127.0.0.1");
  const chunks: Uint8Array[] = [];
  for await (const chunk of request) chunks.push(new Uint8Array(chunk));
  const rawBody = Buffer.concat(chunks).toString("utf8");
  const requestBody = rawBody ? JSON.parse(rawBody) : null;
  calls.push({
    method: request.method || "GET",
    path: `${url.pathname}${url.search}`,
    body: requestBody,
    signed: typeof request.headers["x-ax-signature"] === "string",
  });

  let status = 200;
  let body: any = { ok: true };
  if (request.method === "GET" && url.pathname === "/api/provider-control") {
    body = providerSnapshot;
  } else if (request.method === "GET" && url.pathname.endsWith("/provider-policy/effective")) {
    body = {
      scopeType: url.pathname.includes("/teams/") ? "team" : "organization",
      scopeId: url.pathname.split("/")[3],
      taskRequiredCapabilities: url.searchParams.getAll("taskCapability"),
      policy: { requiredCapabilities: ["testing"], assignmentSize: 2 },
    };
  } else if (request.method === "GET" && url.pathname.endsWith("/provider-policy")) {
    body = {
      scopeType: url.pathname.includes("/teams/") ? "team" : "organization",
      scopeId: url.pathname.split("/")[3],
      policy: { policy: { requiredCapabilities: ["testing"], assignmentSize: 2 } },
    };
  } else if (request.method === "PUT" && url.pathname.endsWith("/provider-policy")) {
    body = {
      scopeType: url.pathname.includes("/teams/") ? "team" : "organization",
      scopeId: url.pathname.split("/")[3],
      policy: { version: 2, policy: requestBody },
    };
  } else if (request.method === "GET" && url.pathname.endsWith("/provider-assignment")) {
    if (url.pathname.includes("team-capacity")) {
      status = 409;
      body = unavailable;
    } else {
      body = assigned;
    }
  } else if (request.method === "POST" && url.pathname === "/api/provider-assignments/reconcile") {
    status = 409;
    body = unavailable;
  } else if (request.method === "GET" && url.pathname === "/api/provider-assignments/assignment-team-1") {
    body = {
      assignment: unavailable.assignment,
      events: [{
        id: "event-1",
        assignmentId: "assignment-team-1",
        eventType: "unassigned",
        fromProviderId: null,
        toProviderId: null,
        reason: "capacity_full",
        evidence: { providerRegistryRevision: "registry-1" },
        createdAt: new Date().toISOString(),
      }],
    };
  }
  const rawResponse = JSON.stringify(body);
  const requestPath = `${url.pathname}${url.search}`;
  const signedBody = url.pathname.includes("tampered-response") ? "{}" : rawResponse;
  const responseHeaders = url.pathname.includes("unsigned-response")
    ? {}
    : ncoResponseHeaders(request.method || "GET", requestPath, status, signedBody, {
      ...(url.pathname.includes("replayed-response")
        ? { nonce: "provider-control-replayed-response" }
        : {}),
      ...(url.pathname.includes("stale-response")
        ? { timestamp: String(Date.now() - 5 * 60_000 - 1_000) }
        : {}),
    });
  response.writeHead(status, { "content-type": "application/json", ...responseHeaders });
  response.end(rawResponse);
});
await new Promise<void>(resolve => ncoStub.listen(0, "127.0.0.1", resolve));
const address = ncoStub.address();
assert.ok(address && typeof address === "object");

process.env.NODE_ENV = "test";
process.env.AX_API_TOKEN = "provider-control-http-api-token";
process.env.AX_NCO_SECRET = "provider-control-http-nco-authority-secret";
process.env.AX_VERIFICATION_SECRET = "provider-control-http-signing-secret-2026";
process.env.AX_DB_PATH = ":memory:";
process.env.AX_NO_LISTEN = "1";
process.env.AX_REMEDIATION_AUTO_START = "0";
process.env.AX_REVISION = "0123456789abcdef0123456789abcdef01234567";
process.env.NCO_URL = `http://127.0.0.1:${address.port}`;
process.env.NCO_WS_URL = `ws://127.0.0.1:${address.port}`;

const { app } = await import("./index.js");

try {
  const health = await app.inject({ method: "GET", url: "/api/health" });
  assert.equal(health.statusCode, 200);
  assert.deepEqual(
    (({ status, healthy, service, version, revision }) => ({ status, healthy, service, version, revision }))(
      JSON.parse(health.body),
    ),
    {
      status: "ready",
      healthy: true,
      service: "nova-ax",
      version: "1.1.0",
      revision: process.env.AX_REVISION,
    },
  );

  const capabilities = await app.inject({ method: "GET", url: "/api/capabilities" });
  assert.equal(capabilities.statusCode, 200);
  assert.deepEqual(JSON.parse(capabilities.body), {
    service: "nova-ax",
    protocol: "nova-suite-service/v1",
    capabilities: ["governance-receipt-v1", "signed-preauthorization-v1"],
  });

  const control = await app.inject({ method: "GET", url: "/api/provider-control" });
  assert.equal(control.statusCode, 200);
  assert.deepEqual(JSON.parse(control.body), providerSnapshot);
  const controlEvidence = await app.inject({
    method: "GET",
    url: `/api/provider-control/evidence?revision=${providerSnapshot.revision}`,
  });
  assert.equal(controlEvidence.statusCode, 200);
  assert.equal(JSON.parse(controlEvidence.body).receipt.snapshotRevision, providerSnapshot.revision);

  const policyUpdate = await app.inject({
    method: "PUT",
    url: "/api/governance/provider-assignments/team/team-capacity/policy",
    payload: {
      requiredCapabilities: ["testing"],
      preferredCapabilities: ["reasoning"],
      assignmentSize: 2,
      fallback: "relax-preferences",
      ttlSeconds: 60,
    },
  });
  assert.equal(policyUpdate.statusCode, 200);
  const policyBody = JSON.parse(policyUpdate.body);
  assert.equal(policyBody.policy.version, 2);
  assert.equal(policyBody.governanceEvidence.receipt.operation, "policy_update");
  assert.equal(policyBody.governanceEvidence.receipt.executionAuthorized, false);

  const pinRejected = await app.inject({
    method: "PUT",
    url: "/api/governance/provider-assignments/team/team-capacity/policy",
    payload: { providerId: "codex" },
  });
  assert.equal(pinRejected.statusCode, 400);
  assert.equal(JSON.parse(pinRejected.body).code, "INVALID_PROVIDER_POLICY");

  for (const scopeId of ["unsigned-response", "tampered-response", "stale-response"]) {
    const spoofed = await app.inject({
      method: "GET",
      url: `/api/governance/provider-assignments/organization/${scopeId}/policy`,
    });
    assert.equal(spoofed.statusCode, 502);
    assert.equal(JSON.parse(spoofed.body).error, "nco_response_authentication_failed");
    const spoofedEvidence = await app.inject({
      method: "GET",
      url: `/api/governance/provider-assignments/organization/${scopeId}/evidence`,
    });
    assert.deepEqual(JSON.parse(spoofedEvidence.body).evidence, []);
  }

  const replayPath = "/api/governance/provider-assignments/organization/replayed-response/policy";
  const replayFirst = await app.inject({ method: "GET", url: replayPath });
  assert.equal(replayFirst.statusCode, 200);
  const replaySecond = await app.inject({ method: "GET", url: replayPath });
  assert.equal(replaySecond.statusCode, 502);
  assert.equal(JSON.parse(replaySecond.body).error, "nco_response_authentication_failed");
  const replayEvidence = await app.inject({
    method: "GET",
    url: "/api/governance/provider-assignments/organization/replayed-response/evidence",
  });
  assert.equal(JSON.parse(replayEvidence.body).evidence.length, 1);

  const unavailableRead = await app.inject({
    method: "GET",
    url: "/api/governance/provider-assignments/team/team-capacity/assignment?refresh=1&taskCapability=testing",
  });
  assert.equal(unavailableRead.statusCode, 409);
  const unavailableBody = JSON.parse(unavailableRead.body);
  assert.equal(unavailableBody.error, "provider_assignment_unavailable");
  assert.equal(unavailableBody.assignment.reason, "eligible_candidates_0_below_minimum_1");
  assert.deepEqual(unavailableBody.assignment.candidates[0].reasons, ["capacity_full"]);
  assert.deepEqual(unavailableBody.governanceEvidence.receipt.candidateExclusions, [
    { providerId: "codex", reasons: ["capacity_full"] },
    { providerId: "claude-code", reasons: ["circuit_open"] },
  ]);

  const reconcile = await app.inject({
    method: "POST",
    url: "/api/governance/provider-assignments/reconcile",
    payload: {
      scopeType: "team",
      scopeId: "team-capacity",
      taskCapabilities: ["testing"],
    },
  });
  assert.equal(reconcile.statusCode, 409);
  assert.equal(JSON.parse(reconcile.body).governanceEvidence.receipt.operation, "assignment_reconcile");

  const detail = await app.inject({
    method: "GET",
    url: "/api/governance/provider-assignments/receipts/assignment-team-1",
  });
  assert.equal(detail.statusCode, 200);
  assert.equal(JSON.parse(detail.body).events[0].reason, "capacity_full");

  const evidence = await app.inject({
    method: "GET",
    url: "/api/governance/provider-assignments/team/team-capacity/evidence",
  });
  assert.equal(evidence.statusCode, 200);
  assert.ok(JSON.parse(evidence.body).evidence.length >= 3);

  const approval = await app.inject({
    method: "POST",
    url: "/api/provider-control/approvals",
    payload: {
      idempotencyKey: "provider-install-http-1",
      runId: "run-provider-install-1",
      taskId: "task-provider-install-1",
      capabilityProfileId: "provider-admin-profile",
      profileHash: "a".repeat(64),
      action: "provider_install",
      providerId: "codex",
      companyId: "org_nova-ax",
      policyHash: "b".repeat(64),
    },
  });
  assert.equal(approval.statusCode, 200);
  assert.equal(JSON.parse(approval.body).receipt.decision, "waiting_preauth");
  assert.equal(JSON.parse(approval.body).receipt.executionAuthorized, false);

  for (const call of [
    calls.find(candidate => candidate.method === "GET" && candidate.path === "/api/provider-control"),
    calls.find(candidate => candidate.method === "PUT" && candidate.path === "/api/teams/team-capacity/provider-policy"),
    calls.find(candidate => candidate.method === "POST"
      && candidate.path === "/api/provider-assignments/reconcile"),
  ]) {
    assert.ok(call?.signed, `expected NCO HMAC on ${call?.method} ${call?.path}`);
  }
  console.log("provider-control-http: snapshot, policy, 200/409 assignment, reconcile, evidence PASS");
} finally {
  await app.close();
  await new Promise<void>((resolve, reject) =>
    ncoStub.close(error => error ? reject(error) : resolve())
  );
}
