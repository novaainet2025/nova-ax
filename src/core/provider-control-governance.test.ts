import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import Database from "better-sqlite3";
import { AuthBridge } from "./auth-bridge.js";
import {
  PROVIDER_ASSIGNMENT_EVIDENCE_SCHEMA,
  PROVIDER_CONTROL_EVIDENCE_SCHEMA,
  PROVIDER_CONTROL_SCHEMA,
  ProviderControlError,
  ProviderControlGovernance,
  type ProviderControlSnapshot,
} from "./provider-control-governance.js";

const SIGNING_SECRET = "provider-control-focused-test-signing-secret-2026";

function snapshot(overrides: Partial<ProviderControlSnapshot> = {}): ProviderControlSnapshot {
  return {
    schema: PROVIDER_CONTROL_SCHEMA,
    authority: "nco",
    revision: "revision-00000001",
    generatedAt: new Date().toISOString(),
    providers: [{
      id: "codex",
      name: "Codex",
      enabled: true,
      runtimeScope: "host",
      desiredInstallState: "managed",
      install: { status: "installed", version: "0.146.0" },
      auth: { status: "ready", activeProfileId: "profile-work", profileCount: 2 },
      health: { status: "ready", observedAt: new Date().toISOString() },
      usage: { kind: "quota", dayTasks: 4 },
      workflow: { running: 0, queued: 1 },
    }],
    ...overrides,
  };
}

function fixture() {
  const db = new Database(":memory:");
  const governance = new ProviderControlGovernance(db, SIGNING_SECRET);
  return { db, governance };
}

test("validates and signs an exact secretless NCO provider-control snapshot", () => {
  const { db, governance } = fixture();
  const value = snapshot();
  assert.equal(governance.validateSnapshot(value), value);

  const signed = governance.recordSnapshotEvidence(value) as any;
  assert.equal(signed.receipt.schema, PROVIDER_CONTROL_EVIDENCE_SCHEMA);
  assert.equal(signed.receipt.authority, "nco");
  assert.equal(signed.receipt.executionAuthorized, false);
  assert.equal(signed.receipt.snapshotRevision, value.revision);
  assert.equal(signed.replayed, false);
  assert.equal(
    signed.signature,
    crypto.createHmac("sha256", SIGNING_SECRET).update(signed.receiptDigest).digest("hex"),
  );
  const persisted = db.prepare(
    "SELECT snapshot_json FROM provider_control_evidence WHERE revision=?",
  ).get(value.revision) as { snapshot_json: string };
  assert.ok(!persisted.snapshot_json.includes("profile-work"));
  assert.ok(!persisted.snapshot_json.includes("Codex"));

  const replay = governance.recordSnapshotEvidence({
    ...value,
    generatedAt: new Date(Date.now() + 1_000).toISOString(),
    providers: value.providers.map(provider => ({
      ...provider,
      health: { ...provider.health, observedAt: new Date(Date.now() + 1_000).toISOString() },
    })),
  }) as any;
  assert.equal(replay.replayed, true);
  assert.equal(replay.receipt.receiptId, signed.receipt.receiptId);
  db.close();
});

