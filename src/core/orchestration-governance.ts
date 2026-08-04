import crypto from "node:crypto";
import Database from "better-sqlite3";

const CONTRACT_VERSION = "nova.orchestration.governance.v1" as const;
const NCO_AUTHORITY = "nco-http" as const;
const MESH_ROLE = "advisory" as const;

const SAFE_OPERATIONS = new Set([
  "read",
  "edit",
  "create",
  "test",
  "typecheck",
  "build",
  "package",
  "retry",
  "cancel",
  "cross_review",
]);

const PREAUTH_OPERATIONS = new Set([
  "delete",
  "publish",
  "deploy",
  "service",
  "external_write",
  "git_commit",
  "git_push",
  "dependency_acquisition",
  "global_install",
  "provider_create",
  "provider_update",
  "provider_delete",
  "provider_install",
  "provider_account_switch",
]);

const DENIED_OPERATIONS = new Set([
  "guard_bypass",
  "privilege_escalation",
  "secret_exfiltration",
  "credential_plaintext",
  "policy_override",
  "authorization_forgery",
]);

const EVENT_TYPES = new Set([
  "ack",
  "working",
  "waiting_preauth",
  "cancel_requested",
  "cancelling",
  "cancelled",
  "terminal",
]);

const EVENT_SOURCES = new Set([NCO_AUTHORITY, "inter-session", "mesh"]);
const CANCEL_EVENT_TYPES = new Set(["cancel_requested", "cancelling", "cancelled"]);
const SECRET_KEY_PATTERN = /(password|passwd|secret|token|credential|private.?key|plaintext)/i;
const SHA256_PATTERN = /^(?:sha256:)?[a-f0-9]{64}$/i;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/;

export type CapabilityDecision = "allow" | "deny" | "waiting_preauth";
export type ObservationSource = "nco-http" | "inter-session" | "mesh";
export type ObservationEventType =
  | "ack"
  | "working"
  | "waiting_preauth"
  | "cancel_requested"
  | "cancelling"
  | "cancelled"
  | "terminal";

export interface PreauthorizationAttestation {
  grantDigest: string;
  scopeHash: string;
  verifiedBy: "nco-http";
}

export interface CapabilityDecisionInput {
  idempotencyKey: string;
  runId: string;
  taskId: string;
  capabilityProfileId: string;
  profileHash: string;
  operation: string;
  target?: string;
  origin?: string;
  preauthorization?: PreauthorizationAttestation;
}

export interface CapabilityDecisionReceipt {
  contractVersion: typeof CONTRACT_VERSION;
  receiptId: string;
  decisionId: string;
  runId: string;
  taskId: string;
  capabilityProfileId: string;
  profileHash: string;
  operation: string;
  scopeHash: string;
  decision: CapabilityDecision;
  reason: string;
  grantDigest: string | null;
  createdAt: string;
  executionAuthority: typeof NCO_AUTHORITY;
  meshRole: typeof MESH_ROLE;
  executionAuthorized: false;
}

export interface SignedCapabilityDecision {
  receipt: CapabilityDecisionReceipt;
  receiptDigest: string;
  signature: string;
  replayed: boolean;
}

export interface OrchestrationObservationInput {
  idempotencyKey: string;
  runId: string;
  taskId: string;
  profileHash: string;
  eventType: ObservationEventType;
  source: ObservationSource;
  status?: string;
  metadataHash?: string;
}

export interface OrchestrationObservation {
  observationId: string;
  runId: string;
  taskId: string;
  profileHash: string;
  eventType: ObservationEventType;
  source: ObservationSource;
  status: string | null;
  metadataHash: string | null;
  authoritative: boolean;
  observedAt: string;
  replayed: boolean;
}

export class OrchestrationGovernanceError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "OrchestrationGovernanceError";
  }
}

type DecisionRow = {
  request_digest: string;
  receipt_json: string;
  receipt_digest: string;
  signature: string;
};

