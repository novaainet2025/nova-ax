import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.AX_API_TOKEN = "provider-boundary-api-token-is-not-nco";
delete process.env.AX_NCO_SECRET;
process.env.DOTENV_CONFIG_PATH = "/dev/null";
process.env.AX_VERIFICATION_SECRET = "provider-boundary-dedicated-signing-secret";
process.env.AX_DB_PATH = ":memory:";
process.env.AX_NO_LISTEN = "1";
process.env.AX_REMEDIATION_AUTO_START = "0";
process.env.NCO_URL = "http://127.0.0.1:9";
process.env.NCO_WS_URL = "ws://127.0.0.1:9";

const { app } = await import("./index.js");

try {
  const requests = [
    app.inject({ method: "GET", url: "/api/provider-control" }),
    app.inject({
      method: "GET",
      url: "/api/governance/provider-assignments/organization/org_nova-ax/policy",
    }),
    app.inject({
      method: "PUT",
      url: "/api/governance/provider-assignments/organization/org_nova-ax/policy",
      payload: { requiredCapabilities: ["testing"] },
    }),
    app.inject({
      method: "GET",
      url: "/api/governance/provider-assignments/team/team_governance-officer/assignment",
    }),
    app.inject({
      method: "POST",
      url: "/api/governance/provider-assignments/reconcile",
      payload: {
        scopeType: "team",
        scopeId: "team_governance-officer",
        taskCapabilities: ["testing"],
      },
    }),
    app.inject({
      method: "GET",
      url: "/api/governance/provider-assignments/receipts/assignment-1",
    }),
  ];
  for (const response of await Promise.all(requests)) {
    assert.equal(response.statusCode, 503);
    assert.equal(JSON.parse(response.body).code, "NCO_AUTHORITY_SECRET_REQUIRED");
  }

  const localEvidenceRead = await app.inject({
    method: "GET",
    url: "/api/governance/provider-assignments/team/team_governance-officer/evidence",
  });
  assert.equal(localEvidenceRead.statusCode, 200);
  assert.deepEqual(JSON.parse(localEvidenceRead.body).evidence, []);
  console.log("provider-control-authority-boundary-http: API token fallback rejected on all NCO authority routes");
} finally {
  await app.close();
}
