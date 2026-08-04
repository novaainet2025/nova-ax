import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import {
  OrchestrationGovernance,
  OrchestrationGovernanceError,
  orchestrationScopeHash,
  type CapabilityDecisionInput,
} from "./orchestration-governance.js";

const PROFILE_HASH = "a".repeat(64);
const GRANT_DIGEST = "b".repeat(64);
const METADATA_HASH = "c".repeat(64);
const TEST_SECRET = "test-only-governance-signing-secret";

function fixture() {
  const db = new Database(":memory:");
  const governance = new OrchestrationGovernance(db, { secret: TEST_SECRET });
  return { db, governance };
}

function request(overrides: Partial<CapabilityDecisionInput> = {}): CapabilityDecisionInput {
  return {
    idempotencyKey: "decision-1",
    runId: "run-1",
    taskId: "task-1",
    capabilityProfileId: "profile-default",
    profileHash: PROFILE_HASH,
    operation: "build",
    target: "workspace",
    origin: "nova-use",
    ...overrides,
  };
}

test("safe capability receipt binds run/task/profile and never grants execution", () => {
  const { db, governance } = fixture();
  try {
    const signed = governance.decide(request());

    assert.equal(signed.receipt.decision, "allow");
    assert.equal(signed.receipt.runId, "run-1");
    assert.equal(signed.receipt.taskId, "task-1");
    assert.equal(signed.receipt.capabilityProfileId, "profile-default");
    assert.equal(signed.receipt.profileHash, PROFILE_HASH);
    assert.equal(signed.receipt.executionAuthority, "nco-http");
    assert.equal(signed.receipt.meshRole, "advisory");
    assert.equal(signed.receipt.executionAuthorized, false);
    assert.equal(governance.verifyReceipt(signed), true);
  } finally {
    db.close();
  }
});

test("dangerous operation waits for an external exact-scope preauthorization", () => {
  const { db, governance } = fixture();
  try {
    const signed = governance.decide(request({ operation: "deploy" }));
    assert.equal(signed.receipt.decision, "waiting_preauth");
    assert.equal(signed.receipt.grantDigest, null);
    assert.equal(signed.receipt.executionAuthorized, false);
  } finally {
    db.close();
  }
});

test("NCO preauthorization attestation permits policy but not execution authority", () => {
  const { db, governance } = fixture();
  try {
    const scopeHash = orchestrationScopeHash("deploy", "workspace", "nova-use");
    const signed = governance.decide(request({
      operation: "deploy",
      preauthorization: {
        grantDigest: GRANT_DIGEST,
        scopeHash,
        verifiedBy: "nco-http",
      },
    }));

    assert.equal(signed.receipt.decision, "allow");
    assert.equal(signed.receipt.scopeHash, scopeHash);
    assert.equal(signed.receipt.grantDigest, GRANT_DIGEST);
    assert.equal(signed.receipt.executionAuthority, "nco-http");
    assert.equal(signed.receipt.executionAuthorized, false);
  } finally {
    db.close();
  }
});

test("a preauthorization grant digest is single-use across all runs", () => {
  const { db, governance } = fixture();
  try {
    const scopeHash = orchestrationScopeHash("deploy", "workspace", "nova-use");
    const preauthorization = {
      grantDigest: GRANT_DIGEST,
      scopeHash,
      verifiedBy: "nco-http" as const,
    };
    governance.decide(request({ operation: "deploy", preauthorization }));

    assert.throws(
      () => governance.decide(request({
        idempotencyKey: "decision-grant-replay",
        runId: "run-grant-replay",
        taskId: "task-grant-replay",
        operation: "deploy",
        preauthorization,
      })),
      (error: unknown) =>
        error instanceof OrchestrationGovernanceError
        && error.code === "PREAUTH_GRANT_REPLAY",
    );
  } finally {
    db.close();
  }
});

test("preauthorization cannot override prohibited operations or scope bindings", () => {
  const { db, governance } = fixture();
  try {
    const scopeHash = orchestrationScopeHash("guard_bypass", "workspace", "nova-use");
    const signed = governance.decide(request({
      operation: "guard_bypass",
      preauthorization: {
        grantDigest: GRANT_DIGEST,
        scopeHash,
        verifiedBy: "nco-http",
      },
    }));
    assert.equal(signed.receipt.decision, "deny");

    assert.throws(
      () => governance.decide(request({
        idempotencyKey: "bad-scope",
        operation: "deploy",
        preauthorization: {
          grantDigest: GRANT_DIGEST,
          scopeHash,
          verifiedBy: "nco-http",
        },
      })),
      (error: unknown) =>
        error instanceof OrchestrationGovernanceError
        && error.code === "PREAUTH_SCOPE_MISMATCH",
    );
  } finally {
    db.close();
  }
});