test("fails closed on secret-bearing, stale, and revision-conflicting snapshots", () => {
  const { db, governance } = fixture();
  assert.throws(
    () => governance.validateSnapshot({ ...snapshot(), apiToken: "must-not-cross" }),
    (error: unknown) => error instanceof ProviderControlError
      && error.code === "SECRET_FIELD_REJECTED",
  );
  assert.throws(
    () => governance.validateSnapshot({
      ...snapshot(),
      revision: "revision-secret-value",
      providers: [{
        ...snapshot().providers[0],
        health: { status: "unavailable", reason: "api_key=sk-live-abcdefghijklmnop" },
      }],
    }),
    (error: unknown) => error instanceof ProviderControlError
      && error.code === "SECRET_VALUE_REJECTED",
  );
  assert.throws(
    () => governance.validateSnapshot({
      ...snapshot(),
      revision: "revision-freeform-reason",
      providers: [{
        ...snapshot().providers[0],
        health: { status: "unavailable", reason: "SENSITIVE MARKER" },
      }],
    }),
    (error: unknown) => error instanceof ProviderControlError
      && error.code === "UNSAFE_REASON_VALUE",
  );
  assert.throws(
    () => governance.validateSnapshot(snapshot({
      revision: "revision-stale-1",
      generatedAt: new Date(Date.now() - 600_000).toISOString(),
    })),
    (error: unknown) => error instanceof ProviderControlError && error.code === "STALE_SNAPSHOT",
  );

  const original = snapshot({ revision: "revision-conflict" });
  governance.recordSnapshotEvidence(original);
  assert.throws(
    () => governance.recordSnapshotEvidence({
      ...original,
      providers: [{ ...original.providers[0], health: { status: "quota" } }],
    }),
    (error: unknown) => error instanceof ProviderControlError
      && error.code === "REVISION_CONFLICT",
  );
  db.close();
});

test("accepts only the NCO provider-policy contract and rejects positive provider pinning", () => {
  const { db, governance } = fixture();
  const policy = {
    requiredCapabilities: ["testing"],
    preferredCapabilities: ["reasoning"],
    preferredRoles: ["Reviewer"],
    deniedProviderIds: ["claude-code"],
    allowedCosts: ["free"] as const,
    allowedTypes: ["cli", "local"] as const,
    preferLocal: true,
    minimumCandidates: 1,
    assignmentSize: 2,
    fallback: "relax-preferences" as const,
    ttlSeconds: 60,
  };
  assert.deepEqual(governance.validatePolicyInput(policy), policy);
  assert.throws(
    () => governance.validatePolicyInput({ providerId: "codex" }),
    (error: unknown) => error instanceof ProviderControlError
      && error.code === "INVALID_PROVIDER_POLICY",
  );
  assert.throws(
    () => governance.validatePolicyInput({ authToken: "secret" }),
    (error: unknown) => error instanceof ProviderControlError
      && error.code === "SECRET_FIELD_REJECTED",
  );
  assert.throws(
    () => governance.validateReconcileInput({
      scopeType: "team",
      scopeId: "team_governance-officer",
      taskCapabilities: ["testing"],
      credentialValue: "must-not-cross",
    }),
    (error: unknown) => error instanceof ProviderControlError
      && error.code === "SECRET_FIELD_REJECTED",
  );
  db.close();
});

test("preserves NCO 409 assignment reason and candidate exclusions in signed evidence", () => {
  const { db, governance } = fixture();
  const ncoBody = {
    error: "provider_assignment_unavailable",
    scopeType: "team",
    scopeId: "team_governance-officer",
    stale: false,
    assignment: {
      assignmentId: "assignment-1",
      scopeType: "team",
      scopeId: "team_governance-officer",
      status: "unassigned",
      primaryProviderId: null,
      providerIds: [],
      reason: "eligible_candidates_0_below_minimum_1",
      candidates: [
        { id: "codex", eligible: false, reasons: ["capacity_full"] },
        { id: "claude-code", eligible: false, reasons: ["circuit_open"] },
      ],
    },
  };
  const signed = governance.recordAssignmentEvidence({
    operation: "assignment_reconcile",
    scopeType: "team",
    scopeId: "team_governance-officer",
    ncoStatus: 409,
    requestBody: {
      scopeType: "team",
      scopeId: "team_governance-officer",
      taskCapabilities: ["testing"],
    },
    responseBody: ncoBody,
  }) as any;
  assert.equal(signed.receipt.schema, PROVIDER_ASSIGNMENT_EVIDENCE_SCHEMA);
  assert.equal(signed.receipt.ncoStatus, 409);
  assert.equal(signed.receipt.assignmentStatus, "unassigned");
  assert.equal(signed.receipt.assignmentReason, "eligible_candidates_0_below_minimum_1");
  assert.deepEqual(signed.receipt.candidateExclusions, [
    { providerId: "codex", reasons: ["capacity_full"] },
    { providerId: "claude-code", reasons: ["circuit_open"] },
  ]);
  assert.equal(signed.receipt.executionAuthorized, false);

  const replay = governance.recordAssignmentEvidence({
    operation: "assignment_reconcile",
    scopeType: "team",
    scopeId: "team_governance-officer",
    ncoStatus: 409,
    requestBody: {
      scopeType: "team",
      scopeId: "team_governance-officer",
      taskCapabilities: ["testing"],
    },
    responseBody: ncoBody,
  }) as any;
  assert.equal(replay.replayed, true);
  assert.equal(governance.getAssignmentEvidence("team", "team_governance-officer").length, 1);
  assert.throws(
    () => governance.recordAssignmentEvidence({
      operation: "assignment_read",
      scopeType: "team",
      scopeId: "team-unsafe-reason",
      ncoStatus: 409,
      responseBody: {
        assignment: {
          assignmentId: "assignment-unsafe",
          status: "unassigned",
          primaryProviderId: null,
          providerIds: [],
          reason: "SENSITIVE MARKER",
          candidates: [],
        },
      },
    }),
    (error: unknown) => error instanceof ProviderControlError
      && error.code === "UNSAFE_REASON_VALUE",
  );
  assert.equal(governance.getAssignmentEvidence("team", "team-unsafe-reason").length, 0);
  db.close();
});