type ObservationRow = {
  request_digest: string;
  observation_id: string;
  run_id: string;
  task_id: string;
  profile_hash: string;
  event_type: ObservationEventType;
  source: ObservationSource;
  status: string | null;
  metadata_hash: string | null;
  observed_at: string;
};

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map(key =>
    `${JSON.stringify(key)}:${stableStringify(record[key])}`
  ).join(",")}}`;
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function normalizeHash(value: unknown, field: string): string {
  if (typeof value !== "string" || !SHA256_PATTERN.test(value)) {
    throw new OrchestrationGovernanceError(
      `${field} must be a SHA-256 digest`,
      "INVALID_HASH",
      400,
    );
  }
  return value.toLowerCase().replace(/^sha256:/, "");
}

function boundedString(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength) {
    throw new OrchestrationGovernanceError(
      `${field} must be a non-empty string no longer than ${maxLength} characters`,
      "INVALID_FIELD",
      400,
    );
  }
  return value.trim();
}

function identifier(value: unknown, field: string): string {
  const normalized = boundedString(value, field, 200);
  if (!IDENTIFIER_PATTERN.test(normalized)) {
    throw new OrchestrationGovernanceError(
      `${field} contains unsupported characters`,
      "INVALID_IDENTIFIER",
      400,
    );
  }
  return normalized;
}

function assertNoSecretFields(value: unknown, path = "request"): void {
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY_PATTERN.test(key)) {
      throw new OrchestrationGovernanceError(
        `Secret-bearing field rejected at ${path}.${key}; use an opaque digest or broker reference`,
        "SECRET_FIELD_REJECTED",
        400,
      );
    }
    assertNoSecretFields(child, `${path}.${key}`);
  }
}

function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export class OrchestrationGovernance {
  private readonly secret: string;

  constructor(
    private readonly db: Database.Database,
    options: { secret: string },
  ) {
    if (typeof options.secret !== "string" || options.secret.length < 16) {
      throw new Error("Orchestration governance signing secret must be at least 16 characters");
    }
    this.secret = options.secret;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS orchestration_policy_decisions (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        decision_id TEXT NOT NULL UNIQUE,
        idempotency_key TEXT NOT NULL UNIQUE,
        request_digest TEXT NOT NULL,
        run_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        capability_profile_id TEXT NOT NULL,
        profile_hash TEXT NOT NULL,
        operation TEXT NOT NULL,
        scope_hash TEXT NOT NULL,
        decision TEXT NOT NULL,
        reason TEXT NOT NULL,
        grant_digest TEXT,
        receipt_id TEXT NOT NULL UNIQUE,
        receipt_json TEXT NOT NULL,
        receipt_digest TEXT NOT NULL,
        signature TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS orchestration_observations (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        observation_id TEXT NOT NULL UNIQUE,
        idempotency_key TEXT NOT NULL UNIQUE,
        request_digest TEXT NOT NULL,
        run_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        profile_hash TEXT NOT NULL,
        event_type TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT,
        metadata_hash TEXT,
        observed_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_orchestration_decisions_run
        ON orchestration_policy_decisions(run_id, sequence DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_orchestration_single_use_grant
        ON orchestration_policy_decisions(grant_digest)
        WHERE grant_digest IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_orchestration_observations_run
        ON orchestration_observations(run_id, sequence DESC);
    `);
  }

  decide(input: CapabilityDecisionInput): SignedCapabilityDecision {
    assertNoSecretFields(input);
    const normalized = this.normalizeDecisionInput(input);
    const requestDigest = sha256(stableStringify(normalized));
    const existing = this.db.prepare(`
      SELECT request_digest, receipt_json, receipt_digest, signature
      FROM orchestration_policy_decisions WHERE idempotency_key=?
    `).get(normalized.idempotencyKey) as DecisionRow | undefined;
    if (existing) {
      if (existing.request_digest !== requestDigest) {
        throw new OrchestrationGovernanceError(
          "Idempotency key was already used for a different policy request",
          "IDEMPOTENCY_CONFLICT",
          409,
        );
      }
      return {
        receipt: JSON.parse(existing.receipt_json) as CapabilityDecisionReceipt,
        receiptDigest: existing.receipt_digest,
        signature: existing.signature,
        replayed: true,
      };
    }

    const runBinding = this.db.prepare(`
      SELECT task_id, capability_profile_id, profile_hash
      FROM orchestration_policy_decisions
      WHERE run_id=? ORDER BY sequence DESC LIMIT 1
    `).get(normalized.runId) as {
      task_id: string;
      capability_profile_id: string;
      profile_hash: string;
    } | undefined;
    if (
      runBinding
      && (
        runBinding.task_id !== normalized.taskId
        || runBinding.capability_profile_id !== normalized.capabilityProfileId
        || runBinding.profile_hash !== normalized.profileHash
      )
    ) {
      throw new OrchestrationGovernanceError(
        "Run ID is already bound to a different task or capability profile",
        "RUN_BINDING_CONFLICT",
        409,
      );
    }
    if (normalized.preauthorization) {
      const consumedGrant = this.db.prepare(`
        SELECT run_id, task_id FROM orchestration_policy_decisions
        WHERE grant_digest=? LIMIT 1
      `).get(normalized.preauthorization.grantDigest) as {
        run_id: string;
        task_id: string;
      } | undefined;
      if (consumedGrant) {
        throw new OrchestrationGovernanceError(
          "Preauthorization grant has already been consumed",
          "PREAUTH_GRANT_REPLAY",
          409,
        );
      }
    }

    const outcome = this.evaluate(normalized.operation, Boolean(normalized.preauthorization));
    const decisionId = randomId("decision");
    const receiptId = randomId("receipt");
    const createdAt = new Date().toISOString();
    const receipt: CapabilityDecisionReceipt = {
      contractVersion: CONTRACT_VERSION,
      receiptId,
      decisionId,
      runId: normalized.runId,
      taskId: normalized.taskId,
      capabilityProfileId: normalized.capabilityProfileId,
      profileHash: normalized.profileHash,
      operation: normalized.operation,
      scopeHash: normalized.scopeHash,
      decision: outcome.decision,
      reason: outcome.reason,
      grantDigest: normalized.preauthorization?.grantDigest || null,
      createdAt,
      executionAuthority: NCO_AUTHORITY,
      meshRole: MESH_ROLE,
      executionAuthorized: false,
    };
    const receiptJson = stableStringify(receipt);
    const receiptDigest = sha256(receiptJson);
    const signature = crypto.createHmac("sha256", this.secret).update(receiptDigest).digest("hex");

    this.db.prepare(`
      INSERT INTO orchestration_policy_decisions (
        decision_id, idempotency_key, request_digest, run_id, task_id,
        capability_profile_id, profile_hash, operation, scope_hash,
        decision, reason, grant_digest, receipt_id, receipt_json,
        receipt_digest, signature, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      decisionId,
      normalized.idempotencyKey,
      requestDigest,
      normalized.runId,
      normalized.taskId,
      normalized.capabilityProfileId,
      normalized.profileHash,
      normalized.operation,
      normalized.scopeHash,
      outcome.decision,
      outcome.reason,
      normalized.preauthorization?.grantDigest || null,
      receiptId,
      receiptJson,
      receiptDigest,
      signature,
      createdAt,
    );

    return { receipt, receiptDigest, signature, replayed: false };
  }

  verifyReceipt(signed: Omit<SignedCapabilityDecision, "replayed">): boolean {
    const digest = sha256(stableStringify(signed.receipt));
    if (digest !== signed.receiptDigest) return false;
    const expected = crypto.createHmac("sha256", this.secret).update(digest).digest();
    const provided = Buffer.from(signed.signature, "hex");
    return provided.length === expected.length
      && crypto.timingSafeEqual(new Uint8Array(provided), new Uint8Array(expected));
  }

  observe(input: OrchestrationObservationInput): OrchestrationObservation {
    assertNoSecretFields(input);
    const normalized = this.normalizeObservationInput(input);
    const binding = this.db.prepare(`
      SELECT task_id, profile_hash FROM orchestration_policy_decisions
      WHERE run_id=? ORDER BY sequence DESC LIMIT 1
    `).get(normalized.runId) as { task_id: string; profile_hash: string } | undefined;
    if (!binding) {
      throw new OrchestrationGovernanceError(
        "No capability decision is bound to this run",
        "RUN_NOT_FOUND",
        404,
      );
    }
    if (binding.task_id !== normalized.taskId || binding.profile_hash !== normalized.profileHash) {
      throw new OrchestrationGovernanceError(
        "Observation task/profile binding does not match the run receipt",
        "BINDING_MISMATCH",
        409,
      );
    }

    const requestDigest = sha256(stableStringify(normalized));
    const existing = this.db.prepare(`
      SELECT request_digest, observation_id, run_id, task_id, profile_hash,
        event_type, source, status, metadata_hash, observed_at
      FROM orchestration_observations WHERE idempotency_key=?
    `).get(normalized.idempotencyKey) as ObservationRow | undefined;
    if (existing) {
      if (existing.request_digest !== requestDigest) {
        throw new OrchestrationGovernanceError(
          "Idempotency key was already used for a different observation",
          "IDEMPOTENCY_CONFLICT",
          409,
        );
      }
      return this.mapObservation(existing, true);
    }

    const observationId = randomId("observation");
    const observedAt = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO orchestration_observations (
        observation_id, idempotency_key, request_digest, run_id, task_id,
        profile_hash, event_type, source, status, metadata_hash, observed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      observationId,
      normalized.idempotencyKey,
      requestDigest,
      normalized.runId,
      normalized.taskId,
      normalized.profileHash,
      normalized.eventType,
      normalized.source,
      normalized.status,
      normalized.metadataHash,
      observedAt,
    );

    return {
      observationId,
      runId: normalized.runId,
      taskId: normalized.taskId,
      profileHash: normalized.profileHash,
      eventType: normalized.eventType,
      source: normalized.source,
      status: normalized.status,
      metadataHash: normalized.metadataHash,
      authoritative: normalized.source === NCO_AUTHORITY,
      observedAt,
      replayed: false,
    };
  }

  getGate(runIdInput: string): Record<string, unknown> {
    const runId = identifier(runIdInput, "runId");
    const decision = this.db.prepare(`
      SELECT receipt_json, receipt_digest, signature
      FROM orchestration_policy_decisions
      WHERE run_id=? ORDER BY sequence DESC LIMIT 1
    `).get(runId) as { receipt_json: string; receipt_digest: string; signature: string } | undefined;
    if (!decision) {
      throw new OrchestrationGovernanceError("Run not found", "RUN_NOT_FOUND", 404);
    }
    const authoritativeCancel = this.db.prepare(`
      SELECT request_digest, observation_id, run_id, task_id, profile_hash,
        event_type, source, status, metadata_hash, observed_at
      FROM orchestration_observations
      WHERE run_id=? AND source=?
        AND event_type IN ('cancel_requested', 'cancelling', 'cancelled')
      ORDER BY sequence DESC LIMIT 1
    `).get(runId, NCO_AUTHORITY) as ObservationRow | undefined;
    const advisoryRows = this.db.prepare(`
      SELECT request_digest, observation_id, run_id, task_id, profile_hash,
        event_type, source, status, metadata_hash, observed_at
      FROM orchestration_observations
      WHERE run_id=? AND source<>?
      ORDER BY sequence DESC LIMIT 20
    `).all(runId, NCO_AUTHORITY) as ObservationRow[];

    return {
      contractVersion: CONTRACT_VERSION,
      executionAuthority: NCO_AUTHORITY,
      meshRole: MESH_ROLE,
      executionAuthorized: false,
      decision: {
        receipt: JSON.parse(decision.receipt_json),
        receiptDigest: decision.receipt_digest,
        signature: decision.signature,
      },
      emergencyCancel: authoritativeCancel
        ? this.mapObservation(authoritativeCancel, false)
        : null,
      advisoryObservations: advisoryRows.map(row => this.mapObservation(row, false)),
    };
  }

  private normalizeDecisionInput(input: CapabilityDecisionInput) {
    const operation = boundedString(input.operation, "operation", 80).toLowerCase();
    const target = input.target === undefined ? "" : boundedString(input.target, "target", 1_024);
    const origin = input.origin === undefined ? "" : boundedString(input.origin, "origin", 256);
    const scopeHash = sha256(stableStringify({ operation, target, origin }));
    let preauthorization: PreauthorizationAttestation | undefined;
    if (input.preauthorization !== undefined) {
      if (
        input.preauthorization === null
        || typeof input.preauthorization !== "object"
        || Array.isArray(input.preauthorization)
      ) {
        throw new OrchestrationGovernanceError(
          "preauthorization must be a non-null attestation object",
          "INVALID_PREAUTH_ATTESTATION",
          400,
        );
      }
      if (input.preauthorization.verifiedBy !== NCO_AUTHORITY) {
        throw new OrchestrationGovernanceError(
          "Only an NCO HTTP attestation can bind a preauthorization grant",
          "INVALID_PREAUTH_AUTHORITY",
          400,
        );
      }
      const grantScopeHash = normalizeHash(input.preauthorization.scopeHash, "preauthorization.scopeHash");
      if (grantScopeHash !== scopeHash) {
        throw new OrchestrationGovernanceError(
          "Preauthorization scope does not match the exact requested operation scope",
          "PREAUTH_SCOPE_MISMATCH",
          409,
        );
      }
      preauthorization = {
        grantDigest: normalizeHash(input.preauthorization.grantDigest, "preauthorization.grantDigest"),
        scopeHash: grantScopeHash,
        verifiedBy: NCO_AUTHORITY,
      };
    }
    return {
      idempotencyKey: identifier(input.idempotencyKey, "idempotencyKey"),
      runId: identifier(input.runId, "runId"),
      taskId: identifier(input.taskId, "taskId"),
      capabilityProfileId: identifier(input.capabilityProfileId, "capabilityProfileId"),
      profileHash: normalizeHash(input.profileHash, "profileHash"),
      operation,
      target,
      origin,
      scopeHash,
      preauthorization,
    };
  }

  private normalizeObservationInput(input: OrchestrationObservationInput) {
    if (!EVENT_TYPES.has(input.eventType)) {
      throw new OrchestrationGovernanceError("Unsupported eventType", "INVALID_EVENT", 400);
    }
    if (!EVENT_SOURCES.has(input.source)) {
      throw new OrchestrationGovernanceError("Unsupported observation source", "INVALID_SOURCE", 400);
    }
    return {
      idempotencyKey: identifier(input.idempotencyKey, "idempotencyKey"),
      runId: identifier(input.runId, "runId"),
      taskId: identifier(input.taskId, "taskId"),
      profileHash: normalizeHash(input.profileHash, "profileHash"),
      eventType: input.eventType,
      source: input.source,
      status: input.status === undefined ? null : boundedString(input.status, "status", 200),
      metadataHash: input.metadataHash === undefined
        ? null
        : normalizeHash(input.metadataHash, "metadataHash"),
    };
  }

  private evaluate(operation: string, hasPreauthorization: boolean): {
    decision: CapabilityDecision;
    reason: string;
  } {
    if (DENIED_OPERATIONS.has(operation)) {
      return { decision: "deny", reason: "operation is prohibited and cannot be preauthorized" };
    }
    if (PREAUTH_OPERATIONS.has(operation)) {
      return hasPreauthorization
        ? { decision: "allow", reason: "exact-scope NCO preauthorization attestation observed" }
        : { decision: "waiting_preauth", reason: "external exact-scope preauthorization is required" };
    }
    if (SAFE_OPERATIONS.has(operation)) {
      return { decision: "allow", reason: "operation is allowed by the bound capability profile policy" };
    }
    return { decision: "deny", reason: "unknown operation fails closed" };
  }

  private mapObservation(row: ObservationRow, replayed: boolean): OrchestrationObservation {
    return {
      observationId: row.observation_id,
      runId: row.run_id,
      taskId: row.task_id,
      profileHash: row.profile_hash,
      eventType: row.event_type,
      source: row.source,
      status: row.status,
      metadataHash: row.metadata_hash,
      authoritative: row.source === NCO_AUTHORITY,
      observedAt: row.observed_at,
      replayed,
    };
  }
}

export function orchestrationScopeHash(
  operationInput: string,
  target = "",
  origin = "",
): string {
  const operation = operationInput.trim().toLowerCase();
  return sha256(stableStringify({ operation, target: target.trim(), origin: origin.trim() }));
}