test("null preauthorization is rejected as a controlled client error", () => {
  const { db, governance } = fixture();
  try {
    assert.throws(
      () => governance.decide(request({ preauthorization: null as any })),
      (error: unknown) =>
        error instanceof OrchestrationGovernanceError
        && error.statusCode === 400
        && error.code === "INVALID_PREAUTH_ATTESTATION",
    );
  } finally {
    db.close();
  }
});

test("idempotency replays exactly and rejects a changed request", () => {
  const { db, governance } = fixture();
  try {
    const first = governance.decide(request());
    const replay = governance.decide(request());
    assert.equal(replay.replayed, true);
    assert.equal(replay.receipt.receiptId, first.receipt.receiptId);
    assert.equal(replay.signature, first.signature);

    assert.throws(
      () => governance.decide(request({ operation: "test" })),
      (error: unknown) =>
        error instanceof OrchestrationGovernanceError
        && error.statusCode === 409
        && error.code === "IDEMPOTENCY_CONFLICT",
    );
  } finally {
    db.close();
  }
});

test("a run cannot be rebound to another task or capability profile", () => {
  const { db, governance } = fixture();
  try {
    governance.decide(request());
    assert.throws(
      () => governance.decide(request({
        idempotencyKey: "decision-rebind",
        taskId: "task-other",
      })),
      (error: unknown) =>
        error instanceof OrchestrationGovernanceError
        && error.code === "RUN_BINDING_CONFLICT",
    );
  } finally {
    db.close();
  }
});

test("receipt verification fails after receipt or signature tampering", () => {
  const { db, governance } = fixture();
  try {
    const signed = governance.decide(request());
    assert.equal(governance.verifyReceipt({
      ...signed,
      receipt: { ...signed.receipt, taskId: "task-tampered" },
    }), false);
    assert.equal(governance.verifyReceipt({
      ...signed,
      signature: "00".repeat(32),
    }), false);
  } finally {
    db.close();
  }
});

test("only NCO HTTP cancel state is authoritative; Mesh stays advisory", () => {
  const { db, governance } = fixture();
  try {
    governance.decide(request());
    const mesh = governance.observe({
      idempotencyKey: "event-mesh",
      runId: "run-1",
      taskId: "task-1",
      profileHash: PROFILE_HASH,
      eventType: "cancelled",
      source: "mesh",
      status: "mesh-observed",
      metadataHash: METADATA_HASH,
    });
    assert.equal(mesh.authoritative, false);

    const before = governance.getGate("run-1") as any;
    assert.equal(before.emergencyCancel, null);
    assert.equal(before.advisoryObservations.length, 1);

    const nco = governance.observe({
      idempotencyKey: "event-nco",
      runId: "run-1",
      taskId: "task-1",
      profileHash: PROFILE_HASH,
      eventType: "cancel_requested",
      source: "nco-http",
      status: "requested",
    });
    assert.equal(nco.authoritative, true);

    const after = governance.getGate("run-1") as any;
    assert.equal(after.emergencyCancel.eventType, "cancel_requested");
    assert.equal(after.emergencyCancel.source, "nco-http");
    assert.equal(after.executionAuthorized, false);
  } finally {
    db.close();
  }
});

test("observations reject mismatched task/profile bindings", () => {
  const { db, governance } = fixture();
  try {
    governance.decide(request());
    assert.throws(
      () => governance.observe({
        idempotencyKey: "event-wrong-task",
        runId: "run-1",
        taskId: "task-other",
        profileHash: PROFILE_HASH,
        eventType: "working",
        source: "inter-session",
      }),
      (error: unknown) =>
        error instanceof OrchestrationGovernanceError
        && error.code === "BINDING_MISMATCH",
    );
  } finally {
    db.close();
  }
});

test("secret-bearing payload fields are rejected before persistence", () => {
  const { db, governance } = fixture();
  try {
    const unsafe = {
      ...request(),
      password: "must-not-be-stored",
    } as CapabilityDecisionInput;
    assert.throws(
      () => governance.decide(unsafe),
      (error: unknown) =>
        error instanceof OrchestrationGovernanceError
        && error.code === "SECRET_FIELD_REJECTED",
    );
    const count = db.prepare(
      "SELECT COUNT(*) AS count FROM orchestration_policy_decisions",
    ).get() as { count: number };
    assert.equal(count.count, 0);
  } finally {
    db.close();
  }
});

test("module uses platform-neutral runtime primitives suitable for macOS and WSL", () => {
  const { db, governance } = fixture();
  try {
    const signed = governance.decide(request({
      runId: "wsl/run-1",
      target: "repo/src/index.ts",
    }));
    assert.equal(signed.receipt.decision, "allow");
    assert.match(signed.receipt.scopeHash, /^[a-f0-9]{64}$/);
  } finally {
    db.close();
  }
});