test("provider account switching is approval-only and requires a keychain reference hash", () => {
  const { db, governance } = fixture();
  const base = {
    idempotencyKey: "idem-1",
    runId: "run-1",
    taskId: "task-1",
    capabilityProfileId: "profile-1",
    profileHash: "a".repeat(64),
    action: "provider_account_switch" as const,
    providerId: "codex",
    companyId: "org_nova-ax",
    teamId: "team_governance-officer",
    policyHash: "b".repeat(64),
  };
  assert.throws(
    () => governance.approvalDecisionInput(base),
    (error: unknown) => error instanceof ProviderControlError
      && error.code === "KEYCHAIN_REFERENCE_REQUIRED",
  );
  const decision = governance.approvalDecisionInput({
    ...base,
    keychainRefHash: "c".repeat(64),
  });
  assert.equal(decision.operation, "provider_account_switch");
  assert.equal(decision.origin, "nco-provider-control");
  assert.ok(!decision.target?.includes("must-not-cross"));
  db.close();
});

test("authenticated NCO response nonce remains blocked across cache pruning while fresh", () => {
  const bridge = new AuthBridge({
    sharedSecret: SIGNING_SECRET,
    timestampTolerance: 30_000,
    serviceId: "nova-ax",
  });
  try {
    const method = "GET";
    const path = "/api/provider-control?scope=all";
    const status = 200;
    const rawBody = JSON.stringify({ authority: "nco" });
    const timestamp = Date.now().toString();
    const nonce = "response-near-cleanup-boundary";
    const bodyDigest = crypto.createHash("sha256").update(rawBody).digest("hex");
    const signature = crypto.createHmac("sha256", SIGNING_SECRET)
      .update(`${method}:${path}:${status}:${timestamp}:${nonce}:${bodyDigest}`)
      .digest("hex");
    const headers = new Headers({
      "x-nco-response-signature": signature,
      "x-nco-response-timestamp": timestamp,
      "x-nco-response-nonce": nonce,
      "x-nco-service": "nco",
    });
    const input = { method, path, status, headers, rawBody };
    assert.equal(bridge.verifyNcoResponse(input).valid, true);

    (bridge as unknown as { pruneNonceCache(now: number): void })
      .pruneNonceCache(Number(timestamp) + 4 * 60_000);
    const replay = bridge.verifyNcoResponse(input);
    assert.equal(replay.valid, false);
    assert.match(replay.error || "", /replay/i);
  } finally {
    bridge.stop();
  }
});
